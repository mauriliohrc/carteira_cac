export type TipoEntidade = 'CLUBE' | 'LIGA' | 'FEDERACAO';
export type PapelEntidade = 'ADMIN_ENTIDADE' | 'OPERADOR';

export const ROTULO_TIPO: Record<TipoEntidade, string> = {
  CLUBE: 'Clube',
  LIGA: 'Liga',
  FEDERACAO: 'Federação',
};

export const ROTULO_PAPEL: Record<PapelEntidade, string> = {
  ADMIN_ENTIDADE: 'Administrador',
  OPERADOR: 'Operador',
};

export interface Admin {
  id: string;
  nome: string;
  email: string;
  papel: string;
  ativo: boolean;
}

export interface Entidade {
  id: string;
  nome: string;
  /** Subdomínio público (ex.: "3gun" → 3gun.carteiracac.com). */
  subdominio?: string | null;
  tipo: TipoEntidade;
  cr: string | null;
  cnpj: string | null;
  email: string | null;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  ativo: boolean;
  shIntegracaoAtiva?: boolean;
  shBaseUrl?: string | null;
  shLogin?: string | null;
  shConfigurado?: boolean;
  criadoEm: string;
  atualizadoEm: string;
  totalUsuarios?: number;
}

export type StatusNoticia = 'RASCUNHO' | 'PUBLICADA';

export const ROTULO_STATUS: Record<StatusNoticia, string> = {
  RASCUNHO: 'Rascunho',
  PUBLICADA: 'Publicada',
};

export interface Noticia {
  id: string;
  titulo: string;
  resumo: string | null;
  conteudo: string;
  imagemUrl: string | null;
  status: StatusNoticia;
  publicadaEm: string | null;
  autorId: string | null;
  /** Alcance: null = geral (todos); preenchido = restrita a uma entidade. */
  entidadeId: string | null;
  entidadeNome: string | null;
  /** Quantas pessoas leram no app. */
  leituras?: number;
  criadoEm: string;
  atualizadoEm: string;
}

export interface ListaNoticias {
  noticias: Noticia[];
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
}

export interface VinculoEntidade {
  id: string;
  nome: string;
  origem?: string;
}

export interface UsuarioApp {
  id: string;
  nome: string;
  email: string;
  cpf: string;
  celular?: string | null;
  ativo: boolean;
  emailVerificado?: boolean;
  premium: boolean;
  /** Origem do premium: CUPOM | MENSAL | ANUAL | ANUAL_PARCEIRO. Nulo = desconhecido. */
  premiumTipo?: string | null;
  entidades: VinculoEntidade[];
  ultimoAcessoEm: string | null;
  online: boolean;
  dispositivos: number;
  /** Plataformas dos aparelhos ativos: 'IOS' | 'ANDROID'. */
  plataformas?: string[];
  /** Versão do app (a mais nova entre os aparelhos ativos). Null = não reportada. */
  appVersao?: string | null;
  /** Armas cadastradas no app (acervo sincronizado). */
  armasSistema?: number;
  criadoEm: string;
  /** Início da assinatura da loja (mensal/anual). Null = sem assinatura. */
  assinaturaEm?: string | null;
}

export interface ListaUsuariosApp {
  usuarios: UsuarioApp[];
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
}

