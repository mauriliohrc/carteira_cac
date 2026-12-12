// Ponte de tema: a feature de análise (portada do Meu Alvo) passa a seguir o
// TEMA DO CARTEIRA CAC (claro OU escuro), em vez de um escuro fixo. `useC()`
// mapeia a paleta viva do carteira pro formato de cores que a feature usa.
import { useMemo } from 'react';
import { useCores, type Paleta } from '@/tema';

export const FONTES = {
  display: 'Oswald_600SemiBold',
  displayBold: 'Oswald_700Bold',
  corpo: 'Inter_400Regular',
  corpoMed: 'Inter_600SemiBold',
  corpoBold: 'Inter_700Bold',
};
export const R = { sm: 8, md: 12, lg: 16, pill: 999 };
export const E = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

/** Formato de cores usado pela feature (mesmas chaves do antigo `C`). */
export interface CoresAlvo {
  fundo: string;
  superficie: string;
  superficie2: string;
  borda: string;
  texto: string;
  suave: string;
  acento: string;
  acentoForte: string;
  perigo: string;
  aviso: string;
  objetivo: string; // ponto de objetivo (âmbar)
  disparo: string; // disparos (verde)
  sobreAcento: string; // texto/ícone sobre o preenchimento verde
}

export function paletaParaC(p: Paleta): CoresAlvo {
  return {
    fundo: p.fundo,
    superficie: p.superficie,
    superficie2: p.superficieAlta,
    borda: p.borda,
    texto: p.texto,
    suave: p.textoFraco,
    acento: p.primario,
    acentoForte: p.primarioForte,
    perigo: p.perigo,
    aviso: p.aviso,
    objetivo: p.aviso,
    disparo: p.primario,
    sobreAcento: p.sobrePrimario,
  };
}

/** Cores da feature no tema atual (claro/escuro). Estável por tema. */
export function useC(): CoresAlvo {
  const p = useCores();
  return useMemo(() => paletaParaC(p), [p.nome]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Cria estilos temáticos: a fábrica recebe as cores do tema atual. */
export function useEstilosAlvo<T>(fabrica: (C: CoresAlvo) => T): T {
  const C = useC();
  return useMemo(() => fabrica(C), [C]);
}
