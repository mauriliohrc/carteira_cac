/**
 * O núcleo da habitualidade: quem é cobrado, o que conta e quando o bloco vira.
 *
 * A janela é um bloco fixo de 12 meses ancorado em 27/12/2023, então a fronteira
 * (26/12 → 27/12) é o ponto mais fácil de errar — e o mais caro, porque um "em
 * dia" errado é o app dizendo ao atirador que ele pode ficar em casa. Por isso a
 * fronteira é exercitada nos dois lados.
 */
import {
  avisoDeHabitualidade,
  calcularProgresso,
  conformidadeNivel,
  fimJanela,
  gruposDaSessao,
  gruposExigidos,
  historicoBlocos,
  indiceMinimoDoAno,
  inicioJanela,
  MINIMO_POR_GRUPO,
} from '@/domain/habitualidade';
import { isoParaBR, somarDias } from '@/lib/data';
import type { AmbitoCompeticao, Arma, Grupo, Habitualidade } from '@/domain/tipos';

let falhas = 0;
function conferir(nome: string, condicao: boolean, detalhe = '') {
  console.log(`${condicao ? '  ok  ' : ' FALHA'}  ${nome}${detalhe ? ` — ${detalhe}` : ''}`);
  if (!condicao) falhas += 1;
}

const HOJE = '2026-09-27';

let seq = 0;
function arma(grupo: Grupo, acervo: Arma['acervo'] = 'ATIRADOR'): Arma {
  seq += 1;
  return {
    id: `a${seq}`,
    apelido: null,
    marca: null,
    modelo: `Modelo ${seq}`,
    numeroSerie: `S${seq}`,
    acervo,
    grupo,
    calibre: '9x19mm',
    especie: null,
    funcionamento: null,
    fabricante: null,
    paisOrigem: null,
    anoFabricacao: null,
    numeroCano: null,
    capacidade: null,
    registroNumero: null,
    localGuarda: null,
    observacoes: null,
    criadoEm: '2026-01-01T00:00:00.000Z',
    atualizadoEm: '2026-01-01T00:00:00.000Z',
  };
}

function sessao(data: string, grupos: Grupo[]): Habitualidade {
  seq += 1;
  return {
    id: `h${seq}`,
    data,
    tipo: 'TREINO',
    localId: null,
    localNome: 'Clube',
    observacoes: null,
    armas: grupos.map((g, i) => ({ armaId: `x${seq}-${i}`, grupo: g, nome: `Arma ${i}` })),
    ambito: null,
    criadoEm: `${data}T10:00:00.000Z`,
    atualizadoEm: `${data}T10:00:00.000Z`,
  };
}

/** n sessões espaçadas de 20 dias, a partir de `dias` atrás. */
function varias(n: number, grupos: Grupo[], diasAtras = 10): Habitualidade[] {
  return Array.from({ length: n }, (_, i) => sessao(somarDias(HOJE, -(diasAtras + i * 20)), grupos));
}

console.log('\n1. Só o acervo de atirador é cobrado');
{
  conferir(
    'caça, coleção e defesa pessoal não exigem nada',
    gruposExigidos([
      arma('CC_PERMITIDA', 'DEFESA_PESSOAL'),
      arma('CLL_PERMITIDA', 'CACA'),
      arma('CLR_RESTRITA', 'COLECAO'),
    ]).length === 0
  );

  const exigidos = gruposExigidos([
    arma('CC_RESTRITA'),
    arma('CC_RESTRITA'),
    arma('CLL_PERMITIDA'),
    arma('CLR_RESTRITA', 'CACA'),
  ]);
  conferir('só os grupos com arma de atirador entram', exigidos.length === 2, exigidos.join(', '));
  conferir(
    'ordem do catálogo (longo raiada antes de curto)',
    exigidos[0] === 'CC_RESTRITA' && exigidos[1] === 'CLL_PERMITIDA'
  );

  // Quem NÃO é atirador (ehAtirador falso) não deve nada, nem genérica — mesmo
  // com sessões registradas. A dedução padrão (todo mundo é atirador) só não
  // vale para quem desmarcou.
  const naoAtirador = calcularProgresso(
    [arma('CC_PERMITIDA', 'CACA')],
    varias(10, ['CC_PERMITIDA']),
    HOJE,
    false
  );
  conferir(
    'não atirador não vira cobrança',
    !naoAtirador.exigido && naoAtirador.grupos.length === 0 && naoAtirador.generico === null
  );
}

