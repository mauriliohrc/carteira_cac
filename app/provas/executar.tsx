import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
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

type Etapa = 'intro' | 'gravar' | 'revisar' | 'enviandoVideo' | 'alvo' | 'enviandoAlvo' | 'concluido';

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
  const [gravando, setGravando] = useState(false);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [execucaoId, setExecucaoId] = useState<string | null>(null);
  const [alvoUri, setAlvoUri] = useState<string | null>(null);
  const [progresso, setProgresso] = useState(0);

  const cameraRef = useRef<CameraView>(null);
  const [permCam, pedirCam] = useCameraPermissions();
  const [permMic, pedirMic] = useMicrophonePermissions();
  const restaurado = useRef(false);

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

  async function comecarGravacao() {
    const cam = permCam?.granted ? permCam : await pedirCam();
    const mic = permMic?.granted ? permMic : await pedirMic();
    if (!cam.granted || !mic.granted) {
      await avisar('Permissões necessárias', 'Autorize a câmera e o microfone para gravar o vídeo da prova.');
      return;
    }
    setEtapa('gravar');
  }

  async function gravar() {
    if (!cameraRef.current || gravando) return;
    setGravando(true);
    try {
      const r = await cameraRef.current.recordAsync({ maxDuration: 180 });
      if (r?.uri) {
        // Salva em disco durável IMEDIATAMENTE (não perde se o app cair depois).
        const cap = await salvarVideoCaptura(
          String(inscricaoId),
          String(provaId),
          r.uri,
          mimeDoVideo(r.uri)
        );
        setVideoUri(cap.videoUri);
        setEtapa('revisar');
      }
    } catch {
      await avisar('Falha na gravação', 'Não foi possível gravar o vídeo. Tente novamente.');
    } finally {
      setGravando(false);
    }
  }

  function pararGravacao() {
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

  // Tela cheia da câmera enquanto grava.
  if (etapa === 'gravar') {
    return (
      <View style={p.camRaiz}>
        <CameraView
          ref={cameraRef}
          style={{ flex: 1 }}
          facing="back"
          mode="video"
          videoQuality="720p"
          videoBitrate={2500000}
        />
        <View style={p.camBarra}>
          <Text style={p.camDica}>
            {gravando
              ? 'Gravando… toque para parar'
              : 'Mostre a arma e o nº de série na bancada, depois toque para iniciar'}
          </Text>
          <Pressable onPress={gravando ? pararGravacao : gravar} style={p.gatilho}>
            <View style={[p.gatilhoInterno, gravando && p.gatilhoGravando]} />
          </Pressable>
        </View>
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
            Você vai gravar um vídeo contínuo (até 3 min) e, ao final, fotografar o alvo. A liga
            analisa e aprova sua pontuação.
          </Text>
          <View style={p.dicaBox}>
            <Ionicons name="information-circle-outline" size={18} color={c.primario} />
            <Text style={p.dicaTexto}>
              Comece o vídeo mostrando o equipamento sobre a bancada, com o{' '}
              <Text style={{ fontWeight: '700' }}>número de série visível</Text> para conferência.
              Depois, grave os disparos sem cortes.
            </Text>
          </View>
          <Botao titulo="Gravar vídeo da prova" icone="videocam-outline" aoTocar={comecarGravacao} />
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
            <Botao titulo="Regravar" variante="secundario" icone="refresh-outline" aoTocar={() => setEtapa('gravar')} />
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

    camRaiz: { flex: 1, backgroundColor: '#000' },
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
