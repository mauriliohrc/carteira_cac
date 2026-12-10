import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Cartao, Etiqueta, Secao, Tela, Vazio } from '@/ui/base';
import { ErroConta } from '@/conta/api';
import { formatarData, obterProva, rankingModalidade, reais } from '@/provas/api';
import {
  ROTULO_CATEGORIA_ARMAMENTO,
  type Inscricao,
  type LinhaRankingProva,
  type Modalidade,
  type Prova,
} from '@/provas/tipos';

export default function DetalheProva() {
  const c = useCores();
  const p = useEstilos(folha);
  const { id } = useLocalSearchParams<{ id: string }>();

  const [prova, setProva] = useState<Prova | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [verBanner, setVerBanner] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setProva(await obterProva(String(id)));
      setErro(null);
    } catch (e) {
      setErro(
        e instanceof ErroConta && e.offline ? 'Sem conexão para abrir a prova.' : 'Prova indisponível.'
      );
    } finally {
      setCarregando(false);
    }
  }, [id]);

  // Recarrega ao focar: volta do checkout/execução com status atualizado.
  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar])
  );

  if (carregando) {
    return (
      <Tela voltar rolavel={false} tituloCabecalho="Prova">
        <View style={p.centro}>
          <ActivityIndicator color={c.primario} />
        </View>
      </Tela>
    );
  }

  if (erro || !prova) {
    return (
      <Tela voltar tituloCabecalho="Prova">
        <Vazio icone="ribbon-outline" titulo="Indisponível" descricao={erro ?? 'Prova não encontrada.'} />
      </Tela>
    );
  }

  const inscricoesPorModalidade = new Map<string, Inscricao[]>();
  for (const i of prova.minhasInscricoes) {
    const lista = inscricoesPorModalidade.get(i.modalidadeId) ?? [];
    lista.push(i);
    inscricoesPorModalidade.set(i.modalidadeId, lista);
  }

  return (
    <Tela voltar tituloCabecalho="Prova" aoAtualizar={carregar}>
      {prova.bannerUrl ? (
        <Pressable onPress={() => setVerBanner(true)} accessibilityRole="imagebutton" accessibilityLabel="Ver banner">
          <Image source={{ uri: prova.bannerUrl }} style={p.banner} resizeMode="cover" />
        </Pressable>
      ) : null}

      <Modal visible={verBanner} transparent animationType="fade" onRequestClose={() => setVerBanner(false)}>
        <Pressable style={p.modalFundo} onPress={() => setVerBanner(false)}>
          <Image source={{ uri: prova.bannerUrl ?? undefined }} style={p.modalImagem} resizeMode="contain" />
          <View style={p.modalFechar}>
            <Ionicons name="close" size={26} color="#fff" />
          </View>
        </Pressable>
      </Modal>

      <Text style={p.titulo}>{prova.nome}</Text>
      <View style={p.periodoLinha}>
        <Ionicons name="calendar-outline" size={14} color={c.textoFraco} />
        <Text style={p.periodo}>
          {formatarData(prova.dataInicio)} – {formatarData(prova.dataFim)}
        </Text>
      </View>
      {prova.valorPacoteCentavos ? (
        <View style={{ marginTop: espaco.sm }}>
          <Etiqueta texto={`Pacote (todas): ${reais(prova.valorPacoteCentavos)}`} />
        </View>
      ) : null}

      {prova.descricao ? <Text style={p.descricao}>{prova.descricao}</Text> : null}
      {prova.regras ? <Dobravel titulo="Regulamento" texto={prova.regras} /> : null}

      <Secao titulo="Modalidades">
        {prova.modalidades.length === 0 ? (
          <Cartao>
            <Text style={p.vazio}>Nenhuma modalidade publicada ainda.</Text>
          </Cartao>
        ) : (
          prova.modalidades.map((m) => (
            <CartaoModalidade
              key={m.id}
              prova={prova}
              modalidade={m}
              inscricoes={inscricoesPorModalidade.get(m.id) ?? []}
            />
          ))
        )}
      </Secao>
    </Tela>
  );
}

function Dobravel({ titulo, texto }: { titulo: string; texto: string }) {
  const c = useCores();
  const p = useEstilos(folha);
  const [aberto, setAberto] = useState(false);
  return (
    <Cartao estilo={{ marginTop: espaco.lg }} plano>
      <Pressable onPress={() => setAberto((a) => !a)} accessibilityRole="button" style={p.dobravelTopo}>
        <Ionicons name="document-text-outline" size={16} color={c.primario} />
        <Text style={p.dobravelTitulo}>{titulo}</Text>
        <Ionicons name={aberto ? 'chevron-up' : 'chevron-down'} size={16} color={c.textoFraco} />
      </Pressable>
      {aberto ? <Text style={p.dobravelTexto}>{texto}</Text> : null}
    </Cartao>
  );
}

