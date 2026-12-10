/**
 * Habitualidade: a regra e a contagem.
 *
 * O atirador desportivo precisa comprovar no mínimo 8 sessões de tiro por
 * período de 12 meses. A obrigação é **da pessoa**, não da arma — por isso todo
 * atirador a tem, mesmo sem arma. A arma só define *quais grupos* e *quantos*:
 *
 * 1. **Com arma de atirador: 8 por grupo.** Cada grupo balístico com ao menos
 *    uma arma de acervo ATIRADOR exige suas próprias 8 sessões. Dez revólveres
 *    do mesmo grupo continuam sendo 8; um revólver e uma espingarda viram 8 de
 *    cada grupo. Caça, coleção e defesa pessoal não acrescentam grupo nenhum.
 * 2. **Sem arma de atirador: 8 genéricas.** O atirador que ainda não tem arma
 *    de atirador (nenhuma arma, ou só caça/coleção) treina com arma do clube —
 *    deve 8 sessões de qualquer grupo. Com o acompanhamento desligado nas
 *    configurações (`gerenciar` falso) nada é cobrado nem exibido. Acervo **só
 *    de defesa pessoal** também não deve nada: é SINARM/PF, o sinal mais claro
 *    de que a pessoa não é atiradora.
 * 3. **A janela é fixa, não móvel.** A IN DG/PF nº 311/2025 (art. 22, §8º) conta
 *    "a cada doze meses" a partir de uma data-âncora fixa — 27/12/2023, a
 *    publicação da Portaria 166-COLOG/CEx no DOU. A janela em vigor é o bloco de
 *    12 meses ancorado nessa data que contém a data de referência (ex.: 27/12/2025
 *    → 26/12/2026). Não há "ano-calendário" nem janela que anda dia a dia: todo
 *    27/12 o contador ZERA e exige 8 de novo para o bloco seguinte. Ver
 *    `blocoVigente`/`ANCORA_HABITUALIDADE`.
 * 4. **Uma sessão credita cada grupo uma vez.** Levar três pistolas do mesmo
 *    grupo num treino é uma habitualidade, não três. Levar uma pistola e uma
 *    espingarda é uma em cada grupo.
 *
 * Módulo puro, sem SQLite nem React — é o que `npm test` exercita.
 */
import { diffDias, hojeISO, isoParaBR, somarDias, somarMeses, type DataISO } from '@/lib/data';
import { GRUPO_POR_VALOR, GRUPOS } from '@/domain/catalogos';
import { JANELA_ALERTA_DIAS } from '@/domain/vencimento';
import type { AmbitoCompeticao, Arma, Grupo, Habitualidade, NivelAtirador } from './tipos';

/** Sessões exigidas por grupo dentro do bloco. */
export const MINIMO_POR_GRUPO = 8;

/** Tamanho do bloco de habitualidade, em meses. */
export const MESES_JANELA = 12;

/**
 * Data-âncora da contagem de habitualidade: a publicação da Portaria
 * 166-COLOG/CEx no DOU (27/12/2023). A IN DG/PF nº 311/2025 (art. 22, §8º) conta
 * "a cada doze meses" a partir daqui, para os atiradores já registrados. Os
 * blocos são fixos e iguais para todos; só esta constante define o calendário.
 * Se uma norma futura re-ancorar a contagem, muda-se só esta linha.
 */
export const ANCORA_HABITUALIDADE: DataISO = '2023-12-27';

/**
 * Piso e padrão do "ano de início das habitualidades". A obrigação de comprovar
 * as sessões só começou com a Portaria 166-COLOG/CEx (DOU 27/12/2023), mas o
 * produto adota **2022** como o primeiro ano que o app conta — ninguém é cobrado
 * por nada anterior. É o padrão para todos; quem tem CR mais recente ajusta o
 * ano à mão (no app ou pelo backoffice) e os anos anteriores somem do histórico.
 * Não derivamos do CR: validar/renovar o CR daria uma emissão recente que
 * empurraria o início pra frente e criaria falsos "irregular".
 */
