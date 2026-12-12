// Homografia projetiva (3x3) a partir de 4 correspondências de pontos — usada p/
// o encaixe em perspectiva do overlay e p/ mapear os disparos ao referencial do
// alvo (corrige inclinação + profundidade/trapézio).
export type Mat3 = number[]; // 9 valores row-major [a,b,c, d,e,f, g,h,i]
export interface Pt {
  x: number;
  y: number;
}

// Resolve H tal que H·src_i ≈ dst_i (i=0..3). Incógnitas [a..h], i=1.
export function homografia(src: Pt[], dst: Pt[]): Mat3 {
  const A: number[][] = [];
  const b: number[] = [];
  for (let k = 0; k < 4; k++) {
    const { x, y } = src[k];
    const { x: X, y: Y } = dst[k];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  }
  const h = resolver(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

// Eliminação de Gauss com pivotamento parcial (sistema n×n).
function resolver(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col] || 1e-9;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / d;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-9));
}

export function aplicar(H: Mat3, p: Pt): Pt {
  const x = H[0] * p.x + H[1] * p.y + H[2];
  const y = H[3] * p.x + H[4] * p.y + H[5];
  const w = H[6] * p.x + H[7] * p.y + H[8] || 1e-9;
  return { x: x / w, y: y / w };
}

export function inversa(H: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = H;
  const C00 = e * i - f * h,
    C01 = -(d * i - f * g),
    C02 = d * h - e * g,
    C10 = -(b * i - c * h),
    C11 = a * i - c * g,
    C12 = -(a * h - b * g),
    C20 = b * f - c * e,
    C21 = -(a * f - c * d),
    C22 = a * e - b * d;
  const det = a * C00 + b * C01 + c * C02 || 1e-9;
  // Adjugata (transposta dos cofatores) / det.
  return [C00 / det, C10 / det, C20 / det, C01 / det, C11 / det, C21 / det, C02 / det, C12 / det, C22 / det];
}

// Cantos do quadrado unitário na ordem TL, TR, BR, BL.
export const QUAD_UNIT: Pt[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

// Mapeia um ponto da foto (frações) p/ o referencial canônico do alvo [0..1]²,
// dado o quadrilátero `cantos` (frações) onde o alvo aparece na foto.
export function paraCanonico(cantos: Pt[], p: Pt): Pt {
  const H = homografia(QUAD_UNIT, cantos); // unit -> foto
  return aplicar(inversa(H), p); // foto -> unit
}

// Centro do alvo (centro canônico 0.5,0.5) projetado na foto — ponto de mira real.
export function centroFoto(cantos: Pt[]): Pt {
  return aplicar(homografia(QUAD_UNIT, cantos), { x: 0.5, y: 0.5 });
}

// Projeta um ponto canônico do alvo [0..1]² de volta p/ a foto (frações).
export function paraFoto(cantos: Pt[], p: Pt): Pt {
  return aplicar(homografia(QUAD_UNIT, cantos), p);
}
