import React, { useEffect, useRef, useState } from 'react';
import { Stack, router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { AppState, Pressable, ScrollView, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { type DadosNotificacao } from '@/notificacoes/rotas';
import { abrirDestino } from '@/notificacoes/abrir';
import { registrarEvento } from '@/metricas';
import { cancelarReengajamento } from '@/notificacoes';
import * as Linking from 'expo-linking';
import { registrarOfertaExibida, rearmarOfertaSessao } from '@/liga/oferta';
import { AppProvider, useApp } from '@/estado/AppContext';
import { ContaProvider, useConta } from '@/conta/ContaContext';
import { CHAVES, gravarConfig, lerConfig } from '@/db/config';
import { Botao, Carregando, Tela, Vazio } from '@/ui/base';
import { Onboarding } from '@/ui/Onboarding';
import { TemaProvider, useCores, useTema } from '@/tema';
import { DialogoProvider } from '@/ui/DialogoProvider';

void SplashScreen.preventAutoHideAsync();

/**
 * Rede de segurança de render.
 *
 * O expo-router usa este export quando algo lança durante o render da árvore.
 * Sem ele o resultado é uma tela branca e muda — o pior tipo de falha, porque
 * não há o que investigar. Aqui a mensagem e a pilha ficam na tela, com um
 * botão para tentar de novo.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaProvider>
      <TemaProvider>
        <TelaDeFalha error={error} retry={retry} />
      </TemaProvider>
    </SafeAreaProvider>
  );
}

function TelaDeFalha({ error, retry }: ErrorBoundaryProps) {
  const c = useCores();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.fundo }}
      contentContainerStyle={{ padding: 24, paddingTop: 72 }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: c.perigo, marginBottom: 6 }}>
        O app quebrou ao desenhar a tela
      </Text>
      <Text style={{ fontSize: 13, color: c.textoFraco, marginBottom: 20, lineHeight: 19 }}>
        Seus dados continuam salvos. A mensagem abaixo é o que falta para corrigir.
      </Text>
      <Text
        selectable
        style={{
          fontFamily: 'Courier',
          fontSize: 12,
          color: c.texto,
          backgroundColor: c.superficieAlta,
          borderRadius: 8,
          padding: 12,
          marginBottom: 20,
        }}
      >
        {error?.message ?? String(error)}
        {error?.stack ? `\n\n${error.stack}` : ''}
      </Text>
      <Pressable
        onPress={retry}
        style={{
          backgroundColor: c.primario,
          borderRadius: 8,
          paddingVertical: 14,
          alignItems: 'center',
        }}
      >
        <Text style={{ color: c.sobrePrimario, fontWeight: '700' }}>Tentar de novo</Text>
      </Pressable>
    </ScrollView>
  );
}

function Raiz() {
  const {
    pronto,
    erroInicial,
    tentarNovamente,
    precisaOnboarding,
    concluirOnboarding,
    armas,
    documentos,
    premium,
  } = useApp();
  const { logado, usuario, carregando: contaCarregando } = useConta();
  const c = useCores();
  const pathname = usePathname();

  useEffect(() => {
    if (pronto) void SplashScreen.hideAsync();
  }, [pronto]);

  // Estas duas só podem navegar quando a Stack principal está REALMENTE na tela
  // (as mesmas condições do render do <Stack> abaixo). Navegar durante o
  // onboarding/loading — quando o navegador ainda não está montado — trava o app
  // num ciclo (tela piscando entre "Abrindo…" e o onboarding).
  const stackMontada = pronto && !erroInicial && !precisaOnboarding;

  // Fluxo guiado único (conta → validar e-mail → CR/Posse/Porte → CRAF →
  // premium). A própria tela deriva o passo do estado, então aqui só decidimos
  // QUANDO abrir — uma vez por sessão. Dispara para:
  //  • quem nunca viu o fluxo e ainda tem algo pendente (novo usuário);
  //  • qualquer usuário logado SEM documento (ex.: entrou com a conta aqui e
  //    precisa completar o cadastro) — mesmo que já tenha visto antes.
  // Só é seguro navegar quando a Stack está montada (no onboarding de permissões
  // o navegador ainda não existe).
  const [fluxoVisto, setFluxoVisto] = useState<boolean | null>(null);
  useEffect(() => {
    void lerConfig(CHAVES.onboardingFluxo).then((v) => setFluxoVisto(v === '1'));
  }, []);

  // O fluxo guiado abre UMA vez (primeiro acesso com pendência). NÃO reabrimos a
  // cada abertura do app — isso reiniciava a qualificação ("já é CAC?") num loop
  // chato. O empurrão contínuo para cadastrar o acervo é o card "Sua carteira
  // começa aqui" no Painel. `fluxoDisparado` evita empilhar 2ª cópia na sessão.
  const fluxoDisparado = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') rearmarOfertaSessao();
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    // Espera a sessão terminar de restaurar: no boot `logado` fica `false` por um
    // instante, e sem esse guarda o passo "conta" piscaria para quem já entrou.
    if (fluxoDisparado.current || fluxoVisto === null || !stackMontada || contaCarregando) return;
    // Já dentro do próprio fluxo, não empilha outra cópia por cima.
    if (pathname === '/onboarding-fluxo') return;
    const semDoc = logado && documentos.length === 0;
    const semArma = logado && armas.length === 0;
    // Só na PRIMEIRA vez (ainda não viu o fluxo) e havendo pendência: sem conta,
    // sem documento ou sem arma. Nunca reabre a cada abertura (evita o loop).
    const deveAbrir = !fluxoVisto && (!logado || semDoc || semArma);
    if (!deveAbrir) return;
    // `fluxoDisparado` (sem reset no foreground) impede reabrir na mesma sessão;
    // o flag em DB impede reabrir nas próximas. Não mexemos em `fluxoVisto` aqui
    // para não disparar os prompts secundários (ativar e-mail/liga) por cima.
    fluxoDisparado.current = true;
    void gravarConfig(CHAVES.onboardingFluxo, '1');
    router.push('/onboarding-fluxo');
  }, [stackMontada, fluxoVisto, logado, documentos, armas.length, contaCarregando, pathname]);

  // Voltamos ao onboarding inicial (ex.: logout rearma tudo em AppContext):
  // rearma o fluxo guiado para ele reaparecer assim que as permissões acabarem.
  useEffect(() => {
    if (precisaOnboarding) {
      fluxoDisparado.current = false;
      setFluxoVisto(false);
    }
  }, [precisaOnboarding]);

  // Fora do fluxo guiado: se a conta não está confirmada, leva a confirmar o
  // e-mail. Gated por `fluxoVisto` para não empilhar com o passo "validar" do
  // próprio fluxo (que já cuida disso na primeira sessão).
  const avisoAtivacao = useRef(false);
  useEffect(() => {
    if (avisoAtivacao.current || fluxoVisto !== true) return;
    if (stackMontada && logado && usuario && !usuario.emailVerificado) {
      avisoAtivacao.current = true;
      router.push('/conta/ativar');
    }
  }, [stackMontada, logado, usuario, fluxoVisto]);

  // Oferta da liga (substitui o antigo upsell de premium: a liga já inclui o
  // Premium e tem o fallback mensal). Em momento de valor — conta confirmada,
  // já tem acervo e ainda está no grátis — decide entre:
  //  • SPOTLIGHT: quem já usava o app e nunca viu a liga (atualizou de versão
  //    antiga: tem acervo mas nenhuma oferta anterior) → 1 modal de novidade.
  //  • RECONVERSÃO: demais não-filiados, respeitando o cooldown (7/14/30/60 d)
  //    para não ser chato.
  const ofertaLigaRef = useRef(false);
  useEffect(() => {
    if (ofertaLigaRef.current || fluxoVisto !== true) return; // não empilha sobre o fluxo guiado
    if (!(stackMontada && logado && usuario?.emailVerificado && !premium && armas.length > 0)) return;
    ofertaLigaRef.current = true;
    (async () => {
      const spotlightVisto = (await lerConfig(CHAVES.ligaSpotlightVisto)) === '1';
      const ofertasAnteriores = Number((await lerConfig(CHAVES.ligaDispensas)) ?? '0') || 0;
      // Já usava e nunca viu a liga: spotlight ÚNICO de novidade (uma vez na vida).
      if (!spotlightVisto && ofertasAnteriores === 0) {
        await gravarConfig(CHAVES.ligaSpotlightVisto, '1');
        await registrarOfertaExibida();
        router.push({ pathname: '/filiacao', params: { novidade: '1' } });
      }
      // Reconversão proativa (abrir /filiacao sozinho a cada tantos dias) foi
      // REMOVIDA de propósito: era intrusiva. O convite recorrente agora é só o
      // card passivo do Painel (para quem já tem acervo). A máquina de cooldown
      // segue valendo para o passo da liga no onboarding guiado.
    })();
  }, [stackMontada, logado, usuario, premium, armas.length, fluxoVisto]);

  // Indicação: captura o código de um deep link (cacbrasil://...?ref=CODIGO ou
  // link universal) e guarda para o cadastro usar. Só grava; o vínculo acontece
  // no servidor quando a conta é criada com o código.
  useEffect(() => {
    const capturar = (url: string | null) => {
      if (!url) return;
      try {
        const ref = Linking.parse(url).queryParams?.ref;
        const cod = Array.isArray(ref) ? ref[0] : ref;
        if (typeof cod === 'string' && cod.trim()) {
          void gravarConfig(CHAVES.indicacaoCodigo, cod.trim().toUpperCase());
        }
      } catch {
        /* link malformado: ignora */
      }
    };
    void Linking.getInitialURL().then(capturar);
    const sub = Linking.addEventListener('url', (e) => capturar(e.url));
    return () => sub.remove();
  }, []);

  // Tocar na notificação: abre direto no alvo (notícia, documento, arma,
  // habitualidade…). Dados ausentes/desconhecidos → caixa de avisos.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resposta) => {
      const dados = resposta.notification.request.content.data as DadosNotificacao | undefined;
      // Reengajamento: mede a abertura e CANCELA o resto da sequência (ele
      // respondeu ao convite — não insiste mais).
      if (dados?.tipo === 'reengajamento') {
        void registrarEvento('reeng_aberto', { meta: { variante: dados.variante } });
        void cancelarReengajamento();
      }
      // Resolve o destino (avaliação/loja, link externo, paywall ou rota); sem
      // destino, cai no Painel. Mesma lógica usada pelos links de notícia.
      abrirDestino(dados, { fallbackInicio: true });
    });
    return () => sub.remove();
  }, []);

  if (!pronto) return <Carregando texto="Abrindo sua carteira…" />;

  const conteudo = erroInicial ? (
    // Banco inacessível: melhor dizer isso do que abrir a carteira vazia e
    // deixar o usuário achar que perdeu o acervo.
    <Tela>
      <Vazio
        icone="warning-outline"
        titulo="Não consegui abrir seus dados"
        descricao={`O banco local não respondeu. Seus documentos continuam no aparelho — é a abertura que falhou.\n\n${erroInicial}`}
        acao={<Botao titulo="Tentar de novo" icone="refresh" aoTocar={() => void tentarNovamente()} />}
      />
    </Tela>
  ) : precisaOnboarding ? (
    // Primeiro acesso: o onboarding cobre a tela inteira, sem abas nem
    // cabeçalho, até o usuário passar pelas permissões.
    <Onboarding aoConcluir={concluirOnboarding} />
  ) : (
    <Stack
      screenOptions={{
        // O cabeçalho do app é desenhado pela Tela, em vidro e flutuante — o
        // nativo duplicaria a barra e cortaria o efeito.
        headerShown: false,
        contentStyle: { backgroundColor: c.fundo },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="+not-found" />
      <Stack.Screen name="arma/[id]" />
      <Stack.Screen name="arma/editar" options={{ presentation: 'modal' }} />
      {/* habitualidade/editar e /locais abrem `await confirmar` (excluir) — como
          o diálogo é um Modal da raiz, o iOS não o mostra sobre um modal nativo e
          o fluxo trava no "confirmar". Não-modais, como as demais que confirmam. */}
      <Stack.Screen name="habitualidade/editar" />
      <Stack.Screen name="habitualidade/locais" />
      <Stack.Screen name="documento/[id]" />
      <Stack.Screen name="documento/editar" options={{ presentation: 'modal' }} />
      <Stack.Screen name="visualizador" options={{ presentation: 'modal' }} />
      {/* premium/premium-upsell NÃO-modais de propósito: abrem diálogos
          (avisar em restaurar/assinar) e levam ao fluxo da liga (também modal);
          no iOS o diálogo da raiz não aparece sobre um modal nativo e a UI trava
          — mesmo motivo das telas abaixo. Além disso, premium modal + filiação
          modal empilhavam dois modais e o dismissAll+push do checkout travava. */}
      <Stack.Screen name="premium" />
      <Stack.Screen name="premium-upsell" />
      <Stack.Screen name="onboarding-fluxo" />
      <Stack.Screen name="checklist-cac" />
      <Stack.Screen name="presente" />
      <Stack.Screen name="indicacao" />
      {/* Tela empilhada (não modal): os diálogos de confirmação/aviso e o
          loading são apresentados a partir da raiz, e o iOS não mostra isso de
          forma confiável por cima de uma tela apresentada como modal — o
          diálogo fica invisível (às vezes aparece, às vezes não) e o fluxo de
          restaurar trava esperando um botão que não está na tela. */}
      {/* TODAS não-modais de propósito: estas telas abrem diálogos
          (avisar/confirmar/escolher), e o iOS não mostra o diálogo — um Modal
          renderizado na raiz — de forma confiável por cima de uma tela
          apresentada como modal. O diálogo fica invisível e o fluxo trava
          esperando um botão que não está na tela (ex.: o login parava ao abrir
          o "o que fazer com os dados deste aparelho"; o resgate de cupom não
          mostrava a confirmação; remover PIN travava no "confirmar"). */}
      <Stack.Screen name="backup" />
      <Stack.Screen name="conta/entrar" />
      <Stack.Screen name="conta/cadastrar" />
      <Stack.Screen name="conta/senha" />
      <Stack.Screen name="conta/ativar" />
      <Stack.Screen name="conta/verificar" />
      <Stack.Screen name="conta/alterar-senha" />
      <Stack.Screen name="conta/perfil" />
      <Stack.Screen name="noticias/index" />
      <Stack.Screen name="noticias/[id]" />
      {/* Provas da Liga: inscrever/checkout abrem diálogos e empilham — não-modais. */}
      <Stack.Screen name="provas/index" />
      <Stack.Screen name="provas/[id]" />
      <Stack.Screen name="provas/inscrever" />
      <Stack.Screen name="provas/checkout" />
      <Stack.Screen name="provas/executar" />
      <Stack.Screen name="despachante/servico" options={{ presentation: 'modal' }} />
      {/* pedido abre diálogos (avisar) e checkout/meus empilham — não-modais,
          pelo mesmo motivo das telas acima (iOS não mostra diálogo sobre modal). */}
      <Stack.Screen name="despachante/pedido" />
      <Stack.Screen name="despachante/checkout" />
      <Stack.Screen name="despachante/meus" />
      {/* Filiação à liga. 'dados' abre diálogos (avisar) e checkout empilha —
          por isso não-modais (iOS não mostra diálogo sobre modal), como acima. */}
      {/* Ajustes (ex-aba "Mais"): agora empilhada, aberta pelo botão do header. */}
      <Stack.Screen name="mais" />
      {/* Meus documentos (ex-aba "Meus docs"): empilhada, aberta pelo botão do
          header ao lado do "Mais" — saiu do tab bar. */}
      <Stack.Screen name="pessoais" />
      <Stack.Screen name="filiacao/index" options={{ presentation: 'modal' }} />
      <Stack.Screen name="filiacao/dados" />
      <Stack.Screen name="filiacao/checkout" />
      <Stack.Screen name="filiacao/carteirinha" />
    </Stack>
  );

  return conteudo;
}

/** A barra de status acompanha o tema em uso. */
function BarraStatus() {
  const { esquema } = useTema();
  return <StatusBar style={esquema === 'claro' ? 'dark' : 'light'} />;
}

function Casca() {
  const c = useCores();
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.fundo }}>
      <BarraStatus />
      <DialogoProvider>
        <ContaProvider>
          <AppProvider>
            <Raiz />
          </AppProvider>
        </ContaProvider>
      </DialogoProvider>
    </GestureHandlerRootView>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <TemaProvider>
        <Casca />
      </TemaProvider>
    </SafeAreaProvider>
  );
}
