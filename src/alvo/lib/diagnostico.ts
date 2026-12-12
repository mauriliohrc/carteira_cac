// Diagnóstico de fundamentos (pistola). Sem mínimo de disparos.
// Prioriza o FUNDAMENTO pela direção do grupo (carta de correção). A regulagem
// de mira entra só como OBSERVAÇÃO secundária quando o grupo está fechado e
// claramente deslocado — nunca como "seus fundamentos estão errados".
import { ZONA_FUND, ROTULO_ZONA, FUNDAMENTOS, type Zona, type FundamentoId } from './fundamentos';

export type Mao = 'destro' | 'canhoto';
export interface Ponto {
  x: number;
  y: number;
}

/** Um fundamento detectado pela votação por tiro (multi-fundamento). */
export interface FundamentoDetectado {
  fundamentoId: FundamentoId;
  zona: Zona;
  causa: string;
  peso: number; // participação 0–1 nos votos
}

/** Resultado de UMA área de objetivo (alvos com várias zonas geram vários). */
export interface ResultadoZona {
  zonaIdx: number; // índice da área de objetivo no molde
  objetivoFoto: Ponto; // posição do ponto de mira na foto (p/ marcador)
  resultado: Resultado;
}

export interface Resultado {
  tipo: 'CENTRADO' | 'FUNDAMENTO';
  titulo: string;
  resumo: string;
  zona?: Zona;
  fundamentoId?: FundamentoId;
  causa?: string;
  /** Observação: pode ser regulagem de mira (grupo fechado e deslocado). */
  notaMira?: boolean;
  /** Dispersão alta: foco em consistência. */
  dispersaoAlta?: boolean;
  /** Fundamentos detectados (principal primeiro). Pode conter mais de um quando
   *  o grupo mistura erros (ex.: baixo-esquerda E baixo-direita). Opcional p/
   *  retrocompat com sessões salvas antes do multi-fundamento. */
  fundamentos?: FundamentoDetectado[];
  centro: Ponto;
  nDisparos: number;
}

const ZONAS: Zona[] = ['DIREITA', 'CIMA_DIREITA', 'CIMA', 'CIMA_ESQUERDA', 'ESQUERDA', 'BAIXO_ESQUERDA', 'BAIXO', 'BAIXO_DIREITA'];

// Dois conjuntos de limiares:
// - RELATIVO: quando há raioRef (anel de referência marcado), tudo é medido em
//   frações do raio do anel -> independente do enquadramento da foto.
// - ABSOLUTO (fallback): frações da imagem, como antes (sessões antigas / sem anel).
const REL = {
  CENTRADO: 0.3, // deslocamento < 30% do raio do anel = no centro
  DISPERSAO_ALTA: 0.6, // raio médio > 60% do anel = grupo aberto
  MIRA_FECHADO: 0.2, // grupo bem fechado (< 20% do anel)…
  MIRA_LONGE: 1.2, // …e deslocado além do anel => pode ser mira
};
const ABS = {
  CENTRADO: 0.05,
  DISPERSAO_ALTA: 0.08,
  MIRA_FECHADO: 0.03,
  MIRA_LONGE: 0.1,
};

