import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { abrirBanco } from '@/db';
import { listarArmas } from '@/db/armas';
import { definirFavorito, listarFavoritos } from '@/db/favoritos';
import { listarArquivos } from '@/db/arquivos';
import { listarDocumentos } from '@/db/documentos';
import { listarFotos, type Foto } from '@/db/fotos';
import { listarHabitualidades } from '@/db/habitualidades';
import { listarProcessos } from '@/db/processos';
import { listarLocais } from '@/db/locais';
import { CHAVES, gravarConfig, lerConfig } from '@/db/config';
import { gravarPerfilHabitualidade, lerPerfilHabitualidade } from '@/db/perfil';
import {
  listarAvisos,
  marcarAvisoLido,
  marcarTodosLidos,
  limparAvisos,
  type AvisoRecebido,
} from '@/db/avisos';
import { consultarPremium, consultarPremiumCache, observarPremium } from '@/billing';
import { useConta } from '@/conta/ContaContext';
import { sincronizar } from '@/sync';
import { pedirPermissao, prepararCanal, reagendarAlertas } from '@/notificacoes';
import { reagendarReengajamento } from '@/reengajamento';
import { publicarResumoWidget } from '@/widget/publicar';
import { limparCentral, observarRecebidos, sincronizarCaixa } from '@/notificacoes/caixa';
import { avaliar, PESO_SITUACAO, type InfoSituacao } from '@/domain/vencimento';
import {
  ANO_INICIO_MINIMO,
  calcularProgresso,
  conformidadeNivel,
  historicoBlocos,
  NIVEL_PADRAO,
  ordenarSessoes,
  type BlocoProgresso,
  type ConformidadeNivel,
  type ProgressoHabitualidade,
} from '@/domain/habitualidade';
import type {
  Arma,
  Arquivo,
  Documento,
  DocumentoComContexto,
  Habitualidade,
  LocalTiro,
  NivelAtirador,
  Processo,
} from '@/domain/tipos';

interface EstadoApp {
  pronto: boolean;
  /** Falha ao abrir o banco: sem isso o app abria vazio, parecendo sem dados. */
  erroInicial: string | null;
  tentarNovamente: () => Promise<void>;
  /** Primeiro acesso: mostra o onboarding no lugar da carteira. */
  precisaOnboarding: boolean;
  concluirOnboarding: () => Promise<void>;
  armas: Arma[];
  /** Ids das armas marcadas como favoritas (exibidas no topo do acervo). */
  favoritos: Set<string>;
  /** Liga/desliga o favorito de uma arma e sincroniza. */
  alternarFavorito: (armaId: string) => Promise<void>;
  documentos: DocumentoComContexto[];
  premium: boolean;
  /** Documentos vencidos ou dentro da janela de 30 dias, do mais urgente ao menos. */
  pendencias: (DocumentoComContexto & { info: InfoSituacao })[];
  documentosDaArma: (armaId: string) => DocumentoComContexto[];
  documentosPessoais: DocumentoComContexto[];
  /** Fotos do armamento, já na ordem — a primeira é a capa. */
  fotosDaArma: (armaId: string) => Foto[];
  /** Sessões de tiro registradas, da mais recente para a mais antiga. */
  habitualidades: Habitualidade[];
  /** Clubes e estandes cadastrados pelo usuário. */
  locais: LocalTiro[];
  /** Processos de despachante contratados (server-owned, via sync). */
  processos: Processo[];
  /** Andamento das 8 sessões por grupo no bloco de 12 meses em vigor. */
  progressoHabitualidade: ProgressoHabitualidade;
  /** Bloco vigente e anteriores (desde 27/12/2023), do mais recente ao mais antigo. */
  historicoHabitualidade: BlocoProgresso[];
  /** Nível do atirador (IN 311/2025) escolhido no perfil. Default Nível 1. */
  nivelAtirador: NivelAtirador;
  definirNivelAtirador: (nivel: NivelAtirador) => Promise<void>;
  /**
   * Ano a partir do qual a habitualidade é cobrada. Padrão 2022; quem ajusta
   * (no app ou no backoffice) fixa outro ano. Blocos anteriores somem do
   * histórico.
   */
  anoInicioHabitualidade: number;
  /** Fixa o ano de início; `null` volta ao padrão (2022). */
  definirInicioHabitualidade: (ano: number | null) => Promise<void>;
  /** Conformidade com a exigência de habitualidade do nível escolhido. */
  conformidadeNivel: ConformidadeNivel;
  /** Histórico das notificações que já chegaram ao aparelho. */
  avisos: AvisoRecebido[];
  avisosNaoLidos: number;
  recarregarAvisos: () => Promise<void>;
  marcarAvisosLidos: () => Promise<void>;
  /** Marca um aviso específico como lido (ao abri-lo pela caixa). */
  marcarUmAvisoLido: (id: string) => Promise<void>;
  apagarAvisos: () => Promise<void>;
  recarregar: () => Promise<void>;
  /** Sincroniza com a nuvem (inclui importar da Shooting House) e recarrega. */
  sincronizarAgora: () => Promise<void>;
  definirPremium: (valor: boolean) => Promise<void>;
  /** Acompanhar habitualidade no app. Default true; desligar some com ela. */
  gerenciarHabitualidade: boolean;
  definirGerenciarHabitualidade: (valor: boolean) => Promise<void>;
}

