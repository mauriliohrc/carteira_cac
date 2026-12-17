import { z } from 'zod';
import {
  ABRANGENCIAS_PROVA,
  ABRANGENCIAS_COM_ENTIDADE,
  CATEGORIAS_ARMAMENTO,
  FORMAS_ZONA_ALVO,
  ORDENAMENTOS,
  REGRAS_LINHA_ALVO,
  TIPOS_ZONA_ALVO,
  PAPEIS_ADMIN,
  PAPEIS_ENTIDADE,
  PLATAFORMAS_PUSH,
  STATUS_MODERACAO_PROVA,
  STATUS_NOTICIA,
  TIPOS_ENTIDADE,
  TIPOS_MIDIA,
} from './tipos.js';
import { limparCPF, validarCPF } from './cpf.js';
import { SUBDOMINIOS_RESERVADOS } from './subdominio.js';
import { sanitizarHtmlNoticia } from './sanitizarHtml.js';

/** Anti-SSRF: aceita só https e hostname do domínio shootinghouse.com.br. */
function ehUrlShootingHouse(u: string): boolean {
  try {
    const url = new URL(u);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'shootinghouse.com.br' || url.hostname.endsWith('.shootinghouse.com.br'))
    );
  } catch {
    return false;
  }
}
import { ESTADOS_USO } from './marketplace.js';

const ufBR = z
  .string()
  .trim()
  .length(2, 'UF deve ter 2 letras')
  .transform((s) => s.toUpperCase());

// --------------------------------------------------------------- autenticação
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(1, 'Informe a senha'),
});

// ------------------------------------------------------------------- entidades
export const criarEntidadeSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto'),
  // Subdomínio público definido pelo admin (ex.: "3gun" -> 3gun.carteiracac.com).
  // Opcional no cadastro: se vier vazio, o servidor gera a partir do nome.
  subdominio: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Subdomínio muito curto')
    .max(40, 'Subdomínio muito longo')
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, 'Use só letras minúsculas, números e hífen')
    .refine((s) => !SUBDOMINIOS_RESERVADOS.has(s), 'Subdomínio reservado pelo sistema')
    .optional()
    .nullable(),
  tipo: z.enum(TIPOS_ENTIDADE as [string, ...string[]]),
  cr: z.string().trim().optional().nullable(),
  cnpj: z.string().trim().optional().nullable(),
  email: z.string().trim().toLowerCase().email('E-mail inválido').optional().nullable(),
  telefone: z.string().trim().optional().nullable(),
  cidade: z.string().trim().optional().nullable(),
  uf: ufBR.optional().nullable(),
  ativo: z.boolean().optional(),
  // Integração Shooting House
  shIntegracaoAtiva: z.boolean().optional(),
  // Anti-SSRF: só https e do domínio shootinghouse.com.br (as credenciais Basic
  // são enviadas a essa URL; sem allowlist, apontaria para IP interno/atacante).
  shBaseUrl: z
    .string()
    .trim()
    .url('URL inválida')
    .refine(ehUrlShootingHouse, 'A URL deve ser https e do domínio shootinghouse.com.br')
    .optional()
    .nullable(),
  shLogin: z.string().trim().optional().nullable(),
  shSenha: z.string().optional().nullable(),
});

export const atualizarEntidadeSchema = criarEntidadeSchema.partial();

// ------------------------------------------------------- usuários da entidade
export const criarUsuarioEntidadeSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
  papel: z.enum(PAPEIS_ENTIDADE as [string, ...string[]]).optional(),
  ativo: z.boolean().optional(),
});

export const atualizarUsuarioEntidadeSchema = z.object({
  nome: z.string().trim().min(2).optional(),
  email: z.string().trim().toLowerCase().email('E-mail inválido').optional(),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres').optional(),
  papel: z.enum(PAPEIS_ENTIDADE as [string, ...string[]]).optional(),
  ativo: z.boolean().optional(),
});

// ----------------------------------- administradores do backoffice (donos)
export const criarAdminSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
  papel: z.enum(PAPEIS_ADMIN as [string, ...string[]]).optional(),
});

export const atualizarAdminSchema = z.object({
  nome: z.string().trim().min(2).optional(),
  email: z.string().trim().toLowerCase().email('E-mail inválido').optional(),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres').optional(),
  papel: z.enum(PAPEIS_ADMIN as [string, ...string[]]).optional(),
  ativo: z.boolean().optional(),
});

/** O próprio admin troca a sua senha (confere a atual). */
export const trocarMinhaSenhaSchema = z.object({
  senhaAtual: z.string().min(1, 'Informe a senha atual'),
  novaSenha: z.string().min(6, 'A nova senha deve ter ao menos 6 caracteres'),
});

// ----------------------------------------------- usuário final do app (CAC)
/** Celular BR opcional: só dígitos, 10–11 (com DDD); vazio vira null. */
const celularOpcional = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    const d = (v ?? '').replace(/\D/g, '');
    return d ? d : null;
  })
  .refine((v) => v === null || (v.length >= 10 && v.length <= 11), 'Celular deve ter DDD + número');

