/**
 * Duas paletas monocromáticas com um acento verde.
 *
 * O partido é moderno e sóbrio: grafite quase-preto + off-white, com UM acento —
 * um verde limpo e vivo — usado com parcimônia (ação, estado ativo). Saiu o
 * verde-oliva "manual de campo" e o latão espalhado; o preto é o personagem, o
 * verde pontua. A hierarquia vem de tipografia, espaço e superfície.
 */

export interface Paleta {
  nome: 'claro' | 'escuro';

  fundo: string;
  superficie: string;
  superficieAlta: string;
  borda: string;
  bordaForte: string;

  texto: string;
  textoMedio: string;
  textoFraco: string;
  /** Texto sobre o preenchimento primário (botão sólido). */
  sobrePrimario: string;

  primario: string;
  primarioForte: string;
  primarioFraco: string;

  /** Latão: usado no Premium e no aviso de 30 dias. */
  latao: string;
  lataoFraco: string;

  perigo: string;
  perigoFraco: string;
  critico: string;
  criticoFraco: string;
  aviso: string;
  avisoFraco: string;
  info: string;
  infoFraco: string;

  acervoDefesa: string;
  acervoAtirador: string;
  acervoCaca: string;
  acervoColecao: string;

  sombra: string;
  /** Fundo do visualizador de documento, sempre neutro. */
  leitor: string;
}

export const PALETA_ESCURA: Paleta = {
  nome: 'escuro',

  fundo: '#0B0B0C',
  superficie: '#141416',
  superficieAlta: '#1E1E21',
  borda: '#2A2A2F',
  bordaForte: '#3A3A41',

  texto: '#F4F4F5',
  textoMedio: '#A1A1AA',
  textoFraco: '#71717A',
  sobrePrimario: '#05160C',

  primario: '#22C55E',
  primarioForte: '#4ADE80',
  primarioFraco: 'rgba(34, 197, 94, 0.14)',

  // Âmbar moderno (ex-latão): Premium e aviso de 30 dias, sem o tom "brass".
  latao: '#E0A82E',
  lataoFraco: 'rgba(224, 168, 46, 0.14)',

  perigo: '#F26A4B',
  perigoFraco: 'rgba(242, 106, 75, 0.16)',
  critico: '#F59E0B',
  criticoFraco: 'rgba(245, 158, 11, 0.16)',
  aviso: '#E0A82E',
  avisoFraco: 'rgba(224, 168, 46, 0.14)',
  info: '#60A5FA',
  infoFraco: 'rgba(96, 165, 250, 0.16)',

  acervoDefesa: '#60A5FA',
  acervoAtirador: '#22C55E',
  acervoCaca: '#D98E5A',
  acervoColecao: '#E0A82E',

  sombra: 'transparent',
  leitor: '#060607',
};

export const PALETA_CLARA: Paleta = {
  nome: 'claro',

  // Neutros frios e sem viés de cor: a personalidade vem do preto/off-white e
  // do único acento verde, não mais de oliva/latão.
  fundo: '#FFFFFF',
  superficie: '#FFFFFF',
  superficieAlta: '#F4F4F5',
  borda: '#E8E8EB',
  bordaForte: '#CACACF',

  texto: '#0B0B0C',
  textoMedio: '#52525B',
  textoFraco: '#8A8A93',
  sobrePrimario: '#FFFFFF',

  // No claro o verde do preenchimento é um tom mais fundo, para o texto branco
  // do botão contrastar (o acento continua "verde vivo" nos ícones/estados).
  primario: '#15803D',
  primarioForte: '#166534',
  primarioFraco: 'rgba(21, 128, 61, 0.10)',

  latao: '#B4821A',
  lataoFraco: 'rgba(180, 130, 26, 0.10)',

  perigo: '#DC2626',
  perigoFraco: 'rgba(220, 38, 38, 0.09)',
  critico: '#D97706',
  criticoFraco: 'rgba(217, 119, 6, 0.09)',
  aviso: '#B4821A',
  avisoFraco: 'rgba(180, 130, 26, 0.10)',
  info: '#2563EB',
  infoFraco: 'rgba(37, 99, 235, 0.09)',

  acervoDefesa: '#2563EB',
  acervoAtirador: '#15803D',
  acervoCaca: '#B45309',
  acervoColecao: '#B4821A',

  sombra: '#0B0B0C',
  leitor: '#1C1C1F',
};

export const espaco = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 36,
} as const;

/**
 * Raios concêntricos. O micro (etiqueta, chip, campo) fica reto, com ar de
 * ficha impressa; a peça grande curva o bastante para conversar com o vidro.
 */
export const raio = {
  sm: 7,
  md: 14,
  lg: 22,
  pill: 999,
} as const;

/** Fonte monoespaçada para número de série, registro e datas técnicas. */
export const MONO = 'Courier';