function CartaoModalidade({
  prova,
  modalidade: m,
  inscricoes,
}: {
  prova: Prova;
  modalidade: Modalidade;
  inscricoes: Inscricao[];
}) {
  const c = useCores();
  const p = useEstilos(folha);
  const [verRanking, setVerRanking] = useState(false);

  // Inscrições ativas (não canceladas) desta modalidade.
  const ativas = inscricoes.filter((i) => i.status !== 'CANCELADA');
  const podeInscrever = m.permiteMultiplasInscricoes || ativas.length === 0;

  function inscrever() {
    router.push({ pathname: '/provas/inscrever', params: { provaId: prova.id, modalidadeId: m.id } });
  }

  return (
    <Cartao estilo={{ marginBottom: espaco.md }}>
      <View style={p.modTopo}>
        <View style={{ flex: 1 }}>
          <Text style={p.modNome}>{m.nome}</Text>
          <Text style={p.modMeta}>
            {ROTULO_CATEGORIA_ARMAMENTO[m.categoriaArmamento]}
            {' · '}
            {m.ordenamento === 'MENOR' ? 'menor pontuação vence' : 'maior pontuação vence'}
          </Text>
          <Text style={p.modMeta}>
            {m.calibresPermitidos.length > 0 ? `Calibres: ${m.calibresPermitidos.join(', ')}` : 'Qualquer calibre'}
          </Text>
        </View>
        <Text style={p.modValor}>{reais(m.valorCentavos, true)}</Text>
      </View>

      {m.descricao ? <Text style={p.modDescricao}>{m.descricao}</Text> : null}

      {/* Estado das minhas inscrições nesta modalidade. */}
      {ativas.map((i) => (
        <EstadoInscricao key={i.id} inscricao={i} prova={prova} />
      ))}

      <View style={p.modAcoes}>
        {podeInscrever ? (
          <Pressable onPress={inscrever} style={({ pressed }) => [p.botao, pressed && { opacity: 0.8 }]}>
            <Ionicons name="add-circle-outline" size={16} color={c.sobrePrimario} />
            <Text style={p.botaoTexto}>
              {ativas.length > 0 ? 'Nova inscrição' : m.valorCentavos === 0 ? 'Inscrever grátis' : 'Inscrever-se'}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setVerRanking((v) => !v)}
          style={({ pressed }) => [p.botaoSec, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="podium-outline" size={16} color={c.primario} />
          <Text style={p.botaoSecTexto}>{verRanking ? 'Fechar ranking' : 'Ranking'}</Text>
        </Pressable>
      </View>

      {verRanking ? <RankingInline modalidadeId={m.id} /> : null}
    </Cartao>
  );
}

function EstadoInscricao({ inscricao: i, prova }: { inscricao: Inscricao; prova: Prova }) {
  const c = useCores();
  const p = useEstilos(folha);

  function pagar() {
    if (i.invoiceUrl) router.push({ pathname: '/provas/checkout', params: { url: i.invoiceUrl } });
  }

  function executar() {
    router.push({ pathname: '/provas/executar', params: { inscricaoId: i.id, provaId: prova.id } });
  }

  // Pagamento pendente.
  if (i.status === 'PENDENTE_PAGAMENTO') {
    return (
      <View style={p.estado}>
        <Etiqueta texto="Pagamento pendente" cor={c.aviso} fundo={c.avisoFraco} icone="time-outline" />
        {i.invoiceUrl ? (
          <Pressable onPress={pagar} style={({ pressed }) => [p.botao, pressed && { opacity: 0.8 }]}>
            <Ionicons name="card-outline" size={16} color={c.sobrePrimario} />
            <Text style={p.botaoTexto}>Pagar inscrição</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  // Paga: depende da execução.
  const ex = i.execucao;
  if (!ex || (!ex.temVideoServidor && !ex.youtubeVideoId && !ex.alvoUploadId)) {
    return (
      <View style={p.estado}>
        <Etiqueta texto="Inscrição confirmada" cor={c.primario} fundo={c.primarioFraco} icone="checkmark-circle" />
        <Pressable onPress={executar} style={({ pressed }) => [p.botao, pressed && { opacity: 0.8 }]}>
          <Ionicons name="videocam-outline" size={16} color={c.sobrePrimario} />
          <Text style={p.botaoTexto}>Realizar prova</Text>
        </Pressable>
      </View>
    );
  }

  if (ex.statusModeracao === 'ACEITO') {
    return (
      <View style={p.estado}>
        <Etiqueta
          texto={`Aprovada${ex.pontuacaoFinal != null ? ` · ${ex.pontuacaoFinal} pts` : ''}`}
          cor={c.primario}
          fundo={c.primarioFraco}
          icone="trophy-outline"
        />
      </View>
    );
  }
  if (ex.statusModeracao === 'REJEITADO') {
    return (
      <View style={p.estado}>
        <Etiqueta texto="Rejeitada" cor={c.perigo} fundo={c.perigoFraco} icone="close-circle-outline" />
        {ex.justificativa ? <Text style={p.justificativa}>Motivo: {ex.justificativa}</Text> : null}
      </View>
    );
  }
  // Enviada, aguardando moderação.
  return (
    <View style={p.estado}>
      <Etiqueta texto="Em análise pela liga" cor={c.info} fundo={c.infoFraco} icone="hourglass-outline" />
      {!ex.alvoUploadId ? (
        <Pressable onPress={executar} style={({ pressed }) => [p.botaoSec, pressed && { opacity: 0.8 }]}>
          <Ionicons name="camera-outline" size={16} color={c.primario} />
          <Text style={p.botaoSecTexto}>Continuar envio</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function RankingInline({ modalidadeId }: { modalidadeId: string }) {
  const c = useCores();
  const p = useEstilos(folha);
  const [linhas, setLinhas] = useState<LinhaRankingProva[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let vivo = true;
      rankingModalidade(modalidadeId)
        .then((r) => vivo && setLinhas(r.ranking))
        .catch(() => vivo && setLinhas([]));
      return () => {
        vivo = false;
      };
    }, [modalidadeId])
  );

  if (linhas === null) {
    return (
      <View style={p.rankCarregando}>
        <ActivityIndicator color={c.primario} size="small" />
      </View>
    );
  }
  if (linhas.length === 0) {
    return <Text style={p.rankVazio}>Nenhum resultado aprovado ainda.</Text>;
  }
  return (
    <View style={p.rank}>
      {linhas.map((l) => {
        const medalha = l.posicao === 1 ? c.latao : l.posicao === 2 ? c.textoMedio : l.posicao === 3 ? '#B07A4F' : null;
        return (
          <View key={l.usuarioId} style={p.rankLinha}>
            <View style={[p.rankPos, medalha ? { borderColor: medalha, backgroundColor: `${medalha}22` } : null]}>
              <Text style={[p.rankPosTexto, medalha ? { color: medalha } : null]}>{l.posicao}</Text>
            </View>
            <Text style={p.rankNome} numberOfLines={1}>
              {l.nome}
            </Text>
            <Text style={p.rankPts}>{l.pontuacao}</Text>
          </View>
        );
      })}
    </View>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    banner: { width: '100%', height: 170, borderRadius: raio.md, backgroundColor: c.superficieAlta, marginBottom: espaco.lg },
    modalFundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
    modalImagem: { width: '100%', height: '80%' },
    modalFechar: { position: 'absolute', top: 52, right: 20 },
    titulo: { ...tipo.telaTitulo, fontSize: 24, color: c.texto },
    periodoLinha: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
    periodo: { ...tipo.legenda, color: c.textoFraco },
    descricao: { ...tipo.corpo, color: c.textoMedio, marginTop: espaco.lg },

    dobravelTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
    dobravelTitulo: { ...tipo.subtitulo, fontSize: 14, color: c.texto, flex: 1 },
    dobravelTexto: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: espaco.md },

    vazio: { ...tipo.corpoPequeno, color: c.textoFraco },

    modTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md },
    modNome: { ...tipo.subtitulo, fontSize: 16, color: c.texto },
    modMeta: { ...tipo.legenda, color: c.textoFraco, marginTop: 2 },
    modValor: { ...tipo.numero, fontSize: 16, color: c.latao },
    modDescricao: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: espaco.sm },

    estado: {
      marginTop: espaco.md,
      paddingTop: espaco.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.borda,
      gap: espaco.sm,
    },
    justificativa: { ...tipo.corpoPequeno, color: c.textoMedio },

    modAcoes: { flexDirection: 'row', gap: espaco.sm, marginTop: espaco.md, flexWrap: 'wrap' },
    botao: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: c.primario,
      paddingHorizontal: espaco.lg,
      paddingVertical: 10,
      borderRadius: raio.sm,
    },
    botaoTexto: { ...tipo.corpo, fontWeight: '700', color: c.sobrePrimario },
    botaoSec: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: espaco.lg,
      paddingVertical: 10,
      borderRadius: raio.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.primario,
    },
    botaoSecTexto: { ...tipo.corpo, fontWeight: '600', color: c.primario },

    rankCarregando: { paddingVertical: espaco.md, alignItems: 'center' },
    rankVazio: { ...tipo.corpoPequeno, color: c.textoFraco, marginTop: espaco.md },
    rank: { marginTop: espaco.md, gap: 2 },
    rankLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: 7 },
    rankPos: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      backgroundColor: c.superficieAlta,
    },
    rankPosTexto: { ...tipo.etiqueta, fontSize: 11, color: c.textoMedio },
    rankNome: { ...tipo.corpo, color: c.texto, flex: 1, fontWeight: '500' },
    rankPts: { ...tipo.numero, fontSize: 16, color: c.texto },
  });
