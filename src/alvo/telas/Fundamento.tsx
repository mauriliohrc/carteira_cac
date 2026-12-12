import { useMemo } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useC, FONTES, E, R, type CoresAlvo } from '../lib/tema';
import { AlvoAnimado } from '../componentes/AlvoAnimado';
import { FUNDAMENTOS, type FundamentoId, type Zona } from '../lib/fundamentos';

export function Fundamento({ id, zona, onClose }: { id: FundamentoId; zona?: Zona; onClose: () => void }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const f = FUNDAMENTOS[id];
  return (
    <View style={estilos.tela}>
      <View style={estilos.topo}>
        <Pressable onPress={onClose} hitSlop={14} style={estilos.voltar}>
          <MaterialCommunityIcons name="chevron-left" size={26} color={C.texto} />
        </Pressable>
        <Text style={estilos.topoTxt}>Como corrigir</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: E.xl, gap: 18, paddingBottom: 44 }} showsVerticalScrollIndicator={false}>
        <View style={estilos.alvoWrap}>
          <AlvoAnimado zona={zona} tamanho={200} />
        </View>

        <View style={{ gap: 4 }}>
          <Text style={estilos.titulo}>{f.titulo}</Text>
          <Text style={estilos.resumo}>{f.resumo}</Text>
        </View>

        <Secao titulo="O QUE ESTÁ ACONTECENDO">
          <Text style={estilos.p}>{f.oQue}</Text>
        </Secao>

        <Secao titulo="COMO CORRIGIR">
          <View style={{ gap: 10 }}>
            {f.comoCorrigir.map((c, i) => (
              <View key={i} style={estilos.passo}>
                <View style={estilos.passoNum}>
                  <Text style={estilos.passoNumTxt}>{i + 1}</Text>
                </View>
                <Text style={estilos.passoTxt}>{c}</Text>
              </View>
            ))}
          </View>
        </Secao>

        <Secao titulo="EVITE">
          <View style={{ gap: 8 }}>
            {f.naoFaca.map((c, i) => (
              <View key={i} style={estilos.evite}>
                <MaterialCommunityIcons name="close-circle" size={17} color={C.perigo} />
                <Text style={estilos.evTxt}>{c}</Text>
              </View>
            ))}
          </View>
        </Secao>

        <View style={estilos.drill}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <MaterialCommunityIcons name="dumbbell" size={18} color={C.aviso} />
            <Text style={estilos.drillNome}>{f.drill.nome}</Text>
          </View>
          <Text style={estilos.drillComo}>{f.drill.como}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={estilos.secao}>{titulo}</Text>
      {children}
    </View>
  );
}

const criarEstilos = (C: CoresAlvo) => StyleSheet.create({
  tela: { flex: 1, backgroundColor: C.fundo },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.borda },
  voltar: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  topoTxt: { fontWeight: '700', color: C.suave, fontSize: 15, letterSpacing: 1 },
  alvoWrap: { alignItems: 'center', backgroundColor: C.superficie, borderRadius: R.lg, borderWidth: 1, borderColor: C.borda, paddingVertical: 14 },
  titulo: { fontWeight: '800', color: C.acento, fontSize: 26 },
  resumo: { fontWeight: '600', color: C.texto, fontSize: 15, lineHeight: 21 },
  secao: { fontWeight: '700', color: C.suave, fontSize: 12.5, letterSpacing: 1.5 },
  p: { fontWeight: '400', color: C.texto, fontSize: 14.5, lineHeight: 22 },
  passo: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  passoNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(111,207,87,0.14)', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  passoNumTxt: { fontWeight: '700', color: C.acento, fontSize: 13 },
  passoTxt: { flex: 1, fontWeight: '400', color: C.texto, fontSize: 14.5, lineHeight: 21 },
  evite: { flexDirection: 'row', gap: 9, alignItems: 'flex-start' },
  evTxt: { flex: 1, fontWeight: '400', color: C.suave, fontSize: 14, lineHeight: 20 },
  drill: { backgroundColor: 'rgba(245,166,35,0.08)', borderColor: 'rgba(245,166,35,0.4)', borderWidth: 1, borderRadius: R.lg, padding: E.lg, gap: 6 },
  drillNome: { fontWeight: '700', color: C.texto, fontSize: 15.5 },
  drillComo: { fontWeight: '400', color: C.suave, fontSize: 13.5, lineHeight: 20 },
});
