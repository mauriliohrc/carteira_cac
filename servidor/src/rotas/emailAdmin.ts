// ============================================================================
// Backoffice — MÁQUINA DE E-MAIL. Espelha pushAdmin: prévia, envio manual,
// histórico/funil, CRUD de agendados e de gatilhos. A segmentação reaproveita o
// núcleo do push (publicoEmail = publicoPush sem ANONIMOS).
// ============================================================================
import type { FastifyInstance } from 'fastify';
import { prisma } from '../db/cliente.js';
import {
  enviarEmailCampanhaSchema,
  publicoEmailSchema,
  criarEmailAgendadoSchema,
  atualizarEmailAgendadoSchema,
  criarEmailGatilhoSchema,
  atualizarEmailGatilhoSchema,
  OBJETIVOS_EMAIL,
  CONDICOES_GATILHO,
} from '../dominio/validacao.js';
import {
  dispararEmailParaPublico,
  destinatariosDoPublico,
  estatisticasCampanha,
  lerTetoEmail,
  lerAntidupDias,
} from '../dominio/emailCampanha.js';
import { resumoPublico, type Publico } from '../dominio/pushPublico.js';
import {
  CHAVE_EMAIL_ANTIDUP_DIAS,
  CHAVE_EMAIL_TETO_DIA,
  gravarTexto,
} from '../config/configStore.js';
import { invalido, naoEncontrado } from '../http/erros.js';
import { exigirAdmin } from '../http/guardas.js';
import { z } from 'zod';

