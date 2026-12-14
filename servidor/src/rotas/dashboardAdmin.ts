import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db/cliente.js';
import { exigirAdmin } from '../http/guardas.js';
import { buscarArmas } from '../integracoes/shootinghouse.js';
import { INCLUDE_USUARIO_LISTA, mapUsuarioLista } from '../dominio/usuarioLista.js';
import { listarStatus } from '../dominio/despachanteCatalogo.js';
import { contarLeadsPorOrigem } from './leadsAdmin.js';
import { lerTexto, CHAVE_APP_VERSAO_IOS, CHAVE_APP_VERSAO_ANDROID } from '../config/configStore.js';

const DIAS_ATIVO = 30;
const MIN_ONLINE = 5;

/** DDD → UF. Base para o "mapa de calor" por estado (identificação via celular). */
const DDD_UF: Record<string, string> = {
  '11': 'SP', '12': 'SP', '13': 'SP', '14': 'SP', '15': 'SP', '16': 'SP', '17': 'SP', '18': 'SP', '19': 'SP',
  '21': 'RJ', '22': 'RJ', '24': 'RJ',
  '27': 'ES', '28': 'ES',
  '31': 'MG', '32': 'MG', '33': 'MG', '34': 'MG', '35': 'MG', '37': 'MG', '38': 'MG',
  '41': 'PR', '42': 'PR', '43': 'PR', '44': 'PR', '45': 'PR', '46': 'PR',
  '47': 'SC', '48': 'SC', '49': 'SC',
  '51': 'RS', '53': 'RS', '54': 'RS', '55': 'RS',
  '61': 'DF',
  '62': 'GO', '64': 'GO',
  '63': 'TO',
  '65': 'MT', '66': 'MT',
  '67': 'MS',
  '68': 'AC',
  '69': 'RO',
  '71': 'BA', '73': 'BA', '74': 'BA', '75': 'BA', '77': 'BA',
  '79': 'SE',
  '81': 'PE', '87': 'PE',
  '82': 'AL',
  '83': 'PB',
  '84': 'RN',
  '85': 'CE', '88': 'CE',
  '86': 'PI', '89': 'PI',
  '91': 'PA', '93': 'PA', '94': 'PA',
  '92': 'AM', '97': 'AM',
  '95': 'RR',
  '96': 'AP',
  '98': 'MA', '99': 'MA',
};

/** Extrai o DDD (2 dígitos) de um celular só-dígitos; null se não der. */
function extrairDDD(celular: string): string | null {
  let n = celular.replace(/\D/g, '');
  if (n.length > 11 && n.startsWith('55')) n = n.slice(2); // tira o DDI
  if (n.length < 10) return null;
  return n.slice(0, 2);
}

// Limites de dia/semana no fuso de Brasília (UTC-3), reusados nos buckets de
// "online" (hoje/ontem/essa semana) — tanto na contagem quanto no drilldown.
const BRT_MS = 3 * 3_600_000;
function diaBRT(offset: number): Date {
  const b = new Date(Date.now() - BRT_MS);
  b.setUTCHours(0, 0, 0, 0);
  b.setUTCDate(b.getUTCDate() + offset);
  return new Date(b.getTime() + BRT_MS);
}
function inicioSemanaBRT(): Date {
  const b = new Date(Date.now() - BRT_MS);
  const dow = b.getUTCDay();
  b.setUTCHours(0, 0, 0, 0);
  b.setUTCDate(b.getUTCDate() - dow); // volta ao domingo
  return new Date(b.getTime() + BRT_MS);
}