/** Celular BR obrigatório: só dígitos, 10–11 com DDD. Usado no cadastro. */
const celularObrigatorio = z
  .string({ required_error: 'Informe seu celular' })
  .transform((v) => (v ?? '').replace(/\D/g, ''))
  .refine((v) => v.length >= 10 && v.length <= 11, 'Celular deve ter DDD + número');

export const cadastroAppSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome'),
  cpf: z
    .string()
    .transform(limparCPF)
    .refine(validarCPF, 'CPF inválido'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(6, 'A senha deve ter ao menos 6 caracteres'),
  /** Obrigatório — número para contato, suporte e cobranças (Despachante/Liga). */
  celular: celularObrigatorio,
  /** Código de indicação de quem convidou (opcional). */
  codigoIndicacao: z.string().trim().max(20).optional().nullable(),
});

/** Atualização de perfil pelo app (hoje só o celular). */
export const atualizarPerfilAppSchema = z.object({
  celular: celularOpcional,
});

export const registrarDispositivoSchema = z.object({
  token: z.string().trim().min(1, 'Token ausente'),
  plataforma: z.enum(PLATAFORMAS_PUSH as [string, ...string[]]),
  /** Versão de marketing do app (ex.: "1.8.1"). Opcional: apps antigos não mandam. */
  appVersao: z.string().trim().max(20).optional(),
  /** Premium do aparelho (cobre compras anônimas). Opcional: apps antigos não mandam. */
  premium: z.boolean().optional(),
  premiumTipo: z.enum(['CUPOM', 'MENSAL', 'ANUAL', 'ANUAL_PARCEIRO', 'FILIACAO', 'TRIAL']).optional(),
});

// ---------------------------------------------------- push (backoffice)
export const alvoPushSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('TODOS') }),
  z.object({ tipo: z.literal('ENTIDADE'), entidadeId: z.string().min(1) }),
  z.object({ tipo: z.literal('USUARIO'), usuarioId: z.string().min(1) }),
  z.object({ tipo: z.literal('INATIVOS'), diasSemAcesso: z.number().int().min(1).max(3650) }),
  // Segmentos de engajamento:
  z.object({ tipo: z.literal('SEM_CADASTRO') }), // instalações anônimas (sem conta)
  z.object({ tipo: z.literal('SEM_EMAIL') }), // com conta, e-mail não verificado
  z.object({ tipo: z.literal('SEM_ARMA') }), // com conta, nenhuma arma cadastrada
]);

/**
 * Público do push como FILTROS COMBINÁVEIS (AND), não mais um alvo único.
 *
 * `base` define o conjunto de partida; os demais campos o restringem:
 *   - plataformas: [] / ausente = todas; senão só IOS e/ou ANDROID
 *   - entidadeId / semArma / semEmail / inativosDias: filtros de CONTA (AND)
 * Ex.: base=CONTAS + plataformas=[ANDROID] + semArma + entidadeId → "Android,
 * sem arma, de tal entidade". ANONIMOS (sem conta) só aceita o filtro de
 * plataforma — os de conta não se aplicam.
 */
export const publicoPushSchema = z
  .object({
    base: z.enum(['CONTAS', 'TODOS', 'ANONIMOS', 'USUARIO']),
    usuarioId: z.string().min(1).optional(),
    plataformas: z.array(z.enum(['IOS', 'ANDROID'])).optional(),
    entidadeId: z.string().min(1).optional(),
    /** Exclui do envio quem tem vínculo com QUALQUER destas entidades (AND NOT). */
    excluirEntidadeIds: z.array(z.string().min(1)).optional(),
    semArma: z.boolean().optional(),
    semEmail: z.boolean().optional(),
    inativosDias: z.number().int().min(1).max(3650).optional(),
    /** Só aparelhos cuja versão do app é MENOR que esta (desatualizados). Apps
     *  sem versão reportada (null) também entram, por serem os mais antigos. */
    versaoMenorQue: z.string().trim().max(20).optional(),
    /** Só aparelhos EXATAMENTE nesta versão do app (atualizados nesta versão). */
    versaoIgual: z.string().trim().max(20).optional(),
    /** Só aparelhos cuja versão do app é MAIOR OU IGUAL a esta (dessa versão pra
     *  cima). Apps sem versão reportada NÃO entram. */
    versaoMaiorOuIgual: z.string().trim().max(20).optional(),
    /**
     * Categorias de conta — filtros combináveis (AND com os demais, e entre si).
     * Ausente = sem restrição. Premium/filiação vêm de UsuarioApp; `acervos`
     * (OR entre os tipos) vem das armas sincronizadas.
     */
    premium: z.enum(['PREMIUM', 'NAO_PREMIUM', 'PREMIUM_GRATUITO', 'NUNCA_PREMIUM']).optional(),
    filiado: z.enum(['SIM', 'NAO']).optional(),
    acervos: z.array(z.enum(['ATIRADOR', 'CACA', 'COLECAO', 'DEFESA_PESSOAL'])).optional(),
  })
  .refine((p) => p.base !== 'USUARIO' || !!p.usuarioId, {
    message: 'Escolha o usuário para o envio individual.',
  });