console.log('\n2. A fronteira do bloco fixo (26/12 → 27/12)');
{
  // HOJE (2026-09-27) cai no bloco 2: 27/12/2025 → 26/12/2026.
  conferir('início do bloco vigente é 27/12', inicioJanela(HOJE) === '2025-12-27');
  conferir('fim do bloco vigente é 26/12', fimJanela(HOJE) === '2026-12-26');

  const armas = [arma('CC_RESTRITA')];

  const anterior = calcularProgresso(armas, [sessao('2025-12-26', ['CC_RESTRITA'])], HOJE);
  conferir('sessão em 26/12 (bloco anterior) NÃO conta', anterior.grupos[0].feitas === 0);

  const naAncora = calcularProgresso(armas, [sessao('2025-12-27', ['CC_RESTRITA'])], HOJE);
  conferir('sessão em 27/12 (início do bloco) conta', naAncora.grupos[0].feitas === 1);

  const hoje = calcularProgresso(armas, [sessao(HOJE, ['CC_RESTRITA'])], HOJE);
  conferir('sessão de hoje conta', hoje.grupos[0].feitas === 1);

  const futuro = calcularProgresso(
    armas,
    [sessao(somarDias(HOJE, 1), ['CC_RESTRITA'])],
    HOJE
  );
  conferir('sessão com data futura não conta', futuro.grupos[0].feitas === 0);
}

console.log('\n3. Uma sessão credita cada grupo uma vez');
{
  const armas = [arma('CC_RESTRITA'), arma('CLL_PERMITIDA')];

  const duasDoMesmo = sessao('2026-09-01', ['CC_RESTRITA', 'CC_RESTRITA']);
  conferir('duas armas do mesmo grupo = 1 grupo creditado', gruposDaSessao(duasDoMesmo).length === 1);

  const p = calcularProgresso(armas, [duasDoMesmo], HOJE);
  conferir(
    'e vale uma habitualidade, não duas',
    p.grupos.find((g) => g.grupo === 'CC_RESTRITA')?.feitas === 1
  );

  const misto = calcularProgresso(
    armas,
    [sessao('2026-09-01', ['CC_RESTRITA', 'CLL_PERMITIDA'])],
    HOJE
  );
  conferir(
    'grupos diferentes na mesma sessão creditam os dois',
    misto.grupos.every((g) => g.feitas === 1)
  );
  conferir('a sessão em si é contada uma vez', misto.sessoesNaJanela === 1);
}

console.log('\n4. O mínimo de 8 por grupo');
{
  const armas = [arma('CC_RESTRITA'), arma('CLL_PERMITIDA')];
  const sessoes = [...varias(MINIMO_POR_GRUPO, ['CC_RESTRITA']), ...varias(3, ['CLL_PERMITIDA'])];
  const p = calcularProgresso(armas, sessoes, HOJE);

  const curto = p.grupos.find((g) => g.grupo === 'CC_RESTRITA')!;
  const longo = p.grupos.find((g) => g.grupo === 'CLL_PERMITIDA')!;

  conferir('8 sessões cumprem o grupo', curto.cumprido && curto.faltam === 0);
  conferir('3 sessões não cumprem', !longo.cumprido && longo.faltam === MINIMO_POR_GRUPO - 3);
  conferir('cumpridos conta só os grupos em dia', p.cumpridos === 1);
  conferir('faltamTotal soma o que falta em todos', p.faltamTotal === MINIMO_POR_GRUPO - 3);
  conferir('armas por grupo são contadas', curto.armas === 1 && longo.armas === 1);
  conferir('última sessão é a mais recente', curto.ultima === somarDias(HOJE, -10));
}

