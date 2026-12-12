import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as FS from 'expo-file-system/legacy';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao, Cartao, Tela, Vazio } from '@/ui/base';
import { avisar, confirmar } from '@/ui/dialogo';
import {
  descartarCaptura,
  marcarVideoEnviado,
  obterCaptura,
  salvarAlvoCaptura,
  salvarVideoCaptura,
} from '@/provas/capturaLocal';
import { fotografar } from '@/arquivos/cofre';
import { ErroConta } from '@/conta/api';
import {
  confirmarVideo,
  enviarAlvoServidor,
  enviarVideoServidor,
  iniciarExecucao,
  obterProva,
} from '@/provas/api';
import type { Inscricao, Prova } from '@/provas/tipos';

type Etapa =
  | 'intro'
  | 'seguranca'
  | 'gravar'
  | 'revisar'
  | 'enviandoVideo'
  | 'alvo'
  | 'enviandoAlvo'
  | 'concluido';

/** Sub-etapas DENTRO da gravação única e contínua (só overlays mudam). */
type SubGravacao = 'alvo' | 'arma' | 'posicionar' | 'prova' | 'alvoFinal';

/** Duração da prova em segundos (tempo de execução dos disparos). */
const TEMPO_PROVA_SEG = 300; // 5 min

/** Total de passos guiados dentro do vídeo contínuo (exibido como "Etapa N de X"). */
const TOTAL_PASSOS = 5;

type Passo = {
  n: number;
  titulo: string;
  dica: string;
  icone: keyof typeof Ionicons.glyphMap;
  dur?: number;
};

const PASSOS: Record<SubGravacao, Passo> = {
  alvo: {
    n: 1,
    titulo: 'Aponte para o alvo',
    dica: 'Ao continuar, você terá alguns segundos para enquadrar o alvo. Deixe-o bem visível no centro da tela.',
    icone: 'locate-outline',
    dur: 3,
  },
  arma: {
    n: 2,
    titulo: 'Mostre a arma',
    dica: 'Arma na bancada, DESMUNICIADA, com o número de série visível. Ao continuar, você terá alguns segundos para filmá-la de perto.',
    icone: 'lock-closed-outline',
    dur: 3,
  },
  posicionar: {
    n: 3,
    titulo: 'Posicione o celular',
    dica: 'Deixe o celular firme, filmando a linha de tiro e o alvo. Confira o enquadramento acima. Quando estiver pronto, inicie a prova.',
    icone: 'phone-portrait-outline',
  },
  prova: {
    n: 4,
    titulo: 'Prova em andamento',
    dica: 'Faça seus disparos — o tempo está correndo.',
    icone: 'timer-outline',
  },
  alvoFinal: {
    n: 5,
    titulo: 'Filme o alvo de perto',
    dica: 'Terminou os disparos? Ao continuar, aproxime o celular do alvo e enquadre os disparos de perto por alguns segundos. Isso comprova que o alvo não foi alterado após a prova.',
    icone: 'scan-outline',
    dur: 3,
  },
};