export const ANO_INICIO_MINIMO = 2022;

/**
 * Menor índice de bloco ainda cobrado, dado o ano de início do atirador. Um
 * bloco termina em 26/12 do ano `anoDaAncora + 1 + indice`; ele só é cobrado se
 * esse fim cair no ano de início ou depois. Logo o piso do índice é
 * `anoInicio - (anoDaAncora + 1)`. Nunca negativo (não existe bloco antes da
 * âncora). Ex.: início 2025 → bloco 0 (fim 26/12/2024) some, começa no bloco 1.
 */
export function indiceMinimoDoAno(anoInicio: number): number {
  const anoFimDoBloco0 = Number(ANCORA_HABITUALIDADE.slice(0, 4)) + 1;
  return Math.max(0, anoInicio - anoFimDoBloco0);
}

/** Um bloco fixo de 12 meses: 27/12 → 26/12 do ano seguinte. */
export interface Bloco {
  /** Primeiro dia que conta (27/12 de algum ano). */
  inicio: DataISO;
  /** Último dia que ainda conta (26/12 do ano seguinte). */
  fim: DataISO;
  /** 0 = primeiro bloco (27/12/2023 → 26/12/2024). */
  indice: number;
}

/**
 * Índice do bloco que contém `hoje`. Os blocos viram sempre no dia/mês da âncora
 * (27/12), então basta comparar a data com essa fronteira anual. Datas anteriores
 * à âncora caem no bloco 0 (o regime fixo não existia antes dela).
 */
function indiceDoBloco(hoje: DataISO): number {
  const [ay, am, ad] = ANCORA_HABITUALIDADE.split('-').map(Number);
  const [y, m, d] = hoje.split('-').map(Number);
  let indice = y - ay;
  if (m < am || (m === am && d < ad)) indice -= 1;
  return indice < 0 ? 0 : indice;
}

/** O bloco de um índice dado — derivado da âncora, sem tabela de anos. */
export function blocoNoIndice(indice: number): Bloco {
  const inicio = somarMeses(ANCORA_HABITUALIDADE, MESES_JANELA * indice);
  const fim = somarDias(somarMeses(ANCORA_HABITUALIDADE, MESES_JANELA * (indice + 1)), -1);
  return { inicio, fim, indice };
}

/** O bloco de 12 meses em vigor na data de referência. */
export function blocoVigente(hoje: DataISO = hojeISO()): Bloco {
  return blocoNoIndice(indiceDoBloco(hoje));
}

/** Primeiro dia que conta na data de referência (início do bloco vigente). */
export function inicioJanela(hoje: DataISO = hojeISO()): DataISO {
  return blocoVigente(hoje).inicio;
}

/** Último dia que ainda conta na data de referência (fim do bloco vigente). */
export function fimJanela(hoje: DataISO = hojeISO()): DataISO {
  return blocoVigente(hoje).fim;
}

/**
 * Grupos que o acervo obriga a comprovar, na ordem do catálogo.
 * Só armas de acervo ATIRADOR entram: é o único que exige habitualidade.
 */
export function gruposExigidos(armas: Arma[]): Grupo[] {
  const presentes = new Set(armas.filter((a) => a.acervo === 'ATIRADOR').map((a) => a.grupo));
  return GRUPOS.map((g) => g.valor).filter((g) => presentes.has(g));
}

/** Grupos que a sessão credita — cada um uma única vez, por mais armas que tenha. */
export function gruposDaSessao(sessao: Habitualidade): Grupo[] {
  return [...new Set(sessao.armas.map((a) => a.grupo))];
}

