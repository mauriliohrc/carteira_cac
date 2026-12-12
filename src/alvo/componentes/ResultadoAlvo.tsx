// Componentes reutilizáveis da análise de alvo: marcador, área da imagem marcada
// (somente leitura) e o relatório de resultado com "ver como corrigir".
// Usados na tela de resultado (NovaAnalise) e no detalhe do Histórico.
import { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Image } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useC, FONTES, E, R, type CoresAlvo } from '../lib/tema';
import { Botao } from './ui';
import { FUNDAMENTOS, type Ponto, type Resultado, type FundamentoId, type FundamentoDetectado, type Zona } from '../lib/diagnostico';

export function Marcador({ x, y, w, h, cor, alvo, anel, tam }: { x: number; y: number; w: number; h: number; cor: string; alvo?: boolean; anel?: boolean; tam?: number }) {
  const t = tam ?? (alvo ? 22 : 14);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x * w - t / 2,
        top: y * h - t / 2,
        width: t,
        height: t,
        borderRadius: t / 2,
        borderWidth: alvo || anel ? 2.5 : 2,
        borderColor: cor,
        backgroundColor: alvo || anel ? 'transparent' : cor + 'cc',
      }}
    />
  );
}

// Área da imagem com os marcadores de mira (uma ou várias áreas de objetivo) e
// os disparos (somente leitura). Mede a própria caixa.
export function AreaAlvo({
  fotoUri,
  objetivos,
  disparos,
  tamDisparo = 14,
  altura,
  numerarObjetivos,
}: {
  fotoUri?: string;
  objetivos?: Ponto[];
  disparos: Ponto[];
  tamDisparo?: number;
  altura: number;
  numerarObjetivos?: boolean;
}) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const [caixa, setCaixa] = useState({ w: 1, h: 1 });
  // Numera os objetivos quando há mais de um (ou quando pedido explicitamente).
  const numerar = numerarObjetivos ?? (objetivos && objetivos.length > 1);
  return (
    <View
      style={[estilos.area, { height: altura }]}
      onLayout={(ev) => setCaixa({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height })}
    >
      {fotoUri && <Image source={{ uri: fotoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
      {objetivos?.map((o, i) => (
        <View key={`o${i}`} pointerEvents="none">
          <Marcador x={o.x} y={o.y} w={caixa.w} h={caixa.h} cor={C.objetivo} alvo />
          {numerar && (
            <View style={[estilos.numObj, { left: o.x * caixa.w + 12, top: o.y * caixa.h - 22 }]}>
              <Text style={estilos.numObjTxt}>{i + 1}</Text>
            </View>
          )}
        </View>
      ))}
      {disparos.map((p, i) => (
        <Marcador key={i} x={p.x} y={p.y} w={caixa.w} h={caixa.h} cor={C.disparo} tam={tamDisparo} />
      ))}
    </View>
  );
}

export function ResultadoView({ resultado, aoCorrigir, aoNovo }: { resultado: Resultado; aoCorrigir: (id: FundamentoId, zona?: Zona) => void; aoNovo?: () => void }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  // Lista de fundamentos (principal + secundários). Fallback p/ sessões antigas
  // que só têm `fundamentoId`/`causa` únicos (antes do multi-fundamento).
  const fundamentos: FundamentoDetectado[] =
    resultado.fundamentos?.length
      ? resultado.fundamentos
      : resultado.fundamentoId && resultado.zona && resultado.causa
        ? [{ fundamentoId: resultado.fundamentoId, zona: resultado.zona, causa: resultado.causa, peso: 1 }]
        : [];
  return (
    <View style={{ gap: 14 }}>
      <View style={[estilos.card, resultado.tipo === 'CENTRADO' && { borderColor: C.acento }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MaterialCommunityIcons name={resultado.tipo === 'CENTRADO' ? 'check-circle' : 'target'} size={20} color={C.acento} />
          <Text style={estilos.resTitulo}>{resultado.titulo}</Text>
        </View>
        <Text style={estilos.resResumo}>{resultado.resumo}</Text>
      </View>

      {fundamentos.map((f, i) => (
        <View key={`${f.fundamentoId}-${i}`} style={estilos.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={estilos.secao}>{i === 0 ? 'CAUSA PROVÁVEL' : 'TAMBÉM OBSERVAMOS'}</Text>
            {fundamentos.length > 1 && <Text style={estilos.pesoTag}>{Math.round(f.peso * 100)}%</Text>}
          </View>
          <Text style={estilos.item}>
            <Text style={estilos.itemForte}>{FUNDAMENTOS[f.fundamentoId].titulo}</Text> — {f.causa}
          </Text>
          <Pressable style={estilos.corrigir} onPress={() => aoCorrigir(f.fundamentoId, f.zona)}>
            <MaterialCommunityIcons name="school-outline" size={20} color={C.sobreAcento} />
            <Text style={estilos.corrigirTxt}>Ver como corrigir</Text>
            <MaterialCommunityIcons name="chevron-right" size={22} color={C.sobreAcento} />
          </Pressable>
        </View>
      ))}

      {resultado.tipo === 'FUNDAMENTO' && resultado.dispersaoAlta && (
        <Nota icone="arrow-expand-all" cor={C.aviso} texto="Grupo aberto: além da tendência, trabalhe a consistência — repita os fundamentos idêntico a cada tiro." />
      )}
      {resultado.notaMira && (
        <Nota icone="information-outline" cor={C.suave} texto="Obs.: o grupo está fechado e bem deslocado — vale conferir também a regulagem da mira/zeragem do equipamento." />
      )}

      {aoNovo && <Botao titulo="Nova análise" icone="camera" tipo="secundario" onPress={aoNovo} />}
    </View>
  );
}

function Nota({ icone, cor, texto }: { icone: keyof typeof MaterialCommunityIcons.glyphMap; cor: string; texto: string }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  return (
    <View style={estilos.nota}>
      <MaterialCommunityIcons name={icone} size={17} color={cor} style={{ marginTop: 1 }} />
      <Text style={estilos.notaTxt}>{texto}</Text>
    </View>
  );
}

const criarEstilos = (C: CoresAlvo) =>
  StyleSheet.create({
    area: { width: '100%', borderRadius: R.md, overflow: 'hidden', backgroundColor: C.superficie2, borderWidth: 1, borderColor: C.borda },
    numObj: { position: 'absolute', minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: C.objetivo, alignItems: 'center', justifyContent: 'center' },
    numObjTxt: { fontWeight: '700', color: C.sobreAcento, fontSize: 12 },
    card: { backgroundColor: C.superficie, borderColor: C.borda, borderWidth: 1, borderRadius: R.lg, padding: E.lg },
    resTitulo: { fontWeight: '800', color: C.acento, fontSize: 22 },
    resResumo: { fontWeight: '400', color: C.texto, fontSize: 14.5, lineHeight: 21, marginTop: 6 },
    secao: { fontWeight: '700', color: C.suave, fontSize: 13, letterSpacing: 1, marginBottom: 6 },
    pesoTag: { fontWeight: '700', color: C.acento, fontSize: 12, marginBottom: 6 },
    item: { fontWeight: '400', color: C.texto, fontSize: 14.5, lineHeight: 21 },
    itemForte: { fontWeight: '700', color: C.texto },
    corrigir: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.acento, borderRadius: R.lg, paddingVertical: 16, paddingHorizontal: 18, marginTop: 12 },
    corrigirTxt: { flex: 1, fontWeight: '700', color: C.sobreAcento, fontSize: 16 },
    nota: { flexDirection: 'row', gap: 9, alignItems: 'flex-start', backgroundColor: C.superficie, borderColor: C.borda, borderWidth: 1, borderRadius: R.md, padding: 12 },
    notaTxt: { flex: 1, fontWeight: '400', color: C.suave, fontSize: 13, lineHeight: 19 },
  });