export const enviarPushSchema = z.object({
  titulo: z.string().trim().min(1, 'Informe o título').max(120),
  corpo: z.string().trim().min(1, 'Informe a mensagem').max(1000),
  /** Deep link opcional, ex.: { noticiaId: "..." }. */
  dados: z.record(z.string(), z.string()).optional(),
  publico: publicoPushSchema,
  /** Chave de idempotência do cliente: dois cliques/retries com a mesma chave
   *  disparam UMA vez só. Opcional (clientes antigos seguem funcionando). */
  idempotencia: z.string().trim().min(8).max(100).optional(),
});

/**
 * Lembrete de habitualidade: um push PERSONALIZADO por usuário com a sua
 * contagem. Os textos são modelos com variáveis {nome}, {feitas} e {faltam},
 * substituídas por usuário no servidor. Dois modelos: um para quem está com
 * habitualidade faltando e, opcionalmente, outro para quem já está em dia.
 * `simular` calcula a distribuição sem enviar nada (prévia segura).
 */
export const enviarPushHabitualidadeSchema = z
  .object({
    tituloFalta: z.string().trim().min(1, 'Informe o título (faltando)').max(120),
    corpoFalta: z.string().trim().min(1, 'Informe a mensagem (faltando)').max(1000),
    incluirEmDia: z.boolean().optional().default(false),
    tituloOk: z.string().trim().max(120).optional(),
    corpoOk: z.string().trim().max(1000).optional(),
    simular: z.boolean().optional().default(false),
    publico: publicoPushSchema,
  })
  .refine((v) => !v.incluirEmDia || (!!v.tituloOk?.trim() && !!v.corpoOk?.trim()), {
    message: 'Informe título e mensagem para quem está em dia.',
    path: ['corpoOk'],
  });

/**
 * Push AGENDADO: mesmos texto/deep-link/público do envio manual, mais o quando.
 * Dispara no horário de Brasília (HH:MM) nos dias da semana escolhidos
 * (0=Dom .. 6=Sáb), a partir de `inicioEm` e, se houver, até `fimEm` (datas
 * YYYY-MM-DD no calendário de Brasília). O agendador garante 1 disparo/dia.
 */
export const criarPushAgendadoSchema = z.object({
  titulo: z.string().trim().min(1, 'Informe o título').max(120),
  corpo: z.string().trim().min(1, 'Informe a mensagem').max(1000),
  // `null` limpa o deep-link na edição (PATCH); `undefined` o deixa intacto.
  dados: z.record(z.string(), z.string()).nullish(),
  publico: publicoPushSchema,
  horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM)'),
  diasSemana: z.array(z.number().int().min(0).max(6)).min(1, 'Escolha ao menos um dia da semana'),
  inicioEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de início inválida'),
  fimEm: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de fim inválida')
    .nullable()
    .optional(),
  ativo: z.boolean().optional().default(true),
});

export const atualizarPushAgendadoSchema = criarPushAgendadoSchema.partial();

// ============================================================================
// MÁQUINA DE E-MAIL (campanhas de conversão). Reaproveita a segmentação do push
// (publicoPushSchema), mas exclui ANONIMOS (quem não tem conta não tem e-mail).
// ============================================================================

/** Eventos de EventoUsuario aceitos como OBJETIVO de conversão de uma campanha. */
export const OBJETIVOS_EMAIL = [
  'DOC_CRIADO',
  'ARMA_CRIADA',
  'ASSINATURA_ATIVA',
  'TRIAL_INICIADO',
  'FILIACAO_ATIVA',
  'PROCESSO_CRIADO',
  'ONB_CONCLUIU',
  'ONB_TORNAR_CAC',
  'INDICACAO_CONVERTIDA',
] as const;

/** Condições comportamentais dos gatilhos de e-mail. */
export const CONDICOES_GATILHO = ['SEM_DOCUMENTO', 'SEM_ARMA', 'NAO_PREMIUM', 'INATIVO'] as const;

/** Conteúdo comum de uma campanha de e-mail (template rico). */
const conteudoEmail = {
  assunto: z.string().trim().min(1, 'Informe o assunto').max(160),
  titulo: z.string().trim().min(1, 'Informe o título').max(160),
  corpo: z.string().trim().min(1, 'Informe a mensagem').max(5000),
  imagemUrl: z.string().trim().url('URL de imagem inválida').max(600).nullish(),
  ctaTexto: z.string().trim().max(60).nullish(),
  ctaUrl: z.string().trim().url('URL do botão inválida').max(600).nullish(),
  objetivo: z.enum(OBJETIVOS_EMAIL).nullish(),
  /** Prioridade p/ o teto diário: 4=Premium grátis, 3=Reativação, 2=Documento,
   *  1=Outros. Maior = sai primeiro quando o usuário bate o teto. */
  prioridade: z.number().int().min(1).max(4).optional(),
};

/** Público de e-mail: igual ao do push, porém sem ANONIMOS. */
export const publicoEmailSchema = publicoPushSchema.refine((p) => p.base !== 'ANONIMOS', {
  message: 'E-mail só vale para quem tem conta (sem anônimos).',
});

