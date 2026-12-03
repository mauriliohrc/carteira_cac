import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { naoEncontrado, conflito } from '../http/erros.js';
import {
  estaConectado,
  codigoConvite,
  codigosConvite,
  infoConvite,
  entrarGrupo,
  sairGrupo,
  infoGrupo,
  gruposParticipando,
  participantesGrupo,
  salvarContatoLead,
} from '../whatsapp/cliente.js';
import { canonicalCampanha } from '../whatsapp/campanha.js';
import type { GrupoGrowth, LeadGrupo } from '@prisma/client';

/** Extrai {numero,nome} de uma lista colada/CSV: "nome,numero" ou só número. */
function parseLinhasLeads(texto: string): { numero: string; nome: string | null }[] {
  const out: { numero: string; nome: string | null }[] = [];
  for (const linha of (texto ?? '').split(/\r?\n/)) {
    const l = linha.trim();
    if (!l) continue;
    const partes = l.split(/[,;\t]/).map((s) => s.trim()).filter(Boolean);
    let numero: string | null = null;
    let nome: string | null = null;
    for (const p of partes) {
      const dig = p.replace(/\D/g, '');
      if (!numero && dig.length >= 10 && dig.length <= 13) numero = dig;
      else if (!nome && !/^\+?[\d\s()-]+$/.test(p)) nome = p;
    }
    if (numero) out.push({ numero, nome });
  }
  return out;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function trunc20(s: string | null): string {
  const t = (s ?? '').trim();
  return t.length > 20 ? t.slice(0, 20).trim() : t;
}

/** Nome na agenda de um lead ainda NÃO convertido. */
function nomeLeadAgenda(nome: string | null, ordem: number): string {
  const b = trunc20(nome);
  return b ? `${b} - LEAD - CARTEIRA CAC` : `LEAD ${String(ordem).padStart(2, '0')} - CARTEIRA CAC`;
}

/** Nome na agenda de um lead JÁ convertido (virou usuário do app). */
function nomeClienteAgenda(nome: string | null, ordem: number): string {
  const b = trunc20(nome);
  return b ? `${b} - CLIENTE CAC` : `CLIENTE ${String(ordem).padStart(2, '0')} - CAC`;
}

/** Rótulo conforme o estado — cliente tem prioridade sobre lead. */
function rotuloAgenda(l: Pick<LeadGrupo, 'nome' | 'ordem' | 'convertido'>): string {
  return l.convertido ? nomeClienteAgenda(l.nome, l.ordem) : nomeLeadAgenda(l.nome, l.ordem);
}

function leadDTO(l: LeadGrupo) {
  return {
    id: l.id,
    numero: l.numero,
    nome: l.nome,
    grupoNome: l.grupoNome,
    salvoAgenda: l.salvoAgenda,
    convertido: l.convertido,
    usuarioId: l.usuarioId,
    nomeAgenda: l.nomeAgenda ?? rotuloAgenda(l),
  };
}

/** Acha o usuário do app por número (mesma normalização BR do 9º dígito). */
async function acharUsuarioPorNumero(numero: string): Promise<{ id: string; nome: string | null } | null> {
  const dig = numero.replace(/\D/g, '');
  const sem55 = dig.startsWith('55') ? dig.slice(2) : dig;
  const cands = new Set<string>([dig, sem55]);
  if (sem55.length === 10) cands.add(`${sem55.slice(0, 2)}9${sem55.slice(2)}`);
  if (sem55.length === 11 && sem55[2] === '9') cands.add(sem55.slice(0, 2) + sem55.slice(3));
  return prisma.usuarioApp.findFirst({
    where: { OR: [...cands].map((c) => ({ celular: c })) },
    select: { id: true, nome: true },
  });
}

// Gravação na agenda é throttle forte (escrita na conta = risco de bloqueio).
const SALVAR_AGENDA_MAX = 20; // teto por chamada
const DELAY_SALVAR_MS = 3000; // ~3s entre cada gravação

/**
 * "Growth": lista de grupos-alvo de WhatsApp que o número do Atendimento pode
 * ENTRAR/SAIR pelo backoffice (1 clique por grupo). Mostra nº de participantes.
 * Entrar é ação humana e com cooldown — nunca em lote — para não acionar o
 * bloqueio antispam do WhatsApp (que banaria o número de produção).
 */

function dto(g: GrupoGrowth) {
  return {
    id: g.id,
    codigo: g.codigo,
    nome: g.nome,
    jid: g.jid,
    membros: g.membros,
    dentro: g.dentro,
    obs: g.obs,
    link: `https://chat.whatsapp.com/${g.codigo}`,
    atualizadoEm: g.atualizadoEm,
  };
}

// Intervalo mínimo entre entradas (evita martelar o WhatsApp num ritmo de robô).
const COOLDOWN_MS = 45_000;
let ultimaEntrada = 0;

export async function rotasWhatsGrowth(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  // Lista os grupos-alvo (os de dentro primeiro, depois mais recentes).
  app.get('/api/admin/whatsapp/growth/grupos', async () => {
    const grupos = await prisma.grupoGrowth.findMany({ orderBy: [{ dentro: 'desc' }, { criadoEm: 'desc' }] });
    return { grupos: grupos.map(dto), conectado: estaConectado() };
  });

  // Adiciona um alvo a partir de um link/código de convite; puxa nome+membros.
  app.post('/api/admin/whatsapp/growth/grupos', async (req) => {
    const { link } = (req.body ?? {}) as { link?: string };
    const codigo = codigoConvite(link ?? '');
    if (!codigo) throw conflito('Link de convite inválido (use um link chat.whatsapp.com/…)');
    const existe = await prisma.grupoGrowth.findUnique({ where: { codigo } });
    if (existe) return { grupo: dto(existe), jaExistia: true };
    let nome: string | null = null;
    let membros: number | null = null;
    if (estaConectado()) {
      try {
        const info = await infoConvite(codigo);
        if (info) {
          nome = info.nome;
          membros = info.membros;
        }
      } catch {
        /* segue sem prévia — o convite pode ser resolvido ao entrar */
      }
    }
    const grupo = await prisma.grupoGrowth.create({ data: { codigo, nome, membros } });
    return { grupo: dto(grupo) };
  });

  // Adiciona VÁRIOS de uma vez (cola uma lista de links). Só cria as linhas —
  // NÃO entra em nada (entrar continua 1-clique com cooldown). Puxar nome/membros
  // de dezenas de convites de uma vez pareceria scraping, então isso fica para o
  // "Entrar"/"Atualizar" individual de cada grupo.
  app.post('/api/admin/whatsapp/growth/grupos/lote', async (req) => {
    const { texto } = (req.body ?? {}) as { texto?: string };
    const codigos = codigosConvite(texto ?? '');
    if (!codigos.length) throw conflito('Nenhum link de convite válido encontrado no texto.');
    const existentes = new Set(
      (await prisma.grupoGrowth.findMany({ where: { codigo: { in: codigos } }, select: { codigo: true } })).map((x) => x.codigo)
    );
    const novos = codigos.filter((c) => !existentes.has(c));
    if (novos.length)
      await prisma.grupoGrowth.createMany({ data: novos.map((codigo) => ({ codigo })), skipDuplicates: true });
    const grupos = await prisma.grupoGrowth.findMany({ orderBy: [{ dentro: 'desc' }, { criadoEm: 'desc' }] });
    return { grupos: grupos.map(dto), adicionados: novos.length, jaExistiam: codigos.length - novos.length };
  });

  // Entra no grupo (1 clique). Com cooldown e dedupe de "já dentro".
  app.post('/api/admin/whatsapp/growth/grupos/:id/entrar', async (req) => {
    const { id } = req.params as { id: string };
    const g = await prisma.grupoGrowth.findUnique({ where: { id } });
    if (!g) throw naoEncontrado('Grupo não encontrado');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    if (g.dentro) return { grupo: dto(g), jaDentro: true };

    // Antes de aceitar o convite, confirma se já não estamos no grupo (ex.: você
    // entrou por este mesmo número pelo celular). Resolve o jid pelo convite e
    // cruza com os grupos atuais — evita "reentrar" e já sincroniza o estado.
    try {
      const info = await infoConvite(g.codigo);
      if (info?.jid) {
        const participando = await gruposParticipando();
        if (participando.has(info.jid)) {
          const grupo = await prisma.grupoGrowth.update({
            where: { id },
            data: { dentro: true, jid: info.jid, nome: info.nome ?? g.nome, membros: info.membros ?? g.membros },
          });
          return { grupo: dto(grupo), jaDentro: true };
        }
      }
    } catch {
      /* se a prévia/consulta falhar, segue para tentar entrar normalmente */
    }

    const restante = COOLDOWN_MS - (Date.now() - ultimaEntrada);
    if (restante > 0)
      throw conflito(`Aguarde ${Math.ceil(restante / 1000)}s antes de entrar em outro grupo (evita bloqueio do número).`);

    let jid: string;
    try {
      jid = await entrarGrupo(g.codigo);
    } catch (e) {
      throw conflito(e instanceof Error ? e.message : 'Falha ao entrar no grupo');
    }
    ultimaEntrada = Date.now();

    let nome = g.nome;
    let membros = g.membros;
    try {
      const info = await infoGrupo(jid);
      if (info) {
        nome = info.nome ?? nome;
        membros = info.membros ?? membros;
      }
    } catch {
      /* metadados podem demorar; ficam para o "Atualizar" */
    }
    const grupo = await prisma.grupoGrowth.update({ where: { id }, data: { dentro: true, jid, nome, membros } });
    return { grupo: dto(grupo) };
  });

  // Sai do grupo.
  app.post('/api/admin/whatsapp/growth/grupos/:id/sair', async (req) => {
    const { id } = req.params as { id: string };
    const g = await prisma.grupoGrowth.findUnique({ where: { id } });
    if (!g) throw naoEncontrado('Grupo não encontrado');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    if (g.jid) {
      try {
        await sairGrupo(g.jid);
      } catch (e) {
        throw conflito(e instanceof Error ? e.message : 'Falha ao sair do grupo');
      }
    }
    const grupo = await prisma.grupoGrowth.update({ where: { id }, data: { dentro: false } });
    return { grupo: dto(grupo) };
  });

  // Atualiza nome + nº de participantes (via grupo se dentro, senão via convite).
  app.post('/api/admin/whatsapp/growth/grupos/:id/atualizar', async (req) => {
    const { id } = req.params as { id: string };
    const g = await prisma.grupoGrowth.findUnique({ where: { id } });
    if (!g) throw naoEncontrado('Grupo não encontrado');
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const info = g.dentro && g.jid ? await infoGrupo(g.jid) : await infoConvite(g.codigo);
    const grupo = await prisma.grupoGrowth.update({
      where: { id },
      data: { nome: info?.nome ?? g.nome, membros: info?.membros ?? g.membros },
    });
    return { grupo: dto(grupo) };
  });

  // Remove o alvo da lista (não sai do grupo — use "Sair" antes, se quiser).
  app.delete('/api/admin/whatsapp/growth/grupos/:id', async (req) => {
    const { id } = req.params as { id: string };
    await prisma.grupoGrowth.delete({ where: { id } }).catch(() => {});
    return { ok: true };
  });

  // ---------------------------------------------------------------- LEADS

  // Captura os participantes de TODOS os grupos em que estamos (só coleta no
  // banco — NÃO grava na agenda aqui). Dedupe por jid do participante.
  app.post('/api/admin/whatsapp/growth/leads/capturar', async () => {
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const grupos = await prisma.grupoGrowth.findMany({ where: { dentro: true, NOT: { jid: null } } });
    if (!grupos.length) throw conflito('Entre em algum grupo primeiro (nenhum grupo marcado como "dentro").');

    const existentes = new Set((await prisma.leadGrupo.findMany({ select: { jid: true } })).map((x) => x.jid));
    const agg = await prisma.leadGrupo.aggregate({ _max: { ordem: true } });
    let ordem = agg._max.ordem ?? 0;
    let novos = 0;
    let vistos = 0;

    for (const g of grupos) {
      let participantes;
      try {
        participantes = await participantesGrupo(g.jid as string);
      } catch {
        continue; // um grupo que falhe não derruba a captura dos outros
      }
      for (const p of participantes) {
        vistos++;
        if (existentes.has(p.jid)) continue;
        existentes.add(p.jid);
        ordem++;
        await prisma.leadGrupo.create({
          data: { jid: p.jid, numero: p.numero, nome: p.nome, ordem, grupoCodigo: g.codigo, grupoNome: g.nome },
        });
        novos++;
      }
    }
    const total = await prisma.leadGrupo.count();
    return { ok: true, novos, vistos, total, grupos: grupos.length };
  });

  // Adiciona um lead manualmente (nome + número).
  app.post('/api/admin/whatsapp/growth/leads', async (req) => {
    const b = (req.body ?? {}) as { nome?: string; numero?: string };
    const numero = canonicalCampanha(String(b.numero ?? ''));
    if (!numero || numero.length < 12) throw conflito('Número inválido (informe com DDD).');
    const jid = `${numero}@s.whatsapp.net`;
    const existe = await prisma.leadGrupo.findUnique({ where: { jid } });
    if (existe) return { lead: leadDTO(existe), jaExistia: true };
    const agg = await prisma.leadGrupo.aggregate({ _max: { ordem: true } });
    const lead = await prisma.leadGrupo.create({
      data: { jid, numero, nome: (b.nome ?? '').trim() || null, ordem: (agg._max.ordem ?? 0) + 1, grupoNome: 'Manual' },
    });
    return { lead: leadDTO(lead) };
  });

  // Importa uma lista colada/CSV ("nome,numero" por linha, ou só o número).
  app.post('/api/admin/whatsapp/growth/leads/importar', async (req) => {
    const { texto } = (req.body ?? {}) as { texto?: string };
    const linhas = parseLinhasLeads(texto ?? '');
    if (!linhas.length) throw conflito('Nenhum número válido encontrado na lista.');
    const porJid = new Map<string, string | null>();
    for (const l of linhas) {
      const num = canonicalCampanha(l.numero);
      if (!num || num.length < 12) continue;
      const jid = `${num}@s.whatsapp.net`;
      if (!porJid.has(jid)) porJid.set(jid, l.nome);
    }
    if (!porJid.size) throw conflito('Nenhum número válido na lista.');
    const existentes = new Set(
      (await prisma.leadGrupo.findMany({ where: { jid: { in: [...porJid.keys()] } }, select: { jid: true } })).map((x) => x.jid)
    );
    const agg = await prisma.leadGrupo.aggregate({ _max: { ordem: true } });
    let ordem = agg._max.ordem ?? 0;
    const novos: { jid: string; numero: string; nome: string | null; ordem: number; grupoNome: string }[] = [];
    for (const [jid, nome] of porJid) {
      if (existentes.has(jid)) continue;
      ordem++;
      novos.push({ jid, numero: jid.split('@')[0], nome, ordem, grupoNome: 'Importado (CSV)' });
    }
    if (novos.length) await prisma.leadGrupo.createMany({ data: novos, skipDuplicates: true });
    const total = await prisma.leadGrupo.count();
    return { ok: true, adicionados: novos.length, jaExistiam: porJid.size - novos.length, total };
  });

  // Lista os leads coletados.
  app.get('/api/admin/whatsapp/growth/leads', async (req) => {
    const q = req.query as { pagina?: string; limite?: string };
    const pagina = Math.max(1, Number(q.pagina) || 1);
    const limite = Math.min(300, Math.max(1, Number(q.limite) || 150));
    const [total, salvos, semNumero, leads] = await Promise.all([
      prisma.leadGrupo.count(),
      prisma.leadGrupo.count({ where: { salvoAgenda: true } }),
      prisma.leadGrupo.count({ where: { numero: null } }),
      prisma.leadGrupo.findMany({ orderBy: { ordem: 'asc' }, skip: (pagina - 1) * limite, take: limite }),
    ]);
    // Marca quem já foi alvo de alguma campanha (qualquer etapa além de PENDENTE).
    const canon = leads.filter((l) => l.numero).map((l) => canonicalCampanha(l.numero as string));
    const abordados = canon.length
      ? new Set(
          (
            await prisma.campanhaAlvo.findMany({
              where: { numero: { in: canon }, NOT: { etapa: 'PENDENTE' } },
              select: { numero: true },
            })
          ).map((r) => r.numero)
        )
      : new Set<string>();
    return {
      leads: leads.map((l) => ({
        ...leadDTO(l),
        jaAbordado: !!l.numero && abordados.has(canonicalCampanha(l.numero as string)),
      })),
      total,
      salvos,
      semNumero,
      pagina,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
      conectado: estaConectado(),
    };
  });

  // Grava os próximos N leads (com número, ainda não salvos) na agenda do
  // WhatsApp, DEVAGAR (~3s entre cada) e com teto por chamada — escrita na conta
  // é o que mais arrisca bloqueio, então o ritmo é proposital.
  app.post('/api/admin/whatsapp/growth/leads/salvar-agenda', async (req) => {
    if (!estaConectado()) throw conflito('WhatsApp não conectado');
    const { limite } = (req.body ?? {}) as { limite?: number };
    const n = Math.min(SALVAR_AGENDA_MAX, Math.max(1, Number(limite) || 10));
    const pendentes = await prisma.leadGrupo.findMany({
      where: { salvoAgenda: false, NOT: { numero: null } },
      orderBy: { ordem: 'asc' },
      take: n,
    });
    let salvos = 0;
    for (let i = 0; i < pendentes.length; i++) {
      const l = pendentes[i];
      const nomeAgenda = rotuloAgenda(l);
      const ok = await salvarContatoLead(l.numero as string, nomeAgenda);
      await prisma.leadGrupo.update({ where: { id: l.id }, data: { salvoAgenda: ok, nomeAgenda } });
      if (ok) salvos++;
      if (i < pendentes.length - 1) await delay(DELAY_SALVAR_MS);
    }
    const restantes = await prisma.leadGrupo.count({ where: { salvoAgenda: false, NOT: { numero: null } } });
    return { ok: true, salvos, tentados: pendentes.length, restantes };
  });

  // Cruza leads (com número, ainda não convertidos) com usuários do app. Marca
  // convertido + usuarioId; se o contato já estava salvo na agenda, regrava o
  // rótulo como CLIENTE (throttle leve). Pega quem já era cliente e quem
  // converteu depois de virar lead.
  app.post('/api/admin/whatsapp/growth/leads/sincronizar-conversoes', async () => {
    const leads = await prisma.leadGrupo.findMany({ where: { convertido: false, NOT: { numero: null } } });
    const conectado = estaConectado();
    let convertidos = 0;
    let regravados = 0;
    for (const l of leads) {
      const user = await acharUsuarioPorNumero(l.numero as string);
      if (!user) continue;
      convertidos++;
      const nome = l.nome ?? user.nome ?? null;
      const nomeAgenda = nomeClienteAgenda(nome, l.ordem);
      await prisma.leadGrupo.update({
        where: { id: l.id },
        data: { convertido: true, usuarioId: user.id, nome, nomeAgenda },
      });
      // Regrava como CLIENTE só se já era contato salvo (relabel barato).
      if (conectado && l.salvoAgenda) {
        const ok = await salvarContatoLead(l.numero as string, nomeAgenda);
        if (ok) regravados++;
        await delay(DELAY_SALVAR_MS);
      }
    }
    return { ok: true, convertidos, regravados, analisados: leads.length };
  });
}
