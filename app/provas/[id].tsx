import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Cartao, Etiqueta, Secao, Tela, Vazio } from '@/ui/base';
import { ErroConta } from '@/conta/api';
import { formatarData, obterProva, rankingModalidade, reais } from '@/provas/api';
import { FotoAlvo } from '@/provas/FotoAlvo';
import {
  ROTULO_CATEGORIA_ARMAMENTO,
  type AbrangenciaProva,
  type Inscricao,
  type LinhaRankingProva,
  type Modalidade,
  type Prova,
} from '@/provas/tipos';

/**
 * Quem pode se inscrever, por abrangência da prova. A filiação à liga só é
 * exigida em NACIONAL/ESPECÍFICA — TODOS e ENTIDADE NÃO pedem filiação. Deixar
 * isso explícito evita empurrar filiação onde ela não é necessária.
 */
const ELEGIBILIDADE_PROVA: Record<
  AbrangenciaProva,
  { icone: keyof typeof Ionicons.glyphMap; texto: string }
> = {
  TODOS: { icone: 'earth-outline', texto: 'Aberta a todos os usuários' },
  ENTIDADE: { icone: 'business-outline', texto: 'Exclusiva para membros da entidade' },
  NACIONAL: { icone: 'ribbon-outline', texto: 'Exige filiação ativa à liga' },
  ESPECIFICA: { icone: 'ribbon-outline', texto: 'Exige filiação à liga e vínculo com a entidade' },
};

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
      {ELEGIBILIDADE_PROVA[prova.abrangencia] ? (
        <View style={p.periodoLinha}>
          <Ionicons
            name={ELEGIBILIDADE_PROVA[prova.abrangencia].icone}
            size={14}
            color={c.textoFraco}
          />
          <Text style={p.periodo}>{ELEGIBILIDADE_PROVA[prova.abrangencia].texto}</Text>
        </View>
      ) : null}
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
              meuUsuarioId={prova.minhasInscricoes[0]?.usuarioId ?? null}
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
  meuUsuarioId,
}: {
  prova: Prova;
  modalidade: Modalidade;
  inscricoes: Inscricao[];
  meuUsuarioId: string | null;
}) {
  const c = useCores();
  const p = useEstilos(folha);
  const [verMeus, setVerMeus] = useState(false);

  // Inscrições ativas (não canceladas) desta modalidade.
  const ativas = inscricoes.filter((i) => i.status !== 'CANCELADA');
  const podeInscrever = m.permiteMultiplasInscricoes || ativas.length === 0;
  // Só mostra "Meus resultados" se o atirador JÁ submeteu um resultado (enviou a
  // foto do alvo) nesta modalidade.
  const jaSubmeteu = ativas.some((i) => i.execucao?.alvoUploadId != null);
  // Inscrição PAGA e ainda não submetida → ação principal, destacada no topo.
  const aRealizar = ativas.find((i) => i.status === 'PAGA' && !i.execucao?.alvoUploadId) ?? null;
  const temAcoesSec = podeInscrever || jaSubmeteu;

  function inscrever() {
    router.push({ pathname: '/provas/inscrever', params: { provaId: prova.id, modalidadeId: m.id } });
  }
  function realizar() {
    if (aRealizar) {
      router.push({ pathname: '/provas/executar', params: { inscricaoId: aRealizar.id, provaId: prova.id } });
    }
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

      {/* Ação principal (inscrição paga e pendente): em destaque no topo, para
          não se perder entre os botões secundários. */}
      {aRealizar ? (
        <Pressable onPress={realizar} style={({ pressed }) => [p.botaoHero, pressed && { opacity: 0.9 }]}>
          <Ionicons name="videocam" size={18} color={c.sobrePrimario} />
          <Text style={p.botaoHeroTexto}>{aRealizar.execucao ? 'Continuar prova' : 'Realizar prova'}</Text>
        </Pressable>
      ) : null}

      {m.descricao ? <Text style={p.modDescricao}>{m.descricao}</Text> : null}

      {/* Estado das minhas inscrições nesta modalidade. */}
      {ativas.map((i) => (
        <EstadoInscricao key={i.id} inscricao={i} prova={prova} ocultarRealizar={aRealizar?.id === i.id} />
      ))}

      {temAcoesSec ? (
        <View style={p.modAcoes}>
          {podeInscrever ? (
            <Pressable
              onPress={inscrever}
              style={({ pressed }) => [ativas.length > 0 ? p.botaoSec : p.botao, pressed && { opacity: 0.8 }]}
            >
              <Ionicons
                name="add-circle-outline"
                size={16}
                color={ativas.length > 0 ? c.primario : c.sobrePrimario}
              />
              <Text style={ativas.length > 0 ? p.botaoSecTexto : p.botaoTexto}>
                {ativas.length > 0 ? 'Nova inscrição' : m.valorCentavos === 0 ? 'Inscrever grátis' : 'Inscrever-se'}
              </Text>
            </Pressable>
          ) : null}
          {jaSubmeteu ? (
            <Pressable
              onPress={() => setVerMeus((v) => !v)}
              style={({ pressed }) => [p.botaoSec, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name="podium-outline" size={16} color={c.primario} />
              <Text style={p.botaoSecTexto}>{verMeus ? 'Fechar' : 'Meus resultados'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {verMeus ? <MeusResultados modalidadeId={m.id} meuUsuarioId={meuUsuarioId} /> : null}
    </Cartao>
  );
}

function EstadoInscricao({
  inscricao: i,
  prova,
  ocultarRealizar = false,
}: {
  inscricao: Inscricao;
  prova: Prova;
  /** Não repete o botão de realizar/continuar aqui (já está em destaque no topo). */
  ocultarRealizar?: boolean;
}) {
  const c = useCores();
  const p = useEstilos(folha);
  const [verAlvo, setVerAlvo] = useState(false);
  const ex = i.execucao;

  function pagar() {
    if (i.invoiceUrl) router.push({ pathname: '/provas/checkout', params: { url: i.invoiceUrl } });
  }
  function executar() {
    router.push({ pathname: '/provas/executar', params: { inscricaoId: i.id, provaId: prova.id } });
  }

  let conteudo: React.ReactNode;
  if (i.status === 'PENDENTE_PAGAMENTO') {
    conteudo = (
      <>
        <Etiqueta texto="Pagamento pendente" cor={c.aviso} fundo={c.avisoFraco} icone="time-outline" />
        {i.invoiceUrl ? (
          <Pressable onPress={pagar} style={({ pressed }) => [p.botao, pressed && { opacity: 0.8 }]}>
            <Ionicons name="card-outline" size={16} color={c.sobrePrimario} />
            <Text style={p.botaoTexto}>Pagar inscrição</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else if (!ex || (!ex.temVideoServidor && !ex.youtubeVideoId && !ex.alvoUploadId)) {
    conteudo = (
      <>
        <Etiqueta texto="Inscrição confirmada" cor={c.primario} fundo={c.primarioFraco} icone="checkmark-circle" />
        {!ocultarRealizar ? (
          <Pressable onPress={executar} style={({ pressed }) => [p.botao, pressed && { opacity: 0.8 }]}>
            <Ionicons name="videocam-outline" size={16} color={c.sobrePrimario} />
            <Text style={p.botaoTexto}>Realizar prova</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else if (ex.statusModeracao === 'ACEITO') {
    conteudo = (
      <Etiqueta
        texto={`Aprovada${ex.pontuacaoFinal != null ? ` · ${ex.pontuacaoFinal} pts` : ''}`}
        cor={c.primario}
        fundo={c.primarioFraco}
        icone="trophy-outline"
      />
    );
  } else if (ex.statusModeracao === 'REJEITADO') {
    conteudo = (
      <>
        <Etiqueta texto="Rejeitada" cor={c.perigo} fundo={c.perigoFraco} icone="close-circle-outline" />
        {ex.justificativa ? <Text style={p.justificativa}>Motivo: {ex.justificativa}</Text> : null}
      </>
    );
  } else {
    conteudo = (
      <>
        <Etiqueta texto="Em análise pela liga" cor={c.info} fundo={c.infoFraco} icone="hourglass-outline" />
        {!ex.alvoUploadId && !ocultarRealizar ? (
          <Pressable onPress={executar} style={({ pressed }) => [p.botaoSec, pressed && { opacity: 0.8 }]}>
            <Ionicons name="camera-outline" size={16} color={c.primario} />
            <Text style={p.botaoSecTexto}>Continuar envio</Text>
          </Pressable>
        ) : null}
      </>
    );
  }

  const alvoId = ex?.alvoUploadId ?? null;
  return (
    <View style={p.estado}>
      {conteudo}
      {alvoId ? (
        <Pressable onPress={() => setVerAlvo(true)} style={({ pressed }) => [p.botaoSec, pressed && { opacity: 0.8 }]}>
          <Ionicons name="image-outline" size={16} color={c.primario} />
          <Text style={p.botaoSecTexto}>Ver foto do alvo</Text>
        </Pressable>
      ) : null}
      {alvoId ? (
        <FotoAlvo alvoUploadId={alvoId} visivel={verAlvo} aoFechar={() => setVerAlvo(false)} />
      ) : null}
    </View>
  );
}

/** Mostra APENAS o resultado do próprio atirador na modalidade (sem ranking geral). */
function MeusResultados({
  modalidadeId,
  meuUsuarioId,
}: {
  modalidadeId: string;
  meuUsuarioId: string | null;
}) {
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

  const minha = meuUsuarioId ? linhas.find((l) => l.usuarioId === meuUsuarioId) ?? null : null;
  if (!minha) {
    return (
      <Text style={p.rankVazio}>
        Você ainda não tem resultado aprovado nesta modalidade. Assim que a liga aprovar sua
        execução, sua pontuação e posição aparecem aqui.
      </Text>
    );
  }
  const medalha = minha.posicao === 1 ? c.latao : minha.posicao === 2 ? c.textoMedio : minha.posicao === 3 ? '#B07A4F' : null;
  return (
    <View style={p.meu}>
      <View style={[p.meuPos, medalha ? { borderColor: medalha, backgroundColor: `${medalha}22` } : null]}>
        <Text style={[p.meuPosNum, medalha ? { color: medalha } : null]}>{minha.posicao}º</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={p.meuRotulo}>Sua colocação</Text>
        <Text style={p.meuDetalhe}>
          {minha.posicao}º lugar de {linhas.length} · {minha.pontuacao} pts
        </Text>
      </View>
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
    botaoHero: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: c.primario,
      paddingVertical: 14,
      paddingHorizontal: espaco.lg,
      borderRadius: raio.md,
      marginTop: espaco.md,
      shadowColor: c.primario,
      shadowOpacity: 0.35,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    botaoHeroTexto: { ...tipo.subtitulo, fontSize: 16, fontWeight: '800', color: c.sobrePrimario },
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
    meu: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      marginTop: espaco.md,
      padding: espaco.md,
      borderRadius: raio.md,
      backgroundColor: c.primarioFraco,
    },
    meuPos: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      backgroundColor: c.superficieAlta,
    },
    meuPosNum: { ...tipo.numero, fontSize: 16, color: c.texto },
    meuRotulo: { ...tipo.etiqueta, fontSize: 10, color: c.textoFraco },
    meuDetalhe: { ...tipo.subtitulo, fontSize: 15, color: c.texto, marginTop: 2 },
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
