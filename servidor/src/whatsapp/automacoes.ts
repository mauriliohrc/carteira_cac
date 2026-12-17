import { prisma } from '../db/cliente.js';
import {
  CHAVE_AUTOMACOES,
  CHAVE_LIMITES_WHATS,
  gravarBool,
  gravarTexto,
  lerBool,
  lerTexto,
} from '../config/configStore.js';
import { enviarPush } from '../push/expo.js';
import { enviarTexto, estaConectado } from './cliente.js';
import { aplicarNome } from './mensagens.js';
import { dentroDaJanelaAutomacoes } from './janela.js';
import { registrarLog } from '../log/auditoria.js';

/**
 * Mensagens AUTOMÁTICAS de relacionamento ("sempre com aquele toque de contato
 * direto e personalizado, mesmo sendo automático"):
 *   - BOAS_VINDAS  : logo que o usuário cria a conta.
 *   - SEM_ARMA_7D  : passados 7 dias sem cadastrar nenhuma arma/documentação.
 *
 * Cada gatilho tem um modelo por canal (WHATSAPP e PUSH) editável no backoffice
 * (modelos_mensagem). Cada disparo é registrado (disparos_automaticos) para não
 * repetir. O WhatsApp automático é espaçado para não parecer robô / evitar ban.
 */

export type Gatilho = 'BOAS_VINDAS' | 'PREMIUM_1D' | 'SEM_ARMA_7D' | 'INATIVO_30D' | 'WINBACK';
export type Canal = 'WHATSAPP' | 'PUSH';

export const GATILHOS: { id: Gatilho; rotulo: string; descricao: string; tempo?: boolean }[] = [
  {
    id: 'BOAS_VINDAS',
    rotulo: 'Boas-vindas (no cadastro)',
    descricao: 'Enviada assim que o usuário cria a conta, abrindo um canal direto.',
  },
  {
    id: 'PREMIUM_1D',
    rotulo: '1 dia após o cadastro — oferta Premium grátis',
    descricao:
      'Oferece 1 mês grátis de Premium a quem não é premium, 1 dia após o cadastro. ' +
      'No push, tocar abre o paywall (tela de assinatura). Enviado uma vez por usuário.',
    tempo: true,
  },
  {
    id: 'SEM_ARMA_7D',
    rotulo: '7 dias sem cadastrar arma',
    descricao: 'Lembrete para cadastrar documentação/armas após 7 dias sem acervo.',
    tempo: true,
  },
  {
    id: 'INATIVO_30D',
    rotulo: '30 dias sem acessar o app',
    descricao: 'Reengajamento: enviado uma vez a quem passa 30 dias sem abrir o aplicativo.',
    tempo: true,
  },
  {
    id: 'WINBACK',
    rotulo: 'Reconquista (churn)',
    descricao:
      'Mensagem de recuperação enviada MANUALMENTE pela tela de Churn & Reconquista ' +
      '(botões Push / Zap). Não dispara sozinha — edite aqui o texto que vai ser usado.',
  },
];

const DIAS_SEM_ARMA = 7;
const DIAS_INATIVO = 30;
const DIAS_PREMIUM_1 = 1;

/** Deep-link opcional do PUSH por gatilho (ao tocar). PREMIUM_1D abre o paywall. */
const DADOS_POR_GATILHO: Partial<Record<Gatilho, Record<string, string>>> = {
  PREMIUM_1D: { tela: '/premium' },
};
/** Espaçamento entre envios de WhatsApp da FILA (anti-ban), em segundos:
 *  1min a 1min20s entre uma mensagem e a seguinte. */
const AUTO_MIN_SEG = 60;
const AUTO_MAX_SEG = 80;
/** Quantas mensagens de WhatsApp cada gatilho ENFILEIRA por rodada da varredura
 *  (o resto entra na próxima). O ritmo REAL de envio é do dreno da fila. */
