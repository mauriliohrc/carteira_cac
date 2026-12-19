'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, ErroApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import type {
  AcervoPush,
  AppVersoes,
  Entidade,
  EnvioPush,
  Noticia,
  PublicoPush,
  PushAgendado,
  UsuarioApp,
} from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';

type Base = PublicoPush['base'];
type Plataforma = 'IOS' | 'ANDROID';

const ROTULO_BASE: Record<Base, string> = {
  CONTAS: 'Com conta',
  TODOS: 'Todos (contas + anônimos)',
  ANONIMOS: 'Sem cadastro (anônimos)',
  USUARIO: 'Um usuário',
};

/** Acervos para o filtro combinável (OR entre os marcados). */
const ACERVOS_PUSH: { valor: AcervoPush; rotulo: string }[] = [
  { valor: 'ATIRADOR', rotulo: 'Atiradores' },
  { valor: 'CACA', rotulo: 'Caçadores' },
  { valor: 'COLECAO', rotulo: 'Colecionadores' },
  { valor: 'DEFESA_PESSOAL', rotulo: 'Defesa pessoal' },
];

type AbaPush = 'enviar' | 'habitualidade' | 'agendados' | 'historico';
const TABS: { id: AbaPush; rotulo: string }[] = [
  { id: 'enviar', rotulo: 'Enviar' },
  { id: 'habitualidade', rotulo: 'Habitualidade' },
  { id: 'agendados', rotulo: 'Agendados' },
  { id: 'historico', rotulo: 'Histórico' },
];

