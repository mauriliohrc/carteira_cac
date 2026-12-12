/** Provas da Liga como o app as recebe (rotas dedicadas /api/v1/app/provas). */

export type AbrangenciaProva = 'NACIONAL' | 'ESPECIFICA' | 'TODOS' | 'ENTIDADE';
export type Ordenamento = 'MAIOR' | 'MENOR';
export type CategoriaArmamento = 'PISTOLA' | 'REVOLVER' | 'CARABINA' | 'FUZIL' | 'ESPINGARDA';
export type StatusInscricaoProva = 'PENDENTE_PAGAMENTO' | 'PAGA' | 'CANCELADA';
export type StatusUploadExecucao = 'PENDENTE' | 'ENVIANDO' | 'CONCLUIDO' | 'ERRO';
export type StatusModeracaoProva = 'PENDENTE' | 'ACEITO' | 'REJEITADO';

/** Tipo de arma (categoriaArmamento) → rótulo + espécie correspondente no acervo. */
export const ROTULO_CATEGORIA_ARMAMENTO: Record<CategoriaArmamento, string> = {
  PISTOLA: 'Pistola',
  REVOLVER: 'Revólver',
  CARABINA: 'Carabina',
  FUZIL: 'Fuzil',
  ESPINGARDA: 'Espingarda',
};

export interface Modalidade {
  id: string;
  provaId: string;
  nome: string;
  descricao: string | null;
  regras: string | null;
  ordenamento: Ordenamento;
  categoriaArmamento: CategoriaArmamento;
  calibresPermitidos: string[];
  /** Distância do alvo em metros (regra da modalidade). Null = não informada. */
  distanciaMetros: number | null;
  valorCentavos: number;
  permiteMultiplasInscricoes: boolean;
  dataInicio: string | null;
  dataFim: string | null;
  totalInscricoes: number;
}

/** Um disparo identificado pela IA no alvo (coords normalizadas 0..1). */
export interface DisparoAlvo {
  regiao: string;
  pontos: number;
  x: number;
  y: number;
}

/** Análise do alvo pela IA (sugestão). */
export interface AnaliseAlvo {
  disparos: DisparoAlvo[];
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
  temVideoServidor: boolean;
  videoCompactado: boolean;
  alvoUploadId: string | null;
  geminiContagem: AnaliseAlvo | null;
  geminiPontuacao: number | null;
  statusModeracao: StatusModeracaoProva;
  pontuacaoFinal: number | null;
  justificativa: string | null;
  criadoEm: string;
}

export interface Inscricao {
  id: string;
  provaId: string;
  modalidadeId: string;
  modalidadeNome: string | null;
  usuarioId: string;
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

export interface Prova {
  id: string;
  nome: string;
  descricao: string | null;
  bannerUrl: string | null;
  regras: string | null;
  abrangencia: AbrangenciaProva;
  valorPacoteCentavos: number | null;
  dataInicio: string;
  dataFim: string;
  modalidades: Modalidade[];
  minhasInscricoes: Inscricao[];
}

export interface LinhaRankingProva {
  usuarioId: string;
  nome: string;
  pontuacao: number;
  posicao: number;
}

export interface RankingModalidade {
  modalidade: Modalidade;
  ranking: LinhaRankingProva[];
}

/** Resposta ao iniciar a execução (abre a sessão de upload do vídeo). */
export interface InicioExecucao {
  execucao: ExecucaoProva;
  /** URL de upload resumable do YouTube; null quando cai no plano B (servidor). */
  uploadUrl: string | null;
  identificadorAuditoria: string;
}