const LOTE_ENFILEIRA = 100;
/** Teto de pushes por rodada (push não tem intervalo; só uma salvaguarda). */
const LIMITE_PUSH = 1000;
/** Intervalo da varredura (enfileira novos candidatos): 10 minutos. */
const INTERVALO_AGENDADOR_MS = 10 * 60_000;
/** Intervalo do dreno da fila de WhatsApp (verifica se há o que enviar). */
const INTERVALO_FILA_MS = 30_000;

/** Tetos DIÁRIOS de WhatsApp por gatilho (padrões — editáveis no backoffice). */
export const LIMITES_PADRAO_WHATS: Record<string, number> = {
  BOAS_VINDAS: 40,
  PREMIUM_1D: 30,
  SEM_ARMA_7D: 20,
  INATIVO_30D: 10,
};

/** Instante (UTC) da meia-noite de HOJE no fuso de Brasília. */
function inicioDiaBRT(): Date {
  const b = new Date(Date.now() - 3 * 3_600_000);
  b.setUTCHours(0, 0, 0, 0);
  return new Date(b.getTime() + 3 * 3_600_000);
}

/** Lê os tetos diários (padrões + overrides salvos no backoffice). */
export async function lerLimitesWhats(): Promise<Record<string, number>> {
  const base = { ...LIMITES_PADRAO_WHATS };
  const txt = await lerTexto(CHAVE_LIMITES_WHATS);
  if (txt) {
    try {
      const salvo = JSON.parse(txt) as Record<string, number>;
      for (const [k, v] of Object.entries(salvo)) {
        if (typeof v === 'number' && v >= 0) base[k] = Math.floor(v);
      }
    } catch {
      /* JSON inválido → só padrões */
    }
  }
  return base;
}

/** Salva os tetos diários (apenas gatilhos conhecidos). */
export async function gravarLimitesWhats(limites: Record<string, number>): Promise<void> {
  const limpo: Record<string, number> = {};
  for (const k of Object.keys(LIMITES_PADRAO_WHATS)) {
    const v = limites[k];
    if (typeof v === 'number' && v >= 0) limpo[k] = Math.floor(v);
  }
  await gravarTexto(CHAVE_LIMITES_WHATS, JSON.stringify(limpo));
}

/** Quantas mensagens de cada gatilho JÁ foram enviadas hoje (BRT). */
export async function usoWhatsHoje(): Promise<Record<string, number>> {
  const rows = await prisma.filaWhatsApp.groupBy({
    by: ['tipo'],
    where: { status: 'ENVIADO', enviadoEm: { gte: inicioDiaBRT() } },
    _count: { _all: true },
  });
  const r: Record<string, number> = {};
  for (const x of rows) r[x.tipo] = x._count._all;
  return r;
}