export const enviarEmailCampanhaSchema = z.object({
  ...conteudoEmail,
  publico: publicoEmailSchema,
  idempotencia: z.string().trim().min(8).max(100).optional(),
});

export const criarEmailAgendadoSchema = z.object({
  ...conteudoEmail,
  publico: publicoEmailSchema,
  horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM)'),
  diasSemana: z.array(z.number().int().min(0).max(6)).min(1, 'Escolha ao menos um dia da semana'),
  inicioEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de início inválida'),
  fimEm: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de fim inválida')
    .nullable()
    .optional(),
  ativo: z.boolean().optional().default(true),
});

export const atualizarEmailAgendadoSchema = criarEmailAgendadoSchema.partial();

export const criarEmailGatilhoSchema = z.object({
  nome: z.string().trim().min(1, 'Dê um nome ao gatilho').max(80),
  condicao: z.enum(CONDICOES_GATILHO),
  aposDias: z.number().int().min(0).max(3650),
  ...conteudoEmail,
  ativo: z.boolean().optional().default(true),
});

export const atualizarEmailGatilhoSchema = criarEmailGatilhoSchema.partial();

/** Push disparado por uma entidade: o alvo é sempre a própria entidade. */
export const enviarPushEntidadeSchema = z.object({
  titulo: z.string().trim().min(1, 'Informe o título').max(120),
  corpo: z.string().trim().min(1, 'Informe a mensagem').max(1000),
  dados: z.record(z.string(), z.string()).optional(),
});

export const vincularEntidadeSchema = z.object({
  entidadeId: z.string().min(1).nullable(),
});

/** Edição dos dados do usuário do app pelo backoffice (todos opcionais). */
export const editarUsuarioAppSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto').optional(),
  email: z.string().trim().toLowerCase().email('E-mail inválido').optional(),
  cpf: z.string().transform(limparCPF).refine(validarCPF, 'CPF inválido').optional(),
  // Celular (DDD + número) — necessário para gerar a fatura de filiação no Asaas.
  // Ausente mantém o atual (undefined → Prisma ignora); string vazia limpa.
  celular: z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      const d = (v ?? '').replace(/\D/g, '');
      return d ? d : null;
    })
    .refine(
      (v) => v === undefined || v === null || (v.length >= 10 && v.length <= 11),
      'Celular deve ter DDD + número'
    ),
  ativo: z.boolean().optional(),
});

/** Vincular manualmente o usuário a uma entidade (backoffice). */
export const addVinculoSchema = z.object({ entidadeId: z.string().min(1) });

// ---------------------------------------------------------------- cupons
export const resgatarCupomSchema = z.object({
  codigo: z.string().min(1, 'Informe o código'),
});

export const criarCupomSchema = z.object({
  codigo: z.string().trim().min(2, 'Código muito curto').optional(),
  descricao: z.string().trim().max(200).optional().nullable(),
  limiteUsos: z.number().int().positive().optional().nullable(),
  expiraEm: z.string().optional().nullable(),
  ativo: z.boolean().optional(),
});

export const editarCupomSchema = z.object({
  descricao: z.string().trim().max(200).optional().nullable(),
  limiteUsos: z.number().int().positive().nullable().optional(),
  expiraEm: z.string().nullable().optional(),
  ativo: z.boolean().optional(),
});

export const esqueciSenhaSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
});

const codigo6 = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'O código tem 6 dígitos');

export const redefinirSenhaSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  codigo: codigo6,
  senha: z.string().min(6, 'A senha deve ter ao menos 6 caracteres'),
});

/** Confirmação de e-mail do app com o código de 6 dígitos. */
export const confirmarEmailSchema = z.object({
  codigo: codigo6,
});

/**
 * Envio do código de verificação de e-mail. `forcar` distingue o reenvio
 * manual (botão "Reenviar código" → sempre gera um novo) da abertura
 * automática da tela (que deve reaproveitar um código pendente ainda válido,
 * para não invalidar o que o usuário já recebeu). Corpo opcional.
 */
export const enviarEmailSchema = z.object({
  forcar: z.boolean().optional(),
});

/** Troca de senha pelo usuário logado (informando a senha atual). */
export const alterarSenhaSchema = z.object({
  senhaAtual: z.string().min(1, 'Informe a senha atual'),
  senhaNova: z.string().min(6, 'A nova senha deve ter ao menos 6 caracteres'),
});

// ----------------------------------------------------------------- notícias
export const midiaNoticiaSchema = z.object({
  tipo: z.enum(TIPOS_MIDIA as [string, ...string[]]),
  url: z.string().trim().url('URL de mídia inválida'),
  legenda: z.string().trim().max(200, 'Legenda muito longa').optional().nullable(),
});

