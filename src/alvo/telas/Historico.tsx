import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { View, Text, StyleSheet, Image, ScrollView, Pressable, Alert, Modal, Dimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useC, FONTES, E, R, type CoresAlvo } from '../lib/tema';
import { usePremium } from '../lib/premium';
import { listarSessoes, removerSessao, limparSessoes, uriFoto, type Sessao } from '../lib/sessoes';
import { AreaAlvo, ResultadoView } from '../componentes/ResultadoAlvo';
import type { FundamentoId, Zona, ResultadoZona } from '../lib/diagnostico';
import { MOLDES } from '../lib/moldes';
import { Fundamento } from './Fundamento';
import { useFolgaBarra } from '@/ui/BarraAbas';

export function Historico({ visivel, cabecalho }: { visivel: boolean; cabecalho?: ReactNode }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const folga = useFolgaBarra();
  const { premium, abrirPaywall } = usePremium();
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [aberta, setAberta] = useState<Sessao | null>(null);

  useEffect(() => {
    if (visivel) listarSessoes().then(setSessoes);
  }, [visivel]);

  async function excluir(id: string) {
    await removerSessao(id);
    setSessoes((s) => s.filter((x) => x.id !== id));
  }
  function limparTudo() {
    Alert.alert('Limpar histórico', 'Apagar TODAS as análises? Isso não pode ser desfeito.', [
      { text: 'Cancelar' },
      { text: 'Apagar tudo', style: 'destructive', onPress: async () => { await limparSessoes(); setSessoes([]); } },
    ]);
  }

  return (
    <>
    <ScrollView style={estilos.tela} contentContainerStyle={{ padding: E.lg, gap: 12, paddingBottom: folga }}>
      {cabecalho}
      {sessoes.length > 0 && (
        <View style={estilos.cabecalho}>
          <Text style={estilos.cabTxt}>{sessoes.length} análise{sessoes.length > 1 ? 's' : ''}</Text>
          <Pressable onPress={limparTudo} hitSlop={8} style={estilos.limparBtn}>
            <MaterialCommunityIcons name="trash-can-outline" size={16} color={C.perigo} />
            <Text style={estilos.limparTxt}>Limpar tudo</Text>
          </Pressable>
        </View>
      )}

      {!premium && sessoes.length > 0 && (
        <Pressable style={estilos.banner} onPress={abrirPaywall}>
          <MaterialCommunityIcons name="lock" size={20} color={C.acento} />
          <Text style={estilos.bannerTxt}>Reveja suas análises e a evolução dos seus fundamentos no Pro.</Text>
          <Text style={estilos.bannerCta}>Pro ›</Text>
        </Pressable>
      )}

      {sessoes.length === 0 ? (
        <View style={estilos.vazioWrap}>
          <MaterialCommunityIcons name="image-off-outline" size={40} color={C.suave} />
          <Text style={estilos.vazio}>Nenhuma análise ainda. Faça sua primeira em “Analisar”.</Text>
        </View>
      ) : (
        sessoes.map((s) => (
          <Pressable key={s.id} style={estilos.item} onPress={() => (premium ? setAberta(s) : abrirPaywall())}>
            <View style={estilos.thumbWrap}>
              <Image source={{ uri: uriFoto(s.fotoUri) }} style={estilos.thumb} />
              {!premium && (
                <>
                  <BlurView intensity={26} tint="dark" style={StyleSheet.absoluteFill} />
                  <View style={estilos.lockBadge}>
                    <MaterialCommunityIcons name="lock" size={16} color="#fff" />
                  </View>
                </>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[estilos.itemTitulo, !premium && { color: C.suave }]}>{s.resultado.titulo}</Text>
              <Text style={estilos.itemData}>
                {new Date(s.criadoEm).toLocaleDateString('pt-BR')} • {s.disparos.length} disparos • {s.mao}
              </Text>
            </View>
            <Pressable
              hitSlop={10}
              onPress={() => Alert.alert('Excluir', 'Remover esta análise?', [{ text: 'Cancelar' }, { text: 'Excluir', style: 'destructive', onPress: () => excluir(s.id) }])}
              style={{ padding: 4 }}
            >
              <MaterialCommunityIcons name="trash-can-outline" size={19} color={C.suave} />
            </Pressable>
          </Pressable>
        ))
      )}
    </ScrollView>

    <Modal visible={!!aberta} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAberta(null)}>
      {aberta && <DetalheSessao sessao={aberta} onClose={() => setAberta(null)} />}
    </Modal>
    </>
  );
}

