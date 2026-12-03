import { prisma } from '../db/cliente.js';
import { estaConectado, enviarTexto } from './cliente.js';

/**
 * Motor de campanha de outreach para lista consentida. Fluxo de 3 mensagens:
 * - msg1 é enviada em DRIP (uma por intervalo da campanha);
 * - quando a pessoa RESPONDE, avança para msg2;
 * - quando responde de novo (confirma), envia msg3 (o link);
 * - se a pessoa não responde, nada mais é enviado; se diz "não/sair/pare",
 *   a campanha encerra aquele contato.
 */

const PALAVRAS_SAIDA = ['nao', 'não', 'n', 'sair', 'pare', 'parar', 'stop', 'remover', 'descadastrar', 'para'];

/** Normaliza celular BR para 55 + DDD + 9 + 8 dígitos (mesmo critério do chat). */
export function canonicalCampanha(raw: string): string {
  const d = (raw ?? '').replace(/\D/g, '');
  if (!d) return d;
  let nac = d.startsWith('55') ? d.slice(2) : d;
  if (nac.length === 10) nac = `${nac.slice(0, 2)}9${nac.slice(2)}`;
  return `55${nac}`;
}

function normalizar(s: string): string {
  return (s ?? '').trim().toLowerCase();
}

function ehSaida(texto: string): boolean {
  const t = normalizar(texto);
  if (!t) return false;
  return PALAVRAS_SAIDA.some((w) => t === w || t.startsWith(`${w} `));
}

async function enviar(numero: string, texto: string, nome: string | null): Promise<boolean> {
  try {
    await enviarTexto(numero, texto, nome ?? undefined);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------- worker (drip da msg1)
let timer: ReturnType<typeof setInterval> | null = null;
let rodando = false;

/** Liga o loop que dispara a msg1 em ritmo de drip (checa a cada 1 min). */
export function iniciarWorkerCampanhas(): void {
  if (timer) return;
  timer = setInterval(() => void tick(), 60_000);
}

async function tick(): Promise<void> {
  if (rodando || !estaConectado()) return;
  rodando = true;
  try {
    const campanhas = await prisma.campanha.findMany({ where: { status: 'ATIVA' } });
    for (const c of campanhas) {
      const espera = Math.max(1, c.intervaloMin) * 60_000;
      if (c.ultimoEnvioEm && Date.now() - c.ultimoEnvioEm.getTime() < espera) continue;
      const alvo = await prisma.campanhaAlvo.findFirst({
        where: { campanhaId: c.id, etapa: 'PENDENTE' },
        orderBy: { criadoEm: 'asc' },
      });
      if (!alvo) {
        await prisma.campanha.update({ where: { id: c.id }, data: { status: 'CONCLUIDA' } });
        continue;
      }
      const ok = await enviar(alvo.numero, c.msg1, alvo.nome);
      await prisma.campanhaAlvo.update({
        where: { id: alvo.id },
        data: ok
          ? { etapa: 'ENVIADA1', ultimoEnvioEm: new Date() }
          : { etapa: 'ERRO', motivo: 'falha no envio / número sem WhatsApp' },
      });
      await prisma.campanha.update({ where: { id: c.id }, data: { ultimoEnvioEm: new Date() } });
    }
  } catch {
    /* nunca derruba o processo por causa da campanha */
  } finally {
    rodando = false;
  }
}

// ------------------------------------------------- hook de resposta
/**
 * Chamado pela ingestão do chat quando chega uma mensagem 1:1 de ENTRADA.
 * Avança o funil do contato se ele estiver numa campanha ativa.
 */
export async function aoResponderCampanha(celularCanonico: string, texto: string): Promise<void> {
  try {
    const numero = canonicalCampanha(celularCanonico);
    if (!numero) return;
    const alvo = await prisma.campanhaAlvo.findFirst({
      where: { numero, etapa: { in: ['ENVIADA1', 'ENVIADA2'] }, campanha: { status: 'ATIVA' } },
      include: { campanha: true },
      orderBy: { ultimoEnvioEm: 'desc' },
    });
    if (!alvo) return;
    if (ehSaida(texto)) {
      await prisma.campanhaAlvo.update({ where: { id: alvo.id }, data: { etapa: 'ENCERRADO', motivo: 'negou/pediu sair' } });
      return;
    }
    if (alvo.etapa === 'ENVIADA1') {
      const ok = await enviar(alvo.numero, alvo.campanha.msg2, alvo.nome);
      await prisma.campanhaAlvo.update({
        where: { id: alvo.id },
        data: ok ? { etapa: 'ENVIADA2', ultimoEnvioEm: new Date() } : { etapa: 'ERRO', motivo: 'falha msg2' },
      });
    } else if (alvo.etapa === 'ENVIADA2') {
      const ok = await enviar(alvo.numero, alvo.campanha.msg3, alvo.nome);
      await prisma.campanhaAlvo.update({
        where: { id: alvo.id },
        data: ok ? { etapa: 'CONCLUIDO', ultimoEnvioEm: new Date() } : { etapa: 'ERRO', motivo: 'falha msg3' },
      });
    }
  } catch {
    /* não derruba a ingestão de mensagens */
  }
}