export interface ProgressoGrupo {
  grupo: Grupo;
  /** Sessões dentro da janela que creditaram este grupo. */
  feitas: number;
  /** Quantas ainda faltam para o mínimo. Zero quando cumprido. */
  faltam: number;
  cumprido: boolean;
  /** Armas de acervo ATIRADOR neste grupo. */
  armas: number;
  /** Data da sessão mais recente na janela. */
  ultima: DataISO | null;
  /**
   * Até quando o "em dia" vale: o fim do bloco vigente. No dia seguinte (27/12)
   * o contador zera e o grupo volta a exigir 8. Null quando o grupo ainda não
   * cumpriu.
   */
  perdeEm: DataISO | null;
}

/**
 * Exigência genérica do atirador sem arma de atirador: 8 sessões de qualquer
 * grupo. Mesmos campos do grupo, sem o `grupo`/`armas` — não há grupo a contar.
 */
export interface ProgressoGenerico {
  feitas: number;
  faltam: number;
  cumprido: boolean;
  ultima: DataISO | null;
  perdeEm: DataISO | null;
}

export interface ProgressoHabitualidade {
  /** Há habitualidade a cumprir — por grupo ou genérica. */
  exigido: boolean;
  grupos: ProgressoGrupo[];
  /**
   * Preenchido no lugar de `grupos` quando o atirador não tem arma de atirador:
   * uma única exigência de 8 sessões genéricas. Null quando há grupos ou quando
   * a pessoa não é atiradora.
   */
  generico: ProgressoGenerico | null;
  /** Grupos com as 8 sessões em dia. */
  cumpridos: number;
  /** Soma das sessões que ainda faltam, somando todos os grupos. */
  faltamTotal: number;
  /** Sessões registradas dentro da janela, independentemente do grupo. */
  sessoesNaJanela: number;
  /** Início do bloco em vigor (27/12), para exibir na tela. */
  inicio: DataISO;
  /** Fim do bloco em vigor (26/12): a janela vai de `inicio` a `fim`. */
  fim: DataISO;
  /** Data de referência do cálculo (hoje; ou o fim, em blocos já fechados). */
  hoje: DataISO;
}

/**
 * Cruza o acervo com as sessões registradas e devolve o andamento por grupo.
 *
 * Conta pelo grupo gravado na sessão, não pelo grupo atual da arma: a sessão
 * aconteceu com aquela arma naquele dia, e vender a arma depois não desfaz a
 * habitualidade cumprida.
 */
export function calcularProgresso(
  armas: Arma[],
  sessoes: Habitualidade[],
  hoje: DataISO = hojeISO(),
  gerenciar = true
): ProgressoHabitualidade {
  return progressoNoBloco(armas, sessoes, blocoVigente(hoje), hoje, gerenciar);
}

/**
 * O andamento dentro de um bloco específico, contando as sessões de
 * `[bloco.inicio, ate]`. `ate` é hoje no bloco vigente e `bloco.fim` nos blocos
 * já fechados (usado pelo histórico). Base de `calcularProgresso` e
 * `historicoBlocos`.
 */