console.log('\n5. perdeEm = fim do bloco quando cumprido');
{
  const armas = [arma('CC_RESTRITA')];
  const p = calcularProgresso(armas, varias(MINIMO_POR_GRUPO, ['CC_RESTRITA']), HOJE).grupos[0];

  conferir('cumprido → perdeEm é o fim do bloco', p.perdeEm === '2026-12-26', `${p.perdeEm}`);
  conferir('e está no futuro', !!p.perdeEm && p.perdeEm > HOJE);

  const comExtra = calcularProgresso(
    armas,
    varias(MINIMO_POR_GRUPO + 1, ['CC_RESTRITA']),
    HOJE
  ).grupos[0];
  conferir('excedente não estraga a contagem', comExtra.feitas === MINIMO_POR_GRUPO + 1);
  conferir('nem muda o prazo (é sempre o fim do bloco)', comExtra.perdeEm === p.perdeEm);

  const incompleto = calcularProgresso(armas, varias(7, ['CC_RESTRITA']), HOJE).grupos[0];
  conferir('grupo incompleto não tem perdeEm', incompleto.perdeEm === null);
}

console.log('\n6. A sessão sobrevive à venda da arma');
{
  const armas = [arma('CC_RESTRITA')];
  // Sessão registrada com uma arma que já saiu do acervo: armaId null, grupo gravado.
  const orfa: Habitualidade = {
    ...sessao('2026-09-10', []),
    armas: [{ armaId: null, grupo: 'CC_RESTRITA', nome: 'Pistola vendida' }],
  };
  const p = calcularProgresso(armas, [orfa], HOJE);
  conferir('crédito do grupo continua valendo', p.grupos[0].feitas === 1);
}

console.log('\n7. Não atirador: acervo vazio não inventa cobrança');
{
  const p = calcularProgresso([], [], HOJE, false);
  conferir('nada exigido', !p.exigido);
  conferir(
    'nenhum grupo, nenhum genérico, nenhuma pendência',
    p.grupos.length === 0 && p.generico === null && p.faltamTotal === 0
  );
  conferir(
    'janela ainda é informada',
    p.inicio === '2025-12-27' && p.fim === '2026-12-26' && p.hoje === HOJE
  );
}

console.log('\n8. O aviso: só fala quando há o que cobrar');
{
  const armas = [arma('CC_RESTRITA'), arma('CLL_PERMITIDA')];

  // Tudo em dia e longe de cair: nada a notificar.
  const emDia = calcularProgresso(
    armas,
    [...varias(MINIMO_POR_GRUPO, ['CC_RESTRITA'], 1), ...varias(MINIMO_POR_GRUPO, ['CLL_PERMITIDA'], 1)],
    HOJE
  );
  conferir('em dia não gera aviso', avisoDeHabitualidade(emDia) === null);

  // Quem não é atirador não tem cobrança, logo não tem aviso.
  const semExigencia = calcularProgresso([arma('CC_RESTRITA', 'CACA')], [], HOJE, false);
  conferir('não atirador não gera aviso', avisoDeHabitualidade(semExigencia) === null);
}

console.log('\n9. Grupo atrasado: falta em aberto, sem data');
{
  const armas = [arma('CC_RESTRITA'), arma('CLL_PERMITIDA')];
  const p = calcularProgresso(armas, varias(5, ['CC_RESTRITA']), HOJE);
  const aviso = avisoDeHabitualidade(p)!;

  conferir('gera aviso', !!aviso);
  conferir('título diz incompleta', aviso.titulo.includes('incompleta'), aviso.titulo);
  conferir('conta os grupos abaixo do mínimo', aviso.subtitulo.includes('2 grupos'), aviso.subtitulo);
  conferir('corpo mostra a contagem de cada grupo', aviso.corpo.includes('5/8') && aviso.corpo.includes('faltam 3'), aviso.corpo.replace(/\n/g, ' | '));
  conferir('urgência negativa: já irregular hoje', aviso.pior === -1);
  conferir('NÃO fura o Foco do iOS (seria ruído diário)', aviso.urgente === false);
  conferir('itens = grupos cobrados, para o badge', aviso.itens === 2);
}

