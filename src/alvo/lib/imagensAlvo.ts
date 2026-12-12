// Miniaturas reais dos alvos (fotos de produto), em assets/alvos.
// 'personalizado' não tem foto — cai no contorno vetorial (MiniaturaMolde).
// Usa require() (convenção do carteira p/ assets de imagem).
import type { MoldeId } from './moldes';

export const IMAGENS_ALVO: Partial<Record<MoldeId, number>> = {
  humanoide_pf: require('../../../assets/alvos/humanoide_pf.jpg'),
  quatro_cores: require('../../../assets/alvos/quatro_cores.jpg'),
  ipsc: require('../../../assets/alvos/ipsc.jpg'),
  refem: require('../../../assets/alvos/refem.jpg'),
  zumbi: require('../../../assets/alvos/zumbi.jpg'),
  precisao_25: require('../../../assets/alvos/precisao_25.jpg'),
  precisao_50: require('../../../assets/alvos/precisao_50.jpg'),
  linade_cbc: require('../../../assets/alvos/linade_cbc.jpg'),
  javali: require('../../../assets/alvos/javali.jpg'),
  cervo: require('../../../assets/alvos/cervo.jpg'),
  zeragem: require('../../../assets/alvos/zeragem.jpg'),
};