/** Dias da semana (índice = 0=Dom .. 6=Sáb, igual ao Date.getDay / servidor). */
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Data de hoje (YYYY-MM-DD) no fuso de Brasília — default do início. */
function hojeBrasilia(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

export default function PaginaPush() {
  return (
    <Protegido>
      <Suspense fallback={<div className="vazio">Carregando…</div>}>
        <Push />
      </Suspense>
    </Protegido>
  );
}

/**
 * Destino ao tocar no push: vira o objeto `dados` que o app resolve em
 * `hrefDeDados` (rota interna) ou abre como link externo. Retrocompatível —
 * apps que não conhecem a tela/campo só abrem normalmente (caixa de avisos),
 * sem quebrar. '' = sem destino.
 */
const DESTINOS_PUSH: { valor: string; rotulo: string; dados?: Record<string, string> }[] = [
  { valor: '', rotulo: 'Nenhum (abre o app)' },
  // `dados` dinâmico: a notícia é escolhida abaixo e vira `{ noticiaId }`.
  { valor: 'noticia', rotulo: 'Notícia específica (escolher abaixo)' },
  { valor: 'acervo', rotulo: 'Acervo', dados: { tela: '/(tabs)/acervo' } },
  { valor: 'habitualidade', rotulo: 'Habitualidades', dados: { tipo: 'habitualidade' } },
  { valor: 'caca', rotulo: 'Aba de Caça', dados: { tela: '/(tabs)/caca' } },
  { valor: 'servicos', rotulo: 'Serviços', dados: { tela: '/(tabs)/despachante' } },
  { valor: 'docs', rotulo: 'Meus docs', dados: { tela: '/pessoais' } },
  { valor: 'filiacao', rotulo: 'Filiação (Liga Brasil)', dados: { tela: '/filiacao' } },
  { valor: 'ajustes', rotulo: 'Ajustes', dados: { tela: '/mais' } },
  { valor: 'indicacao', rotulo: 'Indicação', dados: { tela: '/indicacao' } },
  { valor: 'cadastrar-arma', rotulo: 'Cadastrar arma (escolher CRAF/foto)', dados: { cadastrar: 'arma' } },
  {
    valor: 'cadastrar-documento',
    rotulo: 'Cadastrar documento (escolher PDF/foto)',
    dados: { cadastrar: 'documento' },
  },
  { valor: 'avaliar', rotulo: 'Avaliar o aplicativo (loja)', dados: { avaliar: '1' } },
  {
    valor: 'download',
    rotulo: 'Link de download (abre no navegador)',
    dados: { urlExterna: 'https://www.carteiracac.com/download' },
  },
  { valor: 'premium', rotulo: 'Paywall (assinatura)', dados: { tela: '/premium' } },
];

function Push() {
  const sp = useSearchParams();
  const [titulo, setTitulo] = useState('');
  const [corpo, setCorpo] = useState('');
  const [destino, setDestino] = useState('');
  // Notícia escolhida quando o destino é "Notícia específica" (deep-link noticiaId).
  const [noticiaSel, setNoticiaSel] = useState<Noticia | null>(null);

  // Público = filtros combináveis (AND).
  const [base, setBase] = useState<Base>('CONTAS');
  const [premium, setPremium] = useState<'' | 'PREMIUM' | 'NAO_PREMIUM' | 'PREMIUM_GRATUITO' | 'NUNCA_PREMIUM'>('');
  const [filiado, setFiliado] = useState<'' | 'SIM' | 'NAO'>('');
  const [acervos, setAcervos] = useState<AcervoPush[]>([]);
  const [plataformas, setPlataformas] = useState<Plataforma[]>([]); // vazio = todas
  const [usuarioId, setUsuarioId] = useState('');
  const [usuarioNome, setUsuarioNome] = useState('');
  const [entidadeAtiva, setEntidadeAtiva] = useState(false);
  const [entidadeId, setEntidadeId] = useState('');
  const [excluirEntidades, setExcluirEntidades] = useState(false);
  const [excluirIds, setExcluirIds] = useState<string[]>([]);
  const [soDesatualizados, setSoDesatualizados] = useState(false);
  const [versaoIgualAtivo, setVersaoIgualAtivo] = useState(false);
  const [versaoIgual, setVersaoIgual] = useState('');
  const [versaoMinAtivo, setVersaoMinAtivo] = useState(false);
  const [versaoMin, setVersaoMin] = useState('');
  const [versoes, setVersoes] = useState<AppVersoes | null>(null);
  const [semArma, setSemArma] = useState(false);
  const [semEmail, setSemEmail] = useState(false);
  const [inativosAtivo, setInativosAtivo] = useState(false);
  const [dias, setDias] = useState(30);

  const [entidades, setEntidades] = useState<Entidade[]>([]);
  const [historico, setHistorico] = useState<EnvioPush[]>([]);
  const [aba, setAba] = useState<AbaPush>('enviar');

  // ---- Agendamento (aba Enviar liga o modo "agendar") ----
  const [agendar, setAgendar] = useState(false);
  // "unica" = dispara uma só vez na data escolhida; "semanal" = repete nos dias
  // marcados dentro do período. A maioria dos pushes é única.
  const [repeticao, setRepeticao] = useState<'unica' | 'semanal'>('unica');
  // Id do agendamento em edição (null = criando um novo).
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [horario, setHorario] = useState('09:00');
  const [diasSemana, setDiasSemana] = useState<number[]>([]);
  const [inicioEm, setInicioEm] = useState(hojeBrasilia());
  const [fimEm, setFimEm] = useState('');
  const [agendados, setAgendados] = useState<PushAgendado[]>([]);
  const [agendando, setAgendando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // Chave de idempotência do envio atual: gerada ao abrir a confirmação e
  // reusada em cada clique de "Confirmar" — o servidor dispara uma vez só.
  const [idemKey, setIdemKey] = useState('');
  // Trava síncrona contra duplo-clique (o `disabled` por estado é assíncrono).
  const enviandoRef = useRef(false);
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState<string | null>(null);
  // Pop-up de confirmação: prévia (dry-run) de quem será atingido antes de enviar.
  const [previa, setPrevia] = useState<{
    resumo: string;
    totalUsuarios: number;
    totalTokens: number;
  } | null>(null);
  const [carregandoPrevia, setCarregandoPrevia] = useState(false);

  // ---- Lembrete de habitualidade (push personalizado por usuário) ----
  const [tituloFalta, setTituloFalta] = useState('🎯 Faltam {faltam} habitualidades');
  const [corpoFalta, setCorpoFalta] = useState(
    'Olá {nome}! Faltam apenas {faltam} habitualidades para ficar ok no período de 12 meses. Vá ao clube ou lance suas habitualidades!'
  );
  const [incluirEmDia, setIncluirEmDia] = useState(false);
  const [tituloOk, setTituloOk] = useState('🎯 Habitualidade em dia!');
  const [corpoOk, setCorpoOk] = useState(
    'Parabéns {nome}! Suas {feitas} habitualidades estão em dia nos últimos 12 meses. Continue assim!'
  );
  const [enviandoHab, setEnviandoHab] = useState(false);
  const [erroHab, setErroHab] = useState('');
  const [resultadoHab, setResultadoHab] = useState<string | null>(null);

  // Filtros de conta só valem para público com conta.
  const permiteFiltroConta = base === 'CONTAS' || base === 'TODOS';

  // Destino "Notícia específica": o `dados` é { noticiaId } da notícia escolhida.
  const destinoNoticia = destino === 'noticia';

  /** Monta o objeto `dados` do push conforme o destino escolhido. */
  function dadosDoEnvio(): Record<string, string> | undefined {
    if (destinoNoticia) return noticiaSel ? { noticiaId: noticiaSel.id } : undefined;
    return DESTINOS_PUSH.find((d) => d.valor === destino)?.dados;
  }

  /** Rótulo legível da ação ao tocar (usado na confirmação). */
  function acaoRotulo(): string {
    if (destinoNoticia) {
      return noticiaSel ? `Abre a notícia: ${noticiaSel.titulo}` : 'Notícia (nenhuma escolhida)';
    }
    return DESTINOS_PUSH.find((d) => d.valor === destino)?.rotulo ?? 'Abre o app';
  }

  // Com destino de notícia, é obrigatório ter escolhido uma notícia.
  const destinoValido = !destinoNoticia || !!noticiaSel;

  // Prefill vindo da lista de usuários ("Notificar").
  useEffect(() => {
    const uid = sp.get('usuarioId');
    const nome = sp.get('nome');
    if (uid) {
      setBase('USUARIO');
      setUsuarioId(uid);
      setUsuarioNome(nome ?? uid);
    }
  }, [sp]);

  const carregarHistorico = useCallback(async () => {
    const r = await api<{ envios: EnvioPush[] }>('/api/admin/push?limite=20');
    setHistorico(r.envios);
  }, []);

  const carregarAgendados = useCallback(async () => {
    const r = await api<{ agendamentos: PushAgendado[] }>('/api/admin/push-agendado');
    setAgendados(r.agendamentos);
  }, []);

  useEffect(() => {
    api<{ entidades: Entidade[] }>('/api/admin/entidades').then((r) => setEntidades(r.entidades));
    api<AppVersoes>('/api/admin/app-versoes').then(setVersoes).catch(() => {});
    carregarHistorico();
    carregarAgendados();
  }, [carregarHistorico, carregarAgendados]);

  function alternarDia(d: number) {
    setDiasSemana((atual) =>
      atual.includes(d) ? atual.filter((x) => x !== d) : [...atual, d].sort((a, b) => a - b)
    );
  }

  /** Dia da semana (0=Dom..6=Sáb) de uma data YYYY-MM-DD, pelo calendário (UTC). */
  function diaDaSemanaISO(iso: string): number {
    return new Date(`${iso}T00:00:00.000Z`).getUTCDay();
  }

  /** Limpa o modo de agendamento/edição e volta o form ao estado de criação. */
  function limparAgendamento() {
    setEditandoId(null);
    setRepeticao('unica');
    setDiasSemana([]);
    setFimEm('');
    setAgendar(false);
    setTitulo('');
    setCorpo('');
    setDestino('');
    setNoticiaSel(null);
  }

  /** Cria (POST) ou salva (PATCH, quando editando) o agendamento — não envia agora. */
  async function agendarPush() {
    setErro('');
    setResultado(null);
    setAgendando(true);
    const dados = dadosDoEnvio();
    // Modo "uma vez": dispara só na data escolhida — modelado como início=fim na
    // mesma data e o único dia da semana correspondente (o cron encerra depois).
    const umaVez = repeticao === 'unica';
    const corpoReq = {
      titulo,
      corpo,
      // Em edição, `null` limpa um deep-link removido; na criação, omitimos.
      ...(editandoId ? { dados: dados ?? null } : dados ? { dados } : {}),
      publico: montarPublico(),
      horario,
      diasSemana: umaVez ? [diaDaSemanaISO(inicioEm)] : diasSemana,
      inicioEm,
      fimEm: umaVez ? inicioEm : fimEm || null,
      ativo: true,
    };
    try {
      await api(
        editandoId ? `/api/admin/push-agendado/${editandoId}` : '/api/admin/push-agendado',
        { metodo: editandoId ? 'PATCH' : 'POST', corpo: corpoReq }
      );
      limparAgendamento();
      await carregarAgendados();
      setAba('agendados');
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao agendar');
    } finally {
      setAgendando(false);
    }
  }

  /** Reconstrói os filtros de público (inverso de `montarPublico`) ao editar. */
  function aplicarPublico(pub: PublicoPush) {
    setBase(pub.base ?? 'CONTAS');
    setUsuarioId(pub.usuarioId ?? '');
    setUsuarioNome('');
    setPlataformas(pub.plataformas ?? []);
    setEntidadeAtiva(!!pub.entidadeId);
    setEntidadeId(pub.entidadeId ?? '');
    setExcluirEntidades(!!pub.excluirEntidadeIds?.length);
    setExcluirIds(pub.excluirEntidadeIds ?? []);
    setSemArma(!!pub.semArma);
    setSemEmail(!!pub.semEmail);
    setInativosAtivo(!!pub.inativosDias);
    setDias(pub.inativosDias ?? 30);
    setPremium(pub.premium ?? '');
    setFiliado(pub.filiado ?? '');
    setAcervos(pub.acervos ?? []);
    setSoDesatualizados(!!pub.versaoMenorQue);
    setVersaoIgualAtivo(!!pub.versaoIgual);
    setVersaoIgual(pub.versaoIgual ?? '');
    setVersaoMinAtivo(!!pub.versaoMaiorOuIgual);
    setVersaoMin(pub.versaoMaiorOuIgual ?? '');
  }

  /** Reconstrói o destino/deep-link (inverso de `dadosDoEnvio`) ao editar. */
  function aplicarDados(dados: Record<string, string> | null) {
    if (!dados) {
      setDestino('');
      setNoticiaSel(null);
      return;
    }
    if (dados.noticiaId) {
      setDestino('noticia');
      // Placeholder: round-trip pelo id; o admin pode re-escolher a notícia.
      setNoticiaSel({ id: dados.noticiaId, titulo: 'Notícia selecionada' } as Noticia);
      return;
    }
    const igual = (a: Record<string, string>, b?: Record<string, string>) =>
      !!b && JSON.stringify(a) === JSON.stringify(b);
    const achado = DESTINOS_PUSH.find((d) => igual(dados, d.dados));
    setDestino(achado?.valor ?? '');
    setNoticiaSel(null);
  }

  /** Carrega um agendamento no formulário da aba Enviar para edição. */
  function editarAgendado(a: PushAgendado) {
    setEditandoId(a.id);
    setTitulo(a.titulo);
    setCorpo(a.corpo);
    aplicarDados(a.dados);
    aplicarPublico(a.publico);
    setHorario(a.horario);
    // Heurística de "uma vez": começa e termina no mesmo dia.
    const umaVez = !!a.fimEm && a.fimEm === a.inicioEm;
    setRepeticao(umaVez ? 'unica' : 'semanal');
    setDiasSemana(a.diasSemana);
    setInicioEm(a.inicioEm);
    setFimEm(a.fimEm ?? '');
    setAgendar(true);
    setAba('enviar');
    setErro('');
    setResultado(null);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * "Copiar campanha": recria um envio do histórico no formulário (novo, não
   * edição), com o MESMO conteúdo, público e deep-link — o admin ajusta o que
   * quiser e reenvia ou agenda. Envios antigos não guardam o público: nesses, só
   * o conteúdo é copiado (o público fica no estado atual do formulário).
   */
  function copiarEnvio(e: EnvioPush) {
    setEditandoId(null); // é um envio novo, não edição de agendamento
    setAgendar(false);
    setTitulo(e.titulo);
    setCorpo(e.corpo);
    aplicarDados(e.dados ?? null);
    if (e.publico) aplicarPublico(e.publico);
    setErro('');
    setResultado(null);
    setPrevia(null);
    setAba('enviar');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function alternarAtivoAgendado(a: PushAgendado) {
    await api(`/api/admin/push-agendado/${a.id}`, {
      metodo: 'PATCH',
      corpo: { ativo: !a.ativo },
    });
    carregarAgendados();
  }

  async function excluirAgendado(a: PushAgendado) {
    if (!confirm(`Excluir o agendamento "${a.titulo}"?`)) return;
    await api(`/api/admin/push-agendado/${a.id}`, { metodo: 'DELETE' });
    carregarAgendados();
  }

  function alternarExcluir(id: string) {
    setExcluirIds((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));
  }

  function alternarPlataforma(p: Plataforma) {
    setPlataformas((atual) => (atual.includes(p) ? atual.filter((x) => x !== p) : [...atual, p]));
  }

  function alternarAcervo(a: AcervoPush) {
    setAcervos((atual) => (atual.includes(a) ? atual.filter((x) => x !== a) : [...atual, a]));
  }

  function montarPublico(): PublicoPush {
    const pub: PublicoPush = { base };
    if (plataformas.length) pub.plataformas = plataformas;
    if (base === 'USUARIO') pub.usuarioId = usuarioId;
    if (permiteFiltroConta) {
      if (entidadeAtiva && entidadeId) pub.entidadeId = entidadeId;
      if (semArma) pub.semArma = true;
      if (semEmail) pub.semEmail = true;
      if (inativosAtivo && dias >= 1) pub.inativosDias = Number(dias);
      // Categorias (combináveis, E): plano, filiação e acervo.
      if (premium) pub.premium = premium;
      if (filiado) pub.filiado = filiado;
      if (acervos.length) pub.acervos = acervos;
    }
    // Exclusão por entidade e filtro de versão valem para qualquer base.
    if (excluirEntidades && excluirIds.length) pub.excluirEntidadeIds = excluirIds;
    if (soDesatualizados && versoes?.latest) pub.versaoMenorQue = versoes.latest;
    if (versaoIgualAtivo && versaoIgual) pub.versaoIgual = versaoIgual;
    if (versaoMinAtivo && versaoMin) pub.versaoMaiorOuIgual = versaoMin;
    return pub;
  }

  const publicoValido =
    (base !== 'USUARIO' || !!usuarioId) &&
    (!permiteFiltroConta || !entidadeAtiva || !!entidadeId) &&
    (!permiteFiltroConta || !inativosAtivo || dias >= 1) &&
    (!versaoIgualAtivo || !!versaoIgual) &&
    (!versaoMinAtivo || !!versaoMin);

  const agendamentoValido =
    !!titulo &&
    !!corpo &&
    publicoValido &&
    destinoValido &&
    !!horario &&
    !!inicioEm &&
    (repeticao === 'unica' || diasSemana.length > 0);

  /** Passo 1: calcula a prévia (sem enviar) e abre o pop-up de confirmação. */
  async function abrirConfirmacao() {
    setErro('');
    setResultado(null);
    setCarregandoPrevia(true);
    try {
      const r = await api<{ resumo: string; totalUsuarios: number; totalTokens: number }>(
        '/api/admin/push/previa',
        { metodo: 'POST', corpo: { publico: montarPublico() } }
      );
      setPrevia(r);
      // Uma chave por confirmação: reusada se o botão for clicado 2x.
      setIdemKey(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao calcular o público');
    } finally {
      setCarregandoPrevia(false);
    }
  }

  /** Passo 2: envia de fato (chamado só ao confirmar no pop-up). */
  async function enviar() {
    // Trava síncrona: dois cliques rápidos não disparam dois POSTs (o `disabled`
    // só vale no próximo render). A idempotência no servidor é a 2ª rede.
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setErro('');
    setResultado(null);
    setPrevia(null);
    setEnviando(true);
    const dados = dadosDoEnvio();
    try {
      const r = await api<{
        totalUsuarios: number;
        totalTokens: number;
        aceitos: number;
        falhas: number;
        duplicado?: boolean;
      }>('/api/admin/push', {
        metodo: 'POST',
        corpo: {
          titulo,
          corpo,
          // Só manda `dados` quando há destino escolhido (tela interna, tipo
          // dedicado, link externo ou a notícia escolhida — { noticiaId }).
          ...(dados ? { dados } : {}),
          publico: montarPublico(),
          ...(idemKey ? { idempotencia: idemKey } : {}),
        },
      });
      setResultado(
        r.duplicado
          ? 'Este envio já havia sido disparado — ignorado para não duplicar.'
          : `Enviado para ${r.totalUsuarios} usuário(s) · ${r.totalTokens} dispositivo(s) · ${r.aceitos} aceito(s)` +
              (r.falhas ? ` · ${r.falhas} falha(s)` : '')
      );
      setTitulo('');
      setCorpo('');
      setDestino('');
      setNoticiaSel(null);
      setIdemKey('');
      carregarHistorico();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao enviar');
    } finally {
      setEnviando(false);
      enviandoRef.current = false;
    }
  }

  type RespostaHab = {
    simulado: boolean;
    usuariosAvaliados: number;
    usuariosFalta: number;
    usuariosEmDia: number;
    usuariosSemObrigacao: number;
    usuariosSemDispositivo: number;
    totalTokens: number;
    aceitos: number;
    falhas: number;
  };

  async function dispararHabitualidade(simular: boolean) {
    setErroHab('');
    setResultadoHab(null);
    setEnviandoHab(true);
    try {
      const r = await api<RespostaHab>('/api/admin/push/habitualidade', {
        metodo: 'POST',
        corpo: {
          tituloFalta,
          corpoFalta,
          incluirEmDia,
          tituloOk: incluirEmDia ? tituloOk : undefined,
          corpoOk: incluirEmDia ? corpoOk : undefined,
          simular,
          publico: montarPublico(),
        },
      });
      const base =
        `${r.usuariosFalta} com habitualidade faltando` +
        (incluirEmDia ? ` · ${r.usuariosEmDia} em dia` : '') +
        ` · ${r.totalTokens} dispositivo(s)` +
        ` · ${r.usuariosSemObrigacao} sem obrigação` +
        (r.usuariosSemDispositivo ? ` · ${r.usuariosSemDispositivo} sem aparelho` : '');
      setResultadoHab(
        r.simulado
          ? `Prévia (nada enviado): ${base}`
          : `Enviado! ${base} · ${r.aceitos} aceito(s)` + (r.falhas ? ` · ${r.falhas} falha(s)` : '')
      );
      if (!r.simulado) carregarHistorico();
    } catch (e) {
      setErroHab(e instanceof ErroApi ? e.message : 'Falha ao disparar');
    } finally {
      setEnviandoHab(false);
    }
  }

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Push</h1>
          <p className="subtitulo">Notificação para os usuários do aplicativo.</p>
        </div>
      </div>

      <div className="filtros" style={{ marginBottom: 16 }}>
        <div className="filtro-grupo">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`filtro-chip ${aba === t.id ? 'ativo' : ''}`}
              onClick={() => setAba(t.id)}
            >
              {t.rotulo}
            </button>
          ))}
        </div>
      </div>

      {aba === 'enviar' && (
      <div className="cartao">
        <div className="campo">
          <label>Título *</label>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} />
        </div>
        <div className="campo">
          <label>Mensagem *</label>
          <textarea
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
            maxLength={1000}
            style={{ minHeight: 90 }}
          />
        </div>

        {/* ---------- Abrir ao tocar (deep link) ---------- */}
        <div className="campo">
          <label>Abrir ao tocar</label>
          <select value={destino} onChange={(e) => setDestino(e.target.value)}>
            {DESTINOS_PUSH.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.rotulo}
              </option>
            ))}
          </select>
          <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>
            Para onde o app vai quando o usuário toca na notificação.
          </span>

          {destinoNoticia && (
            <div style={{ marginTop: 12 }}>
              <BuscaNoticia
                selecionada={noticiaSel}
                aoEscolher={(n) => {
                  setNoticiaSel(n);
                  // Conveniência: puxa título/mensagem da notícia se estiverem vazios.
                  if (!titulo.trim()) setTitulo(n.titulo);
                  if (!corpo.trim()) setCorpo(n.resumo ?? 'Toque para ler a notícia.');
                }}
                aoLimpar={() => setNoticiaSel(null)}
              />
              {noticiaSel?.entidadeNome && (
                <p
                  style={{
                    marginTop: 8,
                    fontSize: 12,
                    color: 'var(--aviso, #b45309)',
                  }}
                >
                  ⚠️ Esta notícia é exclusiva da entidade <strong>{noticiaSel.entidadeNome}</strong>.
                  Quem não for vinculado a ela recebe o push, mas não consegue abrir a notícia.
                  Considere mirar o público nessa entidade.
                </p>
              )}
            </div>
          )}
        </div>

        {/* ---------- Público: base + TODOS os filtros combináveis (E) ---------- */}
        <div className="campo">
          <label>Público</label>
          <div className="radio-linha">
            {(Object.keys(ROTULO_BASE) as Base[]).map((b) => (
              <label key={b} className={`radio-opcao ${base === b ? 'sel' : ''}`}>
                <input
                  type="radio"
                  name="base"
                  checked={base === b}
                  onChange={() => setBase(b)}
                  style={{ width: 'auto' }}
                />
                {ROTULO_BASE[b]}
              </label>
            ))}
          </div>

          {base === 'USUARIO' && (
            <BuscaUsuario
              selecionadoId={usuarioId}
              selecionadoNome={usuarioNome}
              aoEscolher={(u) => {
                setUsuarioId(u.id);
                setUsuarioNome(u.nome);
              }}
            />
          )}

          {base !== 'USUARIO' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                marginTop: 14,
                paddingTop: 14,
                borderTop: '1px solid var(--borda, rgba(0,0,0,.1))',
              }}
            >
              <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>
                Os filtros abaixo combinam entre si (E). Sem nenhum marcado, vai para todo o público
                escolhido acima.
              </span>

              {/* Plataforma (qualquer base) */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Plataforma</div>
                <div className="radio-linha">
                  {(['IOS', 'ANDROID'] as Plataforma[]).map((p) => (
                    <label key={p} className={`radio-opcao ${plataformas.includes(p) ? 'sel' : ''}`}>
                      <input
                        type="checkbox"
                        checked={plataformas.includes(p)}
                        onChange={() => alternarPlataforma(p)}
                        style={{ width: 'auto' }}
                      />
                      {p === 'IOS' ? 'iOS' : 'Android'}
                    </label>
                  ))}
                  <span style={{ color: 'var(--texto-suave)', fontSize: 12, alignSelf: 'center' }}>
                    {plataformas.length === 0 || plataformas.length === 2 ? 'todas' : ''}
                  </span>
                </div>
              </div>

              {permiteFiltroConta && (
                <>
                  {/* Plano premium */}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Plano</div>
                    <select
                      value={premium}
                      onChange={(e) => setPremium(e.target.value as typeof premium)}
                      style={{ maxWidth: 360 }}
                    >
                      <option value="">Qualquer plano</option>
                      <option value="PREMIUM">Premium</option>
                      <option value="NAO_PREMIUM">Não premium</option>
                      <option value="PREMIUM_GRATUITO">Premium gratuito (cortesia)</option>
                      <option value="NUNCA_PREMIUM">Nunca foi premium</option>
                    </select>
                  </div>

                  {/* Filiação à liga */}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Filiação à liga</div>
                    <select
                      value={filiado}
                      onChange={(e) => setFiliado(e.target.value as typeof filiado)}
                      style={{ maxWidth: 360 }}
                    >
                      <option value="">Qualquer</option>
                      <option value="SIM">Filiados</option>
                      <option value="NAO">Não filiados</option>
                    </select>
                  </div>

                  {/* Acervo (tem arma do tipo; OR entre os marcados) */}
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                      Acervo (tem arma do tipo)
                    </div>
                    <div className="radio-linha">
                      {ACERVOS_PUSH.map((a) => (
                        <label
                          key={a.valor}
                          className={`radio-opcao ${acervos.includes(a.valor) ? 'sel' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={acervos.includes(a.valor)}
                            onChange={() => alternarAcervo(a.valor)}
                            style={{ width: 'auto' }}
                          />
                          {a.rotulo}
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Vínculo com entidade + outros refinos de conta */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <label className="radio-opcao" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={entidadeAtiva}
                        onChange={(e) => setEntidadeAtiva(e.target.checked)}
                        style={{ width: 'auto' }}
                      />
                      Vinculados a uma entidade
                    </label>
                    {entidadeAtiva && (
                      <select
                        value={entidadeId}
                        onChange={(e) => setEntidadeId(e.target.value)}
                        style={{ marginLeft: 26, maxWidth: 360 }}
                      >
                        <option value="">— escolha uma entidade —</option>
                        {entidades.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.nome}
                          </option>
                        ))}
                      </select>
                    )}

                    <label className="radio-opcao" style={{ cursor: 'pointer' }}>
                      <input type="checkbox" checked={semArma} onChange={(e) => setSemArma(e.target.checked)} style={{ width: 'auto' }} />
                      Sem arma cadastrada
                    </label>

                    <label className="radio-opcao" style={{ cursor: 'pointer' }}>
                      <input type="checkbox" checked={semEmail} onChange={(e) => setSemEmail(e.target.checked)} style={{ width: 'auto' }} />
                      E-mail não validado
                    </label>

                    <label className="radio-opcao" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={inativosAtivo}
                        onChange={(e) => setInativosAtivo(e.target.checked)}
                        style={{ width: 'auto' }}
                      />
                      Inativos
                    </label>
                    {inativosAtivo && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 26 }}>
                        <span style={{ color: 'var(--texto-suave)', fontSize: 14 }}>Sem acessar há mais de</span>
                        <input type="number" min={1} value={dias} onChange={(e) => setDias(Number(e.target.value))} style={{ width: 90 }} />
                        <span style={{ color: 'var(--texto-suave)', fontSize: 14 }}>dias</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Excluir entidades + desatualizados (valem para qualquer base) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="radio-opcao" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={excluirEntidades}
                    onChange={(e) => setExcluirEntidades(e.target.checked)}
                    style={{ width: 'auto' }}
                  />
                  Excluir entidades do envio
                </label>
                {excluirEntidades && (
                  <div style={{ marginLeft: 26, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {entidades.map((e) => (
                      <label
                        key={e.id}
                        className={`radio-opcao ${excluirIds.includes(e.id) ? 'sel' : ''}`}
                        style={{ cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          checked={excluirIds.includes(e.id)}
                          onChange={() => alternarExcluir(e.id)}
                          style={{ width: 'auto' }}
                        />
                        {e.nome}
                      </label>
                    ))}
                    {entidades.length === 0 && (
                      <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>Nenhuma entidade.</span>
                    )}
                  </div>
                )}

                <label
                  className="radio-opcao"
                  style={{ cursor: versoes?.latest ? 'pointer' : 'not-allowed', opacity: versoes?.latest ? 1 : 0.6 }}
                >
                  <input
                    type="checkbox"
                    checked={soDesatualizados}
                    onChange={(e) => setSoDesatualizados(e.target.checked)}
                    disabled={!versoes?.latest}
                    style={{ width: 'auto' }}
                  />
                  Só desatualizados{' '}
                  {versoes?.latest ? `(versão < ${versoes.latest})` : '(sem dados de versão)'}
                </label>

                <label
                  className="radio-opcao"
                  style={{
                    cursor: versoes?.versoes?.length ? 'pointer' : 'not-allowed',
                    opacity: versoes?.versoes?.length ? 1 : 0.6,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={versaoIgualAtivo}
                    onChange={(e) => setVersaoIgualAtivo(e.target.checked)}
                    disabled={!versoes?.versoes?.length}
                    style={{ width: 'auto' }}
                  />
                  Só atualizados na versão
                </label>
                {versaoIgualAtivo && (
                  <select
                    value={versaoIgual}
                    onChange={(e) => setVersaoIgual(e.target.value)}
                    style={{ marginLeft: 26, maxWidth: 240 }}
                  >
                    <option value="">Escolha a versão…</option>
                    {versoes?.versoes
                      ?.filter((v) => v.versao)
                      .map((v) => (
                        <option key={v.versao} value={v.versao as string}>
                          {v.versao} ({v.usuarios})
                        </option>
                      ))}
                  </select>
                )}

                <label
                  className="radio-opcao"
                  style={{
                    cursor: versoes?.versoes?.length ? 'pointer' : 'not-allowed',
                    opacity: versoes?.versoes?.length ? 1 : 0.6,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={versaoMinAtivo}
                    onChange={(e) => setVersaoMinAtivo(e.target.checked)}
                    disabled={!versoes?.versoes?.length}
                    style={{ width: 'auto' }}
                  />
                  Dessa versão pra cima
                </label>
                {versaoMinAtivo && (
                  <select
                    value={versaoMin}
                    onChange={(e) => setVersaoMin(e.target.value)}
                    style={{ marginLeft: 26, maxWidth: 240 }}
                  >
                    <option value="">Escolha a versão mínima…</option>
                    {versoes?.versoes
                      ?.filter((v) => v.versao)
                      .map((v) => (
                        <option key={v.versao} value={v.versao as string}>
                          {v.versao} e acima
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ---------- Agendamento (envio automático no horário de Brasília) ---------- */}
        <div
          className="campo"
          style={{ borderTop: '1px solid var(--borda, rgba(0,0,0,.1))', paddingTop: 14 }}
        >
          <label className="radio-opcao" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={agendar}
              onChange={(e) => setAgendar(e.target.checked)}
              style={{ width: 'auto' }}
            />
            Agendar em vez de enviar agora
          </label>

          {agendar && editandoId && (
            <div
              style={{
                marginTop: 12,
                padding: '8px 12px',
                borderRadius: 8,
                background: 'var(--acento-fraco)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                fontSize: 13,
              }}
            >
              <span>✏️ Editando um agendamento existente.</span>
              <button type="button" className="secundario pequeno" onClick={limparAgendamento}>
                Cancelar edição
              </button>
            </div>
          )}

          {agendar && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 14 }}>
              {/* Modo: uma vez (padrão) ou repetição semanal. */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Frequência</div>
                <div className="radio-linha">
                  {([
                    ['unica', 'Uma vez'],
                    ['semanal', 'Repetir (dias da semana)'],
                  ] as const).map(([valor, rotulo]) => (
                    <label
                      key={valor}
                      className={`radio-opcao ${repeticao === valor ? 'sel' : ''}`}
                      style={{ cursor: 'pointer' }}
                    >
                      <input
                        type="radio"
                        name="repeticao"
                        checked={repeticao === valor}
                        onChange={() => setRepeticao(valor)}
                        style={{ width: 'auto' }}
                      />
                      {rotulo}
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                    Horário (Brasília)
                  </div>
                  <input
                    type="time"
                    value={horario}
                    onChange={(e) => setHorario(e.target.value)}
                    style={{ width: 140 }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                    {repeticao === 'unica' ? 'Data do disparo' : 'Início'}
                  </div>
                  <input
                    type="date"
                    value={inicioEm}
                    min={repeticao === 'unica' ? hojeBrasilia() : undefined}
                    onChange={(e) => setInicioEm(e.target.value)}
                    style={{ width: 180 }}
                  />
                </div>
                {repeticao === 'semanal' && (
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                      Fim (opcional)
                    </div>
                    <input
                      type="date"
                      value={fimEm}
                      min={inicioEm}
                      onChange={(e) => setFimEm(e.target.value)}
                      style={{ width: 180 }}
                    />
                  </div>
                )}
              </div>

              {repeticao === 'semanal' && (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Repetir nos dias</div>
                  <div className="radio-linha">
                    {DIAS_SEMANA.map((d, i) => (
                      <label
                        key={i}
                        className={`radio-opcao ${diasSemana.includes(i) ? 'sel' : ''}`}
                        style={{ cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          checked={diasSemana.includes(i)}
                          onChange={() => alternarDia(i)}
                          style={{ width: 'auto' }}
                        />
                        {d}
                      </label>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="secundario pequeno"
                      onClick={() => setDiasSemana([1, 2, 3, 4, 5])}
                    >
                      Dias úteis
                    </button>
                    <button
                      type="button"
                      className="secundario pequeno"
                      onClick={() => setDiasSemana([0, 1, 2, 3, 4, 5, 6])}
                    >
                      Todos os dias
                    </button>
                    <button
                      type="button"
                      className="secundario pequeno"
                      onClick={() => setDiasSemana([])}
                    >
                      Limpar
                    </button>
                  </div>
                </div>
              )}

              <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>
                {repeticao === 'unica'
                  ? 'Dispara uma única vez, na data e horário acima (fuso de Brasília). O público é resolvido na hora.'
                  : 'O público é resolvido na hora do disparo. Cada dia marcado dispara uma vez, no horário acima (fuso de Brasília).'}
              </span>
            </div>
          )}
        </div>

        {resultado && <div className="resultado-ok">{resultado}</div>}
        {erro && <p className="erro">{erro}</p>}

        {agendar ? (
          <button onClick={agendarPush} disabled={agendando || !agendamentoValido}>
            {agendando
              ? 'Salvando…'
              : editandoId
                ? 'Salvar alterações'
                : 'Agendar push'}
          </button>
        ) : (
          <button
            onClick={abrirConfirmacao}
            disabled={
              enviando || carregandoPrevia || !titulo || !corpo || !publicoValido || !destinoValido
            }
          >
            {carregandoPrevia ? 'Calculando público…' : enviando ? 'Enviando…' : 'Enviar push'}
          </button>
        )}
      </div>
      )}

      {previa && (
        <ConfirmacaoPush
          previa={previa}
          titulo={titulo}
          corpo={corpo}
          acaoRotulo={acaoRotulo()}
          versaoRotulo={
            versaoIgualAtivo && versaoIgual
              ? `Somente versão ${versaoIgual}`
              : versaoMinAtivo && versaoMin
                ? `Versão ${versaoMin} e acima`
                : soDesatualizados && versoes?.latest
                  ? `Desatualizados (< ${versoes.latest})`
                  : 'Todas as versões'
          }
          enviando={enviando}
          aoCancelar={() => setPrevia(null)}
          aoConfirmar={enviar}
        />
      )}

      {aba === 'habitualidade' && (
      <>
      <h2 style={{ marginTop: 0 }}>Lembrete de habitualidade</h2>
      <p className="subtitulo">
        Push personalizado: cada usuário recebe quantas habitualidades faltam para ficar em dia nos
        últimos 12 meses. Usa o <strong>mesmo público selecionado na aba Enviar</strong> (quem não é
        atirador é ignorado automaticamente).
      </p>

      <div className="cartao">
        <div
          style={{
            background: 'var(--fundo-suave, rgba(0,0,0,.04))',
            borderRadius: 8,
            padding: '10px 12px',
            marginBottom: 14,
            fontSize: 13,
            color: 'var(--texto-suave)',
          }}
        >
          Variáveis: <code>{'{nome}'}</code> (primeiro nome) · <code>{'{faltam}'}</code> (quantas
          faltam) · <code>{'{feitas}'}</code> (habitualidades nos últimos 12 meses)
        </div>

        <div className="campo">
          <label>Título — quem está faltando *</label>
          <input value={tituloFalta} onChange={(e) => setTituloFalta(e.target.value)} maxLength={120} />
        </div>
        <div className="campo">
          <label>Mensagem — quem está faltando *</label>
          <textarea
            value={corpoFalta}
            onChange={(e) => setCorpoFalta(e.target.value)}
            maxLength={1000}
            style={{ minHeight: 80 }}
          />
        </div>

        <div className="campo">
          <label className="radio-opcao" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={incluirEmDia}
              onChange={(e) => setIncluirEmDia(e.target.checked)}
              style={{ width: 'auto' }}
            />
            Também avisar quem já está em dia
          </label>
        </div>

        {incluirEmDia && (
          <>
            <div className="campo">
              <label>Título — quem está em dia *</label>
              <input value={tituloOk} onChange={(e) => setTituloOk(e.target.value)} maxLength={120} />
            </div>
            <div className="campo">
              <label>Mensagem — quem está em dia *</label>
              <textarea
                value={corpoOk}
                onChange={(e) => setCorpoOk(e.target.value)}
                maxLength={1000}
                style={{ minHeight: 80 }}
              />
            </div>
          </>
        )}

        {resultadoHab && <div className="resultado-ok">{resultadoHab}</div>}
        {erroHab && <p className="erro">{erroHab}</p>}

        <div className="linha-acoes" style={{ gap: 10 }}>
          <button
            className="secundario"
            onClick={() => dispararHabitualidade(true)}
            disabled={enviandoHab || !tituloFalta || !corpoFalta || !publicoValido}
          >
            {enviandoHab ? 'Calculando…' : 'Simular (não envia)'}
          </button>
          <button
            onClick={() => dispararHabitualidade(false)}
            disabled={enviandoHab || !tituloFalta || !corpoFalta || !publicoValido}
          >
            {enviandoHab ? 'Enviando…' : 'Enviar lembrete'}
          </button>
        </div>
      </div>
      </>
      )}

      {aba === 'agendados' && (
      <>
      <h2 style={{ marginTop: 0 }}>Push agendados</h2>
      <p className="subtitulo">
        Disparam automaticamente no horário de Brasília, nos dias marcados. Crie um novo na aba{' '}
        <strong>Enviar</strong> marcando “Agendar em vez de enviar agora”.
      </p>

      {agendados.length === 0 ? (
        <div className="cartao">
          <div className="vazio">Nenhum agendamento. Crie um na aba Enviar.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {agendados.map((a) => (
            <div key={a.id} className="cartao" style={{ opacity: a.ativo ? 1 : 0.6 }}>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 15 }}>{a.titulo}</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: a.ativo ? 'var(--acento-fraco)' : 'var(--superficie-2)',
                        color: a.ativo ? 'var(--acento, var(--texto))' : 'var(--texto-suave)',
                      }}
                    >
                      {a.ativo ? 'ATIVO' : 'PAUSADO'}
                    </span>
                  </div>
                  <div style={{ color: 'var(--texto-suave)', fontSize: 13, marginTop: 4 }}>{a.corpo}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button className="secundario pequeno" onClick={() => editarAgendado(a)}>
                    Editar
                  </button>
                  <button className="secundario pequeno" onClick={() => alternarAtivoAgendado(a)}>
                    {a.ativo ? 'Pausar' : 'Ativar'}
                  </button>
                  <button className="secundario pequeno" onClick={() => excluirAgendado(a)}>
                    Excluir
                  </button>
                </div>
              </div>

              <dl
                style={{
                  margin: '12px 0 0',
                  display: 'grid',
                  gridTemplateColumns: 'auto 1fr',
                  gap: '6px 12px',
                  fontSize: 13,
                }}
              >
                <dt style={{ color: 'var(--texto-suave)' }}>Horário</dt>
                <dd style={{ margin: 0 }}>{a.horario} (Brasília)</dd>
                {(() => {
                  const umaVez = !!a.fimEm && a.fimEm === a.inicioEm;
                  return umaVez ? (
                    <>
                      <dt style={{ color: 'var(--texto-suave)' }}>Quando</dt>
                      <dd style={{ margin: 0 }}>
                        Uma vez em {a.inicioEm.split('-').reverse().join('/')}
                      </dd>
                    </>
                  ) : (
                    <>
                      <dt style={{ color: 'var(--texto-suave)' }}>Dias</dt>
                      <dd style={{ margin: 0 }}>
                        {a.diasSemana.length === 7
                          ? 'Todos os dias'
                          : a.diasSemana.map((d) => DIAS_SEMANA[d]).join(', ') || '—'}
                      </dd>
                      <dt style={{ color: 'var(--texto-suave)' }}>Período</dt>
                      <dd style={{ margin: 0 }}>
                        {a.inicioEm.split('-').reverse().join('/')}
                        {a.fimEm ? ` até ${a.fimEm.split('-').reverse().join('/')}` : ' · sem fim'}
                      </dd>
                    </>
                  );
                })()}
                <dt style={{ color: 'var(--texto-suave)' }}>Público</dt>
                <dd style={{ margin: 0 }}>{a.resumoPublico ?? '—'}</dd>
                <dt style={{ color: 'var(--texto-suave)' }}>Último disparo</dt>
                <dd style={{ margin: 0 }}>
                  {a.ultimoDisparoEm
                    ? `${dataHora(a.ultimoDisparoEm)}${
                        a.ultimaExecucaoResumo ? ` · ${a.ultimaExecucaoResumo}` : ''
                      }`
                    : 'Ainda não disparou'}
                </dd>
              </dl>
            </div>
          ))}
        </div>
      )}
      </>
      )}

      {aba === 'historico' && (
      <>
      <h2 style={{ marginTop: 0 }}>Histórico</h2>
      <div className="cartao" style={{ padding: 0 }}>
        {historico.length === 0 ? (
          <div className="vazio">Nenhum envio ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Título</th>
                <th>Público</th>
                <th>Usuários</th>
                <th>Aceitos</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {historico.map((e) => (
                <tr key={e.id}>
                  <td>{dataHora(e.criadoEm)}</td>
                  <td>{e.titulo}</td>
                  <td>{e.alvoTipo}</td>
                  <td>{e.totalUsuarios}</td>
                  <td>
                    {e.totalAceitos}/{e.totalTokens}
                  </td>
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <button
                      className="secundario pequeno"
                      onClick={() => copiarEnvio(e)}
                      title="Abrir no formulário com o mesmo conteúdo e público para reenviar ou agendar"
                    >
                      Copiar campanha
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </>
      )}
    </>
  );
}

function BuscaUsuario({
  selecionadoId,
  selecionadoNome,
  aoEscolher,
}: {
  selecionadoId: string;
  selecionadoNome: string;
  aoEscolher: (u: UsuarioApp) => void;
}) {
  const [termo, setTermo] = useState('');
  const [resultados, setResultados] = useState<UsuarioApp[]>([]);

  useEffect(() => {
    if (termo.trim().length < 2) {
      setResultados([]);
      return;
    }
    const t = setTimeout(async () => {
      const r = await api<{ usuarios: UsuarioApp[] }>(
        `/api/admin/usuarios-app?busca=${encodeURIComponent(termo.trim())}&limite=8`
      );
      setResultados(r.usuarios);
    }, 250);
    return () => clearTimeout(t);
  }, [termo]);

  if (selecionadoId) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <span>
          Para: <strong>{selecionadoNome}</strong>
        </span>
        <button className="secundario pequeno" onClick={() => aoEscolher({ id: '', nome: '' } as UsuarioApp)}>
          Trocar
        </button>
      </div>
    );
  }

  return (
    <div style={{ marginTop: 8 }}>
      <input
        placeholder="Buscar usuário por nome, e-mail ou CPF…"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
      />
      {resultados.length > 0 && (
        <div className="cartao" style={{ marginTop: 6, padding: 6 }}>
          {resultados.map((u) => (
            <div
              key={u.id}
              onClick={() => {
                aoEscolher(u);
                setTermo('');
                setResultados([]);
              }}
              style={{ padding: '8px 10px', cursor: 'pointer', borderRadius: 6 }}
            >
              {u.nome} <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>· {u.email}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Seletor de notícia publicada para o push abrir direto nela (deep-link).
 * Carrega as publicadas e filtra por título no cliente — a lista de notícias
 * é pequena e o endpoint admin não tem busca textual.
 */
function BuscaNoticia({
  selecionada,
  aoEscolher,
  aoLimpar,
}: {
  selecionada: Noticia | null;
  aoEscolher: (n: Noticia) => void;
  aoLimpar: () => void;
}) {
  const [termo, setTermo] = useState('');
  const [noticias, setNoticias] = useState<Noticia[]>([]);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    setCarregando(true);
    api<{ noticias: Noticia[] }>('/api/admin/noticias?status=PUBLICADA&limite=100')
      .then((r) => setNoticias(r.noticias))
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, []);

  if (selecionada) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span>
          Notícia: <strong>{selecionada.titulo}</strong>
        </span>
        <button className="secundario pequeno" onClick={aoLimpar}>
          Trocar
        </button>
      </div>
    );
  }

  const t = termo.trim().toLowerCase();
  const filtradas = t
    ? noticias.filter((n) => n.titulo.toLowerCase().includes(t))
    : noticias.slice(0, 8);

  return (
    <div>
      <input
        placeholder="Buscar notícia publicada pelo título…"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
      />
      {carregando ? (
        <div style={{ color: 'var(--texto-suave)', fontSize: 12, marginTop: 6 }}>Carregando…</div>
      ) : noticias.length === 0 ? (
        <div style={{ color: 'var(--texto-suave)', fontSize: 12, marginTop: 6 }}>
          Nenhuma notícia publicada. Publique uma na aba Notícias.
        </div>
      ) : (
        <div className="cartao" style={{ marginTop: 6, padding: 6 }}>
          {filtradas.length === 0 && (
            <div style={{ padding: '8px 10px', color: 'var(--texto-suave)', fontSize: 12 }}>
              Nada encontrado.
            </div>
          )}
          {filtradas.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                aoEscolher(n);
                setTermo('');
              }}
              style={{ padding: '8px 10px', cursor: 'pointer', borderRadius: 6 }}
            >
              {n.titulo}
              {n.entidadeNome && (
                <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}> · {n.entidadeNome}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Pop-up de confirmação antes do envio real: mostra quem será atingido, uma
 *  prévia de como o push aparece e a ação ao tocar. Só envia se confirmar. */
function ConfirmacaoPush({
  previa,
  titulo,
  corpo,
  acaoRotulo,
  versaoRotulo,
  enviando,
  aoCancelar,
  aoConfirmar,
}: {
  previa: { resumo: string; totalUsuarios: number; totalTokens: number };
  titulo: string;
  corpo: string;
  acaoRotulo: string;
  versaoRotulo: string;
  enviando: boolean;
  aoCancelar: () => void;
  aoConfirmar: () => void;
}) {
  const semNinguem = previa.totalTokens === 0;
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={aoCancelar}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        zIndex: 1000,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--superficie)',
          border: '1px solid var(--borda)',
          borderRadius: 14,
          padding: 20,
          width: '100%',
          maxWidth: 460,
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 18px 50px rgba(0,0,0,0.45)',
        }}
      >
        <h3 style={{ margin: '0 0 4px' }}>Confirmar envio do push</h3>
        <p className="subtitulo" style={{ marginTop: 0 }}>
          Revise antes de disparar. O envio é imediato e não pode ser desfeito.
        </p>

        {/* Quantidade atingida — destaque */}
        <div
          style={{
            display: 'flex',
            gap: 10,
            margin: '14px 0',
          }}
        >
          <div
            style={{
              flex: 1,
              background: 'var(--acento-fraco)',
              border: '1px solid var(--borda)',
              borderRadius: 10,
              padding: '12px 14px',
            }}
          >
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--texto)' }}>
              {previa.totalUsuarios}
            </div>
            <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>pessoa(s) atingida(s)</div>
          </div>
          <div
            style={{
              flex: 1,
              background: 'var(--superficie-2)',
              border: '1px solid var(--borda)',
              borderRadius: 10,
              padding: '12px 14px',
            }}
          >
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--texto)' }}>
              {previa.totalTokens}
            </div>
            <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>aparelho(s)</div>
          </div>
        </div>

        {/* Prévia de como o push aparece */}
        <div style={{ fontSize: 12, color: 'var(--texto-suave)', marginBottom: 6 }}>
          Como vai aparecer:
        </div>
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
            background: 'var(--superficie-3)',
            border: '1px solid var(--borda)',
            borderRadius: 12,
            padding: 12,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: 'var(--acento)',
              color: 'var(--sobre-acento)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            CAC
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: 'var(--texto-fraco)', textTransform: 'uppercase' }}>
              Carteira CAC · agora
            </div>
            <div style={{ fontWeight: 700, color: 'var(--texto)', wordBreak: 'break-word' }}>
              {titulo || '(sem título)'}
            </div>
            <div style={{ color: 'var(--texto-suave)', fontSize: 13, wordBreak: 'break-word' }}>
              {corpo || '(sem mensagem)'}
            </div>
          </div>
        </div>

        {/* Dados a confirmar */}
        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px' }}>
          <dt style={{ color: 'var(--texto-suave)', fontSize: 13 }}>Público-alvo</dt>
          <dd style={{ margin: 0, color: 'var(--texto)', fontSize: 13 }}>{previa.resumo}</dd>
          <dt style={{ color: 'var(--texto-suave)', fontSize: 13 }}>Versão do app</dt>
          <dd style={{ margin: 0, color: 'var(--texto)', fontSize: 13 }}>{versaoRotulo}</dd>
          <dt style={{ color: 'var(--texto-suave)', fontSize: 13 }}>Ação ao tocar</dt>
          <dd style={{ margin: 0, color: 'var(--texto)', fontSize: 13 }}>{acaoRotulo}</dd>
        </dl>

        {semNinguem && (
          <p className="erro" style={{ marginTop: 14 }}>
            Nenhum aparelho corresponde a este público — não há para quem enviar.
          </p>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
          <button type="button" className="secundario" onClick={aoCancelar} disabled={enviando}>
            Cancelar
          </button>
          <button type="button" onClick={aoConfirmar} disabled={enviando || semNinguem}>
            {enviando ? 'Enviando…' : `Confirmar e enviar`}
          </button>
        </div>
      </div>
    </div>
  );
}
