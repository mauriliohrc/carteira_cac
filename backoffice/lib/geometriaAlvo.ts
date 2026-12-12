/**
 * Geometria da marcação do alvo (roda no navegador, na moderação).
 *
 * O moderador posiciona o modelo sobre a foto via 4 cantos (quad em coords
 * NORMALIZADAS 0..1 da foto exibida). A homografia leva o quadrado unitário
 * (coords do modelo) -> esse quad. Cada ZONA vira um polígono no espaço do
 * modelo, é deformado pela homografia e o disparo (ponto) é pontuado por
 * ponto-dentro-de-polígono — vence a zona de MAIOR magnitude de valor (maior
 * pontuação ou maior punição), igual ao analisador. Sem IA, 100% determinístico.
 */
import type { GeomZona, ZonaAlvo } from './tipos';

export interface Pt {
  x: number;
  y: number;
}

/** Homografia 3x3 (row-major) que mapeia o QUADRADO UNITÁRIO -> quad (p0..p3),
 *  com p0=(0,0) p1=(1,0) p2=(1,1) p3=(0,1) do modelo. */
export function homografiaQuad(q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const dy3 = p0.y - p1.y + p2.y - p3.y;
  let a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = p1.x - p0.x; b = p3.x - p0.x; c = p0.x;
    d = p1.y - p0.y; e = p3.y - p0.y; f = p0.y;
    g = 0; h = 0;
  } else {
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
    a = p1.x - p0.x + g * p1.x; b = p3.x - p0.x + h * p3.x; c = p0.x;
    d = p1.y - p0.y + g * p1.y; e = p3.y - p0.y + h * p3.y; f = p0.y;
  }
  return [a, b, c, d, e, f, g, h, 1];
}

/** Aplica H a um ponto do modelo (u,v) -> ponto no espaço do quad. */
export function aplicarH(H: number[], u: number, v: number): Pt {
  const w = H[6] * u + H[7] * v + H[8] || 1e-9;
  return { x: (H[0] * u + H[1] * v + H[2]) / w, y: (H[3] * u + H[4] * v + H[5]) / w };
}

/** Contorno de uma zona em coords do MODELO (0..1). Círculo/elipse amostrados.
 *  `aspecto` = largura/altura da imagem de referência (p/ o círculo ficar redondo). */
export function contornoZona(g: GeomZona, aspecto: number, seg = 64): Pt[] {
  if ('r' in g) {
    const ry = g.r * aspecto; // raio normalizado pela largura -> em Y precisa do aspecto
    return Array.from({ length: seg }, (_, i) => {
      const t = (i / seg) * Math.PI * 2;
      return { x: g.cx + g.r * Math.cos(t), y: g.cy + ry * Math.sin(t) };
    });
  }
  if ('rx' in g) {
    const ry = g.ry;
    return Array.from({ length: seg }, (_, i) => {
      const t = (i / seg) * Math.PI * 2;
      return { x: g.cx + g.rx * Math.cos(t), y: g.cy + ry * Math.sin(t) };
    });
  }
  if ('pontos' in g) return g.pontos.map((p) => ({ x: p.x, y: p.y }));
  // retângulo (arredondamento ignorado no teste de contenção — diferença desprezível)
  return [
    { x: g.x, y: g.y },
    { x: g.x + g.w, y: g.y },
    { x: g.x + g.w, y: g.y + g.h },
    { x: g.x, y: g.y + g.h },
  ];
}

/** Área (aprox.) do polígono — desempate quando |valor| empata. */
function areaPoligono(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    a += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
  }
  return Math.abs(a) / 2;
}

function dentroPoligono(p: Pt, poly: Pt[]): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi) {
      dentro = !dentro;
    }
  }
  return dentro;
}

export interface Disparo extends Pt {
  valor: number;
  regiao: string;
  tipo: 'PONTUACAO' | 'PUNICAO' | 'FORA';
}

/** Zonas já convertidas em polígonos no espaço da FOTO (0..1), p/ pontuar rápido. */
export function zonasEmPoligonos(zonas: ZonaAlvo[], H: number[], aspecto: number) {
  return zonas.map((z) => ({
    zona: z,
    poly: contornoZona(z.geom, aspecto).map((p) => aplicarH(H, p.x, p.y)),
  }));
}

/** Pontua um disparo (ponto na foto, 0..1): vence a zona de maior |valor|. */
export function pontuarPonto(
  polis: { zona: ZonaAlvo; poly: Pt[] }[],
  p: Pt
): { valor: number; regiao: string; tipo: Disparo['tipo'] } {
  let melhor: { zona: ZonaAlvo; poly: Pt[] } | null = null;
  for (const c of polis) {
    if (!dentroPoligono(p, c.poly)) continue;
    if (
      melhor === null ||
      Math.abs(c.zona.valor) > Math.abs(melhor.zona.valor) ||
      (Math.abs(c.zona.valor) === Math.abs(melhor.zona.valor) &&
        areaPoligono(c.poly) < areaPoligono(melhor.poly))
    ) {
      melhor = c;
    }
  }
  if (!melhor) return { valor: 0, regiao: 'fora', tipo: 'FORA' };
  const z = melhor.zona;
  const regiao = z.tipo === 'PUNICAO' ? `punição ${z.valor}` : String(z.valor);
  return { valor: z.valor, regiao, tipo: z.tipo as Disparo['tipo'] };
}