/** Campos comuns a admin e entidade. */
const noticiaBaseSchema = z.object({
  titulo: z.string().trim().min(3, 'Título muito curto'),
  resumo: z.string().trim().max(300, 'Resumo muito longo').optional().nullable(),
  // Sanitiza contra XSS armazenado: o conteúdo é HTML rico (TipTap) renderizado
  // com dangerouslySetInnerHTML no portal e em WebView no app.
  conteudo: z.string().trim().min(1, 'Escreva o conteúdo').transform(sanitizarHtmlNoticia),
  imagemUrl: z.string().trim().url('URL de imagem inválida').optional().nullable(),
  status: z.enum(STATUS_NOTICIA as [string, ...string[]]).optional(),
  /** Galeria opcional, na ordem em que deve aparecer. */
  midias: z.array(midiaNoticiaSchema).max(30, 'Muitas mídias').optional(),
});

/**
 * Notícia criada pelo admin do app: pode definir o alcance.
 * `entidadeId` nulo/ausente = GERAL (todos veem). Preenchido = restrita aos
 * sócios daquela entidade.
 */
export const criarNoticiaSchema = noticiaBaseSchema.extend({
  entidadeId: z.string().min(1).optional().nullable(),
});

export const atualizarNoticiaSchema = criarNoticiaSchema.partial();

/** Notícia criada por uma entidade: o alcance é sempre a própria entidade. */
export const criarNoticiaEntidadeSchema = noticiaBaseSchema;
export const atualizarNoticiaEntidadeSchema = noticiaBaseSchema.partial();

// ------------------------------------------------------------- competições
/** Campos de uma competição (criada por uma entidade). */
export const criarCompeticaoSchema = z
  .object({
    nome: z.string().trim().min(2, 'Nome muito curto'),
    descricao: z.string().trim().max(2000, 'Descrição muito longa').optional().nullable(),
    bannerUrl: z.string().trim().url('URL do banner inválida').optional().nullable(),
    regras: z.string().trim().max(20000, 'Regras muito longas').optional().nullable(),
    dataInicio: z.coerce.date({ invalid_type_error: 'Data de início inválida' }),
    dataFim: z.coerce.date({ invalid_type_error: 'Data de fim inválida' }),
    ativo: z.boolean().optional(),
  })
  .refine((d) => d.dataFim >= d.dataInicio, {
    message: 'A data de fim deve ser igual ou posterior à de início',
    path: ['dataFim'],
  });

export const atualizarCompeticaoSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto').optional(),
  descricao: z.string().trim().max(2000).optional().nullable(),
  bannerUrl: z.string().trim().url('URL do banner inválida').optional().nullable(),
  regras: z.string().trim().max(20000).optional().nullable(),
  dataInicio: z.coerce.date().optional(),
  dataFim: z.coerce.date().optional(),
  ativo: z.boolean().optional(),
});

/** Campos de uma categoria (os mesmos da competição, sem foto; com ordenamento). */
export const criarCategoriaSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome'),
  descricao: z.string().trim().max(2000).optional().nullable(),
  regras: z.string().trim().max(20000).optional().nullable(),
  dataInicio: z.coerce.date().optional().nullable(),
  dataFim: z.coerce.date().optional().nullable(),
  ordenamento: z.enum(ORDENAMENTOS as [string, ...string[]]).optional(),
});

export const atualizarCategoriaSchema = criarCategoriaSchema.partial();

/** Lançamento do resultado de um atirador numa categoria. */
export const lancarResultadoSchema = z.object({
  cpf: z.string().transform(limparCPF).refine(validarCPF, 'CPF inválido'),
  pontuacao: z.coerce.number({ invalid_type_error: 'Pontuação inválida' }).finite('Pontuação inválida'),
  /** Opcional: sobrescreve o nome resolvido automaticamente. */
  nome: z.string().trim().min(2, 'Nome muito curto').max(120).optional().nullable(),
  observacao: z.string().trim().max(500).optional().nullable(),
});

// ----------------------------------------------------------- provas da liga
/** Prova da liga (criada no backoffice pela liga). Quando `abrangencia` é
 *  ESPECIFICA, `entidadeIds` lista as entidades elegíveis. */
export const criarProvaSchema = z
  .object({
    nome: z.string().trim().min(2, 'Nome muito curto'),
    descricao: z.string().trim().max(2000, 'Descrição muito longa').optional().nullable(),
    bannerUrl: z.string().trim().url('URL do banner inválida').optional().nullable(),
    regras: z.string().trim().max(20000, 'Regras muito longas').optional().nullable(),
    abrangencia: z.enum(ABRANGENCIAS_PROVA as [string, ...string[]]).default('NACIONAL'),
    entidadeIds: z.array(z.string().min(1)).optional().default([]),
    valorPacoteCentavos: z.coerce.number().int().min(0).optional().nullable(),
    dataInicio: z.coerce.date({ invalid_type_error: 'Data de início inválida' }),
    dataFim: z.coerce.date({ invalid_type_error: 'Data de fim inválida' }),
    ativo: z.boolean().optional(),
    /** Publicada na API do app. Ausente = usa o default do banco (true). */
    disponivel: z.boolean().optional(),
  })
  .refine((d) => d.dataFim >= d.dataInicio, {
    message: 'A data de fim deve ser igual ou posterior à de início',
    path: ['dataFim'],
  })
  .refine(
    (d) =>
      !(ABRANGENCIAS_COM_ENTIDADE as string[]).includes(d.abrangencia) ||
      d.entidadeIds.length > 0,
    {
      message: 'Este público exige ao menos uma entidade',
      path: ['entidadeIds'],
    }
  );