function progressoNoBloco(
  armas: Arma[],
  sessoes: Habitualidade[],
  bloco: Bloco,
  ate: DataISO,
  gerenciar: boolean
): ProgressoHabitualidade {
  const inicio = bloco.inicio;
  const naJanela = sessoes.filter((s) => s.data >= inicio && s.data <= ate);
  const base = { inicio, fim: bloco.fim, hoje: ate, sessoesNaJanela: naJanela.length };

  // Acompanhamento desligado nas configurações: nada é cobrado nem exibido.
  if (!gerenciar) {
    return { exigido: false, grupos: [], generico: null, cumpridos: 0, faltamTotal: 0, ...base };
  }

  // Datas de cada grupo, da mais recente para a mais antiga.
  const datasPorGrupo = new Map<Grupo, DataISO[]>();
  for (const sessao of naJanela) {
    for (const grupo of gruposDaSessao(sessao)) {
      const lista = datasPorGrupo.get(grupo);
      if (lista) lista.push(sessao.data);
      else datasPorGrupo.set(grupo, [sessao.data]);
    }
  }
  for (const lista of datasPorGrupo.values()) lista.sort((a, b) => b.localeCompare(a));

  const armasPorGrupo = new Map<Grupo, number>();
  for (const a of armas) {
    if (a.acervo !== 'ATIRADOR') continue;
    armasPorGrupo.set(a.grupo, (armasPorGrupo.get(a.grupo) ?? 0) + 1);
  }

  const grupos = gruposExigidos(armas).map<ProgressoGrupo>((grupo) => {
    const datas = datasPorGrupo.get(grupo) ?? [];
    const feitas = datas.length;
    const cumprido = feitas >= MINIMO_POR_GRUPO;
    return {
      grupo,
      feitas,
      faltam: Math.max(0, MINIMO_POR_GRUPO - feitas),
      cumprido,
      armas: armasPorGrupo.get(grupo) ?? 0,
      ultima: datas[0] ?? null,
      // Em dia até o fim do bloco; em 27/12 o contador zera e exige 8 de novo.
      perdeEm: cumprido ? bloco.fim : null,
    };
  });

  // Sem arma de atirador, a obrigação é uma só: 8 sessões de qualquer grupo.
  // Conta cada sessão da janela uma vez (não por grupo) — treino com arma do
  // clube não tem grupo fixo a cumprir.
  if (grupos.length === 0) {
    // Exceção: acervo só de defesa pessoal (SINARM/PF) não é de atirador — é o
    // sinal mais forte de "não sou atirador". Aí nem a genérica é cobrada.
    // (Sem arma nenhuma segue sendo genérica: é o atirador que ainda não comprou.)
    const soDefesaPessoal = armas.length > 0 && armas.every((a) => a.acervo === 'DEFESA_PESSOAL');
    if (soDefesaPessoal) {
      return { exigido: false, grupos: [], generico: null, cumpridos: 0, faltamTotal: 0, ...base };
    }

    const datas = naJanela.map((s) => s.data).sort((a, b) => b.localeCompare(a));
    const feitas = datas.length;
    const cumprido = feitas >= MINIMO_POR_GRUPO;
    const generico: ProgressoGenerico = {
      feitas,
      faltam: Math.max(0, MINIMO_POR_GRUPO - feitas),
      cumprido,
      ultima: datas[0] ?? null,
      perdeEm: cumprido ? bloco.fim : null,
    };
    return {
      exigido: true,
      grupos: [],
      generico,
      cumpridos: cumprido ? 1 : 0,
      faltamTotal: generico.faltam,
      ...base,
    };
  }

  return {
    exigido: true,
    grupos,
    generico: null,
    cumpridos: grupos.filter((g) => g.cumprido).length,
    faltamTotal: grupos.reduce((n, g) => n + g.faltam, 0),
    ...base,
  };
}

/** Um bloco fechado (ou o vigente) com o progresso daquele período. */
export interface BlocoProgresso {
  bloco: Bloco;
  /** É o bloco que contém hoje (ainda em andamento). */
  vigente: boolean;
  /**
   * O bloco 0 (27/12/2023 → 26/12/2024) foi contado por **calibre apostilado**;
   * do bloco 1 em diante, por **tipo de arma** (Decreto 12.345/24). O app agrupa
   * sempre por grupo balístico, então para o bloco 0 este sinal serve para a tela
   * avisar que a granularidade da época era outra.
   */
  porCalibre: boolean;
  progresso: ProgressoHabitualidade;
}

/**
 * O bloco vigente e todos os anteriores desde o início do atirador, do mais
 * recente para o mais antigo. Cada bloco fechado é contado até o seu próprio
 * fim; o vigente, até hoje. É o que a tela usa para mostrar "cumprido/faltou"
 * período a período — incluindo a renovação do CR, que cobra blocos já fechados.
 *
 * `anoInicio` corta o histórico: blocos que terminaram antes desse ano somem (o
 * atirador não tinha CR, logo não devia nada). O bloco vigente é sempre mantido,
 * mesmo quando o início é o ano corrente — a obrigação do período em curso vale.
 */
