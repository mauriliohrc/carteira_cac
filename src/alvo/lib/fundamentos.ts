// Fundamentos do tiro (pistola) e a "carta de correção" (relógio de análise).
// Baseado em FM 3-23.35 (US Army), ISSF/UIT e cartas de análise de alvo — tratadas
// como GUIA (a maioria dos erros é antecipação + controle de gatilho).

export type Zona =
  | 'DIREITA'
  | 'CIMA_DIREITA'
  | 'CIMA'
  | 'CIMA_ESQUERDA'
  | 'ESQUERDA'
  | 'BAIXO_ESQUERDA'
  | 'BAIXO'
  | 'BAIXO_DIREITA';

export type FundamentoId = 'antecipacao' | 'gatilho' | 'empunhadura' | 'punho' | 'acompanhamento';

export interface Fundamento {
  id: FundamentoId;
  titulo: string;
  resumo: string;
  oQue: string;
  comoCorrigir: string[];
  naoFaca: string[];
  drill: { nome: string; como: string };
}

export const FUNDAMENTOS: Record<FundamentoId, Fundamento> = {
  antecipacao: {
    id: 'antecipacao',
    titulo: 'Antecipação do recuo',
    resumo: 'Você “empurra” a arma antes do tiro, esperando o coice.',
    oQue:
      'Seu corpo reage ao estrondo e ao coice ANTES do disparo e mergulha a arma — quase sempre pra baixo (6h) ou baixo-esquerda (7–8h). É o erro nº 1 e tem fácil solução: parar de tentar “segurar” o recuo.',
    comoCorrigir: [
      'NÃO tente controlar o recuo. Deixe o coice acontecer — sua única missão é manter a mira e pressionar o gatilho.',
      'Pressione o gatilho devagar e de forma constante, deixando o tiro te SURPREENDER. Se você não sabe a hora exata do disparo, não tem como antecipar.',
      'Segure firme com a mão de apoio (ela faz a maior parte da pressão) — isso estabiliza a boca do cano.',
      'Mantenha a mira alinhada por um instante DEPOIS do tiro.',
    ],
    naoFaca: ['“Cravar” a arma pra baixo esperando o coice.', 'Apertar tudo de uma vez no momento do disparo.'],
    drill: {
      nome: 'Bola-surpresa (ball & dummy / snap cap)',
      como: 'Peça pra alguém carregar o carregador misturando cartuchos reais e inertes, sem você saber a ordem. No cartucho inerte, o “mergulho” antecipando o coice fica óbvio — e consciente, você corrige. Expõe o erro em ~5 tiros.',
    },
  },
  gatilho: {
    id: 'gatilho',
    titulo: 'Controle de gatilho',
    resumo: 'Você “repuxa” ou dá um tapa no gatilho, empurrando a arma de lado.',
    oQue:
      'Pressão lateral ou brusca no gatilho desloca os tiros — tipicamente pra esquerda (9h) com muito dedo, ou baixo-esquerda (7h) com repuxão/tapa. O ponto de impacto segue o movimento do dedo no instante do disparo.',
    comoCorrigir: [
      'Use o CENTRO da polpa do dedo (não a dobra, nem a pontinha).',
      'Pressione RETO pra trás, aumentando a pressão progressivamente até o tiro sair.',
      'Deixe o disparo ser uma surpresa — pressão contínua, sem puxão seco.',
      'No reset, solte o gatilho só até o clique e recomece a pressão.',
    ],
    naoFaca: ['Dar tapa/puxão seco no gatilho.', 'Usar muito dedo (joga pra esquerda) ou pouco dedo (joga pra direita).'],
    drill: {
      nome: 'Tiro em seco com pressão progressiva',
      como: 'Sem munição, alveje um ponto e pressione o gatilho observando a mira NÃO se mover até o cão cair. 10–15 min/dia constroem um gatilho limpo e reto.',
    },
  },
  empunhadura: {
    id: 'empunhadura',
    titulo: 'Empunhadura',
    resumo: 'Pressão errada da mão joga o tiro (pra cima, direita ou baixo-direita).',
    oQue:
      'Empurrar com a base da mão (“heeling”, antecipando o coice) sobe o tiro (12–2h); pressão do polegar da mão de apoio (“thumbing”) joga pra direita (3h); apertar tudo no disparo (“milking”) leva pra baixo-direita (4–5h).',
    comoCorrigir: [
      'Pegada ALTA e firme, o mais próximo possível do eixo do cano.',
      'Pressão IGUAL e constante nas duas mãos — a mão de apoio faz a maior parte.',
      'Polegares relaxados, apontados pra frente/alvo, sem pressionar a arma.',
      'Repita EXATAMENTE a mesma pegada a cada tiro.',
    ],
    naoFaca: ['Empurrar com a base da mão esperando o coice.', 'Pressionar o polegar da mão de apoio.', '“Ordenhar” (apertar todos os dedos) na hora do disparo.'],
    drill: {
      nome: 'Empunhadura neutra',
      como: 'Monte a pegada, faça tiro em seco e confirme que a mira fica PARADA no momento do disparo. Ajuste a pressão até não haver desvio.',
    },
  },
  punho: {
    id: 'punho',
    titulo: 'Firmeza do punho',
    resumo: 'Você “quebra” o punho no disparo, subindo ou descendo o tiro.',
    oQue: 'Dobrar o punho pra cima sobe os tiros (12h); pra baixo, desce (6h). Antebraço e punho precisam ficar alinhados e estáveis no disparo.',
    comoCorrigir: [
      'Trave o punho em posição NEUTRA, alinhado com o antebraço.',
      'Não force a arma pra cima nem pra baixo antecipando o coice.',
      'Uma pegada firme ajuda a manter o punho estável.',
    ],
    naoFaca: ['Dobrar/quebrar o punho no momento do disparo.'],
    drill: {
      nome: 'Tiro em seco observando a mira',
      como: 'Veja se a mira sobe ou desce sozinha ao soltar o tiro — isso denuncia a quebra do punho. Repita mantendo-a imóvel.',
    },
  },
  acompanhamento: {
    id: 'acompanhamento',
    titulo: 'Acompanhamento (follow-through)',
    resumo: 'Você “larga” o tiro cedo — olha o alvo ou abaixa a cabeça.',
    oQue: 'Tirar os olhos da mira, abaixar a cabeça ou relaxar a pegada ANTES do projétil sair desloca o tiro (tipicamente pra baixo).',
    comoCorrigir: [
      'Mantenha a mira alinhada por um instante DEPOIS do disparo.',
      '“Chame o tiro”: diga onde a mira estava no exato momento em que o tiro saiu.',
      'Só relaxe a pegada depois que a arma voltar do recuo.',
    ],
    naoFaca: ['Abaixar a cabeça ou olhar o alvo na hora do tiro.'],
    drill: {
      nome: 'Chamar o tiro',
      como: 'A cada disparo, antes de olhar o alvo, diga em voz alta onde a mira estava. Treina consciência e follow-through.',
    },
  },
};