export const atualizarProvaSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto').optional(),
  descricao: z.string().trim().max(2000).optional().nullable(),
  bannerUrl: z.string().trim().url('URL do banner inválida').optional().nullable(),
  regras: z.string().trim().max(20000).optional().nullable(),
  abrangencia: z.enum(ABRANGENCIAS_PROVA as [string, ...string[]]).optional(),
  entidadeIds: z.array(z.string().min(1)).optional(),
  valorPacoteCentavos: z.coerce.number().int().min(0).optional().nullable(),
  dataInicio: z.coerce.date().optional(),
  dataFim: z.coerce.date().optional(),
  ativo: z.boolean().optional(),
  disponivel: z.boolean().optional(),
});

/** Modalidade de uma prova: categoria de armamento, calibres, valor, ranking. */
export const criarModalidadeSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome'),
  descricao: z.string().trim().max(2000).optional().nullable(),
  regras: z.string().trim().max(20000).optional().nullable(),
  ordenamento: z.enum(ORDENAMENTOS as [string, ...string[]]).optional(),
  categoriaArmamento: z.enum(CATEGORIAS_ARMAMENTO as [string, ...string[]]),
  /** Lista de calibres aceitos; vazio/ausente = qualquer calibre. */
  calibresPermitidos: z.array(z.string().trim().min(1)).optional().nullable(),
  /** Distância do alvo em metros (regra da modalidade); null = não informada. */
  distanciaMetros: z.coerce.number().int().min(1).max(1000).optional().nullable(),
  valorCentavos: z.coerce
    .number()
    .int()
    .min(0)
    .refine((v) => v === 0 || v >= 500, 'Valor pago mínimo é R$ 5,00 (cobrança do Asaas); use 0 para grátis')
    .optional(),
  permiteMultiplasInscricoes: z.boolean().optional(),
  dataInicio: z.coerce.date().optional().nullable(),
  dataFim: z.coerce.date().optional().nullable(),
  /** Modelo de alvo (catálogo) usado p/ pontuar as execuções. Null = genérico. */
  modeloAlvoId: z.string().trim().min(1).optional().nullable(),
});

export const atualizarModalidadeSchema = criarModalidadeSchema.partial();

// ------------------------------------------------- modelos de alvo (catálogo)
/** Ponto normalizado 0..1 sobre a foto de referência (x por largura, y por altura). */
const pontoNorm = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

/** Geometria de uma zona — depende da forma. Coords sempre normalizadas 0..1.
 *  Círculo: raio por LARGURA (mantém circular ao preservar o aspecto). */
const geomZonaSchema = z.union([
  z.object({ cx: z.number(), cy: z.number(), r: z.number().positive() }),
  z.object({ cx: z.number(), cy: z.number(), rx: z.number().positive(), ry: z.number().positive() }),
  z.object({
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
    /** Raio de arredondamento dos cantos (normalizado pela largura). */
    raioCanto: z.number().min(0).max(0.5).optional(),
  }),
  z.object({
    pontos: z.array(pontoNorm).min(3),
    raioCanto: z.number().min(0).max(0.5).optional(),
  }),
]);

const zonaAlvoSchema = z.object({
  id: z.string().min(1),
  tipo: z.enum(TIPOS_ZONA_ALVO as [string, ...string[]]),
  /** Pontos da zona (pode ser negativo numa punição). */
  valor: z.coerce.number().int().min(-1000).max(1000),
  forma: z.enum(FORMAS_ZONA_ALVO as [string, ...string[]]),
  geom: geomZonaSchema,
  /** Z-order: maior = por cima (zona mais interna vence quando sobrepõe). */
  ordem: z.coerce.number().int().min(0),
});

export const criarModeloAlvoSchema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome').max(120),
  descricao: z.string().trim().max(2000).optional().nullable(),
  /** URL da foto de referência (upload admin) — null até enviar. */
  referenciaUrl: z.string().trim().max(500).optional().nullable(),
  larguraMm: z.coerce.number().int().min(1).max(100000).optional().nullable(),
  alturaMm: z.coerce.number().int().min(1).max(100000).optional().nullable(),
  /** Contorno/borda do alvo (gabarito de alinhamento). Mín. 3 pontos; vazio/ausente = não marcada. */
  bordaPontos: z.array(pontoNorm).min(3).optional().nullable(),
  /** Arredondamento dos cantos da borda (normalizado pela largura). */
  bordaRaioCanto: z.number().min(0).max(0.5).optional().nullable(),
  regraLinha: z.enum(REGRAS_LINHA_ALVO as [string, ...string[]]).optional(),
  zonas: z.array(zonaAlvoSchema).max(100).optional(),
  ativo: z.boolean().optional(),
});

export const atualizarModeloAlvoSchema = criarModeloAlvoSchema.partial();