/** Modelos padrão — criados uma vez; edições do admin não são sobrescritas. */
const PADROES: { gatilho: Gatilho; canal: Canal; titulo?: string; corpo: string; ativo: boolean }[] = [
  {
    gatilho: 'BOAS_VINDAS',
    canal: 'WHATSAPP',
    ativo: true,
    corpo:
      'Olá {{nome}}! 👋 Seja muito bem-vindo(a) ao Carteira CAC. ' +
      'Esse é o meu contato direto — qualquer dúvida sobre o app, seus documentos ou suas armas, ' +
      'é só me chamar por aqui. Conte comigo! 🎯',
  },
  {
    gatilho: 'BOAS_VINDAS',
    canal: 'PUSH',
    ativo: false,
    titulo: 'Bem-vindo ao Carteira CAC!',
    corpo: 'Olá {{nome}}, que bom ter você aqui. Qualquer dúvida, fale com a gente. 🎯',
  },
  // Oferta de Premium grátis 1 dia após o cadastro. Nasce DESATIVADA — o admin
  // escreve/ajusta os textos e habilita quando quiser. No PUSH, tocar abre o
  // paywall (DADOS_POR_GATILHO.PREMIUM_1D = { tela: '/premium' }).
  {
    gatilho: 'PREMIUM_1D',
    canal: 'PUSH',
    ativo: false,
    titulo: '1 mês de Premium por nossa conta 🎁',
    corpo:
      '{{nome}}, ative agora 1 mês grátis do Premium e organize todo o seu acervo de CAC sem limites. Toque para começar.',
  },
  {
    gatilho: 'PREMIUM_1D',
    canal: 'WHATSAPP',
    ativo: false,
    corpo:
      'Oi {{nome}}! Preparei um presente pra você: 1 mês grátis do Premium no Carteira CAC, ' +
      'pra deixar seus documentos, armas e habitualidade organizados sem limites. Quer ativar? É rapidinho. 🎁',
  },
  {
    gatilho: 'SEM_ARMA_7D',
    canal: 'WHATSAPP',
    ativo: true,
    corpo:
      'Oi {{nome}}, tudo bem? Reparei que você ainda não cadastrou sua documentação e armas no Carteira CAC. ' +
      'Posso te ajudar a deixar tudo organizado e na palma da mão — CRAF, guias de tráfego, habitualidade... ' +
      'Quer uma mãozinha? 😉',
  },
  {
    gatilho: 'SEM_ARMA_7D',
    canal: 'PUSH',
    ativo: false,
    titulo: 'Cadastre suas armas e documentos',
    corpo: 'Olá {{nome}}, deixe seu CRAF, guias e habitualidade sempre à mão no Carteira CAC.',
  },
  // Reengajamento — 30 dias sem acessar. Nasce DESATIVADO nos dois canais: o
  // admin escreve as mensagens e só então habilita.
  {
    gatilho: 'INATIVO_30D',
    canal: 'WHATSAPP',
    ativo: false,
    corpo:
      'Oi {{nome}}! Faz um tempinho que você não abre o Carteira CAC. ' +
      'Passa lá para conferir se seus documentos e a habitualidade estão em dia — ' +
      'posso te ajudar com o que estiver perto de vencer. 👋',
  },
  {
    gatilho: 'INATIVO_30D',
    canal: 'PUSH',
    ativo: false,
    titulo: 'Sentimos sua falta!',
    corpo: '{{nome}}, confira se seus documentos e a habitualidade seguem em dia no Carteira CAC.',
  },
  // Reconquista — disparada só MANUALMENTE pela tela de Churn (não entra na
  // varredura). O `ativo` não gate o envio manual; serve só como referência.
  {
    gatilho: 'WINBACK',
    canal: 'WHATSAPP',
    ativo: true,
    corpo:
      'Oi {{nome}}! Vi aqui que seu Premium no Carteira CAC foi encerrado. ' +
      'Sentimos sua falta! 🎯 Quer voltar com uma condição especial? Posso te ajudar.',
  },
  {
    gatilho: 'WINBACK',
    canal: 'PUSH',
    ativo: true,
    titulo: 'Sentimos sua falta 🎯',
    corpo: '{{nome}}, volte ao Premium e mantenha seu acervo e documentos sempre à mão.',
  },
];

/**
 * Resolve o texto de um gatilho/canal já personalizado com o nome. Usa o modelo
 * editado no backoffice; se ainda não existir, cai no padrão. Ignora o `ativo`
 * (serve para disparos MANUAIS, como a reconquista pela tela de churn).
 */
export async function resolverModelo(
  gatilho: Gatilho,
  canal: Canal,
  nome: string
): Promise<{ titulo: string | null; corpo: string }> {
  const modelo = await prisma.modeloMensagem.findUnique({
    where: { gatilho_canal: { gatilho, canal } },
  });
  const base = modelo ?? PADROES.find((p) => p.gatilho === gatilho && p.canal === canal) ?? null;
  const titulo = base?.titulo ? aplicarNome(base.titulo, nome) : null;
  const corpo = aplicarNome(base?.corpo ?? '', nome);
  return { titulo, corpo };
}