console.log('\n10. Perto da virada, o incompleto vira prazo');
{
  const armas = [arma('CC_RESTRITA')];
  // 5/8 e o bloco vigente (fim 26/12/2026) vira em 20 dias.
  const refPerto = '2026-12-06';
  const p = calcularProgresso(armas, varias(5, ['CC_RESTRITA']), refPerto);
  conferir('o grupo está incompleto', !p.grupos[0].cumprido, `${p.grupos[0].feitas}/8`);

  const aviso = avisoDeHabitualidade(p)!;
  conferir('gera aviso', !!aviso);
  conferir('título diz a vencer', aviso.titulo.includes('a vencer'), aviso.titulo);
  conferir('corpo traz a data da virada', aviso.corpo.includes(isoParaBR('2026-12-26')), aviso.corpo);
  conferir('corpo fala do período que vira', aviso.corpo.includes('vira em'), aviso.corpo);
  conferir('urgência = dias até a virada', aviso.pior === 20, `${aviso.pior}`);
  conferir('a 20 dias não fura o Foco', aviso.urgente === false);
}

console.log('\n11. Virada iminente (≤7 dias) fura o Foco');
{
  const armas = [arma('CC_RESTRITA')];
  // Incompleto, bloco vira em 4 dias.
  const aviso = avisoDeHabitualidade(
    calcularProgresso(armas, varias(5, ['CC_RESTRITA']), '2026-12-22')
  )!;
  conferir('a 4 dias da virada, é time sensitive', aviso.urgente === true);
  conferir('urgência reflete os 4 dias', aviso.pior === 4, `${aviso.pior}`);
}

console.log('\n12. Grupo em dia e longe de cair não entra no aviso');
{
  const armas = [arma('CC_RESTRITA'), arma('CLL_PERMITIDA')];
  // Curto: atrasado. Longo: completo com sessões recentes, longe de cair.
  const sessoes = [
    ...varias(3, ['CC_RESTRITA']),
    ...varias(MINIMO_POR_GRUPO, ['CLL_PERMITIDA'], 1),
  ];
  const aviso = avisoDeHabitualidade(calcularProgresso(armas, sessoes, HOJE))!;
  conferir('só o atrasado é citado', aviso.itens === 1, `itens=${aviso.itens}`);
  conferir('corpo fala do curto', aviso.corpo.includes('Curto restrita'), aviso.corpo);
  conferir('corpo não fala do longo', !aviso.corpo.includes('Longo lisa'), aviso.corpo);
}

console.log('\n13. Atirador sem arma de atirador: 8 genéricas de qualquer grupo');
{
  // Nenhuma arma: a dedução padrão é que a pessoa é atiradora e deve 8.
  const semArma = calcularProgresso([], [], HOJE);
  conferir('exige mesmo sem arma', semArma.exigido && semArma.generico !== null);
  conferir('não há grupos a cobrar', semArma.grupos.length === 0);
  conferir('faltam as 8', semArma.generico!.faltam === MINIMO_POR_GRUPO && !semArma.generico!.cumprido);
  conferir('faltamTotal reflete o genérico', semArma.faltamTotal === MINIMO_POR_GRUPO);

  // Só arma de caça não vira grupo — segue genérico, e as sessões contam.
  const soCaca = calcularProgresso(
    [arma('CLL_PERMITIDA', 'CACA')],
    varias(5, ['CC_RESTRITA']),
    HOJE
  );
  conferir('acervo só de caça cai no genérico', soCaca.generico !== null && soCaca.grupos.length === 0);
  conferir('genérico conta as 5 sessões', soCaca.generico!.feitas === 5 && soCaca.generico!.faltam === 3);

  // Qualquer grupo conta, e cada sessão vale uma — mesmo com dois grupos nela.
  const doisGrupos = calcularProgresso(
    [],
    [sessao('2026-09-01', ['CC_RESTRITA', 'CLL_PERMITIDA'])],
    HOJE
  );
  conferir('sessão com dois grupos conta como uma genérica', doisGrupos.generico!.feitas === 1);

  // 8 sessões cumprem, e o "em dia" vale até o fim do bloco.
  const cheio = calcularProgresso([], varias(MINIMO_POR_GRUPO, ['CC_PERMITIDA']), HOJE);
  conferir('8 genéricas cumprem', cheio.generico!.cumprido && cheio.generico!.faltam === 0);
  conferir('cumpridos conta o genérico em dia', cheio.cumpridos === 1);
  conferir('perdeEm = fim do bloco', cheio.generico!.perdeEm === '2026-12-26', `${cheio.generico!.perdeEm}`);
}