/** Inscrição do app numa modalidade. O app envia o SNAPSHOT da arma e a CÓPIA
 *  do CRAF (base64) — exigida sempre (fica no backoffice mesmo que o usuário
 *  apague o documento depois). */
export const inscreverProvaSchema = z.object({
  modalidadeId: z.string().min(1),
  /** Id local da arma escolhida no acervo do app. */
  armaId: z.string().min(1),
  armaEspecie: z.string().trim().max(60).optional().nullable(),
  armaCalibre: z.string().trim().max(60).optional().nullable(),
  armaNumeroSerie: z.string().trim().max(60).optional().nullable(),
  crafNumero: z.string().trim().max(60).optional().nullable(),
  /** Imagem/PDF do CRAF em base64 (sem o prefixo data:). */
  crafBase64: z.string().min(1, 'O CRAF é obrigatório para a inscrição'),
  crafMime: z.string().trim().min(1).max(100),
});

/** Início da execução: o app informa o tamanho do vídeo para abrir a sessão de
 *  upload resumable no YouTube. */
export const iniciarExecucaoSchema = z.object({
  contentLength: z.coerce.number().int().positive('Tamanho do vídeo inválido'),
  mime: z.string().trim().max(100).optional(),
  /** Quando a prova foi realizada no device (ISO) — suporta captura offline. */
  realizadaEm: z.coerce.date().optional(),
});

/** Confirmação do vídeo: o app envia o id do vídeo após subir os bytes. */
export const confirmarVideoSchema = z.object({
  youtubeVideoId: z.string().trim().min(3).max(64),
});

/** Envio da foto do alvo (base64) para contagem por IA + moderação. */
export const enviarAlvoSchema = z.object({
  base64: z.string().min(1, 'Foto do alvo é obrigatória'),
  mime: z.string().trim().min(1).max(100),
});

/** Moderação de uma execução. Ao ACEITAR, a pontuação final é exigida (entra no
 *  ranking) e a justificativa é opcional. Ao REJEITAR, a justificativa é
 *  obrigatória (o atirador precisa saber o motivo). */
export const moderarExecucaoSchema = z
  .object({
    status: z.enum(STATUS_MODERACAO_PROVA.filter((s) => s !== 'PENDENTE') as [string, ...string[]]),
    justificativa: z.string().trim().max(2000).optional().nullable(),
    pontuacaoFinal: z.coerce.number().finite().optional().nullable(),
    /** Marcação do moderador (alinhamento + disparos) — JSON livre, guardado como string. */
    marcacaoAlvo: z.any().optional().nullable(),
  })
  .refine((d) => d.status !== 'ACEITO' || typeof d.pontuacaoFinal === 'number', {
    message: 'Pontuação final é obrigatória ao aceitar',
    path: ['pontuacaoFinal'],
  })
  .refine((d) => d.status !== 'REJEITADO' || (d.justificativa ?? '').trim().length >= 3, {
    message: 'Informe o motivo da rejeição',
    path: ['justificativa'],
  });

// --------------------------------------------------------------- uploads
/** Upload de imagem (banner de competição) em base64. */
export const uploadImagemSchema = z.object({
  mime: z
    .string()
    .regex(/^image\/(png|jpe?g|webp|gif)$/, 'Envie uma imagem PNG, JPG, WEBP ou GIF'),
  /** Conteúdo em base64 (sem o prefixo `data:`). */
  dadosBase64: z.string().min(1, 'Arquivo vazio'),
});

// ----------------------------------------------------------- usuários admin
export const criarUsuarioAdminSchema = z.object({
  nome: z.string().trim().min(2, 'Nome muito curto'),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
  papel: z.enum(PAPEIS_ADMIN as [string, ...string[]]).optional(),
});

// ------------------------------------------------- WhatsApp (relacionamento)
/**
 * Filtros de segmentação combináveis (E/AND). Todos opcionais; a resolução
 * sempre força celular preenchido (WhatsApp exige número). Ver resolverDestinatarios.
 */
export const filtrosWhatsSchema = z.object({
  ativos: z.boolean().optional(),
  /** Tri-estado do e-mail verificado: true = validadas, false = sem validar. */
  emailVerificado: z.boolean().optional(),
  /** Tri-estado de armas: true = com arma, false = sem arma. */
  comArma: z.boolean().optional(),
  /** Tri-estado de documentos: true = com documento, false = sem. */
  comDoc: z.boolean().optional(),
  /** Tri-estado de vínculo de entidade: true = com vínculo, false = sem. */
  comVinculo: z.boolean().optional(),
  /** Faixas de plano aceitas (OR entre si). */
  planos: z.array(z.enum(['GRATIS', 'ANUAL', 'MENSAL', 'CORTESIA'])).optional(),
  /** Conta criada há mais de N dias (uso). */
  diasDeUsoMin: z.number().int().min(1).max(3650).optional(),
  /** Exige CPF + nome preenchidos (cadastro completo). */
  comCadastro: z.boolean().optional(),
});