function mmss(seg: number): string {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** mime a partir da extensão do arquivo de vídeo gravado. */
function mimeDoVideo(uri: string): string {
  const u = uri.toLowerCase();
  if (u.endsWith('.mov')) return 'video/quicktime';
  if (u.endsWith('.webm')) return 'video/webm';
  return 'video/mp4';
}

export default function ExecutarProva() {
  const c = useCores();
  const p = useEstilos(folha);
  const { inscricaoId, provaId } = useLocalSearchParams<{ inscricaoId: string; provaId: string }>();

  const [prova, setProva] = useState<Prova | null>(null);
  const [inscricao, setInscricao] = useState<Inscricao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [etapa, setEtapa] = useState<Etapa>('intro');
  const [subetapa, setSubetapa] = useState<SubGravacao>('alvo');
  const [segundos, setSegundos] = useState(0);
  const [contando, setContando] = useState(false);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [execucaoId, setExecucaoId] = useState<string | null>(null);
  const [alvoUri, setAlvoUri] = useState<string | null>(null);
  const [progresso, setProgresso] = useState(0);

  const cameraRef = useRef<CameraView>(null);
  const [permCam, pedirCam] = useCameraPermissions();
  const [permMic, pedirMic] = useMicrophonePermissions();
  const restaurado = useRef(false);
  // Controle da gravação contínua (refs evitam closures obsoletas no timer).
  const iniciado = useRef(false);
  const canceladoRef = useRef(false);
  const subRef = useRef<SubGravacao>('alvo');
  const segRef = useRef(0);
  const contandoRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const porSub = (s: SubGravacao) => {
    subRef.current = s;
    setSubetapa(s);
  };
  const porSeg = (n: number) => {
    segRef.current = n;
    setSegundos(n);
  };
  const porContando = (v: boolean) => {
    contandoRef.current = v;
    setContando(v);
  };

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  // OFFLINE-FIRST: ao abrir, retoma uma captura pendente desta inscrição (vídeo
  // gravado antes de um crash/reinício fica salvo em disco até enviar/descartar).
  useEffect(() => {
    if (restaurado.current) return;
    restaurado.current = true;
    void (async () => {
      const cap = await obterCaptura(String(inscricaoId));
      if (!cap) return;
      setVideoUri(cap.videoUri);
      setExecucaoId(cap.execucaoId ?? null);
      if (cap.alvoUri) setAlvoUri(cap.alvoUri);
      setEtapa(cap.videoEnviado && cap.execucaoId ? 'alvo' : 'revisar');
    })();
  }, [inscricaoId]);

  const carregar = useCallback(async () => {
    try {
      const pr = await obterProva(String(provaId));
      setProva(pr);
      setInscricao(pr.minhasInscricoes.find((i) => i.id === inscricaoId) ?? null);
    } catch {
      /* mantém erro via render abaixo */
    } finally {
      setCarregando(false);
    }
  }, [provaId, inscricaoId]);

  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar])
  );

  function limparTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }

  async function comecarGravacao() {
    const cam = permCam?.granted ? permCam : await pedirCam();
    const mic = permMic?.granted ? permMic : await pedirMic();
    if (!cam.granted || !mic.granted) {
      await avisar('Permissões necessárias', 'Autorize a câmera e o microfone para gravar o vídeo da prova.');
      return;
    }
    // Reinicia o controle (vale também para "Regravar").
    iniciado.current = false;
    canceladoRef.current = false;
    limparTimer();
    porContando(false);
    porSub('alvo');
    porSeg(0);
    setEtapa('gravar');
  }

  /** Começa a gravação ÚNICA e contínua assim que a câmera fica pronta. */
  function iniciarFluxo() {
    if (iniciado.current || !cameraRef.current) return;
    iniciado.current = true;
    porSub('alvo');
    porSeg(0);
    porContando(false);
    cameraRef.current
      // Teto duro de tamanho: o próprio aparelho encerra a gravação em ~480 MB
      // (bem abaixo dos 500 MB), mantendo o arquivo pequeno (720p, bitrate baixo).
      .recordAsync({ maxDuration: 900, maxFileSize: 480 * 1024 * 1024 })
      .then(async (r) => {
        if (canceladoRef.current) {
          setEtapa('intro');
          return;
        }
        if (r?.uri) {
          const cap = await salvarVideoCaptura(
            String(inscricaoId),
            String(provaId),
            r.uri,
            mimeDoVideo(r.uri)
          );
          setVideoUri(cap.videoUri);
          setEtapa('revisar');
        }
      })
      .catch(() => avisar('Falha na gravação', 'Não foi possível gravar o vídeo. Tente novamente.'));
    // Um único timer corre a sessão toda; só decrementa quando "contando".
    limparTimer();
    timerRef.current = setInterval(tick, 1000);
  }

  /** Tick do cronômetro: avança as etapas timadas (3s) e a prova (5 min). */
  function tick() {
    if (!contandoRef.current) return;
    const s = segRef.current - 1;
    const sub = subRef.current;
    if (s > 0) {
      porSeg(s);
      return;
    }
    porSeg(0);
    if (sub === 'alvo') {
      porContando(false);
      porSub('arma');
    } else if (sub === 'arma') {
      porContando(false);
      porSub('posicionar');
    } else if (sub === 'prova') {
      // Fim do tempo: não encerra ainda — vai filmar o alvo de perto (prova
      // anti-adulteração dentro do mesmo vídeo contínuo).
      irParaAlvoFinal();
    } else if (sub === 'alvoFinal') {
      encerrar();
    }
  }

  /** Confirma a etapa atual (alvo/arma) e dispara a contagem de 3s. */
  function confirmarEtapa() {
    const dur = PASSOS[subRef.current].dur ?? 3;
    porSeg(dur);
    porContando(true);
  }

  /** Inicia a prova (começa a contagem de 5 min). */
  function iniciarProva() {
    porSub('prova');
    porSeg(TEMPO_PROVA_SEG);
    porContando(true);
  }

  /** Fim dos disparos: abre o passo final de filmar o alvo de perto (ainda
   *  gravando). O usuário confirma e a contagem de 3s roda antes de encerrar. */
  function irParaAlvoFinal() {
    porContando(false);
    porSub('alvoFinal');
    porSeg(0);
  }

  /** Encerra a gravação (fim do tempo ou "Encerrar"): para o vídeo e salva. */
  function encerrar() {
    porContando(false);
    limparTimer();
    cameraRef.current?.stopRecording();
  }

  async function cancelarGravacao() {
    const ok = await confirmar({
      titulo: 'Cancelar gravação?',
      mensagem: 'A gravação atual será descartada.',
      rotuloConfirmar: 'Cancelar gravação',
      destrutivo: true,
    });
    if (!ok) return;
    canceladoRef.current = true;
    limparTimer();
    cameraRef.current?.stopRecording();
  }

  async function descartar() {
    const ok = await confirmar({
      titulo: 'Descartar gravação?',
      mensagem: 'O vídeo salvo neste aparelho será apagado. Esta ação não pode ser desfeita.',
      rotuloConfirmar: 'Descartar',
      destrutivo: true,
    });
    if (!ok) return;
    await descartarCaptura(String(inscricaoId));
    setVideoUri(null);
    setAlvoUri(null);
    setExecucaoId(null);
    setEtapa('intro');
  }

  async function enviarVideo() {
    if (!videoUri || !inscricao) return;
    setProgresso(0);
    setEtapa('enviandoVideo');
    try {
      const info = await FS.getInfoAsync(videoUri);
      const tamanho = info.exists && 'size' in info ? info.size : 0;
      const mime = mimeDoVideo(videoUri);

      const inicio = await iniciarExecucao(inscricao.id, { contentLength: tamanho, mime });
      setExecucaoId(inicio.execucao.id);

      if (inicio.uploadUrl) {
        // YouTube (sessão resumable): sobe os bytes direto e confirma o videoId.
        const resp = await FS.uploadAsync(inicio.uploadUrl, videoUri, {
          httpMethod: 'PUT',
          uploadType: FS.FileSystemUploadType.BINARY_CONTENT,
          headers: { 'Content-Type': mime },
        });
        const videoId = JSON.parse(resp.body || '{}')?.id;
        if (!videoId) throw new Error('sem_video_id');
        await confirmarVideo(inicio.execucao.id, videoId);
      } else {
        // Plano B: envia o arquivo direto para o servidor (com progresso).
        await enviarVideoServidor(inicio.execucao.id, videoUri, mime, setProgresso);
      }
      await marcarVideoEnviado(String(inscricaoId), inicio.execucao.id);
      setEtapa('alvo');
    } catch (e) {
      const detalhe = e instanceof Error ? e.message : '';
      const msg =
        e instanceof ErroConta && e.offline
          ? 'Sem conexão. Tente novamente com internet.'
          : `Não foi possível enviar o vídeo.${detalhe ? `\n(${detalhe})` : ''}`;
      await avisar('Falha no envio', msg);
      setEtapa('revisar');
    }
  }

  async function fotografarAlvo() {
    const foto = await fotografar();
    if (!foto) return;
    // Persiste em disco durável e usa o caminho durável para enviar/retomar.
    const duravel = await salvarAlvoCaptura(String(inscricaoId), foto.uri);
    setAlvoUri(duravel ?? foto.uri);
  }

  async function enviarAlvoFoto() {
    if (!alvoUri || !execucaoId) return;
    setProgresso(0);
    setEtapa('enviandoAlvo');
    try {
      const mime = alvoUri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      await enviarAlvoServidor(execucaoId, alvoUri, mime, setProgresso);
      // Enviou tudo: pode limpar a captura local.
      await descartarCaptura(String(inscricaoId));
      setEtapa('concluido');
    } catch (e) {
      const msg = e instanceof ErroConta && e.offline ? 'Sem conexão. Tente novamente com internet.' : 'Não foi possível enviar a foto.';
      await avisar('Falha no envio', msg);
      setEtapa('alvo');
    }
  }

  if (carregando) {
    return (
      <Tela voltar rolavel={false} tituloCabecalho="Realizar prova">
        <View style={p.centro}>
          <ActivityIndicator color={c.primario} />
        </View>
      </Tela>
    );
  }
  if (!prova || !inscricao) {
    return (
      <Tela voltar tituloCabecalho="Realizar prova">
        <Vazio icone="alert-circle-outline" titulo="Indisponível" descricao="Inscrição não encontrada." />
      </Tela>
    );
  }

  const modalidade = prova.modalidades.find((m) => m.id === inscricao.modalidadeId) ?? null;
  const distanciaMetros = modalidade?.distanciaMetros ?? null;

  // Onboarding de SEGURANÇA (tela cheia): passos obrigatórios antes de gravar.
  if (etapa === 'seguranca') {
    return (
      <OnboardingSeguranca
        distanciaMetros={distanciaMetros}
        aoVoltar={() => setEtapa('intro')}
        aoConcluir={comecarGravacao}
      />
    );
  }

  // Tela cheia da câmera: um ÚNICO vídeo contínuo, com etapas guiadas por cima.
  if (etapa === 'gravar') {
    const passo = PASSOS[subetapa];
    // Enquanto o usuário não confirma (e fora da prova), mostra um painel de
    // onboarding por cima da câmera: deixa claro que é PREPARAÇÃO, não a prova
    // valendo. A câmera continua gravando atrás (chip REC no topo).
    const aguardando = !contando && subetapa !== 'prova';
    const ehAlerta = subetapa === 'arma';
    return (
      <View style={p.camRaiz}>
        <CameraView
          ref={cameraRef}
          style={{ flex: 1 }}
          facing="back"
          mode="video"
          videoQuality="720p"
          videoBitrate={900000}
          onCameraReady={iniciarFluxo}
        />

        {/* Topo: gravando + etapa + cancelar */}
        <View style={p.camTopo}>
          <View style={p.gravandoChip}>
            <View style={p.gravandoPonto} />
            <Text style={p.gravandoTexto}>REC</Text>
          </View>
          <Text style={p.etapaTexto}>
            Etapa {passo.n} de {TOTAL_PASSOS}
          </Text>
          <Pressable onPress={cancelarGravacao} hitSlop={8}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
        </View>

        {/* Contagem grande no centro (timer de foto / tempo da prova) */}
        {contando ? (
          <View style={p.contagemCentro} pointerEvents="none">
            <Text style={p.contagemNumero}>
              {subetapa === 'prova' ? mmss(segundos) : segundos}
            </Text>
          </View>
        ) : null}

        {/* Barra inferior só durante a prova (encerrar os disparos) */}
        {subetapa === 'prova' ? (
          <View style={p.camBarra}>
            <Text style={p.passoTitulo}>{passo.titulo}</Text>
            <Text style={p.camDica}>{passo.dica}</Text>
            <Pressable
              onPress={irParaAlvoFinal}
              style={({ pressed }) => [p.botaoCamPerigo, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name="stop" size={18} color="#fff" />
              <Text style={p.botaoCamPerigoTexto}>Encerrar disparos</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Painel de onboarding: instrução prominente + ação. A câmera fica
            visível (atenuada) acima, então o atirador confere o enquadramento. */}
        {aguardando ? (
          <View style={p.prepScrim}>
            <View style={p.prepCard}>
              <View style={[p.prepEmblema, ehAlerta && p.prepEmblemaAlerta]}>
                <Ionicons
                  name={passo.icone}
                  size={34}
                  color={ehAlerta ? '#F3B0A4' : '#B9D08A'}
                />
              </View>
              <Text style={p.prepPasso}>
                Passo {passo.n} de {TOTAL_PASSOS}
              </Text>
              <Text style={p.prepTitulo}>{passo.titulo}</Text>
              <Text style={p.prepDica}>{passo.dica}</Text>

              {subetapa === 'posicionar' ? (
                <Pressable
                  onPress={iniciarProva}
                  style={({ pressed }) => [p.botaoCam, pressed && { opacity: 0.85 }]}
                >
                  <Ionicons name="play" size={18} color="#05160C" />
                  <Text style={p.botaoCamTexto}>Iniciar prova ({mmss(TEMPO_PROVA_SEG)})</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={confirmarEtapa}
                  style={({ pressed }) => [p.botaoCam, pressed && { opacity: 0.85 }]}
                >
                  <Ionicons name="timer-outline" size={18} color="#05160C" />
                  <Text style={p.botaoCamTexto}>Estou pronto — contar {passo.dur ?? 3}s</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <Tela voltar tituloCabecalho="Realizar prova">
      <Passos etapa={etapa} />

      {etapa === 'intro' ? (
        <Cartao>
          <Text style={p.titulo}>{inscricao.modalidadeNome ?? prova.nome}</Text>
          <Text style={p.texto}>
            A gravação é <Text style={{ fontWeight: '700' }}>um vídeo único e contínuo</Text>, feito
            em etapas guiadas. Tenha a arma <Text style={{ fontWeight: '700' }}>desmuniciada</Text> na
            bancada e o alvo à vista antes de começar.
          </Text>
          <View style={p.dicaBox}>
            <Ionicons name="information-circle-outline" size={18} color={c.primario} />
            <Text style={p.dicaTexto}>
              1. Aponte para o alvo (3s) · 2. Mostre a arma e o nº de série (3s) · 3. Posicione o
              celular · 4. Faça a prova ({mmss(TEMPO_PROVA_SEG)}) · 5. Filme o alvo de perto (3s).
              Não feche o app durante a gravação.
            </Text>
          </View>
          <Botao titulo="Continuar" icone="arrow-forward-outline" aoTocar={() => setEtapa('seguranca')} />
        </Cartao>
      ) : null}

      {etapa === 'revisar' ? (
        <Cartao>
          <Text style={p.titulo}>Vídeo gravado</Text>
          <Text style={p.texto}>
            Seu vídeo está salvo neste aparelho e não se perde se o app fechar. Envie para a liga ou
            regrave, se precisar.
          </Text>
          <View style={p.linhaBotoes}>
            <Botao titulo="Enviar vídeo" icone="cloud-upload-outline" aoTocar={enviarVideo} />
            <Botao titulo="Regravar" variante="secundario" icone="refresh-outline" aoTocar={comecarGravacao} />
          </View>
          <Pressable onPress={descartar} style={p.descartar} hitSlop={8}>
            <Ionicons name="trash-outline" size={15} color={c.perigo} />
            <Text style={p.descartarTexto}>Descartar gravação</Text>
          </Pressable>
        </Cartao>
      ) : null}

      {etapa === 'enviandoVideo' ? (
        <Progresso
          fracao={progresso}
          texto={progresso < 1 ? 'Enviando o vídeo… não feche o app.' : 'Finalizando envio do vídeo…'}
        />
      ) : null}

      {etapa === 'alvo' ? (
        <Cartao>
          <Text style={p.titulo}>Foto do alvo</Text>
          <Text style={p.texto}>Fotografe o alvo com os disparos bem visíveis e enquadrados.</Text>
          {alvoUri ? (
            <Image source={{ uri: alvoUri }} style={p.previa} resizeMode="cover" />
          ) : null}
          <View style={p.linhaBotoes}>
            <Botao
              titulo={alvoUri ? 'Refazer foto' : 'Fotografar alvo'}
              variante={alvoUri ? 'secundario' : 'primario'}
              icone="camera-outline"
              aoTocar={fotografarAlvo}
            />
            {alvoUri ? <Botao titulo="Enviar foto" icone="cloud-upload-outline" aoTocar={enviarAlvoFoto} /> : null}
          </View>
        </Cartao>
      ) : null}

      {etapa === 'enviandoAlvo' ? (
        <Progresso
          fracao={progresso}
          texto={progresso < 1 ? 'Enviando a foto do alvo…' : 'Finalizando o envio…'}
        />
      ) : null}

      {etapa === 'concluido' ? (
        <Cartao>
          <View style={p.sucessoIcone}>
            <Ionicons name="checkmark-circle" size={48} color={c.primario} />
          </View>
          <Text style={p.titulo}>Prova enviada!</Text>
          <Text style={p.texto}>
            Seu vídeo e o alvo foram enviados. A liga vai analisar e, quando aprovar, sua pontuação
            entra no ranking. Você acompanha o status na tela da prova.
          </Text>
          <Botao titulo="Concluir" icone="checkmark-outline" aoTocar={() => router.back()} />
        </Cartao>
      ) : null}
    </Tela>
  );
}

type PassoSeguranca = {
  icone: keyof typeof Ionicons.glyphMap;
  titulo: string;
  descricao: string;
  /** Passo crítico (destacado em vermelho): arma desmuniciada. */
  alerta?: boolean;
};

/**
 * Onboarding de SEGURANÇA antes de gravar. Três passos ilustrados (distância do
 * alvo, arma desmuniciada, iniciar gravação) que o atirador avança um a um —
 * critério de segurança para evitar acidentes. A distância vem da modalidade.
 */
function OnboardingSeguranca({
  distanciaMetros,
  aoVoltar,
  aoConcluir,
}: {
  distanciaMetros: number | null;
  aoVoltar: () => void;
  aoConcluir: () => void;
}) {
  const c = useCores();
  const p = useEstilos(folha);
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const [indice, setIndice] = useState(0);

  const passos = useMemo<PassoSeguranca[]>(
    () => [
      {
        icone: 'flag-outline',
        titulo: distanciaMetros
          ? `Posicione o alvo a ${distanciaMetros} metros`
          : 'Posicione o alvo na distância da modalidade',
        descricao: distanciaMetros
          ? `A regra desta modalidade exige o alvo a ${distanciaMetros} metros da linha de tiro. Monte o alvo exatamente nessa distância antes de continuar.`
          : 'Monte o alvo na distância exigida pelo regulamento da modalidade antes de continuar.',
      },
      {
        icone: 'lock-closed-outline',
        titulo: 'Arma desmuniciada na bancada',
        descricao:
          'Deixe a arma SEM MUNIÇÃO sobre a bancada, apontada para a área de tiro. Confirme que não há munição na câmara nem no carregador. Só manuseie a arma quando a gravação pedir.',
        alerta: true,
      },
      {
        icone: 'videocam-outline',
        titulo: 'Inicie a gravação no app',
        descricao:
          'Com o alvo posicionado e a arma desmuniciada na bancada, inicie a gravação. O app vai guiar você pelas etapas: alvo, arma com o nº de série, posicionar o celular, a prova e, no fim, filmar o alvo de perto.',
      },
    ],
    [distanciaMetros]
  );

  const ultimo = indice === passos.length - 1;

  function avancar() {
    if (ultimo) {
      aoConcluir();
      return;
    }
    const prox = indice + 1;
    scroll.current?.scrollTo({ x: prox * width, animated: true });
    setIndice(prox);
  }

  function aoRolar(e: { nativeEvent: { contentOffset: { x: number } } }) {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== indice) setIndice(i);
  }

  return (
    <View style={p.segRaiz}>
      <View style={p.segTopo}>
        <Pressable onPress={aoVoltar} hitSlop={10} style={p.segVoltar}>
          <Ionicons name="arrow-back" size={22} color={c.texto} />
        </Pressable>
        <View style={p.segBadge}>
          <Ionicons name="shield-checkmark" size={14} color={c.primario} />
          <Text style={p.segBadgeTexto}>Segurança</Text>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={aoRolar}
      >
        {passos.map((s, i) => (
          <View key={s.titulo} style={[p.segSlide, { width }]}>
            <View style={[p.segEmblema, s.alerta && p.segEmblemaAlerta]}>
              <Ionicons name={s.icone} size={60} color={s.alerta ? c.perigo : c.primario} />
            </View>
            <Text style={p.segPassoN}>
              Passo {i + 1} de {passos.length}
            </Text>
            <Text style={p.segTitulo}>{s.titulo}</Text>
            <Text style={p.segDescricao}>{s.descricao}</Text>
            {s.alerta ? (
              <View style={p.segAlerta}>
                <Ionicons name="warning-outline" size={18} color={c.perigo} />
                <Text style={p.segAlertaTexto}>
                  Nunca manuseie a arma municiada fora da hora do disparo. Segurança em primeiro
                  lugar.
                </Text>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>

      <View style={p.segPontos}>
        {passos.map((s, i) => (
          <View key={s.titulo} style={[p.segPonto, i === indice && p.segPontoAtivo]} />
        ))}
      </View>
      <View style={p.segRodape}>
        <Botao
          titulo={ultimo ? 'Entendi — iniciar gravação' : 'Continuar'}
          icone={ultimo ? 'videocam-outline' : 'arrow-forward-outline'}
          aoTocar={avancar}
        />
      </View>
    </View>
  );
}

function Passos({ etapa }: { etapa: Etapa }) {
  const p = useEstilos(folha);
  const c = useCores();
  const idx = etapa === 'concluido' ? 3 : etapa === 'alvo' || etapa === 'enviandoAlvo' ? 2 : 1;
  const nomes = ['Vídeo', 'Alvo', 'Enviado'];
  return (
    <View style={p.passos}>
      {nomes.map((n, i) => {
        const ativo = idx >= i + 1;
        return (
          <View key={n} style={p.passo}>
            <View style={[p.passoBola, ativo && { backgroundColor: c.primario, borderColor: c.primario }]}>
              <Text style={[p.passoNum, ativo && { color: c.sobrePrimario }]}>{i + 1}</Text>
            </View>
            <Text style={[p.passoTexto, ativo && { color: c.texto }]}>{n}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Progresso({ texto, fracao }: { texto: string; fracao: number }) {
  const c = useCores();
  const p = useEstilos(folha);
  const pct = Math.round(Math.min(1, Math.max(0, fracao)) * 100);
  const indeterminado = fracao >= 1; // 100% enviado; aguardando servidor (ex.: IA)
  return (
    <View style={p.progresso}>
      <Text style={[p.texto, { marginBottom: 0, textAlign: 'center' }]}>{texto}</Text>
      <View style={p.barraFundo}>
        <View style={[p.barraPreenche, { width: `${pct}%` }]} />
      </View>
      {indeterminado ? (
        <ActivityIndicator color={c.primario} />
      ) : (
        <Text style={p.barraPct}>{pct}%</Text>
      )}
    </View>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    titulo: { ...tipo.titulo, fontSize: 18, color: c.texto, marginBottom: espaco.sm },
    texto: { ...tipo.corpo, color: c.textoMedio, marginBottom: espaco.lg },
    dicaBox: {
      flexDirection: 'row',
      gap: espaco.sm,
      alignItems: 'flex-start',
      backgroundColor: c.primarioFraco,
      borderRadius: raio.md,
      padding: espaco.md,
      marginBottom: espaco.lg,
    },
    dicaTexto: { ...tipo.corpoPequeno, color: c.textoMedio, flex: 1, lineHeight: 18 },
    linhaBotoes: { flexDirection: 'row', gap: espaco.md, flexWrap: 'wrap' },
    descartar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: espaco.lg,
      paddingVertical: espaco.sm,
    },
    descartarTexto: { ...tipo.corpoPequeno, color: c.perigo, fontWeight: '600' },
    previa: {
      width: '100%',
      height: 220,
      borderRadius: raio.md,
      backgroundColor: c.superficieAlta,
      marginBottom: espaco.lg,
    },
    sucessoIcone: { alignItems: 'center', marginBottom: espaco.md },
    progresso: { alignItems: 'center', gap: espaco.md, paddingVertical: espaco.xxl, width: '100%' },
    barraFundo: {
      width: '100%',
      height: 10,
      borderRadius: 999,
      backgroundColor: c.superficieAlta,
      overflow: 'hidden',
    },
    barraPreenche: { height: '100%', borderRadius: 999, backgroundColor: c.primario },
    barraPct: { ...tipo.numero, fontSize: 15, color: c.texto },

    passos: { flexDirection: 'row', justifyContent: 'center', gap: espaco.xl, marginBottom: espaco.lg },
    passo: { alignItems: 'center', gap: 4 },
    passoBola: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      backgroundColor: c.superficieAlta,
      alignItems: 'center',
      justifyContent: 'center',
    },
    passoNum: { ...tipo.etiqueta, fontSize: 12, color: c.textoFraco },
    passoTexto: { ...tipo.legenda, color: c.textoFraco },

    // ----- Onboarding de segurança -----
    segRaiz: { flex: 1, backgroundColor: c.fundo },
    segTopo: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 56,
      paddingHorizontal: espaco.lg,
      paddingBottom: espaco.md,
    },
    segVoltar: { padding: 2 },
    segBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: c.primarioFraco,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
    },
    segBadgeTexto: { ...tipo.etiqueta, fontSize: 12, color: c.primario, fontWeight: '700' },
    segSlide: {
      flex: 1,
      paddingHorizontal: espaco.xl,
      alignItems: 'center',
      justifyContent: 'center',
      gap: espaco.md,
    },
    segEmblema: {
      width: 128,
      height: 128,
      borderRadius: 64,
      backgroundColor: c.primarioFraco,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: espaco.sm,
    },
    segEmblemaAlerta: { backgroundColor: c.perigoFraco },
    segPassoN: { ...tipo.etiqueta, fontSize: 12, color: c.textoFraco, letterSpacing: 0.5 },
    segTitulo: { ...tipo.titulo, fontSize: 22, color: c.texto, textAlign: 'center' },
    segDescricao: {
      ...tipo.corpo,
      color: c.textoMedio,
      textAlign: 'center',
      lineHeight: 22,
      paddingHorizontal: espaco.sm,
    },
    segAlerta: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: espaco.sm,
      backgroundColor: c.perigoFraco,
      borderRadius: raio.md,
      padding: espaco.md,
      marginTop: espaco.sm,
    },
    segAlertaTexto: { ...tipo.corpoPequeno, color: c.perigo, flex: 1, fontWeight: '600', lineHeight: 18 },
    segPontos: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: espaco.lg },
    segPonto: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.superficieAlta },
    segPontoAtivo: { backgroundColor: c.primario, width: 22 },
    segRodape: { paddingHorizontal: espaco.lg, paddingBottom: 40 },

    camRaiz: { flex: 1, backgroundColor: '#000' },
    camTopo: {
      position: 'absolute',
      top: 52,
      left: espaco.lg,
      right: espaco.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    gravandoChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(0,0,0,0.45)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    gravandoPonto: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#E5484D' },
    gravandoTexto: { ...tipo.etiqueta, fontSize: 11, color: '#fff', fontWeight: '700' },
    etapaTexto: { ...tipo.corpoPequeno, color: '#fff', fontWeight: '600' },
    contagemCentro: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
    contagemNumero: {
      fontSize: 96,
      fontWeight: '800',
      color: '#fff',
      textShadowColor: 'rgba(0,0,0,0.6)',
      textShadowRadius: 12,
      textShadowOffset: { width: 0, height: 2 },
    },
    passoTitulo: { ...tipo.titulo, fontSize: 18, color: '#fff', textAlign: 'center' },

    // ----- Painel de onboarding sobreposto à câmera -----
    prepScrim: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(5,10,7,0.5)',
      justifyContent: 'flex-end',
    },
    prepCard: {
      backgroundColor: '#0E1512',
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.12)',
      paddingHorizontal: espaco.xl,
      paddingTop: espaco.xl,
      paddingBottom: 44,
      alignItems: 'center',
      gap: espaco.sm,
    },
    prepEmblema: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: 'rgba(147,173,101,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: espaco.xs,
    },
    prepEmblemaAlerta: { backgroundColor: 'rgba(203,91,69,0.18)' },
    prepPasso: {
      ...tipo.etiqueta,
      fontSize: 12,
      color: 'rgba(255,255,255,0.55)',
      letterSpacing: 0.5,
    },
    prepTitulo: { ...tipo.titulo, fontSize: 22, color: '#fff', textAlign: 'center' },
    prepDica: {
      ...tipo.corpo,
      color: 'rgba(255,255,255,0.82)',
      textAlign: 'center',
      lineHeight: 21,
      marginBottom: espaco.md,
    },
    botaoCam: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#93AD65',
      paddingHorizontal: espaco.xl,
      paddingVertical: 13,
      borderRadius: 999,
    },
    botaoCamTexto: { ...tipo.subtitulo, fontSize: 15, fontWeight: '700', color: '#05160C' },
    botaoCamPerigo: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: '#CB5B45',
      paddingHorizontal: espaco.xl,
      paddingVertical: 13,
      borderRadius: 999,
    },
    botaoCamPerigoTexto: { ...tipo.subtitulo, fontSize: 15, fontWeight: '700', color: '#fff' },
    camBarra: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingBottom: 48,
      paddingTop: espaco.xl,
      alignItems: 'center',
      gap: espaco.md,
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    camDica: { ...tipo.corpo, color: '#fff', textAlign: 'center', paddingHorizontal: espaco.xl },
    gatilho: {
      width: 74,
      height: 74,
      borderRadius: 37,
      borderWidth: 4,
      borderColor: '#fff',
      alignItems: 'center',
      justifyContent: 'center',
    },
    gatilhoInterno: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#E5484D' },
    gatilhoGravando: { width: 30, height: 30, borderRadius: 7 },
  });