console.log('\n14. Aviso do genérico');
{
  const atrasado = avisoDeHabitualidade(calcularProgresso([], varias(3, ['CC_PERMITIDA']), HOJE))!;
  conferir('genérico incompleto gera aviso', !!atrasado);
  conferir('título diz incompleta', atrasado.titulo.includes('incompleta'), atrasado.titulo);
  conferir('subtítulo fala em sessões, não grupos', atrasado.subtitulo.includes('5 de 8') || atrasado.subtitulo.includes('sessões'), atrasado.subtitulo);
  conferir('corpo mostra 3/8', atrasado.corpo.includes('3/8'), atrasado.corpo);
  conferir('já irregular hoje (longe da virada)', atrasado.pior === -1);

  // Genérico incompleto perto da virada: vira prazo com a data do fim do bloco.
  const aCair = avisoDeHabitualidade(
    calcularProgresso([], varias(5, ['CC_PERMITIDA']), '2026-12-06')
  )!;
  conferir('genérico a vencer gera aviso', !!aCair && aCair.titulo.includes('a vencer'), aCair?.titulo);
  conferir('traz a data da virada', aCair.corpo.includes(isoParaBR('2026-12-26')), aCair.corpo);
}

console.log('\n15. Não atirador tem prioridade sobre o acervo');
{
  // Mesmo com arma de atirador e sessões, quem desmarcou não deve nada.
  const p = calcularProgresso([arma('CC_RESTRITA')], varias(MINIMO_POR_GRUPO, ['CC_RESTRITA']), HOJE, false);
  conferir('não exige', !p.exigido);
  conferir('sem grupos e sem genérico', p.grupos.length === 0 && p.generico === null);
  conferir('nenhum aviso', avisoDeHabitualidade(p) === null);
}

console.log('\n16. Só defesa pessoal não cobra (nem genérica)');
{
  // Toggle ligado (padrão): mesmo assim, acervo só de defesa pessoal não exige.
  const soDefesa = calcularProgresso([arma('CC_PERMITIDA', 'DEFESA_PESSOAL')], [], HOJE);
  conferir('não exige', !soDefesa.exigido);
  conferir('sem grupo e sem genérico', soDefesa.grupos.length === 0 && soDefesa.generico === null);
  conferir('nenhum aviso', avisoDeHabitualidade(soDefesa) === null);

  // Nem com sessões registradas — defesa pessoal não vira habitualidade.
  const comSessoes = calcularProgresso(
    [arma('CC_PERMITIDA', 'DEFESA_PESSOAL'), arma('CLL_PERMITIDA', 'DEFESA_PESSOAL')],
    varias(5, ['CC_PERMITIDA']),
    HOJE
  );
  conferir('duas de defesa, com sessões: ainda não exige', !comSessoes.exigido && comSessoes.generico === null);

  // Defesa + caça (nenhuma de atirador): NÃO é só defesa, então cai no genérico.
  const defesaMaisCaca = calcularProgresso(
    [arma('CC_PERMITIDA', 'DEFESA_PESSOAL'), arma('CLL_PERMITIDA', 'CACA')],
    varias(2, ['CC_PERMITIDA']),
    HOJE
  );
  conferir('defesa + caça cai no genérico', defesaMaisCaca.generico !== null && defesaMaisCaca.generico!.feitas === 2);

  // Com arma de atirador junto, vale o por-grupo — defesa pessoal é ignorada.
  const comAtirador = calcularProgresso(
    [arma('CC_PERMITIDA', 'DEFESA_PESSOAL'), arma('CC_RESTRITA', 'ATIRADOR')],
    [],
    HOJE
  );
  conferir('defesa + atirador: por grupo, só o grupo de atirador', comAtirador.generico === null && comAtirador.grupos.length === 1 && comAtirador.grupos[0].grupo === 'CC_RESTRITA');
}