/** Garante que existam os modelos padrão (idempotente). */
export async function garantirModelosPadrao(): Promise<void> {
  for (const p of PADROES) {
    await prisma.modeloMensagem.upsert({
      where: { gatilho_canal: { gatilho: p.gatilho, canal: p.canal } },
      create: { gatilho: p.gatilho, canal: p.canal, titulo: p.titulo ?? null, corpo: p.corpo, ativo: p.ativo },
      update: {}, // não sobrescreve edições do admin
    });
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sorteia = (min: number, max: number) => Math.floor(min + Math.random() * (max - min + 1)) * 1000;

// Variação leve da mensagem de WhatsApp (anti-ban): dois usuários não recebem o
// texto idêntico. Troca a saudação inicial, o travessão e o emoji final por
// equivalentes — sem alterar o sentido. Não toca em modelos sem esses elementos.
const SAUDACOES = ['Oi', 'Olá', 'Opa', 'E aí'];
const EMOJIS_FIM = ['👋', '😉', '🎯', '🙂', ''];
const escolher = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

function variarWhats(texto: string): string {
  let t = texto;
  // Saudação no início (preserva espaço inicial e a pontuação logo após).
  t = t.replace(/^(\s*)(Oi|Olá|Opa|E aí)(?=[\s,!.])/iu, (_m, ws: string) => ws + escolher(SAUDACOES));
  // Travessão vira hífen em metade das vezes.
  if (Math.random() < 0.5) t = t.replace(/ — /g, ' - ');
  // Emoji final: troca por outro do conjunto (ou remove).
  t = t.replace(/\s*(👋|😉|🎯|🙂)\s*$/u, () => {
    const e = escolher(EMOJIS_FIM);
    return e ? ' ' + e : '';
  });
  return t;
}

type UsuarioAlvo = { id: string; nome: string; celular: string | null };

/**
 * Dispara um gatilho para um usuário em todos os canais com modelo ativo.
 * Idempotente por (usuário, gatilho, canal). Canais pulados por falta de
 * pré-condição transitória (WhatsApp offline, sem push token) NÃO são travados,
 * para serem reprocessados depois pelo agendador.
 */
export async function dispararGatilho(
  usuario: UsuarioAlvo,
  gatilho: Gatilho,
  canais?: Canal[]
): Promise<void> {
  // Interruptor-mestre: tudo desligado = nada sai (nem trava disparos).
  if (!(await lerBool(CHAVE_AUTOMACOES, true))) return;

  // "Enviou uma vez, acabou": cada (usuário, gatilho, canal) é disparado uma
  // única vez — garantido pelo DisparoAutomatico (checado por canal abaixo).
  // WhatsApp e PUSH são independentes: se o modelo PUSH estiver ativo, o push
  // também é enviado (uma vez). Sem janela de 30 dias.
  const modelos = await prisma.modeloMensagem.findMany({ where: { gatilho, ativo: true } });

  for (const modelo of modelos) {
    const canal = modelo.canal as Canal;
    // Permite disparar só um canal por vez (push sem intervalo; WhatsApp espaçado).
    if (canais && !canais.includes(canal)) continue;
    const ja = await prisma.disparoAutomatico.findUnique({
      where: { usuarioId_gatilho_canal: { usuarioId: usuario.id, gatilho, canal } },
    });
    if (ja) continue;

    if (canal === 'WHATSAPP') {
      if (!usuario.celular) continue; // sem telefone: nunca vai por WhatsApp
      // Automações NÃO enviam na hora: entram na FILA (anti-ban — respeita a
      // janela de horário e o intervalo entre mensagens). O envio real e o log
      // OK/FALHOU acontecem no dreno (drenarFilaWhats). Marca o disparo como
      // FILA para não reenfileirar nas próximas rodadas. Atendimento e a
      // reconquista manual (WINBACK) não passam por aqui — vão direto.
      const texto = variarWhats(aplicarNome(modelo.corpo, usuario.nome));
      await registrar(usuario.id, gatilho, canal, 'FILA');
      await prisma.filaWhatsApp.create({
        data: { usuarioId: usuario.id, nome: usuario.nome, destino: usuario.celular, texto, tipo: gatilho },
      });
      void drenarFilaWhats().catch(() => {});
    } else if (canal === 'PUSH') {
      // Pushes de engajamento respeitam a janela de horário: fora dela NÃO envia
      // e NÃO registra — assim um cadastro de madrugada não recebe push às 3h; a
      // varredura (que só roda na janela) reenvia na reabertura. Chamadas vindas
      // da varredura já estão dentro da janela, então isto é transparente.
      if (!dentroDaJanelaAutomacoes()) continue;
      const dispositivos = await prisma.dispositivoPush.findMany({
        where: { usuarioId: usuario.id, ativo: true },
        select: { token: true },
      });
      if (!dispositivos.length) continue; // sem aparelho: reprocessa depois
      const r = await enviarPush(dispositivos.map((d) => d.token), {
        titulo: aplicarNome(modelo.titulo ?? '', usuario.nome),
        corpo: aplicarNome(modelo.corpo, usuario.nome),
        dados: DADOS_POR_GATILHO[gatilho],
      });
      const statusPush = r.aceitos > 0 ? 'OK' : 'FALHOU';
      await registrar(usuario.id, gatilho, canal, statusPush);
      await registrarLog({
        usuarioId: usuario.id,
        canal: 'PUSH',
        tipo: gatilho,
        titulo: aplicarNome(modelo.titulo ?? '', usuario.nome),
        status: statusPush,
      });
    }
  }
}

async function registrar(usuarioId: string, gatilho: Gatilho, canal: Canal, status: string, erro?: unknown) {
  const msg = erro instanceof Error ? erro.message : erro ? String(erro) : null;
  await prisma.disparoAutomatico.upsert({
    where: { usuarioId_gatilho_canal: { usuarioId, gatilho, canal } },
    create: { usuarioId, gatilho, canal, status, erro: msg },
    update: { status, erro: msg },
  });
}

/**
 * Chamado SÓ no momento do cadastro (best-effort, imediato). Não bloqueia a
 * resposta. Boas-vindas NÃO tem varredura retroativa de propósito: nunca deve
 * sair para a base histórica, apenas para quem acabou de criar a conta.
 */
export function dispararBoasVindas(usuario: UsuarioAlvo): void {
  void dispararGatilho(usuario, 'BOAS_VINDAS').catch(() => {});
}

// --- Retroativo x "só a partir de agora", POR GATILHO de tempo --------------
// Cada gatilho de tempo guarda se vale para a base inteira (retroativo) ou só
// para quem cruzar o prazo DEPOIS da data em que foi habilitado (`desde`).
// Default = NÃO retroativo (comportamento seguro: não despeja na base antiga).
const chaveRetro = (g: Gatilho) => `automacao_retroativo_${g}`;
const chaveDesde = (g: Gatilho) => `automacao_desde_${g}`;

export async function lerRetroativoGatilho(g: Gatilho): Promise<boolean> {
  return lerBool(chaveRetro(g), false);
}
export async function lerDesdeGatilho(g: Gatilho): Promise<string | null> {
  return lerTexto(chaveDesde(g));
}
/**
 * Define o modo do gatilho. Ao (re)entrar em "só a partir de agora" — vindo de
 * retroativo ou sem âncora — fixa `desde = agora`, para a janela passar a contar
 * a partir deste momento (é a "data de ativação" que o admin escolheu).
 */
export async function definirRetroativoGatilho(g: Gatilho, retroativo: boolean): Promise<void> {
  const antes = await lerBool(chaveRetro(g), false);
  await gravarBool(chaveRetro(g), retroativo);
  if (!retroativo && (antes || !(await lerTexto(chaveDesde(g))))) {
    await gravarTexto(chaveDesde(g), new Date().toISOString());
  }
}

/**
 * Início (piso) da janela de um gatilho de tempo. `null` = retroativo (sem piso:
 * pega toda a base histórica). Senão, conta a partir de `desde` menos o prazo.
 *
 * Sem `desde` ainda (gatilho nunca configurado): fixa `desde = AGORA` de forma
 * preguiçosa. NÃO usa mais o marco global — que, por ser do lançamento, fazia a
 * janela cobrir a base inteira (foi a causa do envio em massa). Ancorando em
 * agora, a janela nasce vazia e cresce só pra frente.
 */
async function inicioJanela(g: Gatilho, prazoDias: number): Promise<Date | null> {
  if (await lerRetroativoGatilho(g)) return null;
  let desdeTxt = await lerDesdeGatilho(g);
  if (!desdeTxt) {
    desdeTxt = new Date().toISOString();
    await gravarTexto(chaveDesde(g), desdeTxt);
  }
  return new Date(new Date(desdeTxt).getTime() - prazoDias * 86_400_000);
}

/** Monta o filtro de data: com piso (janela) ou só teto (retroativo). */
function faixa(gte: Date | null, lt: Date): { gte?: Date; lt: Date } {
  return gte ? { gte, lt } : { lt };
}

/**
 * Busca usuários que casam com `where` e que AINDA não têm disparo registrado
 * para o gatilho. Filtra os já-feitos em código (o lote candidato é limitado),
 * evitando um `notIn` gigante conforme a base cresce.
 */
async function candidatos(
  where: import('@prisma/client').Prisma.UsuarioAppWhereInput,
  gatilho: Gatilho,
  canal: Canal,
  limite: number
): Promise<UsuarioAlvo[]> {
  // Exclui quem JÁ recebeu este gatilho NESTE canal (push e WhatsApp são
  // independentes — "uma vez" vale por canal). O `where` dos gatilhos de tempo
  // já é estreito (janela por data), então o lote candidato fica pequeno.
  const cand = await prisma.usuarioApp.findMany({
    where,
    select: { id: true, nome: true, celular: true },
    orderBy: { criadoEm: 'desc' },
    take: Math.min(5000, limite * 5),
  });
  if (!cand.length) return [];
  const feitos = new Set(
    (
      await prisma.disparoAutomatico.findMany({
        where: { gatilho, canal, usuarioId: { in: cand.map((u) => u.id) } },
        select: { usuarioId: true },
      })
    ).map((d) => d.usuarioId)
  );
  return cand.filter((u) => !feitos.has(u.id)).slice(0, limite);
}

/**
 * Varre um gatilho de tempo nos dois canais:
 *  - PUSH: enviado na hora, todos de uma vez (não há risco de ban).
 *  - WHATSAPP: apenas ENFILEIRADO (o dreno da fila envia depois, respeitando
 *    janela + intervalo). A varredura roda só dentro da janela (9h–20h seg–sex).
 */
async function varrer(
  where: import('@prisma/client').Prisma.UsuarioAppWhereInput,
  gatilho: Gatilho
): Promise<void> {
  const push = await candidatos(where, gatilho, 'PUSH', LIMITE_PUSH);
  for (const u of push) await dispararGatilho(u, gatilho, ['PUSH']);

  // WhatsApp: apenas ENFILEIRA (o dreno respeita janela + intervalo). Limita
  // quantos enfileira por rodada para não despejar o backlog de uma vez.
  const whats = await candidatos(where, gatilho, 'WHATSAPP', LOTE_ENFILEIRA);
  for (const u of whats) await dispararGatilho(u, gatilho, ['WHATSAPP']);
}

let rodandoSweep = false;

/**
 * Varredura periódica dos gatilhos de tempo: 1 dia (Premium), 7 dias sem arma e
 * 30 dias sem acessar o app. Boas-vindas não entra aqui (só no cadastro). Para
 * não atingir a base histórica de uma vez, cada gatilho tem um piso de janela
 * (ver `inicioJanela`): "só a partir de agora" conta a partir da data em que foi
 * habilitado; "retroativo" pega toda a base. Espaça os envios (fila) para não
 * disparar em rajada.
 */
export async function processarAutomacoes(): Promise<void> {
  if (rodandoSweep) return;
  if (!(await lerBool(CHAVE_AUTOMACOES, true))) return; // mestre desligado
  // Só envia dentro da janela permitida (9h–20h BRT). Fora dela, a varredura
  // não faz nada e tenta de novo no próximo tick que cair no horário. (As
  // boas-vindas não passam por aqui — saem no cadastro.)
  if (!dentroDaJanelaAutomacoes()) return;
  rodandoSweep = true;
  try {
    await garantirModelosPadrao();
    const agora = Date.now();

    // Boas-vindas PENDENTES: cadastros recentes cujo push/WhatsApp ainda não foi
    // enviado (ex.: cadastro de madrugada, fora da janela). A varredura só roda
    // na janela, então o reenvio sai no horário certo. Quem já recebeu está
    // registrado (DisparoAutomatico) e é excluído por `candidatos`.
    await varrer({ ativo: true, criadoEm: { gte: new Date(agora - 3 * 86_400_000) } }, 'BOAS_VINDAS');

    // 1 dia após o cadastro — oferta de Premium grátis, só para quem NÃO é
    // premium. Piso da janela depende do modo (retroativo x a partir da data).
    const iniPremium = await inicioJanela('PREMIUM_1D', DIAS_PREMIUM_1);
    await varrer(
      {
        ativo: true,
        premium: false,
        criadoEm: faixa(iniPremium, new Date(agora - DIAS_PREMIUM_1 * 86_400_000)),
      },
      'PREMIUM_1D'
    );

    // 7 dias sem cadastrar arma, sem arma, ativo.
    const iniSemArma = await inicioJanela('SEM_ARMA_7D', DIAS_SEM_ARMA);
    await varrer(
      {
        ativo: true,
        criadoEm: faixa(iniSemArma, new Date(agora - DIAS_SEM_ARMA * 86_400_000)),
        registrosSync: { none: { tipo: 'armas', removido: false } },
      },
      'SEM_ARMA_7D'
    );

    // 30 dias sem acessar o app. (Se os modelos do gatilho estiverem desativados,
    // nada é enviado/registrado — passa a valer quando o admin habilitar.)
    const iniInativo = await inicioJanela('INATIVO_30D', DIAS_INATIVO);
    await varrer(
      {
        ativo: true,
        ultimoAcessoEm: faixa(iniInativo, new Date(agora - DIAS_INATIVO * 86_400_000)),
      },
      'INATIVO_30D'
    );
  } finally {
    rodandoSweep = false;
  }
}

/** Liga o agendador da varredura: roda uma vez no boot e depois a cada 10 min. */
export function iniciarAgendador(): void {
  // Pequeno atraso no boot para não concorrer com a subida do servidor.
  setTimeout(() => void processarAutomacoes().catch(() => {}), 20_000);
  setInterval(() => void processarAutomacoes().catch(() => {}), INTERVALO_AGENDADOR_MS);
}

// ======================= FILA DE WHATSAPP (automações) =======================
let drenandoFila = false;

/**
 * Dreno da fila de WhatsApp: envia as mensagens PENDENTES uma a uma, respeitando
 * a janela (9h–20h, seg–sex) e o intervalo anti-ban (60–80s entre envios reais).
 * Roda continuamente enquanto houver fila, janela aberta e WhatsApp conectado.
 * Uma falha de envio marca a mensagem como FALHOU (ex.: número sem WhatsApp) e
 * segue para a próxima. Fora da janela, a fila fica guardada até a reabertura.
 */
export async function drenarFilaWhats(): Promise<void> {
  if (drenandoFila) return;
  if (!(await lerBool(CHAVE_AUTOMACOES, true))) return; // interruptor-mestre
  drenandoFila = true;
  try {
    // Teto diário por gatilho: carrega os limites e o que JÁ saiu hoje; vai
    // incrementando em memória a cada envio. Um gatilho que bateu o teto do dia
    // é pulado (fica na fila para amanhã), mas os outros continuam saindo.
    const limites = await lerLimitesWhats();
    const usados = await usoWhatsHoje();

    // Só drena gatilhos cujo modelo de WhatsApp está ATIVO. Desligar um gatilho
    // passa a congelar também o que já está na fila dele (antes o dreno mandava
    // qualquer PENDENTE — foi o que deixou a fila escoar com o modelo desligado).
    const ativos = await prisma.modeloMensagem.findMany({
      where: { canal: 'WHATSAPP', ativo: true },
      select: { gatilho: true },
    });
    const gatilhosAtivos = new Set(ativos.map((m) => m.gatilho));

    while (true) {
      if (!dentroDaJanelaAutomacoes()) break; // fora da janela: espera a próxima
      if (!estaConectado()) break; // WhatsApp offline: tenta na próxima rodada

      // Gatilhos com modelo ativo E ainda abaixo do teto de hoje.
      const tiposOk = Object.keys(limites).filter(
        (t) => gatilhosAtivos.has(t) && (usados[t] ?? 0) < limites[t]
      );
      if (!tiposOk.length) break; // nada elegível: nada mais sai agora

      const item = await prisma.filaWhatsApp.findFirst({
        where: { status: 'PENDENTE', tipo: { in: tiposOk } },
        orderBy: { criadoEm: 'asc' },
      });
      if (!item) break; // fila vazia (ou só restam gatilhos no teto)

      const tipo = item.tipo as Gatilho;
      try {
        await enviarTexto(item.destino, item.texto, item.nome ?? undefined);
        await prisma.filaWhatsApp.update({
          where: { id: item.id },
          data: { status: 'ENVIADO', enviadoEm: new Date() },
        });
        if (item.usuarioId) await registrar(item.usuarioId, tipo, 'WHATSAPP', 'OK');
        await registrarLog({
          usuarioId: item.usuarioId,
          canal: 'WHATSAPP',
          tipo,
          corpo: item.texto,
          destino: item.destino,
          status: 'OK',
        });
        usados[item.tipo] = (usados[item.tipo] ?? 0) + 1; // conta no teto do dia
        // Intervalo anti-ban APÓS um envio real.
        await sleep(sorteia(AUTO_MIN_SEG, AUTO_MAX_SEG));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await prisma.filaWhatsApp.update({
          where: { id: item.id },
          data: { status: 'FALHOU', tentativas: { increment: 1 }, erro: msg },
        });
        if (item.usuarioId) await registrar(item.usuarioId, tipo, 'WHATSAPP', 'FALHOU', e);
        await registrarLog({
          usuarioId: item.usuarioId,
          canal: 'WHATSAPP',
          tipo,
          destino: item.destino,
          status: 'FALHOU',
          erro: msg,
        });
        // Falha não enviou nada → segue para o próximo sem esperar o intervalo.
      }
    }
  } finally {
    drenandoFila = false;
  }
}

/** Liga o dreno da fila de WhatsApp (verifica a fila a cada 30s). */
export function iniciarCronFilaWhats(): void {
  setTimeout(() => void drenarFilaWhats().catch(() => {}), 25_000).unref();
  setInterval(() => void drenarFilaWhats().catch(() => {}), INTERVALO_FILA_MS).unref();
}
