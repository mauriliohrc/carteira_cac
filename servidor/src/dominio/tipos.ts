// "Enums" do domínio modelados como uniões de string (portável para qualquer
// banco). A validação de fato acontece com os schemas Zod em `validacao.ts`.

export type TipoEntidade = 'CLUBE' | 'LIGA' | 'FEDERACAO';
export const TIPOS_ENTIDADE: TipoEntidade[] = ['CLUBE', 'LIGA', 'FEDERACAO'];

export type PapelAdmin = 'SUPER_ADMIN' | 'SUPORTE';
export const PAPEIS_ADMIN: PapelAdmin[] = ['SUPER_ADMIN', 'SUPORTE'];

export type PapelEntidade = 'ADMIN_ENTIDADE' | 'OPERADOR';
export const PAPEIS_ENTIDADE: PapelEntidade[] = ['ADMIN_ENTIDADE', 'OPERADOR'];

export type StatusNoticia = 'RASCUNHO' | 'PUBLICADA';
export const STATUS_NOTICIA: StatusNoticia[] = ['RASCUNHO', 'PUBLICADA'];

export type TipoMidia = 'IMAGEM' | 'YOUTUBE';
export const TIPOS_MIDIA: TipoMidia[] = ['IMAGEM', 'YOUTUBE'];

export type PlataformaPush = 'IOS' | 'ANDROID';
export const PLATAFORMAS_PUSH: PlataformaPush[] = ['IOS', 'ANDROID'];

/** Sentido do ranking de uma categoria de competição. */
export type Ordenamento = 'MAIOR' | 'MENOR';
export const ORDENAMENTOS: Ordenamento[] = ['MAIOR', 'MENOR'];

// ----------------------------------------------------------- provas da liga
/** Abrangência de uma prova da liga. NACIONAL = qualquer filiado ativo;
 *  ESPECIFICA = filiado ativo E vinculado a uma das entidades selecionadas. */
export type AbrangenciaProva = 'NACIONAL' | 'ESPECIFICA';
export const ABRANGENCIAS_PROVA: AbrangenciaProva[] = ['NACIONAL', 'ESPECIFICA'];

/** Categoria de armamento exigida por uma modalidade. Casa com a `especie` da
 *  arma no app (Pistola/Revólver/Carabina/Fuzil/Espingarda). */
export type CategoriaArmamento = 'PISTOLA' | 'REVOLVER' | 'CARABINA' | 'FUZIL' | 'ESPINGARDA';
export const CATEGORIAS_ARMAMENTO: CategoriaArmamento[] = [
  'PISTOLA',
  'REVOLVER',
  'CARABINA',
  'FUZIL',
  'ESPINGARDA',
];

/** Status de pagamento de uma inscrição em modalidade. */
export type StatusInscricaoProva = 'PENDENTE_PAGAMENTO' | 'PAGA' | 'CANCELADA';
export const STATUS_INSCRICAO_PROVA: StatusInscricaoProva[] = [
  'PENDENTE_PAGAMENTO',
  'PAGA',
  'CANCELADA',
];

/** Estado do upload do vídeo da execução para o YouTube. */
export type StatusUploadExecucao = 'PENDENTE' | 'ENVIANDO' | 'CONCLUIDO' | 'ERRO';
export const STATUS_UPLOAD_EXECUCAO: StatusUploadExecucao[] = [
  'PENDENTE',
  'ENVIANDO',
  'CONCLUIDO',
  'ERRO',
];

/** Moderação da execução: pendente até o admin aceitar/rejeitar (com justificativa). */
export type StatusModeracaoProva = 'PENDENTE' | 'ACEITO' | 'REJEITADO';
export const STATUS_MODERACAO_PROVA: StatusModeracaoProva[] = ['PENDENTE', 'ACEITO', 'REJEITADO'];

export type TipoAlvoPush = 'TODOS' | 'ENTIDADE' | 'USUARIO' | 'INATIVOS';

/** Janela, em minutos, para considerar um usuário "online" agora. */
export const JANELA_ONLINE_MIN = 5;

export type EscopoAutenticacao = 'ADMIN' | 'ENTIDADE' | 'APP';

/** Quem está autenticado numa requisição. */
export interface Autenticado {
  id: string;
  escopo: EscopoAutenticacao;
  papel?: PapelAdmin | PapelEntidade;
  /** Presente apenas quando escopo === 'ENTIDADE'. */
  entidadeId?: string;
}