const Contexto = createContext<EstadoApp | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [pronto, setPronto] = useState(false);
  const [erroInicial, setErroInicial] = useState<string | null>(null);
  const [armas, setArmas] = useState<Arma[]>([]);
  const [favoritos, setFavoritos] = useState<Set<string>>(new Set());
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [habitualidades, setHabitualidades] = useState<Habitualidade[]>([]);
  const [locais, setLocais] = useState<LocalTiro[]>([]);
  const [processos, setProcessos] = useState<Processo[]>([]);
  const [premium, setPremium] = useState(false);
  const [gerenciarHabitualidade, setGerenciarHabitualidade] = useState(true);
  const [nivelAtirador, setNivelAtirador] = useState<NivelAtirador>(NIVEL_PADRAO);
  // null = automático (deriva do CR). Número = ano fixado pelo usuário.
  const [inicioManual, setInicioManual] = useState<number | null>(null);
  const [avisos, setAvisos] = useState<AvisoRecebido[]>([]);
  const [precisaOnboarding, setPrecisaOnboarding] = useState(false);
  const estadoAnterior = useRef<AppStateStatus>(AppState.currentState);
  const { logado, usuario } = useConta();

  const recarregarAvisos = useCallback(async () => {
    setAvisos(await listarAvisos());
  }, []);

  const carregar = useCallback(async () => {
    await abrirBanco();
    setErroInicial(null);
    const [
      listaArmas,
      listaDocs,
      listaArquivos,
      listaFotos,
      listaHabitualidades,
      listaLocais,
      listaFavoritos,
      listaProcessos,
      ehPremium,
      valorGerenciar,
      valorNivel,
      perfilHab,
    ] = await Promise.all([
      listarArmas(),
      listarDocumentos(),
      listarArquivos(),
      listarFotos(),
      listarHabitualidades(),
      listarLocais(),
      listarFavoritos(),
      listarProcessos(),
      // Cache local: rápido e nunca bloqueia a abertura. A checagem real na
      // App Store roda em segundo plano (ver efeito abaixo).
      consultarPremiumCache(),
      lerConfig(CHAVES.gerenciarHabitualidade),
      lerConfig(CHAVES.nivelAtirador),
      lerPerfilHabitualidade(),
    ]);

    // Default: acompanha habitualidade. Só o '0' explícito (quem desligou) desliga.
    const gerencia = valorGerenciar !== '0';

    setArmas(listaArmas);
    setFavoritos(listaFavoritos);
    setDocumentos(listaDocs);
    setArquivos(listaArquivos);
    setFotos(listaFotos);
    setHabitualidades(ordenarSessoes(listaHabitualidades));
    setLocais(listaLocais);
    setProcessos(listaProcessos);
    setPremium(ehPremium);
    setGerenciarHabitualidade(gerencia);
    // Nível do atirador: valor salvo ou o padrão (Nível 1 = piso legal).
    setNivelAtirador((valorNivel as NivelAtirador) ?? NIVEL_PADRAO);
    // Ano de início fixado pelo usuário (ou pelo backoffice, que grava o mesmo
    // registro 'perfil'); sem fixar = automático (deriva do CR).
    setInicioManual(perfilHab?.manual ? perfilHab.anoInicio : null);

    // Reagenda sempre: o conjunto de avisos depende da data de hoje — e agora
    // também da habitualidade, que entra no plano como uma frente.
    void reagendarAlertas(listaDocs, listaArmas, listaHabitualidades, gerencia);

    // Reengajamento do 2º dia: logo após o agendador de vencimentos (que cancela
    // tudo). A variante sai do estado — acervo vazio → "documentação"; com
    // acervo mas sem Premium → "presente"; objetivo cumprido → não agenda.
    void reagendarReengajamento(listaDocs.length > 0 || listaArmas.length > 0, ehPremium);

    // Atualiza o widget da tela inicial com o mesmo recorte do acervo. É
    // independente da permissão de notificação: o widget vale mesmo com os
    // avisos desligados.
    publicarResumoWidget(listaDocs, listaArmas, listaHabitualidades, gerencia);

    // Recupera o que chegou enquanto o app estava fechado.
    await sincronizarCaixa();
    await recarregarAvisos();
  }, [recarregarAvisos]);

  // Sincroniza com a nuvem (se logado) e recarrega a carteira quando desceu algo.
  // Deslogado (ex.: após logout) recarrega para refletir o acervo local limpo.
  const sincronizarECarregar = useCallback(async () => {
    if (!logado) {
      await carregar();
      return;
    }
    await sincronizar();
    // SEMPRE recarrega após sincronizar (não só quando baixou algo): ao logar,
    // o pull aplica os dados no banco local e a UI precisa refletir na hora —
    // senão o acervo só aparecia ao reabrir o app (o foreground já recarregava).
    await carregar();
  }, [logado, carregar]);

  // Alterna o favorito de uma arma. Atualiza o estado na hora (otimista) e
  // sincroniza em segundo plano — o favorito viaja como registro 'favoritos'.
  const alternarFavorito = useCallback(
    async (armaId: string) => {
      const marcar = !favoritos.has(armaId);
      setFavoritos((atual) => {
        const proximo = new Set(atual);
        if (marcar) proximo.add(armaId);
        else proximo.delete(armaId);
        return proximo;
      });
      await definirFavorito(armaId, marcar);
      void sincronizar();
    },
    [favoritos]
  );

  // Ao logar (ou abrir já logado): puxa o acervo da nuvem.
  useEffect(() => {
    void sincronizarECarregar();
  }, [sincronizarECarregar]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      await prepararCanal();
      // No primeiro acesso o pedido de permissão fica a cargo do onboarding,
      // que explica antes por que o app precisa notificar. Para quem já passou
      // por ele, pedimos direto — a chamada é idempotente e não reabre o
      // diálogo se o usuário já respondeu.
      await abrirBanco();
      const jaViu = (await lerConfig(CHAVES.onboardingVisto)) === '1';
      if (jaViu) await pedirPermissao();
      else if (vivo) setPrecisaOnboarding(true);
      await carregar();
      if (vivo) setPronto(true);
    })().catch((e) => {
      console.error('[CAC Brasil] falha ao iniciar', e);
      if (!vivo) return;
      setErroInicial(e instanceof Error ? e.message : String(e));
      setPronto(true);
    });
    return () => {
      vivo = false;
    };
  }, [carregar]);

  // Logout: volta ao onboarding inicial (começar do zero). Rearma as flags de
  // onboarding e mostra a tela cheia de novo. O logout em si (sessão, premium,
  // acervo) é cuidado no [[ContaContext]]. Só dispara na transição logado→
  // deslogado (não no boot anônimo nem ao logar).
  const logadoAnterior = useRef(logado);
  useEffect(() => {
    if (logadoAnterior.current && !logado) {
      void gravarConfig(CHAVES.onboardingVisto, null);
      void gravarConfig(CHAVES.onboardingFluxo, null);
      setPrecisaOnboarding(true);
    }
    logadoAnterior.current = logado;
  }, [logado]);

  // Compra ou renovação confirmada pela loja (inclusive fora do paywall):
  // reflete o Premium na hora.
  useEffect(() => {
    observarPremium(setPremium);
  }, []);

  // Confere a assinatura na App Store em segundo plano. Roda ao abrir e SEMPRE
  // que a conta muda (login/cadastro/logout): como o premium local é zerado na
  // troca de sessão (ver [[ContaContext]]), é aqui que o premium legítimo volta —
  // assinatura ativa no StoreKit ou cupom re-derivado. Tem timeout interno, então
  // nunca trava a interface.
  useEffect(() => {
    let vivo = true;
    void consultarPremium()
      .then((ativo) => {
        if (vivo) setPremium(ativo);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [usuario?.id]);

  // Avisos que chegam com o app aberto entram na caixa na hora.
  useEffect(() => {
    const sub = observarRecebidos(() => void recarregarAvisos());
    return () => sub.remove();
  }, [recarregarAvisos]);

  // Ao voltar do background o "hoje" pode ter mudado: recalcula os alertas.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (proximo) => {
      if (estadoAnterior.current.match(/inactive|background/) && proximo === 'active') {
        // Volta do background: sincroniza (se logado) e recarrega. O
        // sincronizarECarregar JÁ chama carregar ao final — não recarregamos de
        // novo (dobrava o trabalho a cada foreground, inclusive ao voltar do
        // checkout/app do banco no PIX).
        void sincronizarECarregar();
      }
      estadoAnterior.current = proximo;
    });
    return () => sub.remove();
  }, [carregar, sincronizarECarregar]);

  const marcarAvisosLidos = useCallback(async () => {
    await marcarTodosLidos();
    await limparCentral();
    await recarregarAvisos();
  }, [recarregarAvisos]);

  const marcarUmAvisoLido = useCallback(
    async (id: string) => {
      await marcarAvisoLido(id);
      await recarregarAvisos();
    },
    [recarregarAvisos]
  );

  const apagarAvisos = useCallback(async () => {
    await limparAvisos();
    await limparCentral();
    await recarregarAvisos();
  }, [recarregarAvisos]);

  const definirPremium = useCallback(async (valor: boolean) => {
    await gravarConfig(CHAVES.premium, valor ? '1' : '0');
    setPremium(valor);
  }, []);

  const definirGerenciarHabitualidade = useCallback(
    async (valor: boolean) => {
      await gravarConfig(CHAVES.gerenciarHabitualidade, valor ? '1' : '0');
      setGerenciarHabitualidade(valor);
      // Recarrega para reagendar os alertas de habitualidade com a nova regra.
      await carregar();
    },
    [carregar]
  );

  const definirNivelAtirador = useCallback(async (nivel: NivelAtirador) => {
    await gravarConfig(CHAVES.nivelAtirador, nivel);
    setNivelAtirador(nivel);
  }, []);

  const definirInicioHabitualidade = useCallback(
    async (ano: number | null) => {
      // null/2022 = padrão (não fixa). Acima do piso é uma escolha manual. Grava
      // no registro 'perfil', que sincroniza — aparece no backoffice e volta nos
      // outros aparelhos.
      const manual = ano != null && ano > ANO_INICIO_MINIMO ? ano : null;
      await gravarPerfilHabitualidade(manual);
      setInicioManual(manual);
      // Sobe a escolha e reagenda os avisos (o recorte de blocos mudou).
      await sincronizarECarregar();
    },
    [sincronizarECarregar]
  );

  const concluirOnboarding = useCallback(async () => {
    await gravarConfig(CHAVES.onboardingVisto, '1');
    // Acabou o onboarding de permissões. A Raiz abre o fluxo guiado (conta →
    // documento → arma → premium) assim que a Stack montar — o gatilho é a flag
    // `onboardingFluxo` ainda não marcada, não precisa de latch em memória.
    setPrecisaOnboarding(false);
    // O usuário pode ter concedido as notificações agora: recarrega para
    // reagendar os alertas já com a permissão em mãos.
    await carregar();
  }, [carregar]);

  const valor = useMemo<EstadoApp>(() => {
    const porArma = new Map(armas.map((a) => [a.id, a]));
    const porDocumento = new Map<string, Arquivo[]>();
    for (const arq of arquivos) {
      const lista = porDocumento.get(arq.documentoId);
      if (lista) lista.push(arq);
      else porDocumento.set(arq.documentoId, [arq]);
    }

    const completos: DocumentoComContexto[] = documentos.map((d) => ({
      ...d,
      arma: d.armaId ? porArma.get(d.armaId) ?? null : null,
      arquivos: porDocumento.get(d.id) ?? [],
    }));

    const pendencias = completos
      .map((d) => ({ ...d, info: avaliar(d.dataValidade) }))
      .filter((d) => d.info.emAlerta)
      .sort(
        (a, b) =>
          PESO_SITUACAO[a.info.situacao] - PESO_SITUACAO[b.info.situacao] ||
          a.dataValidade.localeCompare(b.dataValidade)
      );

    // Início da contagem: 2022 por padrão. NÃO derivamos do CR — validar/renovar
    // o CR dá uma emissão recente que empurraria o início pra frente e criaria
    // novos falsos "irregular". Quem precisa de ano diferente ajusta na mão (aqui
    // no app ou pelo backoffice), e isso sincroniza.
    const anoInicioHabitualidade = inicioManual ?? ANO_INICIO_MINIMO;

    return {
      pronto,
      erroInicial,
      tentarNovamente: carregar,
      precisaOnboarding,
      concluirOnboarding,
      armas,
      favoritos,
      alternarFavorito,
      documentos: completos,
      premium,
      pendencias,
      documentosDaArma: (armaId: string) => completos.filter((d) => d.armaId === armaId),
      documentosPessoais: completos.filter((d) => !d.armaId),
      fotosDaArma: (armaId: string) => fotos.filter((f) => f.armaId === armaId),
      habitualidades,
      locais,
      processos,
      progressoHabitualidade: calcularProgresso(armas, habitualidades, undefined, gerenciarHabitualidade),
      historicoHabitualidade: historicoBlocos(
        armas,
        habitualidades,
        undefined,
        gerenciarHabitualidade,
        anoInicioHabitualidade
      ),
      nivelAtirador,
      definirNivelAtirador,
      anoInicioHabitualidade,
      definirInicioHabitualidade,
      conformidadeNivel: conformidadeNivel(habitualidades, nivelAtirador),
      avisos,
      avisosNaoLidos: avisos.filter((a) => !a.lido).length,
      recarregarAvisos,
      marcarAvisosLidos,
      marcarUmAvisoLido,
      apagarAvisos,
      recarregar: carregar,
      sincronizarAgora: sincronizarECarregar,
      definirPremium,
      gerenciarHabitualidade,
      definirGerenciarHabitualidade,
    };
  }, [
    apagarAvisos,
    armas,
    favoritos,
    alternarFavorito,
    arquivos,
    avisos,
    carregar,
    concluirOnboarding,
    definirPremium,
    definirGerenciarHabitualidade,
    definirNivelAtirador,
    definirInicioHabitualidade,
    inicioManual,
    nivelAtirador,
    documentos,
    erroInicial,
    gerenciarHabitualidade,
    fotos,
    habitualidades,
    locais,
    processos,
    marcarAvisosLidos,
    marcarUmAvisoLido,
    precisaOnboarding,
    premium,
    pronto,
    recarregarAvisos,
  ]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useApp(): EstadoApp {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useApp precisa estar dentro de <AppProvider>');
  return ctx;
}