export async function rotasEmailAdmin(app: FastifyInstance) {
  app.addHook('preHandler', exigirAdmin());

  // Frequência anti-flood: teto de e-mails por usuário/dia + janela anti-duplicado.
  app.get('/api/admin/email/frequencia', async () => ({
    tetoDia: await lerTetoEmail(),
    antidupDias: await lerAntidupDias(),
  }));
  app.patch('/api/admin/email/frequencia', async (req) => {
    const d = z
      .object({
        tetoDia: z.number().int().min(0).max(50).optional(),
        antidupDias: z.number().int().min(0).max(365).optional(),
      })
      .parse(req.body);
    if (d.tetoDia !== undefined) await gravarTexto(CHAVE_EMAIL_TETO_DIA, String(d.tetoDia));
    if (d.antidupDias !== undefined)
      await gravarTexto(CHAVE_EMAIL_ANTIDUP_DIAS, String(d.antidupDias));
    return { tetoDia: await lerTetoEmail(), antidupDias: await lerAntidupDias() };
  });

  /** Valida referências (entidade/usuário) do público, como no push. */
  async function validarPublico(publico: Publico) {
    if (publico.entidadeId) {
      const ent = await prisma.entidadeTiro.findUnique({ where: { id: publico.entidadeId } });
      if (!ent) throw naoEncontrado('Entidade não encontrada');
    }
    if (publico.base === 'USUARIO') {
      const u = await prisma.usuarioApp.findUnique({ where: { id: publico.usuarioId! } });
      if (!u) throw naoEncontrado('Usuário não encontrado');
    }
  }

  // Catálogos para a UI (objetivos de conversão e condições de gatilho).
  app.get('/api/admin/email/opcoes', async () => ({
    objetivos: OBJETIVOS_EMAIL,
    condicoes: CONDICOES_GATILHO,
  }));

  // -------------------------------------------- prévia (quantos receberiam)
  app.post('/api/admin/email/previa', async (req) => {
    const publico = publicoEmailSchema.parse(
      (req.body as { publico?: unknown })?.publico
    ) as Publico;
    await validarPublico(publico);
    const alvos = await destinatariosDoPublico(publico);
    return { resumo: resumoPublico(publico), totalDestinatarios: alvos.length };
  });

  // ------------------------------------------------------ enviar (manual)
  app.post('/api/admin/email', async (req) => {
    const d = enviarEmailCampanhaSchema.parse(req.body);
    const publico = d.publico as Publico;
    await validarPublico(publico);
    return dispararEmailParaPublico({
      conteudo: {
        assunto: d.assunto,
        titulo: d.titulo,
        corpo: d.corpo,
        imagemUrl: d.imagemUrl,
        ctaTexto: d.ctaTexto,
        ctaUrl: d.ctaUrl,
        objetivo: d.objetivo,
        prioridade: d.prioridade,
      },
      publico,
      autorId: req.usuario!.id,
      origem: 'MANUAL',
      idempotencia: d.idempotencia,
    });
  });

  // ------------------------------------------------- histórico de campanhas
  app.get('/api/admin/email', async (req) => {
    const q = req.query as { limite?: string };
    const limite = Math.min(100, Math.max(1, Number(q.limite) || 30));
    const campanhas = await prisma.emailCampanha.findMany({
      orderBy: { criadoEm: 'desc' },
      take: limite,
    });
    const parse = (s: string | null) => {
      if (!s) return null;
      try {
        return JSON.parse(s);
      } catch {
        return null;
      }
    };
    // Expõe o público já parseado, para a UI recriar a campanha ("Copiar campanha").
    return {
      campanhas: campanhas.map((c) => ({ ...c, publico: parse(c.publico) as Publico | null })),
    };
  });

  // --------------------------------------------- funil de uma campanha
  app.get('/api/admin/email/:id', async (req) => {
    const { id } = req.params as { id: string };
    const campanha = await prisma.emailCampanha.findUnique({ where: { id } });
    if (!campanha) throw naoEncontrado('Campanha não encontrada');
    const estatisticas = await estatisticasCampanha(id);
    return { campanha, estatisticas };
  });

  // =========================================================================
  // E-MAIL AGENDADO (recorrente no horário de Brasília) — espelha push-agendado.
  // =========================================================================
  function dataDeString(s: string): Date {
    return new Date(`${s}T00:00:00.000Z`);
  }
  const ymd = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

  function apresentarAgendado(a: {
    id: string;
    assunto: string;
    titulo: string;
    corpo: string;
    imagemUrl: string | null;
    ctaTexto: string | null;
    ctaUrl: string | null;
    objetivo: string | null;
    prioridade: number;
    publico: string;
    resumoPublico: string | null;
    horario: string;
    diasSemana: string;
    inicioEm: Date;
    fimEm: Date | null;
    ativo: boolean;
    ultimoDisparoEm: Date | null;
    ultimaExecucaoResumo: string | null;
    criadoEm: Date;
  }) {
    const parse = (s: string | null) => {
      if (!s) return null;
      try {
        return JSON.parse(s);
      } catch {
        return null;
      }
    };
    return {
      id: a.id,
      assunto: a.assunto,
      titulo: a.titulo,
      corpo: a.corpo,
      imagemUrl: a.imagemUrl,
      ctaTexto: a.ctaTexto,
      ctaUrl: a.ctaUrl,
      objetivo: a.objetivo,
      prioridade: a.prioridade,
      publico: (parse(a.publico) ?? { base: 'CONTAS' }) as Publico,
      resumoPublico: a.resumoPublico,
      horario: a.horario,
      diasSemana: a.diasSemana
        .split(',')
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n)),
      inicioEm: ymd(a.inicioEm),
      fimEm: ymd(a.fimEm),
      ativo: a.ativo,
      ultimoDisparoEm: a.ultimoDisparoEm,
      ultimaExecucaoResumo: a.ultimaExecucaoResumo,
      criadoEm: a.criadoEm,
    };
  }

  app.get('/api/admin/email-agendado', async () => {
    const itens = await prisma.emailAgendado.findMany({ orderBy: { criadoEm: 'desc' } });
    return { agendamentos: itens.map(apresentarAgendado) };
  });

  app.post('/api/admin/email-agendado', async (req, reply) => {
    const d = criarEmailAgendadoSchema.parse(req.body);
    const publico = d.publico as Publico;
    await validarPublico(publico);
    if (d.fimEm && d.fimEm < d.inicioEm) throw invalido('A data de fim é anterior ao início.');
    const diasSemana = [...new Set(d.diasSemana)].sort((a, b) => a - b).join(',');
    const criado = await prisma.emailAgendado.create({
      data: {
        assunto: d.assunto,
        titulo: d.titulo,
        corpo: d.corpo,
        imagemUrl: d.imagemUrl ?? null,
        ctaTexto: d.ctaTexto ?? null,
        ctaUrl: d.ctaUrl ?? null,
        objetivo: d.objetivo ?? null,
        prioridade: d.prioridade ?? 1,
        publico: JSON.stringify(d.publico),
        resumoPublico: resumoPublico(publico),
        horario: d.horario,
        diasSemana,
        inicioEm: dataDeString(d.inicioEm),
        fimEm: d.fimEm ? dataDeString(d.fimEm) : null,
        ativo: d.ativo ?? true,
        autorId: req.usuario!.id,
      },
    });
    reply.code(201);
    return { agendamento: apresentarAgendado(criado) };
  });

  app.patch('/api/admin/email-agendado/:id', async (req) => {
    const { id } = req.params as { id: string };
    const atual = await prisma.emailAgendado.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Agendamento não encontrado');
    const d = atualizarEmailAgendadoSchema.parse(req.body);

    const data: Record<string, unknown> = {};
    if (d.assunto !== undefined) data.assunto = d.assunto;
    if (d.titulo !== undefined) data.titulo = d.titulo;
    if (d.corpo !== undefined) data.corpo = d.corpo;
    if (d.imagemUrl !== undefined) data.imagemUrl = d.imagemUrl ?? null;
    if (d.ctaTexto !== undefined) data.ctaTexto = d.ctaTexto ?? null;
    if (d.ctaUrl !== undefined) data.ctaUrl = d.ctaUrl ?? null;
    if (d.objetivo !== undefined) data.objetivo = d.objetivo ?? null;
    if (d.prioridade !== undefined) data.prioridade = d.prioridade;
    if (d.publico !== undefined) {
      const publico = d.publico as Publico;
      await validarPublico(publico);
      data.publico = JSON.stringify(d.publico);
      data.resumoPublico = resumoPublico(publico);
    }
    if (d.horario !== undefined) data.horario = d.horario;
    if (d.diasSemana !== undefined)
      data.diasSemana = [...new Set(d.diasSemana)].sort((a, b) => a - b).join(',');
    if (d.inicioEm !== undefined) data.inicioEm = dataDeString(d.inicioEm);
    if (d.fimEm !== undefined) data.fimEm = d.fimEm ? dataDeString(d.fimEm) : null;
    if (d.ativo !== undefined) data.ativo = d.ativo;

    const inicioFinal = (data.inicioEm as Date) ?? atual.inicioEm;
    const fimFinal = 'fimEm' in data ? (data.fimEm as Date | null) : atual.fimEm;
    if (fimFinal && fimFinal < inicioFinal) throw invalido('A data de fim é anterior ao início.');

    const atualizado = await prisma.emailAgendado.update({ where: { id }, data });
    return { agendamento: apresentarAgendado(atualizado) };
  });

  app.delete('/api/admin/email-agendado/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const atual = await prisma.emailAgendado.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Agendamento não encontrado');
    await prisma.emailAgendado.delete({ where: { id } });
    reply.code(204);
    return null;
  });

  // =========================================================================
  // GATILHOS comportamentais de e-mail.
  // =========================================================================
  app.get('/api/admin/email-gatilho', async () => {
    const itens = await prisma.emailGatilho.findMany({ orderBy: { criadoEm: 'desc' } });
    // Quantos já receberam cada gatilho (para o painel).
    const contagens = await prisma.emailGatilhoEnvio.groupBy({
      by: ['gatilhoId'],
      _count: { _all: true },
    });
    const mapa = new Map(contagens.map((c) => [c.gatilhoId, c._count._all]));
    return { gatilhos: itens.map((g) => ({ ...g, totalEnviados: mapa.get(g.id) ?? 0 })) };
  });

  app.post('/api/admin/email-gatilho', async (req, reply) => {
    const d = criarEmailGatilhoSchema.parse(req.body);
    const criado = await prisma.emailGatilho.create({
      data: {
        nome: d.nome,
        condicao: d.condicao,
        aposDias: d.aposDias,
        assunto: d.assunto,
        titulo: d.titulo,
        corpo: d.corpo,
        imagemUrl: d.imagemUrl ?? null,
        ctaTexto: d.ctaTexto ?? null,
        ctaUrl: d.ctaUrl ?? null,
        objetivo: d.objetivo ?? null,
        prioridade: d.prioridade ?? 1,
        ativo: d.ativo ?? true,
        autorId: req.usuario!.id,
      },
    });
    reply.code(201);
    return { gatilho: criado };
  });

  app.patch('/api/admin/email-gatilho/:id', async (req) => {
    const { id } = req.params as { id: string };
    const atual = await prisma.emailGatilho.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Gatilho não encontrado');
    const d = atualizarEmailGatilhoSchema.parse(req.body);
    const data: Record<string, unknown> = {};
    if (d.nome !== undefined) data.nome = d.nome;
    if (d.condicao !== undefined) data.condicao = d.condicao;
    if (d.aposDias !== undefined) data.aposDias = d.aposDias;
    if (d.assunto !== undefined) data.assunto = d.assunto;
    if (d.titulo !== undefined) data.titulo = d.titulo;
    if (d.corpo !== undefined) data.corpo = d.corpo;
    if (d.imagemUrl !== undefined) data.imagemUrl = d.imagemUrl ?? null;
    if (d.ctaTexto !== undefined) data.ctaTexto = d.ctaTexto ?? null;
    if (d.ctaUrl !== undefined) data.ctaUrl = d.ctaUrl ?? null;
    if (d.objetivo !== undefined) data.objetivo = d.objetivo ?? null;
    if (d.prioridade !== undefined) data.prioridade = d.prioridade;
    if (d.ativo !== undefined) data.ativo = d.ativo;
    const atualizado = await prisma.emailGatilho.update({ where: { id }, data });
    return { gatilho: atualizado };
  });

  app.delete('/api/admin/email-gatilho/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const atual = await prisma.emailGatilho.findUnique({ where: { id } });
    if (!atual) throw naoEncontrado('Gatilho não encontrado');
    await prisma.emailGatilho.delete({ where: { id } });
    reply.code(204);
    return null;
  });
}
