// Moldes de alvo. Cada molde é um CONTORNO declarativo (não o alvo completo):
// desenhado a partir de um centro e de um raio de referência `r` que o usuário
// encaixa sobre o alvo real na foto. `r` define a escala (raioRef) usada no
// diagnóstico — tudo é medido em frações do raio, independente do enquadramento.
import type { MaterialCommunityIcons } from '@expo/vector-icons';

export type MoldeId =
  | 'humanoide_pf'
  | 'ipsc'
  | 'refem'
  | 'zumbi'
  | 'precisao_25'
  | 'precisao_50'
  | 'quatro_cores'
  | 'linade_cbc'
  | 'javali'
  | 'cervo'
  | 'zeragem'
  | 'personalizado';

type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

export type CategoriaMolde = 'silhueta' | 'precisao' | 'caca' | 'zeragem' | 'custom';

// Forma do contorno. Todas as medidas são MÚLTIPLOS de `r` (o raio de referência),
// de modo que o desenho escala uniformemente com o encaixe do usuário.
export type FormaMolde =
  // Bullseye: círculos concêntricos (raios como múltiplos de r; r é o 1º/miolo).
  | { tipo: 'aneis'; raios: number[] }
  // Silhueta/animal: contorno paramétrico + zona central (círculo r).
  // largura/altura = caixa do contorno em unidades de r (p/ o pré-encaixe).
  | { tipo: 'silhueta'; desenho: 'humanoide' | 'ipsc' | 'animal'; largura: number; altura: number }
  // Zeragem: cruz + grade quadrada (lado = `lado` * r, em unidades de r).
  | { tipo: 'grade'; lado: number }
  // Personalizado: um único círculo de raio r (a região central do alvo).
  | { tipo: 'circulo' };

export interface Molde {
  id: MoldeId;
  nome: string;
  descricao: string;
  icone: Icone;
  categoria: CategoriaMolde;
  forma: FormaMolde;
  // Instrução do passo de encaixe: o que o círculo/zona `r` deve casar no alvo real.
  ajudaEncaixe: string;
}

export const MOLDES: Record<MoldeId, Molde> = {
  // ----------------------------------------------------------------- SILHUETAS
  humanoide_pf: {
    id: 'humanoide_pf',
    nome: 'Humanoide (PF)',
    descricao: 'Silhueta padrão da Polícia Federal (laudo / CR).',
    icone: 'human',
    categoria: 'silhueta',
    forma: { tipo: 'silhueta', desenho: 'humanoide', largura: 3.6, altura: 7.6 },
    ajudaEncaixe: 'Ajuste o círculo à zona central de pontuação (centro de massa) do alvo.',
  },
  ipsc: {
    id: 'ipsc',
    nome: 'IPSC (Prático)',
    descricao: 'Silhueta de competição com zonas A/C/D.',
    icone: 'target-account',
    categoria: 'silhueta',
    forma: { tipo: 'silhueta', desenho: 'ipsc', largura: 3.4, altura: 6.4 },
    ajudaEncaixe: 'Ajuste o círculo à zona A (centro) do alvo.',
  },
  refem: {
    id: 'refem',
    nome: 'Refém / Tático',
    descricao: 'Silhueta de agressor — acerto na zona exposta.',
    icone: 'account-alert',
    categoria: 'silhueta',
    forma: { tipo: 'silhueta', desenho: 'humanoide', largura: 3.6, altura: 7.6 },
    ajudaEncaixe: 'Ajuste o círculo à zona válida de acerto (centro de massa do agressor).',
  },
  zumbi: {
    id: 'zumbi',
    nome: 'Zumbi',
    descricao: 'Silhueta temática recreativa.',
    icone: 'skull-outline',
    categoria: 'silhueta',
    forma: { tipo: 'silhueta', desenho: 'humanoide', largura: 3.6, altura: 7.6 },
    ajudaEncaixe: 'Ajuste o círculo à zona central de pontuação do alvo.',
  },
  // -------------------------------------------------------------- PRECISÃO
  precisao_25: {
    id: 'precisao_25',
    nome: 'Precisão 25m',
    descricao: 'Bullseye ISSF/CBTT para 25 metros.',
    icone: 'target',
    categoria: 'precisao',
    forma: { tipo: 'aneis', raios: [1, 1.9, 2.9, 4] },
    ajudaEncaixe: 'Ajuste o círculo ao miolo preto (área central de visada) do alvo.',
  },
  precisao_50: {
    id: 'precisao_50',
    nome: 'Precisão 50m',
    descricao: 'Bullseye ISSF/CBTT para 50 metros.',
    icone: 'target',
    categoria: 'precisao',
    forma: { tipo: 'aneis', raios: [1, 2.1, 3.4, 4.8] },
    ajudaEncaixe: 'Ajuste o círculo ao miolo preto (área central de visada) do alvo.',
  },
  quatro_cores: {
    id: 'quatro_cores',
    nome: 'Alvo 4 Cores',
    descricao: 'Alvo de percepção com anéis coloridos.',
    icone: 'palette',
    categoria: 'precisao',
    forma: { tipo: 'aneis', raios: [1, 2, 3, 4] },
    ajudaEncaixe: 'Ajuste o círculo ao círculo central (fim da cor do meio) do alvo.',
  },
  linade_cbc: {
    id: 'linade_cbc',
    nome: 'LINADE / CBC .22',
    descricao: 'Bullseye de liga para carabina .22.',
    icone: 'bullseye',
    categoria: 'precisao',
    forma: { tipo: 'aneis', raios: [1, 1.9, 3] },
    ajudaEncaixe: 'Ajuste o círculo ao miolo preto do alvo.',
  },
  // ------------------------------------------------------------------- CAÇA
  javali: {
    id: 'javali',
    nome: 'Javali',
    descricao: 'Figura de javali com zona vital.',
    icone: 'pig',
    categoria: 'caca',
    forma: { tipo: 'silhueta', desenho: 'animal', largura: 5, altura: 3.4 },
    ajudaEncaixe: 'Ajuste o círculo à zona vital (pulmão/coração) do animal.',
  },
  cervo: {
    id: 'cervo',
    nome: 'Cervo',
    descricao: 'Figura de cervo com zona vital.',
    icone: 'paw',
    categoria: 'caca',
    forma: { tipo: 'silhueta', desenho: 'animal', largura: 5, altura: 4 },
    ajudaEncaixe: 'Ajuste o círculo à zona vital (pulmão/coração) do animal.',
  },
  // --------------------------------------------------------------- ZERAGEM
  zeragem: {
    id: 'zeragem',
    nome: 'Zeragem / Grade',
    descricao: 'Grade de regulagem de luneta/red dot (MRAD/MOA).',
    icone: 'crosshairs-gps',
    categoria: 'zeragem',
    forma: { tipo: 'grade', lado: 6 },
    ajudaEncaixe: 'Ajuste a grade ao quadriculado do alvo (centro na cruz de visada).',
  },
  // ----------------------------------------------------------- PERSONALIZADO
  personalizado: {
    id: 'personalizado',
    nome: 'Personalizado',
    descricao: 'Qualquer alvo — marque o centro e a região central.',
    icone: 'shape-outline',
    categoria: 'custom',
    forma: { tipo: 'circulo' },
    ajudaEncaixe: 'Posicione o centro e ajuste o círculo à região central do alvo (sem precisar tocar a borda).',
  },
};

