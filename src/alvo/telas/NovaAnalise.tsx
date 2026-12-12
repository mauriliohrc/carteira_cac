import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View, Text, StyleSheet, Pressable, Image, ScrollView, Alert, Modal, Animated, Easing, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useC, FONTES, E, R, type CoresAlvo } from '../lib/tema';
import { Botao } from '../componentes/ui';
import { Marcador, AreaAlvo, ResultadoView } from '../componentes/ResultadoAlvo';
import { ZoomArea } from '../componentes/ZoomArea';
import { OverlayMolde, MiniaturaMolde } from '../componentes/OverlayMolde';
import { EditorZonas, BarraTamanho } from '../componentes/EditorZonas';
import { diagnosticar, type Mao, type Ponto, type ResultadoZona, type FundamentoId, type Zona } from '../lib/diagnostico';
import { MOLDES, type MoldeId } from '../lib/moldes';
import { IMAGENS_ALVO } from '../lib/imagensAlvo';
import { zonasDe } from '../lib/zonasAlvo';
import { getFavoritos, alternarFavorito, getCustoms, salvarCustom, removerCustom, novoIdCustom, uriCapa, salvarCapa, apagarCapa, type AlvoCustom, type ZonaCirculo } from '../lib/alvosUsuario';
import { paraCanonico, paraFoto, centroFoto } from '../lib/homografia';
import { salvarSessao } from '../lib/sessoes';
import { limiteAlvo, registrarAnalise, eventoAlvo } from '../lib/limite';
import { usePremium } from '../lib/premium';
import { Fundamento } from './Fundamento';
import { useFolgaBarra } from '@/ui/BarraAbas';

type Passo = 'lista' | 'foto' | 'encaixe' | 'disparos' | 'mao' | 'analisando' | 'resultado';
const ORDEM: Passo[] = ['foto', 'encaixe', 'disparos', 'mao'];

// Passo anterior (p/ o botão "voltar"). null = sem voltar.
const ANTERIOR: Partial<Record<Passo, Passo>> = {
  foto: 'lista',
  encaixe: 'foto',
  disparos: 'encaixe',
  mao: 'disparos',
};

// Ordem da lista de alvos (mais comuns no topo).
const ORDEM_LISTA: MoldeId[] = [
  'humanoide_pf', 'quatro_cores', 'ipsc', 'refem',
  'zumbi', 'precisao_25', 'precisao_50', 'linade_cbc', 'javali', 'cervo', 'zeragem', 'personalizado',
];

const TAM_MIN = 8;
const TAM_MAX = 30;

// Posiciona a foto dentro do palco do encaixe ocupando ~72% (deixa margem p/ o
// overlay sair da foto). `prop` = altura/largura da foto.
function fitFoto(stage: { w: number; h: number }, prop: number) {
  const maxW = stage.w * 0.72, maxH = stage.h * 0.72;
  let w = maxW, h = maxW * prop;
  if (h > maxH) { h = maxH; w = maxH / prop; }
  return { x: (stage.w - w) / 2, y: (stage.h - h) / 2, w, h };
}