/** Filtros das métricas que viram listas de usuários (card → lista → CSV). */
const FILTROS: Record<string, () => Prisma.UsuarioAppWhereInput> = {
  todos: () => ({}),
  online: () => ({ ultimoAcessoEm: { gte: new Date(Date.now() - MIN_ONLINE * 60_000) } }),
  onlineHoje: () => ({ ultimoAcessoEm: { gte: diaBRT(0) } }),
  onlineOntem: () => ({ ultimoAcessoEm: { gte: diaBRT(-1), lt: diaBRT(0) } }),
  onlineSemana: () => ({ ultimoAcessoEm: { gte: inicioSemanaBRT() } }),
  ativos: () => ({ ultimoAcessoEm: { gte: new Date(Date.now() - DIAS_ATIVO * 86_400_000) } }),
  contasAtivas: () => ({ ativo: true }),
  semAtivar: () => ({ emailVerificado: false }),
  semVinculo: () => ({ vinculos: { none: {} } }),
  comVinculo: () => ({ vinculos: { some: {} } }),
  comDocumento: () => ({ registrosSync: { some: { tipo: 'documentos', removido: false } } }),
  semDocumento: () => ({ registrosSync: { none: { tipo: 'documentos', removido: false } } }),
  planoAnual: () => ({ premium: true, premiumTipo: { in: ['ANUAL', 'ANUAL_PARCEIRO'] } }),
  planoMensal: () => ({ premium: true, premiumTipo: 'MENSAL' }),
  premiumGratis: () => ({ premium: true, premiumTipo: 'CUPOM' }),
  premiumTrial: () => ({ premium: true, premiumTipo: 'TRIAL' }),
  premiumIndicacao: () => ({ premium: true, premiumTipo: 'INDICACAO' }),
};

