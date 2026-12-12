// Áreas de objetivo (ponto de mira) por alvo, em coordenadas canônicas do alvo
// (fração 0..1, x→direita, y→baixo) — calibradas manualmente sobre cada imagem.
// Alvos com mais de uma área geram diagnóstico SEPARADO por zona: cada disparo é
// atribuído à área mais próxima. 'personalizado' não entra (centro manual = 0.5,0.5).
import type { MoldeId } from './moldes';
import type { Ponto } from './diagnostico';

export const ZONAS_ALVO: Partial<Record<MoldeId, Ponto[]>> = {
  humanoide_pf: [{ x: 0.484, y: 0.451 }, { x: 0.484, y: 0.112 }],
  quatro_cores: [{ x: 0.348, y: 0.295 }, { x: 0.644, y: 0.294 }, { x: 0.35, y: 0.705 }, { x: 0.646, y: 0.704 }],
  ipsc: [{ x: 0.495, y: 0.371 }],
  refem: [{ x: 0.411, y: 0.253 }],
  zumbi: [{ x: 0.513, y: 0.208 }, { x: 0.497, y: 0.49 }],
  precisao_25: [{ x: 0.499, y: 0.608 }],
  precisao_50: [{ x: 0.5, y: 0.5 }],
  linade_cbc: [
    { x: 0.196, y: 0.256 }, { x: 0.35, y: 0.258 }, { x: 0.5, y: 0.255 }, { x: 0.65, y: 0.253 }, { x: 0.798, y: 0.259 },
    { x: 0.197, y: 0.435 }, { x: 0.348, y: 0.438 }, { x: 0.498, y: 0.436 }, { x: 0.647, y: 0.435 }, { x: 0.798, y: 0.435 },
    { x: 0.275, y: 0.683 }, { x: 0.725, y: 0.68 },
  ],
  javali: [{ x: 0.43, y: 0.518 }],
  cervo: [{ x: 0.52, y: 0.52 }],
  zeragem: [{ x: 0.5, y: 0.5 }],
};

// Áreas de objetivo do molde (fallback: centro único). Sempre >= 1 zona.
export function zonasDe(molde: MoldeId | null | undefined): Ponto[] {
  return (molde && ZONAS_ALVO[molde]) || [{ x: 0.5, y: 0.5 }];
}