function DetalheSessao({ sessao, onClose }: { sessao: Sessao; onClose: () => void }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const [fundAberto, setFundAberto] = useState<{ id: FundamentoId; zona?: Zona } | null>(null);
  const larg = Dimensions.get('window').width - E.lg * 2;
  const altura = Math.min(larg * 1.2, 420);
  const data = new Date(sessao.criadoEm).toLocaleDateString('pt-BR');
  const molde = sessao.molde ? MOLDES[sessao.molde].nome : null;
  // Retrocompat: sessões antigas têm só `resultado` (uma zona).
  const resultados: ResultadoZona[] = sessao.resultados ?? [{ zonaIdx: 0, objetivoFoto: sessao.objetivo, resultado: sessao.resultado }];

  return (
    <View style={{ flex: 1, backgroundColor: C.fundo }}>
      <View style={estilos.detTopo}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.detTitulo}>Análise de {data}</Text>
          <Text style={estilos.detSub}>
            {sessao.disparos.length} disparos • {sessao.mao}{molde ? ` • ${molde}` : ''}
          </Text>
        </View>
        <Pressable hitSlop={10} onPress={onClose} style={estilos.detFechar}>
          <MaterialCommunityIcons name="close" size={22} color={C.texto} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: E.lg, gap: 14, paddingBottom: 40 }}>
        <AreaAlvo fotoUri={uriFoto(sessao.fotoUri)} objetivos={resultados.map((r) => r.objetivoFoto)} disparos={sessao.disparos} altura={altura} />
        {resultados.map((rz, i) => (
          <View key={rz.zonaIdx ?? i} style={{ gap: 10 }}>
            {resultados.length > 1 && <Text style={estilos.detZona}>Objetivo {(rz.zonaIdx ?? i) + 1} · {rz.resultado.nDisparos} tiro(s)</Text>}
            <ResultadoView resultado={rz.resultado} aoCorrigir={(id, zona) => setFundAberto({ id, zona })} />
          </View>
        ))}
      </ScrollView>

      <Modal visible={!!fundAberto} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFundAberto(null)}>
        {fundAberto && <Fundamento id={fundAberto.id} zona={fundAberto.zona} onClose={() => setFundAberto(null)} />}
      </Modal>

    </View>
  );
}

const criarEstilos = (C: CoresAlvo) => StyleSheet.create({
  tela: { flex: 1, backgroundColor: C.fundo },
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  cabTxt: { fontWeight: '700', color: C.suave, fontSize: 13, letterSpacing: 0.3 },
  limparBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 6 },
  limparTxt: { fontWeight: '600', color: C.perigo, fontSize: 13 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(111,207,87,0.08)', borderColor: C.acento, borderWidth: 1.5, borderRadius: R.md, padding: 12 },
  bannerTxt: { flex: 1, fontWeight: '600', color: C.texto, fontSize: 13.5, lineHeight: 19 },
  bannerCta: { fontWeight: '700', color: C.acento, fontSize: 14 },
  vazioWrap: { alignItems: 'center', gap: 10, paddingVertical: 50 },
  vazio: { fontWeight: '400', color: C.suave, fontSize: 14, textAlign: 'center', lineHeight: 20, paddingHorizontal: 20 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.superficie, borderColor: C.borda, borderWidth: 1, borderRadius: R.md, padding: 10 },
  thumbWrap: { width: 54, height: 54, borderRadius: 8, overflow: 'hidden', backgroundColor: C.superficie2 },
  thumb: { width: '100%', height: '100%' },
  lockBadge: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  itemTitulo: { fontWeight: '700', color: C.texto, fontSize: 15 },
  itemData: { fontWeight: '400', color: C.suave, fontSize: 12.5, marginTop: 2 },
  detTopo: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: E.lg, borderBottomWidth: 1, borderBottomColor: C.borda },
  detTitulo: { fontWeight: '800', color: C.texto, fontSize: 20 },
  detSub: { fontWeight: '400', color: C.suave, fontSize: 13, marginTop: 2 },
  detFechar: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.superficie, borderWidth: 1, borderColor: C.borda, alignItems: 'center', justifyContent: 'center' },
  detZona: { fontWeight: '700', color: C.objetivo, fontSize: 15, letterSpacing: 0.5, marginTop: 6 },
});