console.log('\n13. Conformidade por nível do atirador (IN 311/2025)');
{
  const treino = (data: string): Habitualidade => ({ ...sessao(data, []), tipo: 'TREINO', ambito: null });
  const comp = (data: string, ambito: AmbitoCompeticao | null): Habitualidade => ({
    ...sessao(data, []),
    tipo: 'COMPETICAO',
    ambito,
  });
  const dias = (n: number, fn: (i: number) => Habitualidade) =>
    Array.from({ length: n }, (_, i) => fn(i));

  // Nível 1: 8 eventos (treino ou competição) contam juntos.
  const n1Ok = conformidadeNivel(
    [...dias(6, (i) => treino(somarDias(HOJE, -(10 + i * 10)))), ...dias(2, (i) => comp(somarDias(HOJE, -(5 + i)), null))],
    'NIVEL_1',
    HOJE
  );
  conferir('N1: 6 treinos + 2 competições = 8 → em dia', n1Ok.cumprido && n1Ok.treinos.feitas === 8);
  conferir('N1: não exige competições à parte', n1Ok.competicoes === null && n1Ok.qualificadas === null);

  conferir(
    'N1: 7 eventos não cumprem',
    !conformidadeNivel(dias(7, (i) => treino(somarDias(HOJE, -(10 + i * 10)))), 'NIVEL_1', HOJE).cumprido
  );

  // Nível 2: 12 treinos + 4 competições, 2 de âmbito estadual+.
  const n2 = conformidadeNivel(
    [
      ...dias(12, (i) => treino(somarDias(HOJE, -(10 + i * 5)))),
      comp(somarDias(HOJE, -1), 'ESTADUAL'),
      comp(somarDias(HOJE, -2), 'NACIONAL'),
      comp(somarDias(HOJE, -3), 'LOCAL'),
      comp(somarDias(HOJE, -4), 'LOCAL'),
    ],
    'NIVEL_2',
    HOJE
  );
  conferir('N2: 12 treinos + 4 comp (2 estaduais+) → em dia', n2.cumprido);
  conferir('N2: treino não conta competição', n2.treinos.feitas === 12);
  conferir('N2: qualificadas conta estadual+', n2.qualificadas!.feitas === 2 && n2.qualificadas!.cumprido);

  // Mesmas 4 competições, mas nenhuma qualificada: não cumpre o subconjunto.
  const n2SemAmbito = conformidadeNivel(
    [...dias(12, (i) => treino(somarDias(HOJE, -(10 + i * 5)))), ...dias(4, (i) => comp(somarDias(HOJE, -(i + 1)), 'LOCAL'))],
    'NIVEL_2',
    HOJE
  );
  conferir('N2: 4 competições locais não satisfazem "2 estaduais+"', !n2SemAmbito.cumprido && n2SemAmbito.qualificadas!.feitas === 0);

  // Nível 3: âmbito estadual NÃO qualifica (precisa nacional+).
  const n3 = conformidadeNivel([comp(somarDias(HOJE, -1), 'ESTADUAL')], 'NIVEL_3', HOJE);
  conferir('N3: estadual não conta como qualificada (precisa nacional+)', n3.qualificadas!.feitas === 0);

  // Alto Rendimento: mesmo piso do Nível 3, sinalizado por ranking.
  const ar = conformidadeNivel([], 'ALTO_RENDIMENTO', HOJE);
  conferir('AR: porRanking verdadeiro e piso = N3', ar.porRanking && ar.treinos.minimo === 20);
}