export function historicoBlocos(
  armas: Arma[],
  sessoes: Habitualidade[],
  hoje: DataISO = hojeISO(),
  gerenciar = true,
  anoInicio: number = ANO_INICIO_MINIMO
): BlocoProgresso[] {
  const atual = indiceDoBloco(hoje);
  const minimo = Math.max(0, Math.min(atual, indiceMinimoDoAno(anoInicio)));
  const blocos: BlocoProgresso[] = [];
  for (let i = atual; i >= minimo; i--) {
    const bloco = blocoNoIndice(i);
    const vigente = i === atual;
    const ate = vigente ? hoje : bloco.fim;
    blocos.push({
      bloco,
      vigente,
      porCalibre: i === 0,
      progresso: progressoNoBloco(armas, sessoes, bloco, ate, gerenciar),
    });
  }
  return blocos;
}

// ------------------------------------------------------------------- avisos

/**
 * A habitualidade como uma frente do plano de notificações.
 *
 * Com a janela fixa, o gatilho é um só — **grupo (ou a exigência genérica)
 * abaixo do mínimo no bloco vigente** — com duas intensidades:
 *
 * - **Longe da virada** — falta em aberto, cobrada com calma: o atirador tem o
 *   bloco inteiro pela frente para completar as 8. Não fura o Foco.
 * - **Perto da virada (≤30 dias do fim do bloco)** — a falta vira prazo: em
 *   27/12 o contador zera e o que faltou neste bloco se perde. Aí o aviso ganha a
 *   data da virada e, a ≤7 dias, fura o Foco.
 *
 * Grupo já cumprido não gera aviso: o reset de 27/12 é esperado e ele terá o
 * próximo bloco inteiro para refazer as 8. A redação usa **data absoluta** (o
 * fim do bloco), nunca contagem regressiva, para o planejador compor a frente
 * uma vez só.
 */
export interface FrenteHabitualidade {
  titulo: string;
  subtitulo: string;
  corpo: string;
  /** Fura o Foco do iOS. Reservado à perda iminente — ver abaixo. */
  urgente: boolean;
  /** Urgência na mesma escala dos documentos: dias até a perda, negativo = já irregular. */
  pior: number;
  /** Grupos representados, somados ao badge do app. */
  itens: number;
}