// Relógio de análise: zona do grupo -> fundamento provável + rótulo da causa.
export const ZONA_FUND: Record<Zona, { fundamentoId: FundamentoId; causa: string }> = {
  BAIXO_ESQUERDA: { fundamentoId: 'antecipacao', causa: 'antecipação do recuo + repuxão do gatilho' },
  BAIXO: { fundamentoId: 'antecipacao', causa: 'antecipação / falta de acompanhamento' },
  ESQUERDA: { fundamentoId: 'gatilho', causa: 'controle de gatilho (muito dedo / pressão lateral)' },
  CIMA_ESQUERDA: { fundamentoId: 'punho', causa: 'quebra de punho + dedo em excesso' },
  CIMA: { fundamentoId: 'empunhadura', causa: '“heeling” — empurrar com a base da mão' },
  CIMA_DIREITA: { fundamentoId: 'empunhadura', causa: '“heeling” + pressão do polegar' },
  DIREITA: { fundamentoId: 'empunhadura', causa: 'pressão do polegar (“thumbing”) / pouco dedo' },
  BAIXO_DIREITA: { fundamentoId: 'empunhadura', causa: '“ordenhar” a empunhadura no disparo' },
};

export const ROTULO_ZONA: Record<Zona, string> = {
  DIREITA: 'à direita',
  CIMA_DIREITA: 'em cima à direita',
  CIMA: 'para cima',
  CIMA_ESQUERDA: 'em cima à esquerda',
  ESQUERDA: 'à esquerda',
  BAIXO_ESQUERDA: 'embaixo à esquerda',
  BAIXO: 'para baixo',
  BAIXO_DIREITA: 'embaixo à direita',
};

// Direção unitária de cada zona (coords de tela, y pra baixo) — p/ a animação.
export const DIR_ZONA: Record<Zona, { x: number; y: number }> = {
  DIREITA: { x: 1, y: 0 },
  CIMA_DIREITA: { x: 0.7, y: -0.7 },
  CIMA: { x: 0, y: -1 },
  CIMA_ESQUERDA: { x: -0.7, y: -0.7 },
  ESQUERDA: { x: -1, y: 0 },
  BAIXO_ESQUERDA: { x: -0.7, y: 0.7 },
  BAIXO: { x: 0, y: 1 },
  BAIXO_DIREITA: { x: 0.7, y: 0.7 },
};