console.log('\n18. Histórico de blocos desde a âncora');
{
  const armas = [arma('CC_RESTRITA')];
  // Uma sessão no bloco 1 (27/12/2024 → 26/12/2025) e cinco no bloco vigente.
  const sessoes = [
    sessao('2025-06-01', ['CC_RESTRITA']),
    ...varias(5, ['CC_RESTRITA']),
  ];
  const hist = historicoBlocos(armas, sessoes, HOJE);

  conferir('tem 3 blocos (índices 0..2) desde a âncora', hist.length === 3, `${hist.length}`);
  conferir(
    'o primeiro é o vigente (mais recente)',
    hist[0].vigente && hist[0].bloco.indice === 2
  );
  conferir(
    'vigente vai de 27/12/2025 a 26/12/2026',
    hist[0].bloco.inicio === '2025-12-27' && hist[0].bloco.fim === '2026-12-26'
  );
  conferir(
    'só o bloco 0 é por calibre apostilado',
    hist[2].porCalibre === true && hist[1].porCalibre === false && hist[0].porCalibre === false
  );

  const bloco1 = hist.find((b) => b.bloco.indice === 1)!;
  conferir('o bloco 1 contou a sessão de 2025-06', bloco1.progresso.grupos[0].feitas === 1);
  conferir('o bloco vigente contou as 5 recentes', hist[0].progresso.grupos[0].feitas === 5);
  conferir('bloco fechado é contado até o seu fim', bloco1.progresso.hoje === bloco1.bloco.fim);
}

console.log('\n9. Ano de início: CR recente não deve habitualidade anterior');
{
  // Índice mínimo: bloco 0 termina em 26/12/2024, bloco 1 em 26/12/2025, etc.
  conferir('início 2022 → índice mínimo 0 (tudo)', indiceMinimoDoAno(2022) === 0);
  conferir('início 2024 → índice mínimo 0 (bloco 0 ainda conta)', indiceMinimoDoAno(2024) === 0);
  conferir('início 2025 → índice mínimo 1', indiceMinimoDoAno(2025) === 1);
  conferir('início 2026 → índice mínimo 2', indiceMinimoDoAno(2026) === 2);

  const armas = [arma('CC_RESTRITA')];
  const sessoes = [sessao('2025-06-01', ['CC_RESTRITA'])];

  // HOJE = 2026-09-27 → bloco vigente é o 2. Sem corte: blocos 2,1,0.
  const cheio = historicoBlocos(armas, sessoes, HOJE, true, 2022);
  conferir('início 2022 mantém os 3 blocos', cheio.length === 3, `${cheio.length}`);

  // CR de 2025: o bloco 0 (fim 26/12/2024) some; ficam os blocos 2 e 1.
  const de2025 = historicoBlocos(armas, sessoes, HOJE, true, 2025);
  conferir('início 2025 → 2 blocos (some o 0)', de2025.length === 2, `${de2025.length}`);
  conferir(
    'o mais antigo mostrado é o bloco 1',
    de2025[de2025.length - 1].bloco.indice === 1
  );

  // CR de 2026: só o bloco vigente.
  const de2026 = historicoBlocos(armas, sessoes, HOJE, true, 2026);
  conferir('início 2026 → só o bloco vigente', de2026.length === 1 && de2026[0].bloco.indice === 2);

  // Ano futuro além do vigente nunca apaga o bloco em curso.
  const futuro = historicoBlocos(armas, sessoes, HOJE, true, 2030);
  conferir('início no futuro mantém ao menos o bloco vigente', futuro.length === 1);
}

console.log(falhas ? `\n${falhas} verificação(ões) falharam\n` : '\nTodas as verificações passaram\n');
process.exit(falhas ? 1 : 0);
