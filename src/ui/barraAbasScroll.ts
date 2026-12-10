import { Animated } from 'react-native';

/**
 * Estado de "compactação" da barra de abas, dirigido pela rolagem das telas.
 * 0 = cheia; 1 = compacta. É um singleton de módulo porque só há uma barra
 * visível por vez — as telas de aba alimentam via `aoRolarAbas` (no onScroll) e
 * a `BarraAbas` consome interpolando escala/opacidade (só transform/opacity,
 * para rodar no driver nativo).
 */
export const compactoAbas = new Animated.Value(0);

/**
 * Deslocamento vertical do scroll da tela de aba em vigor (px). Dirige o
 * cabeçalho preto, que se comporta como o topo da "folha": rola junto, encolhe e
 * sai da tela conforme o scroll, e volta ao subir. É proporcional (não é toggle).
 */
export const scrollYAbas = new Animated.Value(0);

let ultimoY = 0;
let estado = 0;

/**
 * Rolar para BAIXO encolhe a barra; para CIMA (ou perto do topo) devolve o
 * tamanho. A pequena zona morta (6pt) evita tremular a cada micro-movimento.
 */
export function aoRolarAbas(y: number): void {
  const dy = y - ultimoY;
  ultimoY = y;
  const alvo = y <= 8 ? 0 : dy > 6 ? 1 : dy < -6 ? 0 : estado;
  if (alvo === estado) return;
  estado = alvo;
  Animated.timing(compactoAbas, {
    toValue: alvo,
    duration: 200,
    useNativeDriver: true,
  }).start();
}

/** Volta a barra/cabeçalho ao tamanho cheio — chamado ao focar uma tela de aba,
 *  para não herdar o estado "oculto" de uma rolagem anterior. */
export function resetarAbas(): void {
  ultimoY = 0;
  estado = 0;
  compactoAbas.setValue(0);
  scrollYAbas.setValue(0);
}