export function diagnosticar(objetivo: Ponto, disparos: Ponto[], mao: Mao, raioRef?: number, rotacao = 0): Resultado | null {
  const n = disparos.length;
  if (n < 1) return null;

  // Des-rotaciona um ponto p/ o referencial do alvo (quando o overlay foi girado),
  // de modo que "cima/baixo/esq/dir" sejam medidos no eixo do alvo, não da foto.
  const cr = Math.cos(rotacao), sr = Math.sin(rotacao);
  const desloc = (p: Ponto) => {
    const sx = p.x - objetivo.x;
    const sy = p.y - objetivo.y; // coords de tela (y p/ baixo)
    return { dx: sx * cr + sy * sr, dyUp: -(-sx * sr + sy * cr) }; // R(-rot), depois y p/ cima
  };

  const centro = { x: disparos.reduce((a, p) => a + p.x, 0) / n, y: disparos.reduce((a, p) => a + p.y, 0) / n };
  const sBruto = n > 1 ? disparos.reduce((a, p) => a + Math.hypot(p.x - centro.x, p.y - centro.y), 0) / n : 0;
  const dc = desloc(centro);
  const vxBruto = dc.dx;
  const vy = dc.dyUp; // y "pra cima" positivo
  const dBruto = Math.hypot(vxBruto, vy);

  // Normaliza pelo anel de referência quando disponível (raioRef > 0).
  const rel = typeof raioRef === 'number' && raioRef > 1e-4;
  const L = rel ? REL : ABS;
  const esc = rel ? raioRef! : 1;
  const s = sBruto / esc;
  const d = dBruto / esc;
  const dispersaoAlta = s > L.DISPERSAO_ALTA;

  // Grupo no centro: elogia (e só comenta consistência se estiver aberto).
  if (d < L.CENTRADO) {
    return {
      tipo: 'CENTRADO',
      titulo: dispersaoAlta ? 'Centralizado, mas aberto' : 'No alvo! Grupo centralizado',
      resumo: dispersaoAlta
        ? 'Direção ótima — agora foque em FECHAR o grupo repetindo os fundamentos de forma idêntica a cada tiro.'
        : n > 1
          ? 'Tiros no centro e agrupados. Mandou muito bem!'
          : 'Tiro no centro. Marque mais disparos para ver a tendência do grupo.',
      centro,
      dispersaoAlta,
      nDisparos: n,
    };
  }

  // Zona de um vetor (x direita, y pra cima), espelhando canhoto.
  const zonaDe = (dx: number, dyUp: number): Zona => {
    const x = mao === 'canhoto' ? -dx : dx;
    const ang = (Math.atan2(dyUp, x) * 180) / Math.PI;
    const idx = ((Math.round(ang / 45) % 8) + 8) % 8;
    return ZONAS[idx];
  };

  // Votação por tiro: cada disparo deslocado vota numa zona. Isso revela quando
  // o grupo mistura mais de um erro (ex.: baixo-esquerda E baixo-direita), em vez
  // de colapsar tudo na direção do centroide. Só com >=3 tiros (abaixo é ruído).
  const votos = new Map<Zona, number>();
  if (n >= 3) {
    for (const p of disparos) {
      const { dx, dyUp } = desloc(p);
      const dist = Math.hypot(dx, dyUp) / esc;
      if (dist < L.CENTRADO) continue; // tiro praticamente no alvo: não vota
      const z = zonaDe(dx, dyUp);
      votos.set(z, (votos.get(z) ?? 0) + 1);
    }
  }
  const totalVotos = [...votos.values()].reduce((a, b) => a + b, 0);

  // Agrega votos por fundamento (várias zonas podem mapear o mesmo), guardando a
  // zona representativa (mais votada). Fallback: direção do centroide (como antes).
  let fundamentos: FundamentoDetectado[];
  if (totalVotos > 0) {
    const agg = new Map<FundamentoId, { peso: number; zona: Zona; zonaPeso: number }>();
    for (const [z, w] of votos) {
      const f = ZONA_FUND[z].fundamentoId;
      const cur = agg.get(f);
      if (!cur) agg.set(f, { peso: w, zona: z, zonaPeso: w });
      else {
        cur.peso += w;
        if (w > cur.zonaPeso) ((cur.zona = z), (cur.zonaPeso = w));
      }
    }
    const ordenado = [...agg.values()].sort((a, b) => b.peso - a.peso);
    const limite = Math.max(2, totalVotos * 0.25); // secundário relevante
    fundamentos = [];
    for (const it of ordenado) {
      if (fundamentos.length >= 3) break;
      if (fundamentos.length >= 1 && it.peso < limite) break; // acabaram os relevantes
      fundamentos.push({ fundamentoId: ZONA_FUND[it.zona].fundamentoId, zona: it.zona, causa: ZONA_FUND[it.zona].causa, peso: it.peso / totalVotos });
    }
  } else {
    const z = zonaDe(vxBruto, vy);
    fundamentos = [{ fundamentoId: ZONA_FUND[z].fundamentoId, zona: z, causa: ZONA_FUND[z].causa, peso: 1 }];
  }

  const principal = fundamentos[0];
  const notaMira = n >= 4 && s < L.MIRA_FECHADO && d > L.MIRA_LONGE;
  const multi = fundamentos.length > 1;
  const nomeF = (id: FundamentoId) => FUNDAMENTOS[id].titulo.toLowerCase();

  return {
    tipo: 'FUNDAMENTO',
    titulo: multi ? 'Erros combinados' : `Tendência ${ROTULO_ZONA[principal.zona]}`,
    resumo: multi
      ? `Seu grupo mistura mais de um erro: ${nomeF(principal.fundamentoId)} e também ${fundamentos.slice(1).map((f) => nomeF(f.fundamentoId)).join(', ')}. Veja como corrigir cada um.`
      : `Seu grupo puxa ${ROTULO_ZONA[principal.zona]} — padrão típico de ${principal.causa}.`,
    zona: principal.zona,
    fundamentoId: principal.fundamentoId,
    causa: principal.causa,
    notaMira,
    dispersaoAlta,
    fundamentos,
    centro,
    nDisparos: n,
  };
}

export { FUNDAMENTOS };
export type { FundamentoId, Zona };