/** Compara versões de marketing ("1.8.1" vs "1.8.0") por segmentos numéricos. */
function compararVersao(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * IDs de usuários para as métricas de VERSÃO do app (dado por dispositivo, não
 * por conta): `desatualizados` (abaixo da mais nova), `semVersao` (nenhum
 * aparelho reporta) e `versao:<x>` (exatamente nessa versão). Retorna null
 * quando `metrica` não é de versão — aí o chamador usa FILTROS.
 */
async function idsPorVersao(metrica: string): Promise<string[] | null> {
  // Métricas POR PLATAFORMA vs. a versão de referência (config app-versao):
  // plat:ios:ultima | plat:ios:desatualizado | plat:android:ultima | plat:android:desatualizado
  if (metrica.startsWith('plat:')) {
    const [, platKey, modo] = metrica.split(':');
    const plataforma = platKey === 'ios' ? 'IOS' : 'ANDROID';
    const ref = await lerTexto(plataforma === 'IOS' ? CHAVE_APP_VERSAO_IOS : CHAVE_APP_VERSAO_ANDROID);
    if (!ref) return []; // sem versão de referência cadastrada → lista vazia
    const dispP = await prisma.dispositivoPush.findMany({
      where: { ativo: true, usuarioId: { not: null }, plataforma },
      select: { usuarioId: true, appVersao: true },
    });
    const maior = new Map<string, string | null>();
    for (const d of dispP) {
      const atual = maior.get(d.usuarioId!);
      if (atual === undefined) maior.set(d.usuarioId!, d.appVersao);
      else if (d.appVersao && (!atual || compararVersao(d.appVersao, atual) > 0))
        maior.set(d.usuarioId!, d.appVersao);
    }
    const ids: string[] = [];
    for (const [uid, v] of maior) {
      const naUltima = !!v && compararVersao(v, ref) >= 0;
      if (modo === 'ultima' ? naUltima : !naUltima) ids.push(uid);
    }
    return ids;
  }

  const ehVersao =
    metrica === 'desatualizados' || metrica === 'semVersao' || metrica.startsWith('versao:');
  if (!ehVersao) return null;

  const disp = await prisma.dispositivoPush.findMany({
    where: { ativo: true, usuarioId: { not: null } },
    select: { usuarioId: true, appVersao: true },
  });

  // Versão mais nova entre os aparelhos ativos de cada usuário.
  const porUsuario = new Map<string, string | null>();
  for (const d of disp) {
    const atual = porUsuario.get(d.usuarioId!);
    if (atual === undefined) porUsuario.set(d.usuarioId!, d.appVersao);
    else if (d.appVersao && (!atual || compararVersao(d.appVersao, atual) > 0))
      porUsuario.set(d.usuarioId!, d.appVersao);
  }
  const latest =
    [...porUsuario.values()].filter((v): v is string => !!v).sort(compararVersao).at(-1) ?? null;

  const alvo = metrica.startsWith('versao:') ? metrica.slice('versao:'.length) : null;
  const ids: string[] = [];
  for (const [uid, v] of porUsuario) {
    if (metrica === 'semVersao') {
      if (!v) ids.push(uid);
    } else if (metrica === 'desatualizados') {
      // "Sem versão" (app antigo que não reporta) também conta como desatualizado.
      if (!v || (latest && compararVersao(v, latest) < 0)) ids.push(uid);
    } else if (alvo) {
      if (v === alvo) ids.push(uid);
    }
  }
  return ids;
}

/** Dashboard do admin do app: números, listas por métrica e crescimento. */
export async function rotasDashboardAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  app.get('/api/admin/dashboard', async (req) => {
    const corteAtivo = new Date(Date.now() - DIAS_ATIVO * 86_400_000);
    const corteOnline = new Date(Date.now() - MIN_ONLINE * 60_000);

    // Filtro de período (cohort por data de cadastro `criadoEm`). Sem parâmetro
    // = todo o período (comportamento padrão). `dias=N` ou `de`/`ate`
    // (YYYY-MM-DD, interpretados no fuso de Brasília).
    const q = (req.query ?? {}) as { dias?: string; de?: string; ate?: string };
    let periodo: { gte?: Date; lte?: Date } | undefined;
    if (q.de || q.ate) {
      periodo = {};
      if (q.de) periodo.gte = new Date(`${q.de}T00:00:00-03:00`);
      if (q.ate) periodo.lte = new Date(`${q.ate}T23:59:59-03:00`);
    } else if (q.dias && Number(q.dias) > 0) {
      periodo = { gte: new Date(Date.now() - Number(q.dias) * 86_400_000) };
    }
    const pc = periodo ? { criadoEm: periodo } : {};

    // Buckets de "online" por último acesso, no fuso de Brasília (UTC-3).
    // Não são afetados pelo filtro de período (são atividade em tempo real).
    const inicioHoje = diaBRT(0);
    const inicioOntem = diaBRT(-1);
    const inicioSemana = inicioSemanaBRT();

    const [
      total,
      contasAtivas,
      ativos,
      online,
      onlineHoje,
      onlineOntem,
      onlineSemana,
      semAtivar,
      semVinculo,
      comVinculo,
      comDocumento,
      semDocumento,
      planoAnual,
      planoMensal,
      premiumGratis,
      premiumTrial,
      premiumIndicacao,
      anonimos,
      armasSistema,
      processosTotal,
      processosAguardando,
      processosPagos,
      totalFiliados,
      filiadosPendenteDoc,
      filiacoesVencidas,
      filiacoesAguardandoPagamento,
    ] = await Promise.all([
      prisma.usuarioApp.count({ where: { ...pc } }),
      prisma.usuarioApp.count({ where: { ativo: true, ...pc } }),
      prisma.usuarioApp.count({ where: { ultimoAcessoEm: { gte: corteAtivo }, ...pc } }),
      prisma.usuarioApp.count({ where: { ultimoAcessoEm: { gte: corteOnline } } }),
      prisma.usuarioApp.count({ where: { ultimoAcessoEm: { gte: inicioHoje } } }),
      prisma.usuarioApp.count({ where: { ultimoAcessoEm: { gte: inicioOntem, lt: inicioHoje } } }),
      prisma.usuarioApp.count({ where: { ultimoAcessoEm: { gte: inicioSemana } } }),
      prisma.usuarioApp.count({ where: { emailVerificado: false, ...pc } }),
      prisma.usuarioApp.count({ where: { vinculos: { none: {} }, ...pc } }),
      prisma.usuarioApp.count({ where: { vinculos: { some: {} }, ...pc } }),
      prisma.usuarioApp.count({ where: { registrosSync: { some: { tipo: 'documentos', removido: false } }, ...pc } }),
      prisma.usuarioApp.count({ where: { registrosSync: { none: { tipo: 'documentos', removido: false } }, ...pc } }),
      prisma.usuarioApp.count({ where: { premium: true, premiumTipo: { in: ['ANUAL', 'ANUAL_PARCEIRO'] }, ...pc } }),
      prisma.usuarioApp.count({ where: { premium: true, premiumTipo: 'MENSAL', ...pc } }),
      prisma.usuarioApp.count({ where: { premium: true, premiumTipo: 'CUPOM', ...pc } }),
      prisma.usuarioApp.count({ where: { premium: true, premiumTipo: 'TRIAL', ...pc } }),
      prisma.usuarioApp.count({ where: { premium: true, premiumTipo: 'INDICACAO', ...pc } }),
      prisma.dispositivoPush.count({ where: { usuarioId: null, ...pc } }),
      prisma.registroSync.count({ where: { tipo: 'armas', removido: false } }),
      prisma.processoDespachante.count({ where: { ...pc } }),
      prisma.processoDespachante.count({ where: { status: 'aguardando_pagamento', ...pc } }),
      prisma.processoDespachante.count({ where: { status: 'pago', ...pc } }),
      prisma.filiacaoLiga.count({ where: { status: 'ativa', ...pc } }),
      prisma.filiacaoLiga.count({ where: { status: 'ativa', documentacaoCompleta: false, ...pc } }),
      prisma.filiacaoLiga.count({ where: { status: 'vencida', ...pc } }),
      prisma.filiacaoLiga.count({ where: { status: 'pendente_pagamento', ...pc } }),
    ]);

    // Processos aguardando documentação (status dinâmicos com papel AGUARDANDO_DOC).
    const codigosAgDoc = (await listarStatus()).filter((s) => s.papel === 'AGUARDANDO_DOC').map((s) => s.codigo);
    const processosAguardandoDoc = codigosAgDoc.length
      ? await prisma.processoDespachante.count({ where: { status: { in: codigosAgDoc } } })
      : 0;

    // Churn de assinatura: cancelaram a renovação (ainda com acesso) e perdidos
    // nos últimos 30 dias (expirados/reembolsados/revogados).
    const corteChurn = new Date(Date.now() - DIAS_ATIVO * 86_400_000);
    const [churnCancelouRenovacao, churnPerdidos30] = await Promise.all([
      prisma.assinaturaApp.count({ where: { status: 'CANCELADA_RENOVACAO' } }),
      prisma.assinaturaApp.count({
        where: {
          status: { in: ['EXPIRADA', 'REEMBOLSADA', 'REVOGADA'] },
          expirouEm: { gte: corteChurn },
        },
      }),
    ]);

    // Leads (oportunidades não convertidas) por origem — janela de 60 dias,
    // igual ao padrão do quadro de /leads.
    const leads = await contarLeadsPorOrigem(periodo?.gte ?? new Date(Date.now() - 60 * 86_400_000));

    // Distribuição de plataformas (aparelhos ativos).
    const porPlataforma = await prisma.dispositivoPush.groupBy({
      by: ['plataforma'],
      where: { ativo: true },
      _count: true,
    });
    const plataformas = {
      ios: porPlataforma.find((p) => p.plataforma === 'IOS')?._count ?? 0,
      android: porPlataforma.find((p) => p.plataforma === 'ANDROID')?._count ?? 0,
    };

    return {
      cards: {
        // Total geral = contas (ativas ou não) + instalações anônimas (sem conta).
        totalGeral: total + anonimos,
        comConta: total,
        contasAtivas,
        semConta: anonimos,
        semAtivar,
        comDocumento,
        semDocumento,
        comVinculo,
        planoAnual,
        planoMensal,
        premiumGratis,
        premiumTrial,
        premiumIndicacao,
        // Processos de despachante (serviços).
        processosTotal,
        processosAguardando,
        processosPagos,
        processosAguardandoDoc,
        // Liga (filiações).
        totalFiliados,
        filiadosPendenteDoc,
        filiacoesVencidas,
        filiacoesAguardandoPagamento,
        // Churn de assinatura.
        churnCancelouRenovacao,
        churnPerdidos30,
        // Leads por origem (oportunidades não convertidas nos últimos 60 dias).
        leadsProcesso: leads.PROCESSO,
        leadsLiga: leads.LIGA,
        leadsPremium: leads.PREMIUM,
        // Mantidos para compatibilidade com telas/drilldowns existentes.
        total,
        ativos,
        semVinculo,
        semCadastro: anonimos,
      },
      online,
      onlineHoje,
      onlineOntem,
      onlineSemana,
      minOnline: MIN_ONLINE,
      armasSistema,
      plataformas,
      diasAtivo: DIAS_ATIVO,
    };
  });

  // Mapa de calor por estado: conta usuários por UF a partir do DDD do celular.
  app.get('/api/admin/dashboard/regioes', async (req) => {
    // Mesmo filtro de período (cohort por `criadoEm`) do dashboard principal.
    const q = (req.query ?? {}) as { dias?: string; de?: string; ate?: string };
    let periodo: { gte?: Date; lte?: Date } | undefined;
    if (q.de || q.ate) {
      periodo = {};
      if (q.de) periodo.gte = new Date(`${q.de}T00:00:00-03:00`);
      if (q.ate) periodo.lte = new Date(`${q.ate}T23:59:59-03:00`);
    } else if (q.dias && Number(q.dias) > 0) {
      periodo = { gte: new Date(Date.now() - Number(q.dias) * 86_400_000) };
    }
    const pc = periodo ? { criadoEm: periodo } : {};
    const comConta = await prisma.usuarioApp.count({ where: { ...pc } });
    const usuarios = await prisma.usuarioApp.findMany({
      where: { celular: { not: null }, ...pc },
      select: { celular: true },
    });
    const ufs: Record<string, number> = {};
    let semDDD = 0; // tem celular, mas DDD inválido/desconhecido
    for (const u of usuarios) {
      const ddd = u.celular ? extrairDDD(u.celular) : null;
      const uf = ddd ? DDD_UF[ddd] : undefined;
      if (uf) ufs[uf] = (ufs[uf] ?? 0) + 1;
      else semDDD += 1;
    }
    return {
      ufs,
      semDDD,
      semTelefone: comConta - usuarios.length, // sem celular cadastrado
      comTelefone: usuarios.length,
      total: comConta,
    };
  });

  // Distribuição de acesso por hora do dia (BRT). Base: último acesso de cada
  // usuário (é o que guardamos) — dá o padrão aproximado de horário de uso.
  app.get('/api/admin/dashboard/acessos-hora', async () => {
    const usuarios = await prisma.usuarioApp.findMany({
      where: { ultimoAcessoEm: { not: null } },
      select: { ultimoAcessoEm: true },
    });
    const horas = Array.from({ length: 24 }, (_, h) => ({ hora: h, total: 0 }));
    for (const u of usuarios) {
      const h = (u.ultimoAcessoEm!.getUTCHours() - 3 + 24) % 24; // UTC -> BRT
      horas[h]!.total += 1;
    }
    return { horas, base: 'ULTIMO_ACESSO', fuso: 'BRT' };
  });

  // Médias por dia da semana + média de ativos/dia. Como só guardamos o ÚLTIMO
  // acesso de cada usuário (não há log de acessos), "acessos" e "ativos/dia" são
  // aproximações a partir de `ultimoAcessoEm` — o mesmo critério do gráfico de
  // acessos por hora. "Novos" usa `criadoEm` (dado exato).
  app.get('/api/admin/dashboard/semana', async () => {
    const usuarios = await prisma.usuarioApp.findMany({
      select: { criadoEm: true, ultimoAcessoEm: true },
    });

    // Componentes em horário de Brasília (UTC-3).
    const emBRT = (d: Date) => new Date(d.getTime() - 3 * 3_600_000);
    const diaSemana = (d: Date) => emBRT(d).getUTCDay(); // 0=Dom … 6=Sáb
    const isoDia = (d: Date) => emBRT(d).toISOString().slice(0, 10);
    const hojeISO = isoDia(new Date());

    // Quantas vezes cada dia da semana ocorreu entre `inicioISO` e hoje (BRT).
    // Serve de denominador da média (ex.: nº de segundas no período observado).
    function ocorrenciasPorDia(inicioISO: string | null): number[] {
      const cont = [0, 0, 0, 0, 0, 0, 0];
      if (!inicioISO) return cont;
      const [ay, am, ad] = inicioISO.split('-').map(Number);
      const [hy, hm, hd] = hojeISO.split('-').map(Number);
      const cur = new Date(Date.UTC(ay, am - 1, ad));
      const fim = new Date(Date.UTC(hy, hm - 1, hd));
      while (cur <= fim) {
        cont[cur.getUTCDay()]! += 1;
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      return cont;
    }

    const totNovos = [0, 0, 0, 0, 0, 0, 0];
    const totAcessos = [0, 0, 0, 0, 0, 0, 0];
    let minCriado: string | null = null;
    let minAcesso: string | null = null;
    const corteAtivo = new Date(Date.now() - DIAS_ATIVO * 86_400_000);
    let ativos = 0;

    for (const u of usuarios) {
      const dc = isoDia(u.criadoEm);
      totNovos[diaSemana(u.criadoEm)]! += 1;
      if (!minCriado || dc < minCriado) minCriado = dc;
      if (u.ultimoAcessoEm) {
        totAcessos[diaSemana(u.ultimoAcessoEm)]! += 1;
        const da = isoDia(u.ultimoAcessoEm);
        if (!minAcesso || da < minAcesso) minAcesso = da;
        if (u.ultimoAcessoEm >= corteAtivo) ativos += 1;
      }
    }

    const ocNovos = ocorrenciasPorDia(minCriado);
    const ocAcessos = ocorrenciasPorDia(minAcesso);
    const media = (total: number, oc: number) => (oc > 0 ? Number((total / oc).toFixed(1)) : 0);

    const novos = totNovos.map((total, dia) => ({ dia, total, media: media(total, ocNovos[dia]!) }));
    const acessos = totAcessos.map((total, dia) => ({ dia, total, media: media(total, ocAcessos[dia]!) }));

    return {
      novos,
      acessos,
      // Usuários ativos (último acesso nos últimos DIAS_ATIVO dias) ÷ dias.
      mediaAtivosPorDia: Number((ativos / DIAS_ATIVO).toFixed(1)),
      ativos,
      diasAtivo: DIAS_ATIVO,
      base: 'ULTIMO_ACESSO',
    };
  });

  // Crescimento de usuários por período. `dias` = 7|30|60|90 (bucket diário);
  // acima de 120 dias agrupa por mês. Devolve novos e total acumulado por ponto.
  app.get('/api/admin/dashboard/crescimento', async (req) => {
    const q = req.query as { dias?: string };
    const dias = Math.min(732, Math.max(1, Number(q.dias) || 30));
    const usuarios = await prisma.usuarioApp.findMany({ select: { criadoEm: true } });
    const agora = new Date();

    if (dias > 120) {
      // Agrupa por mês.
      const nMeses = Math.round(dias / 30);
      const pontos: { rotulo: string; novos: number; acumulado: number }[] = [];
      const indice = new Map<string, number>();
      for (let i = nMeses - 1; i >= 0; i--) {
        const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
        const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        indice.set(chave, pontos.length);
        pontos.push({ rotulo: chave, novos: 0, acumulado: 0 });
      }
      const limite = new Date(agora.getFullYear(), agora.getMonth() - (nMeses - 1), 1);
      let base = 0;
      for (const u of usuarios) {
        const d = u.criadoEm;
        const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const idx = indice.get(chave);
        if (idx != null) pontos[idx]!.novos += 1;
        else if (d < limite) base += 1;
      }
      let soma = base;
      return { dias, escala: 'mes', pontos: pontos.map((p) => ({ ...p, acumulado: (soma += p.novos) })) };
    }

    // Bucket diário.
    const inicio = new Date(agora);
    inicio.setHours(0, 0, 0, 0);
    inicio.setDate(inicio.getDate() - (dias - 1));
    const pontos: { rotulo: string; novos: number; acumulado: number }[] = [];
    const indice = new Map<string, number>();
    for (let i = 0; i < dias; i++) {
      const d = new Date(inicio);
      d.setDate(inicio.getDate() + i);
      const chave = d.toISOString().slice(0, 10);
      indice.set(chave, pontos.length);
      pontos.push({ rotulo: chave, novos: 0, acumulado: 0 });
    }
    let base = 0;
    for (const u of usuarios) {
      const chave = new Date(u.criadoEm).toISOString().slice(0, 10);
      const idx = indice.get(chave);
      if (idx != null) pontos[idx]!.novos += 1;
      else if (u.criadoEm < inicio) base += 1;
    }
    let soma = base;
    return { dias, escala: 'dia', pontos: pontos.map((p) => ({ ...p, acumulado: (soma += p.novos) })) };
  });

  // Total de armas na Shooting House (somatório externo; carregado à parte).
  // Varre os usuários vinculados a entidades com SH e soma as armas distintas
  // (por nº de série) de cada um.
  app.get('/api/admin/dashboard/armas-sh', async () => {
    const entidades = await prisma.entidadeTiro.findMany({
      where: { shIntegracaoAtiva: true, shLogin: { not: null }, shSenha: { not: null } },
      select: { shBaseUrl: true, shLogin: true, shSenha: true },
    });
    if (!entidades.length) return { total: 0, usuarios: 0, status: 'SEM_PARCEIROS' };

    const usuarios = await prisma.usuarioApp.findMany({
      where: { vinculos: { some: {} } },
      select: { cpf: true },
    });

    let total = 0;
    for (const u of usuarios) {
      const series = new Set<string>();
      for (const e of entidades) {
        const r = await buscarArmas({ baseUrl: e.shBaseUrl, login: e.shLogin!, senha: e.shSenha! }, u.cpf);
        for (const a of r.armas) series.add(a.numeroSerie);
      }
      total += series.size;
    }
    return { total, usuarios: usuarios.length, status: 'OK' };
  });

  // Lista de usuários de uma métrica (para abrir o card e exportar CSV no cliente).
  app.get('/api/admin/dashboard/usuarios', async (req) => {
    const { metrica } = req.query as { metrica?: string };
    const m = metrica ?? 'todos';
    // Métricas de versão (device-level) vêm por lista de IDs; as demais, por FILTROS.
    const idsVersao = await idsPorVersao(m);
    const where: Prisma.UsuarioAppWhereInput | null = idsVersao
      ? { id: { in: idsVersao } }
      : (FILTROS[m]?.() ?? null);
    if (!where) return { metrica, usuarios: [] };
    const usuarios = await prisma.usuarioApp.findMany({
      where,
      orderBy: { criadoEm: 'desc' },
      take: 5000,
      include: INCLUDE_USUARIO_LISTA,
    });
    return { metrica, total: usuarios.length, usuarios: usuarios.map(mapUsuarioLista) };
  });
}