export function NovaAnalise({ cabecalho }: { cabecalho?: ReactNode } = {}) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const folga = useFolgaBarra();
  const [passo, setPasso] = useState<Passo>('lista');
  const [molde, setMolde] = useState<MoldeId | null>(null);
  const [mao, setMao] = useState<Mao | null>(null);
  const [foto, setFoto] = useState<{ uri: string; prop: number } | null>(null);
  const [larg, setLarg] = useState(0); // largura real da área da imagem (medida)
  const [caixa, setCaixa] = useState({ w: 1, h: 1 });
  const [caixaStage, setCaixaStage] = useState({ w: 1, h: 1 }); // palco do encaixe (maior que a foto)
  // Quadrilátero do overlay em perspectiva (4 cantos normalizados TL,TR,BR,BL).
  const [cantos, setCantos] = useState<Ponto[] | null>(null);
  // Personalizado: áreas de interesse (círculos) + id/nome se for um modelo salvo.
  // Personalizado: 'editor' = alvo novo (marca círculos nesta foto);
  // 'overlay' = modelo salvo (alinha a capa por perspectiva, zonas já definidas).
  const [fluxoCustom, setFluxoCustom] = useState<'editor' | 'overlay' | null>(null);
  const [zonasCustom, setZonasCustom] = useState<ZonaCirculo[]>([]);
  const [capaCustom, setCapaCustom] = useState<string | undefined>(undefined);
  const [selZona, setSelZona] = useState(-1); // área de interesse ativa (editor)
  const [customId, setCustomId] = useState<string | null>(null);
  const [nomeCustom, setNomeCustom] = useState('');
  // Favoritos + alvos personalizados salvos.
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [customs, setCustoms] = useState<AlvoCustom[]>([]);
  const [disparos, setDisparos] = useState<Ponto[]>([]);
  const [tamDisparo, setTamDisparo] = useState(8); // pontinho pequeno: facilita marcar tiros agrupados
  const [resultados, setResultados] = useState<ResultadoZona[] | null>(null);
  const [fundAberto, setFundAberto] = useState<{ id: FundamentoId; zona?: Zona } | null>(null);
  const [revelados, setRevelados] = useState(0);

  const scan = useRef(new Animated.Value(0)).current;
  const { premium, abrirPaywall } = usePremium();

  const molInfo = molde ? MOLDES[molde] : null;
  // Fluxo do personalizado: 'editor' marca círculos nesta foto; 'overlay' (modelo
  // salvo) e os built-ins usam o encaixe em perspectiva.
  const modoEditor = fluxoCustom === 'editor';
  // Ponto de mira (centro do alvo projetado na foto) derivado dos cantos.
  const objetivo = cantos ? centroFoto(cantos) : null;

  // Carrega favoritos + modelos salvos (ao montar e sempre que volta p/ a lista).
  useEffect(() => {
    if (passo === 'lista') {
      getFavoritos().then(setFavoritos);
      getCustoms().then(setCustoms);
    }
  }, [passo]);

  // Telemetria: abriu a aba (uma vez por montagem).
  useEffect(() => {
    void eventoAlvo('ABRIU');
  }, []);

  async function tentarAnalisar() {
    const lim = await limiteAlvo();
    if (!lim.podeAnalisar) {
      Alert.alert(
        'Limite diário',
        `No plano gratuito é ${lim.limite} análise por dia. Vire Pro para análises ilimitadas.`,
        [{ text: 'Agora não' }, { text: 'Ver Pro', onPress: abrirPaywall }]
      );
      return;
    }
    setPasso('analisando');
  }

  function limparEstado() {
    setMolde(null);
    setFoto(null);
    setCantos(null);
    setFluxoCustom(null);
    setZonasCustom([]);
    setCapaCustom(undefined);
    setSelZona(-1);
    setCustomId(null);
    setNomeCustom('');
    setDisparos([]);
    setTamDisparo(8);
    setMao(null);
    setResultados(null);
    setRevelados(0);
  }

  // Volta um passo (ou limpa o molde ao sair da foto p/ a lista).
  function voltar() {
    const ant = ANTERIOR[passo];
    if (!ant) return;
    if (ant === 'lista') setMolde(null);
    setPasso(ant);
  }
  async function novaAnalise() {
    limparEstado();
    const lim = await limiteAlvo();
    if (!lim.podeAnalisar) {
      setPasso('lista');
      abrirPaywall();
      return;
    }
    setPasso('lista');
  }

  function escolherMolde(id: MoldeId) {
    setMolde(id);
    if (id === 'personalizado') {
      // "Novo personalizado": marca as áreas de interesse nesta foto.
      setFluxoCustom('editor');
      setZonasCustom([]);
      setCapaCustom(undefined);
      setSelZona(-1);
      setCustomId(null);
      setNomeCustom('');
    } else {
      setFluxoCustom(null);
    }
    setPasso('foto');
  }

  function escolherCustom(a: AlvoCustom) {
    // Modelo salvo: já tem as áreas; reusa como os built-ins (encaixe por overlay).
    setMolde('personalizado');
    setFluxoCustom('overlay');
    setZonasCustom(a.zonas.map((z) => ({ ...z })));
    setCapaCustom(a.capa);
    setCustomId(a.id);
    setNomeCustom(a.nome);
    setPasso('foto');
  }

  function toggleFav(id: string) {
    alternarFavorito(id).then(setFavoritos);
  }

  function removerModelo(a: AlvoCustom) {
    Alert.alert('Remover modelo', `Apagar o alvo "${a.nome}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () => {
          apagarCapa(a.capa);
          removerCustom(a.id).then(setCustoms);
        },
      },
    ]);
  }

  function salvarModelo() {
    const gravar = async (nome: string) => {
      const id = customId ?? novoIdCustom();
      const limpo = nome.trim() || 'Meu alvo';
      // Copia a foto p/ armazenamento persistente (capa relativa, sobrevive a
      // reinstalações). Mantém a capa anterior se a cópia falhar.
      const capa = (foto?.uri ? await salvarCapa(id, foto.uri) : undefined) ?? capaCustom;
      salvarCustom({ id, nome: limpo, zonas: zonasCustom, capa }).then(setCustoms);
      if (!favoritos.includes(id)) alternarFavorito(id).then(setFavoritos); // novo modelo já favoritado
      setCustomId(id);
      setNomeCustom(limpo);
      setCapaCustom(capa);
      Alert.alert('Salvo', `Modelo "${limpo}" salvo e favoritado. Aparece na lista de alvos.`);
    };
    if (Platform.OS === 'ios') {
      Alert.prompt(
        'Salvar modelo',
        'Dê um nome a este alvo personalizado:',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Salvar', onPress: (txt?: string) => gravar(txt ?? '') },
        ],
        'plain-text',
        nomeCustom
      );
    } else {
      gravar(nomeCustom || 'Meu alvo');
    }
  }

  async function escolherFoto(camera: boolean) {
    const perm = camera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Permissão necessária', 'Libere o acesso para continuar.');
    const r = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    if (r.canceled) return;
    const a = r.assets[0];
    setFoto({ uri: a.uri, prop: (a.height ?? 1) / (a.width ?? 1) });
    setCantos(null);
    setDisparos([]);
    setResultados(null);
    void eventoAlvo('FOTO');
    setPasso('encaixe');
  }

  // Pré-encaixe: ao entrar no encaixe, posiciona o overlay como um retângulo
  // centralizado (frações, independem de medida). O usuário ajusta pra casar.
  useEffect(() => {
    if (passo === 'encaixe' && !modoEditor && !cantos) {
      setCantos([
        { x: 0.25, y: 0.25 },
        { x: 0.75, y: 0.25 },
        { x: 0.75, y: 0.75 },
        { x: 0.25, y: 0.75 },
      ]);
    }
  }, [passo, cantos, modoEditor]);

  function tocar(e: { nativeEvent: { locationX: number; locationY: number } }) {
    if (passo !== 'disparos') return;
    const nx = Math.min(1, Math.max(0, e.nativeEvent.locationX / caixa.w));
    const ny = Math.min(1, Math.max(0, e.nativeEvent.locationY / caixa.h));
    setDisparos((d) => {
      // Só remove ao tocar praticamente EM CIMA de um furo (raio proporcional ao
      // tamanho do marcador). Assim marcar furos próximos adiciona, não apaga.
      const limiar = Math.max(0.015, tamDisparo / 2 / Math.max(1, caixa.w));
      const idx = d.findIndex((p) => Math.hypot(p.x - nx, p.y - ny) < limiar);
      return idx >= 0 ? d.filter((_, i) => i !== idx) : [...d, { x: nx, y: ny }];
    });
  }

  // Animação de "Analisando alvo…": revela os disparos ponto a ponto + varredura.
  useEffect(() => {
    if (passo !== 'analisando') return;
    setRevelados(0);
    let i = 0;
    const iv = setInterval(() => {
      i += 1;
      setRevelados(i);
      if (i >= disparos.length) clearInterval(iv);
    }, 110);
    const sc = Animated.loop(Animated.timing(scan, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    sc.start();
    const dur = Math.max(1500, disparos.length * 110 + 800);
    const done = setTimeout(() => {
      if (!foto || !mao) return;
      // Dois modos: PERSONALIZADO (áreas-círculo marcadas na foto; sem perspectiva)
      // e DEMAIS (áreas calibradas do molde, mapeadas pela homografia do encaixe).
      // Em ambos, cada disparo vai p/ a área mais próxima e cada área é um diagnóstico.
      let zonasCanon: { x: number; y: number; r?: number }[];
      let mapShot: (p: Ponto) => Ponto;
      let aFotoZona: (z: { x: number; y: number }) => Ponto;
      if (modoEditor) {
        // círculos marcados nesta foto (sem perspectiva).
        if (!zonasCustom.length) return;
        zonasCanon = zonasCustom.map((z) => ({ x: z.x, y: z.y, r: z.r }));
        mapShot = (p) => p;
        aFotoZona = (z) => ({ x: z.x, y: z.y });
      } else {
        // perspectiva: zonas do molde (built-in) ou do modelo salvo (overlay).
        if (!cantos) return;
        const cc = cantos;
        const base = fluxoCustom === 'overlay' ? zonasCustom : zonasDe(molde);
        zonasCanon = base.map((z) => ({ x: z.x, y: z.y }));
        mapShot = (p) => paraCanonico(cc, p);
        aFotoZona = (z) => paraFoto(cc, z);
      }
      const shots = disparos.map(mapShot);
      const grupos: number[][] = zonasCanon.map(() => []);
      shots.forEach((c, j) => {
        let melhor = 0;
        let dMin = Infinity;
        zonasCanon.forEach((z, i) => {
          const d = Math.hypot(c.x - z.x, c.y - z.y);
          if (d < dMin) ((dMin = d), (melhor = i));
        });
        grupos[melhor].push(j);
      });
      const rz: ResultadoZona[] = [];
      zonasCanon.forEach((z, i) => {
        if (!grupos[i].length) return;
        const tiros = grupos[i].map((j) => shots[j]);
        let raioZona: number;
        if (z.r) raioZona = z.r; // custom: raio do círculo marcado
        else {
          // escala = metade da distância ao objetivo vizinho mais próximo
          let viz = Infinity;
          zonasCanon.forEach((o, k) => {
            if (k !== i) viz = Math.min(viz, Math.hypot(z.x - o.x, z.y - o.y));
          });
          raioZona = isFinite(viz) ? Math.max(0.05, Math.min(0.18, viz * 0.5)) : 0.18;
        }
        const res = diagnosticar(z, tiros, mao, raioZona, 0);
        if (res) rz.push({ zonaIdx: i, objetivoFoto: aFotoZona(z), resultado: res });
      });
      if (!rz.length) {
        setPasso('mao');
        return;
      }
      setResultados(rz);
      salvarSessao({
        mao,
        fotoUri: foto.uri,
        objetivo: modoEditor ? (zonasCustom[0] ? { x: zonasCustom[0].x, y: zonasCustom[0].y } : { x: 0.5, y: 0.5 }) : centroFoto(cantos!),
        disparos,
        resultado: rz[0].resultado,
        resultados: rz,
        molde: molde ?? undefined,
        cantos: cantos ?? undefined,
      }).catch(() => {});
      const fundamentos = rz.flatMap((z) =>
        (z.resultado.fundamentos ?? []).map((f) => ({ id: f.fundamentoId, zona: f.zona }))
      );
      registrarAnalise({
        molde: molde ?? (nomeCustom || null),
        mao,
        nDisparos: disparos.length,
        fundamentos,
      }).catch(() => {});
      setPasso('resultado');
    }, dur);
    return () => {
      clearInterval(iv);
      clearTimeout(done);
      sc.stop();
      scan.setValue(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passo]);

  const alturaImg = larg > 0 ? Math.min(larg * (foto?.prop ?? 1.2), 420) : 280;

  // ============================================ LISTA DE ALVOS
  if (passo === 'lista') {
    // Entradas: built-ins (menos "personalizado") + modelos salvos. O
    // "Personalizado" (criar novo) fica SEMPRE por último, fora de favoritos.
    const entradas = [
      ...ORDEM_LISTA.filter((id) => id !== 'personalizado').map((id) => ({ key: 'm' + id, id: id as string, nome: MOLDES[id].nome, mid: id as MoldeId | null, custom: null as AlvoCustom | null })),
      ...customs.map((c) => ({ key: 'c' + c.id, id: c.id, nome: c.nome, mid: null as MoldeId | null, custom: c as AlvoCustom | null })),
    ];
    const favs = entradas.filter((e) => favoritos.includes(e.id));
    const resto = entradas.filter((e) => !favoritos.includes(e.id));
    const entradaNovo = { key: 'mpersonalizado', id: 'personalizado', nome: 'Novo personalizado', mid: 'personalizado' as MoldeId | null, custom: null as AlvoCustom | null };
    const cartao = (e: (typeof entradas)[number] | typeof entradaNovo) => {
      const ehNovo = e.mid === 'personalizado';
      return (
        <Pressable
          key={e.key}
          onPress={() => (e.custom ? escolherCustom(e.custom) : escolherMolde(e.mid!))}
          onLongPress={e.custom ? () => removerModelo(e.custom!) : undefined}
          style={estilos.alvoCard}
        >
          <View style={estilos.alvoThumb}>
            {e.mid && IMAGENS_ALVO[e.mid] ? (
              <Image source={IMAGENS_ALVO[e.mid]!} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : ehNovo ? (
              <View style={estilos.customThumb}>
                <MaterialCommunityIcons name="plus-circle-outline" size={36} color={C.acento} />
              </View>
            ) : e.mid ? (
              <MiniaturaMolde molde={MOLDES[e.mid]} />
            ) : e.custom?.capa ? (
              <Image source={{ uri: uriCapa(e.custom.capa) }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <View style={estilos.customThumb}>
                <MaterialCommunityIcons name="vector-circle-variant" size={34} color={C.objetivo} />
              </View>
            )}
            {!ehNovo && (
              <Pressable hitSlop={8} onPress={() => toggleFav(e.id)} style={estilos.estrela}>
                <MaterialCommunityIcons name={favoritos.includes(e.id) ? 'star' : 'star-outline'} size={20} color={favoritos.includes(e.id) ? C.objetivo : '#fff'} />
              </Pressable>
            )}
            {e.custom && (
              <Pressable hitSlop={8} onPress={() => removerModelo(e.custom!)} style={estilos.lixeira}>
                <MaterialCommunityIcons name="trash-can-outline" size={18} color="#fff" />
              </Pressable>
            )}
          </View>
          <Text style={estilos.alvoNome} numberOfLines={1}>{e.nome}</Text>
        </Pressable>
      );
    };
    return (
      <View style={estilos.tela}>
        <ScrollView contentContainerStyle={{ padding: E.lg, paddingBottom: folga }}>
          {cabecalho}
          <View style={{ gap: 6, marginTop: 4, marginBottom: 16 }}>
            <Text style={estilos.introTitulo}>Escolha o alvo</Text>
            <Text style={estilos.introSub}>Selecione o alvo que você usou. Toque na estrela p/ favoritar.</Text>
          </View>
          {favs.length > 0 && (
            <>
              <Text style={estilos.secaoLista}>FAVORITOS</Text>
              <View style={estilos.grade}>{favs.map(cartao)}</View>
              <Text style={[estilos.secaoLista, { marginTop: 18 }]}>TODOS OS ALVOS</Text>
            </>
          )}
          <View style={estilos.grade}>{[...resto, entradaNovo].map(cartao)}</View>
        </ScrollView>
      </View>
    );
  }

  // ============================================ FOTO
  if (passo === 'foto') {
    return (
      <View style={estilos.tela}>
        <Progresso passo={passo} aoVoltar={voltar} />
        <View style={estilos.centro}>
          <MaterialCommunityIcons name="camera-outline" size={56} color={C.suave} />
          <Text style={estilos.promptTitulo}>Fotografe o alvo</Text>
          <Text style={estilos.promptSub}>Enquadre o alvo inteiro, com boa luz e de frente.</Text>
        </View>
        <View style={{ padding: E.xl, gap: 10, paddingBottom: folga }}>
          <Botao titulo="Tirar foto" icone="camera" onPress={() => escolherFoto(true)} />
          <Botao titulo="Escolher da galeria" icone="image-multiple-outline" tipo="secundario" onPress={() => escolherFoto(false)} />
        </View>
      </View>
    );
  }

  // ============================================ ENCAIXE
  if (passo === 'encaixe' && molInfo) {
    // --- PERSONALIZADO NOVO: marcar áreas de interesse (círculos) na foto ---
    if (modoEditor) {
      const ok = zonasCustom.length >= 1;
      return (
        <View style={estilos.tela}>
          <Progresso passo={passo} aoVoltar={voltar} />
          <View style={estilos.prompt}>
            <Text style={estilos.promptTitulo}>Marque as áreas de interesse</Text>
            <Text style={estilos.promptSub}>Toque p/ criar/ativar uma área (a ativa fica verde); ajuste o tamanho na barra abaixo; arraste p/ mover; × remove.</Text>
          </View>
          <View style={{ flex: 1, paddingHorizontal: E.lg, justifyContent: 'center' }}>
            <View style={[estilos.area, { height: alturaImg }]} onLayout={(ev) => setLarg(ev.nativeEvent.layout.width)}>
              <View style={{ flex: 1 }} onLayout={(ev) => setCaixa({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height })}>
                {foto && <EditorZonas fotoUri={foto.uri} zonas={zonasCustom} caixa={caixa} sel={selZona} onSel={setSelZona} onChange={setZonasCustom} />}
              </View>
            </View>
          </View>
          <View style={[estilos.barraBotao, { paddingBottom: folga + 10 }]}>
            {selZona >= 0 && zonasCustom[selZona] ? (
              <View style={estilos.barraTamWrap}>
                <Text style={estilos.barraTamRot}>Tamanho da área</Text>
                <BarraTamanho valor={zonasCustom[selZona].r} aoMudar={(r) => setZonasCustom((prev) => prev.map((c, j) => (j === selZona ? { ...c, r } : c)))} />
              </View>
            ) : (
              <Text style={[estilos.contagem, { marginBottom: 12 }]}>Toque numa área p/ ativá-la e ajustar o tamanho ({zonasCustom.length})</Text>
            )}
            {ok && (
              <View style={{ marginBottom: 8 }}>
                <Botao titulo={customId ? 'Atualizar modelo' : 'Salvar como modelo'} icone="content-save-outline" tipo="secundario" onPress={salvarModelo} />
              </View>
            )}
            <Botao titulo={ok ? 'Continuar' : 'Marque ao menos 1 área'} icone="arrow-right" disabled={!ok} onPress={() => setPasso('disparos')} />
          </View>
        </View>
      );
    }

    // --- DEMAIS: overlay do alvo em perspectiva ---
    const pronto = !!cantos;
    return (
      <View style={estilos.tela}>
        <Progresso passo={passo} aoVoltar={voltar} />
        <View style={estilos.prompt}>
          <Text style={estilos.promptTitulo}>Encaixe o {fluxoCustom === 'overlay' ? nomeCustom || 'alvo' : molInfo.nome}</Text>
          <Text style={estilos.promptSub}>Arraste p/ mover, pinça (2 dedos) p/ escalar e girar, e puxe os 4 cantos p/ a perspectiva. O overlay pode sair da foto.</Text>
        </View>

        <View style={{ flex: 1, margin: E.lg }} onLayout={(ev) => setCaixaStage({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height })}>
          {caixaStage.w > 1 && foto && cantos && (() => {
            const r = fitFoto(caixaStage, foto.prop ?? 1.2);
            return (
              <>
                <Image source={{ uri: foto.uri }} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: R.md, borderWidth: 1, borderColor: C.borda }} resizeMode="cover" />
                <OverlayMolde
                  imagem={fluxoCustom === 'overlay' ? uriCapa(capaCustom) : molde ? IMAGENS_ALVO[molde] : undefined}
                  cantos={cantos}
                  caixa={{ w: r.w, h: r.h }}
                  offset={{ x: r.x, y: r.y }}
                  onChange={setCantos}
                />
              </>
            );
          })()}
        </View>

        <View style={[estilos.barraBotao, { paddingBottom: folga + 10 }]}>
          <Botao titulo={pronto ? 'Continuar' : 'Ajustando…'} icone="arrow-right" disabled={!pronto} onPress={() => setPasso('disparos')} />
        </View>
      </View>
    );
  }

  // ============================================ DISPAROS
  if (passo === 'disparos') {
    const ok = disparos.length >= 1;
    return (
      <View style={estilos.tela}>
        <Progresso passo={passo} aoVoltar={voltar} />
        <View style={estilos.prompt}>
          <Text style={estilos.promptTitulo}>Marque os disparos</Text>
          <Text style={estilos.promptSub}>Toque em CADA furo no alvo. Use dois dedos (pinça) para dar zoom e precisão. Pode marcar quantos quiser.</Text>
        </View>

        <View style={{ flex: 1, paddingHorizontal: E.lg, justifyContent: 'center' }}>
          <ZoomArea
            width={larg}
            height={alturaImg}
            onLayout={(ev) => setLarg(ev.nativeEvent.layout.width)}
            style={[estilos.area, { height: alturaImg }]}
          >
            <Pressable
              onLayout={(ev) => setCaixa({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height })}
              style={{ width: larg || '100%', height: alturaImg }}
              onPress={tocar}
            >
              {foto && <Image source={{ uri: foto.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
              {disparos.map((p, i) => <Marcador key={i} x={p.x} y={p.y} w={caixa.w} h={caixa.h} cor={C.disparo} tam={tamDisparo} />)}
            </Pressable>
          </ZoomArea>

          <ControleTamanho valor={tamDisparo} aoMudar={setTamDisparo} />
        </View>

        <View style={{ paddingHorizontal: E.lg, gap: 8, marginTop: 6 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Botao titulo="Desfazer" icone="undo" tipo="secundario" onPress={() => setDisparos((d) => d.slice(0, -1))} />
            </View>
            <View style={{ flex: 1 }}>
              <Botao titulo="Limpar" icone="close" tipo="secundario" onPress={() => setDisparos([])} />
            </View>
          </View>
          <Text style={estilos.contagem}>{disparos.length} disparo(s) marcado(s)</Text>
        </View>

        <View style={[estilos.barraBotao, { paddingBottom: folga + 10 }]}>
          <Botao titulo={ok ? 'Continuar' : 'Marque ao menos 1 disparo'} icone="arrow-right" disabled={!ok} onPress={() => setPasso('mao')} />
        </View>
      </View>
    );
  }

  // ============================================ MÃO
  if (passo === 'mao') {
    return (
      <View style={estilos.tela}>
        <Progresso passo={passo} aoVoltar={voltar} />
        <View style={estilos.centro}>
          <MaterialCommunityIcons name="hand-back-right-outline" size={52} color={C.suave} />
          <Text style={estilos.promptTitulo}>Você atira com qual mão?</Text>
          <Text style={estilos.promptSub}>A carta de correção é espelhada para canhotos.</Text>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 20, alignSelf: 'stretch', paddingHorizontal: E.xl }}>
            {(['canhoto', 'destro'] as Mao[]).map((m) => (
              <Pressable key={m} onPress={() => setMao(m)} style={[estilos.maoChip, mao === m && estilos.maoChipOn]}>
                <MaterialCommunityIcons name={m === 'destro' ? 'hand-back-right' : 'hand-back-left'} size={30} color={mao === m ? C.sobreAcento : C.texto} />
                <Text style={[estilos.maoTxt, mao === m && { color: C.sobreAcento }]}>{m === 'destro' ? 'Destro' : 'Canhoto'}</Text>
                <Text style={[estilos.maoSub, mao === m && { color: C.sobreAcento }]}>{m === 'destro' ? 'mão direita' : 'mão esquerda'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={[estilos.barraBotao, { paddingBottom: folga + 10 }]}>
          <Botao titulo="Analisar alvo" icone="target" disabled={!mao} onPress={tentarAnalisar} />
        </View>
      </View>
    );
  }

  // ============================================ ANALISANDO
  if (passo === 'analisando') {
    const scanY = scan.interpolate({ inputRange: [0, 1], outputRange: [0, alturaImg] });
    return (
      <View style={estilos.tela}>
        <View style={{ paddingHorizontal: E.lg, paddingTop: 16 }}>
          <View style={[estilos.area, { height: alturaImg }]}>
            {foto && <Image source={{ uri: foto.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,19,17,0.35)' }]} />
            {objetivo && <Marcador x={objetivo.x} y={objetivo.y} w={caixa.w} h={caixa.h} cor={C.objetivo} alvo />}
            {disparos.slice(0, revelados).map((p, i) => <Marcador key={i} x={p.x} y={p.y} w={caixa.w} h={caixa.h} cor={C.disparo} tam={tamDisparo} />)}
            <Animated.View style={[estilos.scan, { transform: [{ translateY: scanY }] }]} />
          </View>
        </View>
        <View style={estilos.centro}>
          <MaterialCommunityIcons name="target" size={30} color={C.acento} />
          <Text style={estilos.analisando}>Analisando alvo…</Text>
          <Text style={estilos.promptSub}>Lendo {disparos.length} disparo(s)</Text>
        </View>
      </View>
    );
  }

  // ============================================ RESULTADO
  return (
    <ScrollView style={estilos.tela} contentContainerStyle={{ padding: E.lg, gap: 14, paddingBottom: folga }}>
      <AreaAlvo fotoUri={foto?.uri} objetivos={resultados?.map((r) => r.objetivoFoto)} disparos={disparos} tamDisparo={tamDisparo} altura={alturaImg} />
      {resultados?.map((rz, i) => (
        <View key={rz.zonaIdx} style={{ gap: 10 }}>
          {resultados.length > 1 && (
            <View style={estilos.zonaCab}>
              <View style={estilos.zonaBolha}>
                <Text style={estilos.zonaNum}>{rz.zonaIdx + 1}</Text>
              </View>
              <Text style={estilos.zonaTit}>Objetivo {rz.zonaIdx + 1} · {rz.resultado.nDisparos} tiro(s)</Text>
            </View>
          )}
          <ResultadoView resultado={rz.resultado} aoCorrigir={(id, zona) => setFundAberto({ id, zona })} aoNovo={i === resultados.length - 1 ? novaAnalise : undefined} />
        </View>
      ))}

      <Modal visible={!!fundAberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFundAberto(null)}>
        {fundAberto && <Fundamento id={fundAberto.id} zona={fundAberto.zona} onClose={() => setFundAberto(null)} />}
      </Modal>

    </ScrollView>
  );
}

function Progresso({ passo, aoVoltar }: { passo: Passo; aoVoltar?: () => void }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const idx = ORDEM.indexOf(passo);
  const podeVoltar = !!ANTERIOR[passo] && !!aoVoltar;
  return (
    <View style={estilos.topo}>
      {podeVoltar && (
        <Pressable hitSlop={12} onPress={aoVoltar} style={estilos.voltar}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={C.texto} />
        </Pressable>
      )}
      <View style={estilos.progresso}>
        {ORDEM.map((_, i) => (
          <View key={i} style={[estilos.progSeg, i <= idx && { backgroundColor: C.acento }]} />
        ))}
      </View>
    </View>
  );
}

// Controle lateral de tamanho do marcador de disparo (− / barra / +).
function ControleTamanho({ valor, aoMudar }: { valor: number; aoMudar: (v: number) => void }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const frac = (valor - TAM_MIN) / (TAM_MAX - TAM_MIN);
  const mudar = (delta: number) => aoMudar(Math.min(TAM_MAX, Math.max(TAM_MIN, valor + delta)));
  return (
    <View style={estilos.ctrl}>
      <Pressable hitSlop={8} onPress={() => mudar(2)} style={estilos.ctrlBtn}>
        <MaterialCommunityIcons name="plus" size={20} color={C.texto} />
      </Pressable>
      <View style={estilos.ctrlTrilho}>
        <View style={[estilos.ctrlFill, { height: `${Math.round(frac * 100)}%` }]} />
        <View style={[estilos.ctrlPonto, { width: valor, height: valor, borderRadius: valor / 2 }]} />
      </View>
      <Pressable hitSlop={8} onPress={() => mudar(-2)} style={estilos.ctrlBtn}>
        <MaterialCommunityIcons name="minus" size={20} color={C.texto} />
      </Pressable>
    </View>
  );
}

const criarEstilos = (C: CoresAlvo) => StyleSheet.create({
  tela: { flex: 1, backgroundColor: C.fundo },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: E.lg, paddingBottom: 4 },
  voltar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.superficie },
  progresso: { flex: 1, flexDirection: 'row', gap: 6 },
  progSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: C.superficie2 },
  introTitulo: { fontWeight: '800', color: C.texto, fontSize: 28 },
  introSub: { fontWeight: '400', color: C.suave, fontSize: 14.5, lineHeight: 21 },
  secaoLista: { fontWeight: '700', color: C.suave, fontSize: 12.5, letterSpacing: 1.2, marginBottom: 10 },
  grade: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  alvoCard: { width: '48%' },
  alvoThumb: { aspectRatio: 1, borderRadius: R.md, backgroundColor: C.superficie2, borderWidth: 1, borderColor: C.borda, overflow: 'hidden' },
  customThumb: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  estrela: { position: 'absolute', top: 6, right: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(12,18,10,0.55)', alignItems: 'center', justifyContent: 'center' },
  lixeira: { position: 'absolute', top: 6, left: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(229,72,77,0.8)', alignItems: 'center', justifyContent: 'center' },
  alvoNome: { fontWeight: '700', color: C.texto, fontSize: 14, marginTop: 8, textAlign: 'center' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: E.xl },
  prompt: { paddingHorizontal: E.lg, paddingVertical: 10, gap: 3 },
  promptTitulo: { fontWeight: '800', color: C.texto, fontSize: 22, textAlign: 'center' },
  promptSub: { fontWeight: '400', color: C.suave, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  area: { width: '100%', borderRadius: R.md, overflow: 'hidden', backgroundColor: C.superficie2, borderWidth: 1, borderColor: C.borda },
  barraBotao: { padding: E.lg, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.borda, backgroundColor: C.fundo },
  contagem: { fontWeight: '600', color: C.suave, fontSize: 13, textAlign: 'center' },
  barraTamWrap: { marginBottom: 12, gap: 6 },
  barraTamRot: { fontWeight: '600', color: C.suave, fontSize: 12.5, textAlign: 'center' },
  zonaCab: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  zonaBolha: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.objetivo, alignItems: 'center', justifyContent: 'center' },
  zonaNum: { fontWeight: '700', color: C.sobreAcento, fontSize: 14 },
  zonaTit: { fontWeight: '700', color: C.texto, fontSize: 15, letterSpacing: 0.5 },
  maoChip: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 18, borderRadius: R.md, borderWidth: 1.5, borderColor: C.borda },
  maoChipOn: { backgroundColor: C.acento, borderColor: C.acento },
  maoTxt: { fontWeight: '700', color: C.texto, fontSize: 15 },
  maoSub: { fontWeight: '400', color: C.suave, fontSize: 11.5 },
  scan: { position: 'absolute', left: 0, right: 0, height: 2.5, backgroundColor: C.acento, shadowColor: C.acento, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  analisando: { fontWeight: '800', color: C.acento, fontSize: 22, marginTop: 4 },
  ctrl: { position: 'absolute', right: E.lg + 8, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', gap: 8 },
  ctrlBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(22,28,25,0.92)', borderWidth: 1, borderColor: C.borda, alignItems: 'center', justifyContent: 'center' },
  ctrlTrilho: { width: 36, height: 120, borderRadius: 18, backgroundColor: 'rgba(22,28,25,0.92)', borderWidth: 1, borderColor: C.borda, justifyContent: 'flex-end', alignItems: 'center', overflow: 'hidden' },
  ctrlFill: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(111,207,87,0.18)' },
  ctrlPonto: { backgroundColor: C.disparo + 'cc', borderWidth: 2, borderColor: C.disparo, marginBottom: 8 },
});