export function avisoDeHabitualidade(
  progresso: ProgressoHabitualidade
): FrenteHabitualidade | null {
  if (!progresso.exigido) return null;

  const curto = (g: Grupo) => GRUPO_POR_VALOR[g]?.curto ?? g;
  const plural = (n: number) => (n > 1 ? 's' : '');

  // Grupos e exigência genérica viram uma lista só de itens, tratados igual.
  const itens = progresso.generico
    ? [
        {
          rotulo: 'Habitualidade',
          feitas: progresso.generico.feitas,
          faltam: progresso.generico.faltam,
          cumprido: progresso.generico.cumprido,
        },
      ]
    : progresso.grupos.map((g) => ({
        rotulo: curto(g.grupo),
        feitas: g.feitas,
        faltam: g.faltam,
        cumprido: g.cumprido,
      }));
  const ehGenerico = !!progresso.generico;

  // Só o que está abaixo do mínimo entra. Grupo cumprido não: o reset de 27/12 é
  // esperado e ele terá o próximo bloco inteiro para refazer as 8.
  const atrasados = itens.filter((g) => !g.cumprido);
  if (!atrasados.length) return null;

  // Perto do fim do bloco, a falta vira prazo: em 27/12 zera e o que faltou neste
  // bloco se perde.
  const diasAteVirada = diffDias(progresso.hoje, progresso.fim);
  const viradaProxima = diasAteVirada <= JANELA_ALERTA_DIAS;

  const linhas = atrasados.map(
    (g) => `• ${g.rotulo} — ${g.feitas}/${MINIMO_POR_GRUPO}, faltam ${g.faltam}`
  );
  if (viradaProxima) {
    linhas.push(
      `• O período vira em ${isoParaBR(progresso.fim)} — zera e exige ${MINIMO_POR_GRUPO} de novo`
    );
  }
  const mostradas = linhas.slice(0, 4);
  const resto = linhas.length > 4 ? `\n+ ${linhas.length - 4} outro(s)` : '';

  const subtitulo = viradaProxima
    ? ehGenerico
      ? `Faltam ${atrasados[0].faltam} de ${MINIMO_POR_GRUPO} até ${isoParaBR(progresso.fim)}`
      : `${atrasados.length} grupo${plural(atrasados.length)} a cumprir até ${isoParaBR(progresso.fim)}`
    : ehGenerico
      ? `Faltam ${atrasados[0].faltam} de ${MINIMO_POR_GRUPO} sessões`
      : `${atrasados.length} grupo${plural(atrasados.length)} abaixo de ${MINIMO_POR_GRUPO}`;

  return {
    titulo: viradaProxima ? '🎯 Habitualidade a vencer' : '🎯 Habitualidade incompleta',
    subtitulo,
    corpo: `${mostradas.join('\n')}${resto}`,
    // Longe da virada, a falta é crônica e seria cobrada todo dia: não fura o
    // Foco. Só a virada iminente (≤7 dias), em que o bloco de fato fecha, merece.
    urgente: viradaProxima && diasAteVirada <= 7,
    pior: viradaProxima ? diasAteVirada : -1,
    itens: atrasados.length,
  };
}

/** Ordena as sessões da mais recente para a mais antiga. */
export function ordenarSessoes(sessoes: Habitualidade[]): Habitualidade[] {
  return [...sessoes].sort(
    (a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)
  );
}

// -------------------------------------------------- níveis do atirador (IN 311)

/**
 * Exigência de habitualidade por NÍVEL do atirador desportivo — IN DG/PF
 * nº 311/2025, art. 71, por bloco de 12 meses (o mesmo bloco fixo do resto do
 * módulo). É uma exigência DA PESSOA (não por grupo balístico), à parte da
 * cobertura por grupo acima.
 *
 *  - Nível 1: 8 treinamentos OU competições, em eventos distintos.
 *  - Nível 2: 12 treinamentos + 4 competições, das quais 2 de âmbito estadual,
 *             distrital, regional ou nacional.
 *  - Nível 3: 20 treinamentos + 6 competições, das quais 2 de âmbito nacional
 *             ou internacional.
 *  - Alto Rendimento: pela norma é por ranking nacional/convocação olímpica (não
 *             se mede por contagem). Aqui usamos o piso do Nível 3 e sinalizamos
 *             `porRanking` para a tela deixar claro que a comprovação é por fora.
 */
export interface RegraNivel {
  /** Treinamentos mínimos. No Nível 1, competições também contam aqui. */
  treinosMin: number;
  /** Competições mínimas (0 = não exigido no nível). */
  competicoesMin: number;
  /** Competições de âmbito qualificado exigidas (subconjunto das competições). */
  qualificadasMin: number;
  /** Âmbitos que satisfazem `qualificadasMin`. */
  ambitoQualifica: AmbitoCompeticao[];
  /** Nível 1: competição também conta como treinamento ("treinamentos ou competições"). */
  competicaoContaComoTreino: boolean;
  /** Alto Rendimento: conformidade oficial por ranking/convocação, não por contagem. */
  porRanking: boolean;
}