// ---- Perfil/acervo do usuário do app (registros espelhados da nuvem) ----
export interface DocumentoApp {
  id: string;
  tipo: string;
  arma_id: string | null;
  titulo: string | null;
  numero: string | null;
  orgao: string | null;
  data_emissao: string | null;
  data_validade: string | null;
  origem: string | null;
  destino: string | null;
  observacoes: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

/** Definição de cada tipo de documento (espelha o catálogo do app). */
export interface DefDoc {
  valor: string;
  rotulo: string;
  escopo: 'ARMA' | 'PESSOAL';
  numeroLabel: string;
  /** Guia de tráfego: tem origem e destino. */
  trajeto?: boolean;
}

export const DEFS_DOC: DefDoc[] = [
  { valor: 'CRAF', rotulo: 'CRAF', escopo: 'ARMA', numeroLabel: 'Nº do CRAF' },
  { valor: 'GUIA_TRAFEGO', rotulo: 'Guia de Tráfego', escopo: 'ARMA', numeroLabel: 'Nº da guia', trajeto: true },
  { valor: 'AUTORIZACAO_COMPRA', rotulo: 'Autorização de Compra', escopo: 'ARMA', numeroLabel: 'Nº da autorização' },
  { valor: 'CR', rotulo: 'CR — Certificado de Registro', escopo: 'PESSOAL', numeroLabel: 'Nº do CR' },
  { valor: 'LAUDO_PSICOLOGICO', rotulo: 'Laudo Psicológico', escopo: 'PESSOAL', numeroLabel: 'Nº / CRP' },
  { valor: 'LAUDO_CAPACIDADE_TECNICA', rotulo: 'Capacidade Técnica', escopo: 'PESSOAL', numeroLabel: 'Nº / registro' },
  { valor: 'FILIACAO_CLUBE', rotulo: 'Filiação a Clube', escopo: 'PESSOAL', numeroLabel: 'Matrícula' },
  { valor: 'HABITUALIDADE', rotulo: 'Comprovante de Habitualidade', escopo: 'PESSOAL', numeroLabel: 'Nº do comprovante' },
  { valor: 'CERTIDAO', rotulo: 'Certidão Negativa', escopo: 'PESSOAL', numeroLabel: 'Nº da certidão' },
  { valor: 'OUTRO', rotulo: 'Outro documento', escopo: 'PESSOAL', numeroLabel: 'Número' },
];

export const DEF_DOC_POR_TIPO: Record<string, DefDoc> = Object.fromEntries(
  DEFS_DOC.map((d) => [d.valor, d])
);

export interface ArmaApp {
  id: string;
  modelo: string;
  apelido?: string | null;
  calibre: string;
  grupo: string;
  numero_serie: string;
  acervo: string;
}

export interface HabitualidadeApp {
  id: string;
  data: string;
  tipo: string;
  local_nome: string | null;
  origem?: string;
  _armas?: { grupo: string; arma_nome: string }[];
}

export interface ArquivoApp {
  id: string;
  documento_id: string;
  nome: string;
  mime: string | null;
  tamanho: number | null;
}

/** Foto de uma arma (dados crus do sync). O blob vem de /arquivo/<id>. */
export interface FotoApp {
  id: string;
  arma_id: string;
  ordem?: number;
  legenda?: string | null;
}

export interface PerfilUsuarioApp {
  usuario: {
    id: string;
    nome: string;
    email: string;
    cpf: string;
    celular?: string | null;
    ativo: boolean;
    premium: boolean;
    premiumTipo?: string | null;
    emailVerificado: boolean;
    /** Código de confirmação atual (quando não validada e com token vivo). */
    codigoVerificacaoAtual?: {
      codigo: string;
      expiraEm: string;
      criadoEm: string;
      tentativas: number;
      statusEnvio: string;
    } | null;
    entidades: VinculoEntidade[];
    ultimoAcessoEm: string | null;
    criadoEm: string;
    /** Versão do app (a mais nova entre os aparelhos ativos). Null = não reportada. */
    appVersao?: string | null;
    /** Plataformas dos aparelhos ativos: 'IOS' | 'ANDROID'. */
    plataformas?: string[];
  };
  armas: ArmaApp[];
  documentos: DocumentoApp[];
  habitualidades: HabitualidadeApp[];
  locais: Record<string, unknown>[];
  arquivos: ArquivoApp[];
  fotos?: FotoApp[];
  /** Filiação à liga deste usuário (gerida no próprio perfil). Null = não filiado. */
  filiacao: (FiliacaoAdmin & { docArquivoId: string | null }) | null;
  /** Processos de despachante contratados pelo usuário. */
  processos?: ProcessoUsuarioResumo[];
  /**
   * Perfil de habitualidade (ano de início da contagem). Null quando o usuário
   * nunca ajustou — nesse caso o início é automático (ano do CR, piso 2022).
   * `inicio_habitualidade_manual` = 1 quando foi fixado (pelo usuário ou aqui).
   */
  perfil: {
    ano_inicio_habitualidade: number | null;
    inicio_habitualidade_manual: number;
  } | null;
}

export interface ProcessoUsuarioResumo {
  id: string;
  tipoServico: string;
  status: string;
  statusLabel: string;
  statusCor: string;
  valorCentavos: number;
  armaNome: string | null;
  invoiceUrl: string | null;
  criadoEm: string;
}

/** Rótulo do tipo de premium reportado pelo app. */
export const ROTULO_PREMIUM: Record<string, string> = {
  CUPOM: 'Cupom',
  MENSAL: 'Mensal',
  ANUAL: 'Anual',
  ANUAL_PARCEIRO: 'Anual parceiro',
  FILIACAO: 'Federado',
  TRIAL: 'Trial',
  INDICACAO: 'Indicação',
  BONUS: 'Bônus',
};

/** Texto do plano para exibir: "Grátis", "Premium" ou "Premium · <tipo>". */
export function rotuloPlano(premium: boolean, premiumTipo?: string | null): string {
  if (!premium) return 'Grátis';
  const tipo = premiumTipo ? ROTULO_PREMIUM[premiumTipo] : undefined;
  return tipo ? `Premium · ${tipo}` : 'Premium';
}

/**
 * Categoria visual do plano, agrupando os tipos de premium em 4 faixas usadas
 * no backoffice (cor + rótulo + filtro). `PREMIUM` é só fallback para premium
 * sem tipo conhecido (raro). Deve casar com os valores aceitos no filtro
 * `planos` da rota /api/admin/usuarios-app.
 */
export type CategoriaPlano =
  | 'GRATIS'
  | 'TRIAL'
  | 'ANUAL'
  | 'MENSAL'
  | 'CORTESIA'
  | 'FEDERADO'
  | 'INDICACAO'
  | 'BONUS'
  | 'PREMIUM'
  | 'CHURN';

export function categoriaPlano(premium: boolean, premiumTipo?: string | null): CategoriaPlano {
  // "Churn" é um rótulo manual (sem premium): marca quem cancelou/perdeu o acesso.
  if (premiumTipo === 'CHURN') return 'CHURN';
  if (!premium) return 'GRATIS';
  switch (premiumTipo) {
    case 'TRIAL':
      // Período de teste grátis (1º mês) — premium ativo, ainda não pagou.
      return 'TRIAL';
    case 'ANUAL':
    case 'ANUAL_PARCEIRO':
      return 'ANUAL';
    case 'MENSAL':
      return 'MENSAL';
    case 'CUPOM':
      return 'CORTESIA';
    case 'FILIACAO':
      // Vínculo ativo com a liga (filiação/anuidade).
      return 'FEDERADO';
    case 'INDICACAO':
      // Premium concedido por indicação (bônus de referral).
      return 'INDICACAO';
    case 'BONUS':
      // Premium de bônus de outra origem (ex.: presente).
      return 'BONUS';
    default:
      return 'PREMIUM';
  }
}

/** Rótulo curto + classe CSS de cor para cada categoria de plano. */
export const PLANO_META: Record<CategoriaPlano, { rotulo: string; classe: string }> = {
  GRATIS: { rotulo: 'Grátis', classe: 'plano-gratis' },
  TRIAL: { rotulo: 'Trial', classe: 'plano-trial' },
  ANUAL: { rotulo: 'Anual', classe: 'plano-anual' },
  MENSAL: { rotulo: 'Mensal', classe: 'plano-mensal' },
  CORTESIA: { rotulo: 'Cortesia', classe: 'plano-cortesia' },
  FEDERADO: { rotulo: 'Federado', classe: 'plano-federado' },
  INDICACAO: { rotulo: 'Indicação', classe: 'plano-indicacao' },
  BONUS: { rotulo: 'Bônus', classe: 'plano-bonus' },
  PREMIUM: { rotulo: 'Premium', classe: 'plano-premium' },
  CHURN: { rotulo: 'Churn', classe: 'plano-churn' },
};

export const ROTULO_DOC: Record<string, string> = {
  CRAF: 'CRAF',
  GUIA_TRAFEGO: 'Guia de Tráfego',
  CR: 'CR',
  LAUDO_PSICOLOGICO: 'Laudo Psicológico',
  LAUDO_CAPACIDADE_TECNICA: 'Capacidade Técnica',
  FILIACAO_CLUBE: 'Filiação a Clube',
  HABITUALIDADE: 'Habitualidade',
  CERTIDAO: 'Certidão',
  AUTORIZACAO_COMPRA: 'Autorização de Compra',
  OUTRO: 'Outro',
};

export const TIPOS_DOC = Object.keys(ROTULO_DOC);

export const ROTULO_ACERVO: Record<string, string> = {
  DEFESA_PESSOAL: 'Defesa Pessoal (SINARM)',
  ATIRADOR: 'Atirador Desportivo (SIGMA)',
  CACA: 'Caça (SIGMA)',
  COLECAO: 'Coleção (SIGMA)',
};
export const ACERVOS = Object.keys(ROTULO_ACERVO);

export const ROTULO_GRUPO: Record<string, string> = {
  CLR_PERMITIDA: 'Longo raiada perm.',
  CLR_RESTRITA: 'Longo raiada restr.',
  CC_PERMITIDA: 'Curto permitida',
  CC_RESTRITA: 'Curto restrita',
  CLL_PERMITIDA: 'Longo lisa perm.',
  CLL_RESTRITA: 'Longo lisa restr.',
};

export interface Cupom {
  id: string;
  codigo: string;
  descricao: string | null;
  ativo: boolean;
  limiteUsos: number | null;
  usos: number;
  expiraEm: string | null;
  criadoEm: string;
}

export interface UsoCupom {
  criadoEm: string;
  usuario: { nome: string; email: string; cpf: string } | null;
}

export type TipoAlvoPush =
  | 'TODOS'
  | 'ENTIDADE'
  | 'USUARIO'
  | 'INATIVOS'
  | 'SEM_CADASTRO'
  | 'SEM_EMAIL'
  | 'SEM_ARMA';

/** Público do push (filtros combináveis). Enviado ao /api/admin/push. */
export interface PublicoPush {
  base: 'CONTAS' | 'TODOS' | 'ANONIMOS' | 'USUARIO';
  usuarioId?: string;
  plataformas?: ('IOS' | 'ANDROID')[];
  entidadeId?: string;
  /** Exclui do envio quem tem vínculo com qualquer destas entidades. */
  excluirEntidadeIds?: string[];
  semArma?: boolean;
  semEmail?: boolean;
  inativosDias?: number;
  /** Só aparelhos com versão do app menor que esta (desatualizados). */
  versaoMenorQue?: string;
  /** Só aparelhos exatamente nesta versão do app (atualizados nesta versão). */
  versaoIgual?: string;
  /** Só aparelhos com versão do app maior ou igual a esta (dessa versão pra cima). */
  versaoMaiorOuIgual?: string;
  /** Plano premium (AND). Ausente = qualquer. */
  premium?: 'PREMIUM' | 'NAO_PREMIUM' | 'PREMIUM_GRATUITO' | 'NUNCA_PREMIUM';
  /** Filiação à liga (AND). Ausente = qualquer. */
  filiado?: 'SIM' | 'NAO';
  /** Tem arma em QUALQUER destes acervos (OR entre eles; AND com o resto). */
  acervos?: AcervoPush[];
}

export type AcervoPush = 'ATIRADOR' | 'CACA' | 'COLECAO' | 'DEFESA_PESSOAL';

/** Distribuição de versões do app (cards no envio de push). */
export interface AppVersoes {
  latest: string | null;
  totalUsuarios: number;
  versoes: { versao: string | null; usuarios: number }[];
  desatualizados: number;
  desconhecidos: number;
  /** Contagem por plataforma vs. a versão de referência cadastrada no backoffice. */
  plataformas: {
    ios: VersaoPlataforma;
    android: VersaoPlataforma;
  };
}

/** `ref` = versão de referência (config app-versao); null se não cadastrada. */
export interface VersaoPlataforma {
  ref: string | null;
  naUltima: number;
  desatualizados: number;
  total: number;
}

export interface EnvioPush {
  id: string;
  titulo: string;
  corpo: string;
  /** Resumo legível do público (ex.: "Contas · Android · Sem arma"). */
  alvoTipo: string;
  alvoRef: string | null;
  /** Público e deep-link usados no disparo (para "Copiar campanha"). Null em envios antigos. */
  publico?: PublicoPush | null;
  dados?: Record<string, string> | null;
  totalUsuarios: number;
  totalTokens: number;
  totalAceitos: number;
  criadoEm: string;
}

/** Push agendado: dispara sozinho no horário de Brasília, nos dias marcados. */
export interface PushAgendado {
  id: string;
  titulo: string;
  corpo: string;
  dados: Record<string, string> | null;
  publico: PublicoPush;
  resumoPublico: string | null;
  /** "HH:MM" no horário de Brasília. */
  horario: string;
  /** Dias da semana (0=Dom .. 6=Sáb). */
  diasSemana: number[];
  /** "YYYY-MM-DD". */
  inicioEm: string;
  /** "YYYY-MM-DD" ou null (sem fim). */
  fimEm: string | null;
  ativo: boolean;
  ultimoDisparoEm: string | null;
  ultimaExecucaoResumo: string | null;
  criadoEm: string;
}

// ----------------------------------------------------- Máquina de e-mail
/** Público de e-mail = público de push, mas sem ANONIMOS (quem não tem conta). */
export type PublicoEmail = PublicoPush;

/** Conteúdo comum de uma campanha de e-mail (template rico). */
export interface ConteudoEmail {
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl?: string | null;
  ctaTexto?: string | null;
  ctaUrl?: string | null;
  /** Evento de conversão esperado (ex.: DOC_CRIADO). */
  objetivo?: string | null;
}

/** Uma campanha de e-mail disparada (manual, agendada ou por gatilho). */
export interface EmailCampanha {
  id: string;
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl: string | null;
  ctaTexto: string | null;
  ctaUrl: string | null;
  objetivo: string | null;
  /** Prioridade anti-flood (1=baixa..4=máxima) — restaurada ao copiar a campanha. */
  prioridade: number;
  alvoResumo: string | null;
  /** Público usado no disparo (para "Copiar campanha"). Null em campanhas antigas. */
  publico?: PublicoPush | null;
  /** MANUAL | AGENDADO | GATILHO */
  origem: string;
  totalDestinatarios: number;
  totalEnviados: number;
  totalFalhas: number;
  criadoEm: string;
}

/** Funil de uma campanha (enviados → abriram → clicaram → converteram). */
export interface EstatisticasEmail {
  totalDestinatarios: number;
  pendentes: number;
  enviados: number;
  falhas: number;
  suprimidos: number;
  abriram: number;
  clicaram: number;
  objetivo: string | null;
  converteram: number;
}

/** Campanha de e-mail agendada (recorrente no horário de Brasília). */
export interface EmailAgendado {
  id: string;
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl: string | null;
  ctaTexto: string | null;
  ctaUrl: string | null;
  objetivo: string | null;
  prioridade: number;
  publico: PublicoPush;
  resumoPublico: string | null;
  horario: string;
  diasSemana: number[];
  inicioEm: string | null;
  fimEm: string | null;
  ativo: boolean;
  ultimoDisparoEm: string | null;
  ultimaExecucaoResumo: string | null;
  criadoEm: string;
}

/** Gatilho comportamental de e-mail. */
export interface EmailGatilho {
  id: string;
  nome: string;
  ativo: boolean;
  /** SEM_DOCUMENTO | SEM_ARMA | NAO_PREMIUM | INATIVO */
  condicao: string;
  aposDias: number;
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl: string | null;
  ctaTexto: string | null;
  ctaUrl: string | null;
  objetivo: string | null;
  prioridade: number;
  totalEnviados?: number;
  criadoEm: string;
}

// ------------------------------------------------------------- WhatsApp
export type EstadoWhatsapp = 'DESCONECTADO' | 'CONECTANDO' | 'QR' | 'CONECTADO';

export interface StatusWhatsapp {
  estado: EstadoWhatsapp;
  /** QR em data URL (quando estado === 'QR'). */
  qr?: string | null;
  /** Número conectado (só dígitos), quando CONECTADO. */
  numero?: string | null;
  /** Salvar o número como contato antes de enviar. */
  salvarContato?: boolean;
}

/** Filtros combináveis (E/AND) para segmentar destinatários. */
export interface FiltrosWhats {
  ativos?: boolean;
  /** true = contas validadas; false = sem validar; ausente = tanto faz. */
  emailVerificado?: boolean;
  /** true = com arma; false = sem arma; ausente = tanto faz. */
  comArma?: boolean;
  /** true = com documento; false = sem documento; ausente = tanto faz. */
  comDoc?: boolean;
  /** true = com vínculo de entidade; false = sem vínculo; ausente = tanto faz. */
  comVinculo?: boolean;
  /** Faixas de plano aceitas (OR entre si): GRATIS | ANUAL | MENSAL | CORTESIA. */
  planos?: string[];
  /** Conta criada há mais de N dias. */
  diasDeUsoMin?: number;
  comCadastro?: boolean;
}

export type StatusCampanhaWhats = 'EM_ANDAMENTO' | 'PAUSADA' | 'CONCLUIDA' | 'CANCELADA';

export const ROTULO_STATUS_CAMPANHA: Record<StatusCampanhaWhats, string> = {
  EM_ANDAMENTO: 'Em andamento',
  PAUSADA: 'Pausada',
  CONCLUIDA: 'Concluída',
  CANCELADA: 'Cancelada',
};

export interface CampanhaWhats {
  id: string;
  mensagem: string;
  usarNome: boolean;
  intervaloMin: number;
  intervaloMax: number;
  status: StatusCampanhaWhats;
  totalAlvos: number;
  totalEnviados: number;
  totalFalhas: number;
  criadoEm: string;
  atualizadoEm: string;
}

export interface EnvioWhats {
  id: string;
  nome: string;
  celular: string;
  status: 'PENDENTE' | 'ENVIADO' | 'FALHOU';
  erro: string | null;
  enviadoEm: string | null;
}

// ----------------------------------------------- mensagens automáticas
export type CanalMensagem = 'WHATSAPP' | 'PUSH';

export interface GatilhoMensagem {
  id: string;
  rotulo: string;
  descricao: string;
  /** Gatilho baseado em tempo (tem modo retroativo x a partir da data). */
  tempo?: boolean;
}

export interface ModeloMensagem {
  id: string;
  gatilho: string;
  canal: CanalMensagem;
  titulo: string | null;
  corpo: string;
  ativo: boolean;
  atualizadoEm: string;
}

export interface UsuarioEntidade {
  id: string;
  entidadeId: string;
  nome: string;
  email: string;
  papel: PapelEntidade;
  ativo: boolean;
  criadoEm: string;
}

// ------------------------------------------------------------- competições
export type Ordenamento = 'MAIOR' | 'MENOR';

export const ROTULO_ORDENAMENTO: Record<Ordenamento, string> = {
  MAIOR: 'Maior pontuação vence',
  MENOR: 'Menor pontuação vence',
};

export const ROTULO_ORIGEM_NOME: Record<string, string> = {
  APP: 'Usuário do app',
  SHOOTING_HOUSE: 'Shooting House',
  MANUAL: 'Manual',
};

export interface Competicao {
  id: string;
  entidadeId: string;
  /** Subdomínio público da entidade dona (quando houver), p/ o link bonito. */
  entidadeSubdominio?: string | null;
  nome: string;
  descricao: string | null;
  bannerUrl: string | null;
  regras: string | null;
  dataInicio: string;
  dataFim: string;
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
  totalCategorias?: number;
  categorias?: CategoriaCompeticao[];
}

/** Slug cosmético do nome da competição para a URL (o id no fim é o que vale). */
export function slugCompeticao(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Link público do ranking. Com subdomínio da entidade vira
 * `https://3gun.carteiracac.com/competicoes/nome-bonito-<id>`; sem ele, cai no
 * domínio do backoffice (entidades antigas sem subdomínio ainda funcionam).
 */
export function linkRankingPublico(
  comp: Pick<Competicao, 'id' | 'nome' | 'entidadeSubdominio'>
): string {
  if (comp.entidadeSubdominio) {
    const slug = slugCompeticao(comp.nome);
    const cauda = slug ? `${slug}-${comp.id}` : comp.id;
    return `https://${comp.entidadeSubdominio}.carteiracac.com/competicoes/${cauda}`;
  }
  return `https://backoffice.carteiracac.com/competicao/${comp.id}`;
}

/** Slug cosmético do título da notícia para a URL (o id no fim é o que vale). */
export function slugNoticia(titulo: string): string {
  return titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
}

/** Link público compartilhável da notícia: noticias.carteiracac.com/titulo-<id>. */
export function linkPublicoNoticia(id: string, titulo: string): string {
  const slug = slugNoticia(titulo);
  const cauda = slug ? `${slug}-${id}` : id;
  return `https://noticias.carteiracac.com/${cauda}`;
}

export interface CategoriaCompeticao {
  id: string;
  competicaoId: string;
  nome: string;
  descricao: string | null;
  regras: string | null;
  dataInicio: string | null;
  dataFim: string | null;
  ordenamento: Ordenamento;
  criadoEm: string;
  atualizadoEm: string;
  totalResultados?: number;
}

export interface ResultadoCompeticao {
  id: string;
  cpf: string;
  nome: string;
  pontuacao: number;
  usuarioId: string | null;
  origemNome: string;
  observacao: string | null;
  criadoEm: string;
  posicao?: number;
}

export interface PreviaAtirador {
  cpf: string;
  nome: string | null;
  origem: 'APP' | 'SHOOTING_HOUSE' | 'NAO_ENCONTRADO';
}

// ------------------------------------------------------------ contatos do site
export interface Contato {
  id: string;
  nome: string;
  telefone: string;
  assunto: string;
  mensagem: string;
  tratado: boolean;
  criadoEm: string;
}
export interface ListaContatos {
  contatos: Contato[];
  naoTratados: number;
}

// ------------------------------------------------------------- despachante

export type TipoServicoDespachante =
  | 'CADASTRO_RENOVACAO_IBAMA'
  | 'AQUISICAO_TRANSFERENCIA'
  | 'POSSE_PF'
  | 'PORTE_PF'
  | 'RENOVACAO_CRAF'
  | 'EMISSAO_GUIA';
export type StatusProcesso =
  | 'aguardando_pagamento'
  | 'pago'
  | 'em_andamento'
  | 'concluido'
  | 'cancelado';

export interface ProcessoAdmin {
  id: string;
  tipoServico: TipoServicoDespachante;
  status: StatusProcesso;
  valorCentavos: number;
  armaNome: string | null;
  invoiceUrl: string | null;
  criadoEm: string;
  atualizadoEm: string;
  usuario: { id: string; nome: string; email: string; cpf: string; celular: string | null };
}

export interface ListaProcessosDespachante {
  processos: ProcessoAdmin[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
}

export const ROTULO_SERVICO_DESPACHANTE: Record<TipoServicoDespachante, string> = {
  CADASTRO_RENOVACAO_IBAMA: 'Cadastro / Renovação IBAMA',
  AQUISICAO_TRANSFERENCIA: 'Aquisição / Transferência (CAC)',
  POSSE_PF: 'Posse - Polícia Federal',
  PORTE_PF: 'Porte - Polícia Federal',
  RENOVACAO_CRAF: 'Renovação de CRAF',
  EMISSAO_GUIA: 'Emissão de Guia',
};

export const ROTULO_STATUS_PROCESSO: Record<StatusProcesso, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pago',
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

export interface ServicoConfigAdmin {
  tipo: TipoServicoDespachante;
  nome: string;
  descricao: string;
  unidade: string;
  gruCentavos: number;
  servicoCentavos: number;
  precoCentavos: number;
  ativo: boolean;
}

export interface ListaServicosConfig {
  servicos: ServicoConfigAdmin[];
}

// ------------------------------------------------- despachante dinâmico (CRUD)

export type TipoCampoDespachante = 'ARQUIVO' | 'TEXTO' | 'CHECKBOX' | 'SENHA_GOV';

export const ROTULO_TIPO_CAMPO: Record<TipoCampoDespachante, string> = {
  ARQUIVO: 'Documento (upload)',
  TEXTO: 'Texto',
  CHECKBOX: 'Confirmação (checkbox)',
  SENHA_GOV: 'CPF + senha gov.br',
};

export interface CampoDespachante {
  id: string;
  servicoId: string;
  tipo: TipoCampoDespachante;
  nome: string;
  descricao: string | null;
  obrigatorio: boolean;
  ordem: number;
  ativo: boolean;
}

/** Faixa de preço por quantidade/filiação de um serviço (ver backend). */
export interface FaixaPrecoDespachante {
  qtdMin: number;
  precoCentavos: number;
  precoFiliadoCentavos: number;
}

export interface ServicoDespachanteAdmin {
  id: string;
  codigo: string;
  nome: string;
  subtitulo: string | null;
  descricao: string;
  comoFunciona: string | null;
  icone: string;
  gruCentavos: number;
  servicoCentavos: number;
  precoCentavos: number;
  unidade: string;
  porArma: boolean;
  ativo: boolean;
  ordem: number;
  mensagemWhatsappInicio: string | null;
  termoAceite: string | null;
  campos: CampoDespachante[];
  /** Preços diferenciados (vazio = usa GRU + honorário para todos). */
  faixas: FaixaPrecoDespachante[];
}

export type PapelStatusDespachante =
  | 'INICIAL'
  | 'PAGO'
  | 'AGUARDANDO_DOC'
  | 'EM_ANALISE'
  | 'NORMAL'
  | 'FINAL'
  | 'CANCELADO';

export const ROTULO_PAPEL_STATUS: Record<PapelStatusDespachante, string> = {
  INICIAL: 'Inicial (aguardando pagamento)',
  PAGO: 'Pago',
  AGUARDANDO_DOC: 'Aguardando documentação',
  EM_ANALISE: 'Em análise',
  NORMAL: 'Andamento (normal)',
  FINAL: 'Final (encerra)',
  CANCELADO: 'Cancelado',
};

export interface StatusDespachante {
  id: string;
  codigo: string;
  label: string;
  cor: string;
  icone: string | null;
  papel: PapelStatusDespachante;
  ordem: number;
  ativo: boolean;
}

export interface CatalogoDespachante {
  servicos: ServicoDespachanteAdmin[];
  status: StatusDespachante[];
}

export interface ValorCampoDespachante {
  id: string;
  campoId: string | null;
  tipo: string;
  nome: string | null;
  mime: string | null;
  tamanho: number | null;
  valorTexto: string | null;
  valorCpf: string | null;
  temArquivo: boolean;
  preenchido: boolean;
  origem: string;
  final: boolean;
  status: string;
  motivo: string | null;
  criadoEm: string;
}

export interface ProgressoDespachante {
  totalObrigatorios: number;
  preenchidosObrigatorios: number;
  completo: boolean;
  faltantes: { id: string; nome: string; tipo: string }[];
}

export interface ProcessoDespachanteDetalhe {
  id: string;
  tipoServico: string;
  servicoNome: string;
  status: string;
  statusLabel: string;
  statusCor: string;
  valorCentavos: number;
  armaNome: string | null;
  invoiceUrl: string | null;
  observacao: string | null;
  criadoEm: string;
  atualizadoEm: string;
  usuario: { id: string; nome: string; email: string; cpf: string; celular: string | null };
  campos: CampoDespachante[];
  valores: ValorCampoDespachante[];
  progresso: ProgressoDespachante | null;
  statusDisponiveis: StatusDespachante[];
}

// --------------------------------------------------------------- filiações

export type StatusFiliacao =
  | 'pendente_pagamento'
  | 'ativa'
  | 'suspensa'
  | 'vencida'
  | 'cancelada';

export const ROTULO_STATUS_FILIACAO: Record<StatusFiliacao, string> = {
  pendente_pagamento: 'Aguardando pagamento',
  ativa: 'Ativa',
  suspensa: 'Suspensa',
  vencida: 'Vencida',
  cancelada: 'Cancelada',
};

export interface FiliacaoAdmin {
  id: string;
  numeroFiliacao: string | null;
  status: StatusFiliacao;
  origem: string;
  nomeCompleto: string;
  cpf: string;
  endereco: {
    cep: string | null;
    logradouro: string | null;
    numero: string | null;
    complemento: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
  };
  docTipo: string | null;
  documentacaoCompleta: boolean;
  valorCentavos: number;
  invoiceUrl: string | null;
  vigenteAte: string;
  criadoEm: string;
  atualizadoEm: string;
  usuario: { id: string; nome: string; email: string; cpf: string; celular: string | null };
}

export interface ListaFiliacoes {
  itens: FiliacaoAdmin[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
}

/** Detalhe = FiliacaoAdmin + referências de documento/certificado. */
export interface FiliacaoDetalhe extends FiliacaoAdmin {
  docArquivoId: string | null;
  certificadoUrl: string | null;
  verificacaoUrl: string | null;
}

export interface ConteudoLiga {
  titulo: string;
  subtitulo: string;
  vantagens: string[];
  credibilidade: string;
  termos: string;
}

export interface ConfigFiliacaoAdmin {
  valorCentavos: number;
  ativo: boolean;
  nomeLiga: string;
  logoUrl: string | null;
  conteudo: ConteudoLiga;
  mesesVinculo: number;
}

/** Resposta pública da verificação de uma filiação (destino do QR). */
export interface VerificacaoFiliacao {
  valido: boolean;
  numeroFiliacao?: string | null;
  nome?: string;
  cpf?: string;
  status?: StatusFiliacao;
  vigenteAte?: string;
  nomeLiga: string;
}

// ------------------------------------------------------------- marketplace
export type StatusAnuncio = 'PENDENTE' | 'APROVADO' | 'PAUSADO' | 'VENDIDO' | 'REJEITADO';

export const ROTULO_STATUS_ANUNCIO: Record<StatusAnuncio, string> = {
  PENDENTE: 'Pendente',
  APROVADO: 'Aprovado',
  PAUSADO: 'Pausado',
  VENDIDO: 'Vendido',
  REJEITADO: 'Reprovado',
};

export interface AnuncioAdmin {
  id: string;
  categoria: string;
  subcategoria: string | null;
  estadoUso: string;
  precoCentavos: number | null;
  uf: string;
  cidade: string;
  titulo: string;
  descricao: string;
  status: StatusAnuncio;
  motivoRejeicao: string | null;
  destaqueAte: string | null;
  criadoEm: string;
  fotos: string[];
  loja: { id: string; nome: string; verificada: boolean; ativo: boolean } | null;
  /** Só o backoffice vê os dados do vendedor. */
  vendedor: { id: string; nome: string; email: string; celular: string | null } | null;
}

export interface ListaAnunciosAdmin {
  anuncios: AnuncioAdmin[];
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
}

export interface MetricasMarket {
  total: number;
  pendentes: number;
  destacados: number;
  porStatus: Record<string, number>;
}

export interface LojaAdmin {
  id: string;
  nome: string;
  descricao: string | null;
  logoUploadId: string | null;
  site: string | null;
  whatsapp: string | null;
  uf: string | null;
  cidade: string | null;
  verificada: boolean;
  ativo: boolean;
  criadoEm: string;
  usuario: { id: string; nome: string; email: string };
  _count: { anuncios: number };
}

export interface DenunciaAdmin {
  id: string;
  anuncioId: string | null;
  conversaId: string | null;
  motivo: string;
  tratada: boolean;
  criadoEm: string;
  denunciante: { id: string; nome: string; email: string } | null;
}

export interface ConfigAsaasAdmin {
  ambiente: 'sandbox' | 'producao';
  apiKeyDefinida: boolean;
  apiKeyDica: string;
  webhookTokenDefinido: boolean;
  webhookTokenDica: string;
  webhookUrl: string;
}

// --------------------------------------------------------- provas da liga
export type AbrangenciaProva = 'NACIONAL' | 'ESPECIFICA' | 'TODOS' | 'ENTIDADE';

export const ROTULO_ABRANGENCIA: Record<AbrangenciaProva, string> = {
  NACIONAL: 'Nacional (todo filiado ativo)',
  ESPECIFICA: 'Entidades específicas (filiados)',
  TODOS: 'Aberta a todos (qualquer usuário)',
  ENTIDADE: 'Entidade (sem exigir filiação)',
};

/** Abrangências que exigem escolher ao menos uma entidade. */
export const ABRANGENCIAS_COM_ENTIDADE: AbrangenciaProva[] = ['ESPECIFICA', 'ENTIDADE'];

export type CategoriaArmamento = 'PISTOLA' | 'REVOLVER' | 'CARABINA' | 'FUZIL' | 'ESPINGARDA';

export const ROTULO_CATEGORIA_ARMAMENTO: Record<CategoriaArmamento, string> = {
  PISTOLA: 'Pistola',
  REVOLVER: 'Revólver',
  CARABINA: 'Carabina',
  FUZIL: 'Fuzil',
  ESPINGARDA: 'Espingarda',
};

export type StatusInscricaoProva = 'PENDENTE_PAGAMENTO' | 'PAGA' | 'CANCELADA';

export const ROTULO_STATUS_INSCRICAO: Record<StatusInscricaoProva, { rotulo: string; classe: string }> = {
  PENDENTE_PAGAMENTO: { rotulo: 'Aguardando pagamento', classe: 'rascunho' },
  PAGA: { rotulo: 'Paga', classe: 'ok' },
  CANCELADA: { rotulo: 'Cancelada', classe: 'inativo' },
};

export type StatusUploadExecucao = 'PENDENTE' | 'ENVIANDO' | 'CONCLUIDO' | 'ERRO';

export const ROTULO_STATUS_UPLOAD: Record<StatusUploadExecucao, string> = {
  PENDENTE: 'Upload pendente',
  ENVIANDO: 'Enviando vídeo…',
  CONCLUIDO: 'Vídeo enviado',
  ERRO: 'Erro no upload',
};

export type StatusModeracaoProva = 'PENDENTE' | 'ACEITO' | 'REJEITADO';

export const ROTULO_STATUS_MODERACAO: Record<StatusModeracaoProva, { rotulo: string; classe: string }> = {
  PENDENTE: { rotulo: 'Em moderação', classe: 'rascunho' },
  ACEITO: { rotulo: 'Aprovada', classe: 'ok' },
  REJEITADO: { rotulo: 'Rejeitada', classe: 'inativo' },
};

export interface ProvaLiga {
  id: string;
  nome: string;
  descricao: string | null;
  bannerUrl: string | null;
  regras: string | null;
  abrangencia: AbrangenciaProva;
  valorPacoteCentavos: number | null;
  dataInicio: string;
  dataFim: string;
  ativo: boolean;
  disponivel: boolean;
  entidadeIds: string[];
  totalModalidades: number;
  totalInscricoes: number;
  modalidades?: ModalidadeProva[];
  criadoEm: string;
}

export interface ModalidadeProva {
  id: string;
  provaId: string;
  nome: string;
  descricao: string | null;
  regras: string | null;
  ordenamento: Ordenamento;
  categoriaArmamento: CategoriaArmamento;
  calibresPermitidos: string[];
  distanciaMetros: number | null;
  valorCentavos: number;
  permiteMultiplasInscricoes: boolean;
  dataInicio: string | null;
  dataFim: string | null;
  /** Modelo de alvo (catálogo) usado p/ pontuar as execuções. Null = genérico. */
  modeloAlvoId: string | null;
  totalInscricoes: number;
}

// ---------------------------------------------------- modelos de alvo (catálogo)
export type TipoZonaAlvo = 'PONTUACAO' | 'PUNICAO';
export type FormaZonaAlvo = 'CIRCULO' | 'ELIPSE' | 'RETANGULO' | 'POLIGONO';
export type RegraLinhaAlvo = 'MAIOR' | 'MENOR' | 'INTERNA' | 'EXTERNA';

export const ROTULO_REGRA_LINHA: Record<RegraLinhaAlvo, string> = {
  MAIOR: 'Vale a MAIOR pontuação',
  MENOR: 'Vale a MENOR pontuação',
  INTERNA: 'Vale a zona mais INTERNA',
  EXTERNA: 'Vale a zona mais EXTERNA',
};

/** Ponto normalizado 0..1 (x por largura, y por altura da foto de referência). */
export interface PontoNorm {
  x: number;
  y: number;
}

/** Geometria de uma zona (coords normalizadas 0..1). Círculo: raio por LARGURA.
 *  `raioCanto` (retângulo/polígono) = arredondamento dos cantos, por LARGURA. */
export type GeomZona =
  | { cx: number; cy: number; r: number }
  | { cx: number; cy: number; rx: number; ry: number }
  | { x: number; y: number; w: number; h: number; raioCanto?: number }
  | { pontos: PontoNorm[]; raioCanto?: number };

export interface ZonaAlvo {
  id: string;
  tipo: TipoZonaAlvo;
  valor: number;
  forma: FormaZonaAlvo;
  geom: GeomZona;
  /** Z-order: maior = por cima (zona interna vence quando sobrepõe). */
  ordem: number;
}

export interface ModeloAlvo {
  id: string;
  nome: string;
  descricao: string | null;
  referenciaUrl: string | null;
  larguraMm: number | null;
  alturaMm: number | null;
  bordaPontos: PontoNorm[] | null;
  bordaRaioCanto: number | null;
  regraLinha: RegraLinhaAlvo;
  zonas: ZonaAlvo[];
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
  totalModalidades: number;
}

/** Sugestão da IA (Gemini) para a foto do alvo — formato de `geminiContagem`. */
export interface AnaliseAlvo {
  disparos: { regiao: string; pontos: number; x: number; y: number }[];
  quantidade: number;
  pontuacaoTotal: number;
  observacao?: string;
}

export interface ExecucaoProva {
  id: string;
  inscricaoId: string;
  identificadorAuditoria: string;
  realizadaEm: string | null;
  youtubeVideoId: string | null;
  youtubeUrl: string | null;
  statusUpload: StatusUploadExecucao;
  /** Plano B: há vídeo guardado no servidor (servido por /api/admin/execucoes/:id/video). */
  temVideoServidor: boolean;
  videoCompactado: boolean;
  alvoUploadId: string | null;
  geminiContagem: unknown | null;
  geminiPontuacao: number | null;
  /** Marcação do moderador (alinhamento + disparos + total) — formato MarcacaoAlvo. */
  marcacaoAlvo: { cantos: { x: number; y: number }[]; disparos: { x: number; y: number; valor: number; regiao: string }[]; total: number } | null;
  statusModeracao: StatusModeracaoProva;
  pontuacaoFinal: number | null;
  justificativa: string | null;
  moderadorId: string | null;
  moderadoEm: string | null;
  criadoEm: string;
}

export interface InscricaoProva {
  id: string;
  provaId: string;
  modalidadeId: string;
  modalidadeNome: string;
  usuarioId: string;
  usuarioNome: string;
  armaId: string;
  armaEspecie: string | null;
  armaCalibre: string | null;
  armaNumeroSerie: string | null;
  crafNumero: string | null;
  status: StatusInscricaoProva;
  valorCentavos: number;
  invoiceUrl: string | null;
  pagoEm: string | null;
  criadoEm: string;
  execucao: ExecucaoProva | null;
}

/** Item da fila de moderação: execução + contexto da prova/inscrição. */
export interface ExecucaoModeracao extends ExecucaoProva {
  provaId: string;
  provaNome: string;
  modalidadeNome: string;
  modeloAlvoId: string | null;
  ordenamento: Ordenamento;
  usuarioNome: string;
  armaEspecie: string | null;
  armaCalibre: string | null;
  crafNumero: string | null;
  inscricaoId: string;
}

export interface LinhaRankingModalidade {
  usuarioId: string;
  nome: string;
  pontuacao: number;
  posicao: number;
  execucaoId: string | null;
}