export const LISTA_MOLDES: Molde[] = [
  MOLDES.humanoide_pf,
  MOLDES.ipsc,
  MOLDES.refem,
  MOLDES.zumbi,
  MOLDES.precisao_25,
  MOLDES.precisao_50,
  MOLDES.quatro_cores,
  MOLDES.linade_cbc,
  MOLDES.javali,
  MOLDES.cervo,
  MOLDES.zeragem,
  MOLDES.personalizado,
];

export const ROTULO_CATEGORIA: Record<CategoriaMolde, string> = {
  silhueta: 'Silhuetas',
  precisao: 'Precisão / Bullseye',
  caca: 'Caça',
  zeragem: 'Zeragem',
  custom: 'Personalizado',
};

// Ordem das seções na lista.
export const CATEGORIAS_ORDEM: CategoriaMolde[] = ['silhueta', 'precisao', 'caca', 'zeragem', 'custom'];

// Caixa do contorno (largura/altura em unidades de r) — usada no pré-encaixe.
export function caixaMolde(f: FormaMolde): { largura: number; altura: number } {
  switch (f.tipo) {
    case 'aneis': {
      const rmax = Math.max(...f.raios);
      return { largura: 2 * rmax, altura: 2 * rmax };
    }
    case 'silhueta':
      return { largura: f.largura, altura: f.altura };
    case 'grade':
      return { largura: f.lado, altura: f.lado };
    case 'circulo':
      return { largura: 2, altura: 2 };
  }
}

// Raio de referência inicial (fração da LARGURA da área) para o PRÉ-ENCAIXE:
// escolhe `r` para o contorno ocupar ~72% da área, limitado por largura e altura.
// `boxProp` = altura/largura da área da imagem exibida.
export function raioRefPadrao(molde: Molde, boxProp: number): number {
  const { largura, altura } = caixaMolde(molde.forma);
  const porLargura = 0.8 / largura; // fração de W
  const porAltura = (0.72 * boxProp) / altura; // limite de altura convertido p/ fração de W
  return Math.max(0.04, Math.min(porLargura, porAltura));
}
