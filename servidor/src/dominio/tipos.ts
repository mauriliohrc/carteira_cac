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
/** Abrangência (público-alvo) de uma prova da liga.
 *  - NACIONAL: qualquer filiado ativo da liga.
 *  - ESPECIFICA: filiado ativo E vinculado a uma das entidades selecionadas.
 *  - TODOS: qualquer usuário do app (não exige filiação nem vínculo).
 *  - ENTIDADE: vinculado a uma das entidades selecionadas (NÃO exige filiação). */
export type AbrangenciaProva = 'NACIONAL' | 'ESPECIFICA' | 'TODOS' | 'ENTIDADE';
export const ABRANGENCIAS_PROVA: AbrangenciaProva[] = [
  'NACIONAL',
  'ESPECIFICA',
  'TODOS',
  'ENTIDADE',
];
/** Abrangências que exigem lista de entidades elegíveis. */
export const ABRANGENCIAS_COM_ENTIDADE: AbrangenciaProva[] = ['ESPECIFICA', 'ENTIDADE'];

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

// --------------------------------------------------- modelos de alvo (catálogo)
/** Tipo de uma zona do alvo: pontua ou pune (valor pode ser negativo/zero). */
export type TipoZonaAlvo = 'PONTUACAO' | 'PUNICAO';
export const TIPOS_ZONA_ALVO: TipoZonaAlvo[] = ['PONTUACAO', 'PUNICAO'];

/** Forma geométrica de uma zona desenhada no editor. */
export type FormaZonaAlvo = 'CIRCULO' | 'ELIPSE' | 'RETANGULO' | 'POLIGONO';
export const FORMAS_ZONA_ALVO: FormaZonaAlvo[] = ['CIRCULO', 'ELIPSE', 'RETANGULO', 'POLIGONO'];

/** Disparo na DIVISA entre zonas: qual valor conta.
 *  - MAIOR: a zona de maior pontuação (benefício da dúvida ao atirador).
 *  - MENOR: a de menor pontuação.
 *  - INTERNA: a zona mais interna (de cima na ordem).
 *  - EXTERNA: a zona mais externa (de baixo na ordem). */
export type RegraLinhaAlvo = 'MAIOR' | 'MENOR' | 'INTERNA' | 'EXTERNA';
export const REGRAS_LINHA_ALVO: RegraLinhaAlvo[] = ['MAIOR', 'MENOR', 'INTERNA', 'EXTERNA'];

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