export const REGRAS_NIVEL: Record<NivelAtirador, RegraNivel> = {
  NIVEL_1: {
    treinosMin: 8,
    competicoesMin: 0,
    qualificadasMin: 0,
    ambitoQualifica: [],
    competicaoContaComoTreino: true,
    porRanking: false,
  },
  NIVEL_2: {
    treinosMin: 12,
    competicoesMin: 4,
    qualificadasMin: 2,
    ambitoQualifica: ['ESTADUAL', 'NACIONAL', 'INTERNACIONAL'],
    competicaoContaComoTreino: false,
    porRanking: false,
  },
  NIVEL_3: {
    treinosMin: 20,
    competicoesMin: 6,
    qualificadasMin: 2,
    ambitoQualifica: ['NACIONAL', 'INTERNACIONAL'],
    competicaoContaComoTreino: false,
    porRanking: false,
  },
  ALTO_RENDIMENTO: {
    treinosMin: 20,
    competicoesMin: 6,
    qualificadasMin: 2,
    ambitoQualifica: ['NACIONAL', 'INTERNACIONAL'],
    competicaoContaComoTreino: false,
    porRanking: true,
  },
};

/** Nível assumido quando o atirador ainda não escolheu — reproduz o piso legal. */
export const NIVEL_PADRAO: NivelAtirador = 'NIVEL_1';

export interface RequisitoNivel {
  feitas: number;
  minimo: number;
  faltam: number;
  cumprido: boolean;
}

export interface ConformidadeNivel {
  nivel: NivelAtirador;
  treinos: RequisitoNivel;
  /** Null quando o nível não exige competições (Nível 1). */
  competicoes: RequisitoNivel | null;
  /** Competições de âmbito qualificado. Null quando não exigido (Nível 1). */
  qualificadas: RequisitoNivel | null;
  /** Todos os requisitos contáveis cumpridos. */
  cumprido: boolean;
  /** Alto Rendimento: a comprovação oficial é por ranking/convocação. */
  porRanking: boolean;
  inicio: DataISO;
  /** Fim do bloco em vigor (26/12): a janela vai de `inicio` a `fim`. */
  fim: DataISO;
  hoje: DataISO;
}

/**
 * Conformidade da pessoa com a exigência do nível escolhido, no bloco de 12
 * meses em vigor. Treinos e competições são contados por SESSÃO (cada evento
 * distinto), não por grupo. Módulo puro — exercitado pelos testes.
 */
export function conformidadeNivel(
  sessoes: Habitualidade[],
  nivel: NivelAtirador,
  hoje: DataISO = hojeISO()
): ConformidadeNivel {
  const bloco = blocoVigente(hoje);
  const naJanela = sessoes.filter((s) => s.data >= bloco.inicio && s.data <= hoje);
  const regra = REGRAS_NIVEL[nivel];

  const treinoCount = naJanela.filter((s) => s.tipo === 'TREINO').length;
  const compCount = naJanela.filter((s) => s.tipo === 'COMPETICAO').length;
  const qualCount = naJanela.filter(
    (s) => s.tipo === 'COMPETICAO' && s.ambito && regra.ambitoQualifica.includes(s.ambito)
  ).length;

  const req = (feitas: number, minimo: number): RequisitoNivel => ({
    feitas,
    minimo,
    faltam: Math.max(0, minimo - feitas),
    cumprido: feitas >= minimo,
  });

  const treinos = req(
    regra.competicaoContaComoTreino ? treinoCount + compCount : treinoCount,
    regra.treinosMin
  );
  const competicoes = regra.competicoesMin > 0 ? req(compCount, regra.competicoesMin) : null;
  const qualificadas = regra.qualificadasMin > 0 ? req(qualCount, regra.qualificadasMin) : null;

  const cumprido =
    treinos.cumprido &&
    (!competicoes || competicoes.cumprido) &&
    (!qualificadas || qualificadas.cumprido);

  return {
    nivel,
    treinos,
    competicoes,
    qualificadas,
    cumprido,
    porRanking: regra.porRanking,
    inicio: bloco.inicio,
    fim: bloco.fim,
    hoje,
  };
}