export const criarCampanhaWhatsSchema = z
  .object({
    mensagem: z.string().trim().min(1, 'Escreva a mensagem').max(4096),
    usarNome: z.boolean().optional().default(true),
    filtros: filtrosWhatsSchema.default({}),
    intervaloMin: z.number().int().min(30, 'Mínimo de 30s').max(3600).default(30),
    intervaloMax: z.number().int().min(30, 'Mínimo de 30s').max(3600).default(40),
  })
  .refine((d) => d.intervaloMin <= d.intervaloMax, {
    message: 'O intervalo mínimo não pode ser maior que o máximo',
    path: ['intervaloMin'],
  });

export const previaWhatsSchema = z.object({
  filtros: filtrosWhatsSchema.default({}),
});

/** Edição de um modelo de mensagem automática (push/whatsapp). */
export const editarModeloMensagemSchema = z.object({
  titulo: z.string().trim().max(120).nullable().optional(),
  corpo: z.string().trim().min(1, 'Escreva a mensagem').max(4096).optional(),
  ativo: z.boolean().optional(),
});

// ------------------------------------------------------------- marketplace
/** Criação de anúncio pelo app (vendedor logado). Fotos = ids de Upload. */
export const criarAnuncioSchema = z.object({
  categoria: z.string().trim().min(1, 'Escolha a categoria'),
  subcategoria: z.string().trim().min(1).optional().nullable(),
  estadoUso: z.enum(ESTADOS_USO as unknown as [string, ...string[]]),
  /** Centavos; ausente/nulo = "a combinar". */
  precoCentavos: z.number().int().positive().max(100_000_000).optional().nullable(),
  uf: ufBR,
  cidade: z.string().trim().min(1, 'Informe a cidade').max(80),
  titulo: z.string().trim().min(3, 'Título muito curto').max(120),
  descricao: z.string().trim().min(5, 'Descreva o item').max(4000),
  /** Ids de Upload (fotos já enviadas). */
  fotos: z.array(z.string().min(1)).max(6, 'Máximo de 6 fotos').optional(),
  /** Anunciar como loja parceira (o servidor valida a posse da loja). */
  lojaId: z.string().min(1).optional().nullable(),
});

export const editarAnuncioSchema = criarAnuncioSchema.partial();

export const mensagemMarketSchema = z.object({
  texto: z.string().trim().min(1, 'Escreva a mensagem').max(2000),
});
export const denunciaSchema = z
  .object({
    anuncioId: z.string().min(1).optional(),
    conversaId: z.string().min(1).optional(),
    motivo: z.string().trim().min(3, 'Descreva o motivo').max(500),
  })
  .refine((d) => d.anuncioId || d.conversaId, { message: 'Informe o anúncio ou a conversa' });
export const bloqueioSchema = z.object({ bloqueadoId: z.string().min(1) });
export const destaqueSchema = z.object({
  produtoId: z.string().min(1),
  plataforma: z.enum(['IOS', 'ANDROID']),
  transacaoId: z.string().min(1),
});

/** Loja parceira criada/curada no backoffice. O dono é um usuário do app (por e-mail). */
export const criarLojaSchema = z.object({
  usuarioEmail: z.string().trim().toLowerCase().email('E-mail do dono inválido'),
  nome: z.string().trim().min(2, 'Nome muito curto').max(120),
  descricao: z.string().trim().max(1000).optional().nullable(),
  logoUploadId: z.string().min(1).optional().nullable(),
  site: z.string().trim().url('URL inválida').optional().nullable(),
  whatsapp: z.string().trim().max(20).optional().nullable(),
  uf: ufBR.optional().nullable(),
  cidade: z.string().trim().max(80).optional().nullable(),
  verificada: z.boolean().optional(),
  ativo: z.boolean().optional(),
});
export const editarLojaSchema = z
  .object({
    nome: z.string().trim().min(2).max(120),
    descricao: z.string().trim().max(1000).nullable(),
    logoUploadId: z.string().min(1).nullable(),
    site: z.string().trim().url('URL inválida').nullable(),
    whatsapp: z.string().trim().max(20).nullable(),
    uf: ufBR.nullable(),
    cidade: z.string().trim().max(80).nullable(),
    verificada: z.boolean(),
    ativo: z.boolean(),
  })
  .partial();

// ------------------------------------------------------------- eventos do app (analytics)
export const eventosAppSchema = z.object({
  // Id estável do aparelho (gerado no app). Mede o funil até de quem não tem conta.
  anonId: z.string().trim().min(1).max(100),
  plataforma: z.string().trim().max(20).optional(),
  appVersao: z.string().trim().max(40).optional(),
  eventos: z
    .array(
      z.object({
        evento: z.string().trim().min(1).max(80),
        passo: z.string().trim().max(40).optional(),
        meta: z.unknown().optional(),
      })
    )
    .min(1)
    .max(50),
});

// ------------------------------------------------------------- contato (site público)
export const criarContatoSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome').max(120),
  telefone: z.string().trim().min(8, 'Informe um telefone válido').max(30),
  assunto: z.string().trim().min(2, 'Informe o assunto').max(140),
  mensagem: z.string().trim().min(5, 'Escreva sua mensagem').max(4000),
});
