// Editor de ÁREAS DE INTERESSE do alvo personalizado: círculos marcados direto na
// foto. Toque em área livre cria um círculo (e o ativa); toque num círculo o ativa
// (fica VERDE, os demais ficam escuros/apagados); arrastar move; × remove. O tamanho
// do círculo ativo é ajustado pela BarraTamanho (renderizada FORA da foto, abaixo).
// Seleção controlada pelo pai (`sel`/`onSel`). `zonas` = círculos {x,y,r} (frações
// da largura). `onChange(zonas)`.
import { useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Image, PanResponder, Pressable, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useC, FONTES, type CoresAlvo } from '../lib/tema';
import type { ZonaCirculo } from '../lib/alvosUsuario';

export const R_MIN = 0.03;
export const R_MAX = 0.5;

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export function EditorZonas({
  fotoUri,
  zonas,
  caixa,
  sel,
  onSel,
  onChange,
}: {
  fotoUri: string;
  zonas: ZonaCirculo[];
  caixa: { w: number; h: number };
  sel: number;
  onSel: (i: number) => void;
  onChange: (zonas: ZonaCirculo[]) => void;
}) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const est = useRef({ zonas, caixa, onChange, onSel });
  est.current = { zonas, caixa, onChange, onSel };
  const g = useRef({ modo: 'none' as 'none' | 'tap' | 'mover', i: -1, ini: { x: 0, y: 0, r: 0 }, tap: { x: 0, y: 0 }, moveu: false });

  const circuloEm = (fx: number, fy: number) => {
    const asp = est.current.caixa.h / est.current.caixa.w;
    let melhor = -1, dMin = Infinity;
    est.current.zonas.forEach((c, i) => {
      const d = Math.hypot(fx - c.x, (fy - c.y) * asp);
      // área de toque generosa (mín. ~10% da largura) p/ não criar duplicado ao
      // tentar ativar um círculo pequeno.
      if (d <= Math.max(c.r, 0.07) + 0.03 && d < dMin) ((dMin = d), (melhor = i));
    });
    return melhor;
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const st = est.current;
        const t = e.nativeEvent.touches;
        const fx = t[0].locationX / st.caixa.w, fy = t[0].locationY / st.caixa.h;
        const i = circuloEm(fx, fy);
        if (i >= 0) {
          g.current.modo = 'mover';
          g.current.i = i;
          g.current.ini = { ...st.zonas[i] };
          st.onSel(i);
        } else {
          g.current.modo = 'tap';
          g.current.tap = { x: fx, y: fy };
          g.current.moveu = false;
        }
      },
      onPanResponderMove: (_e, gs) => {
        const st = est.current;
        if (g.current.modo === 'tap') {
          if (Math.abs(gs.dx) + Math.abs(gs.dy) > 8) g.current.moveu = true;
          return;
        }
        if (g.current.modo === 'mover') {
          const i = g.current.i;
          const nx = clamp(g.current.ini.x + gs.dx / st.caixa.w, 0, 1);
          const ny = clamp(g.current.ini.y + gs.dy / st.caixa.h, 0, 1);
          st.onChange(st.zonas.map((c, j) => (j === i ? { ...c, x: nx, y: ny } : c)));
        }
      },
      onPanResponderRelease: () => {
        if (g.current.modo === 'tap' && !g.current.moveu) {
          const st = est.current;
          const arr = [...st.zonas, { x: clamp(g.current.tap.x, 0, 1), y: clamp(g.current.tap.y, 0, 1), r: 0.12 }];
          st.onChange(arr);
          st.onSel(arr.length - 1);
        }
        g.current.modo = 'none';
        g.current.i = -1;
      },
    })
  ).current;

  const { w, h } = caixa;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={{ uri: fotoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      {zonas.map((c, i) => {
        const cx = c.x * w, cy = c.y * h, rr = c.r * w;
        const on = i === sel;
        const cor = on ? C.acento : '#0C120A';
        return (
          <View
            key={i}
            pointerEvents="none"
            style={{ position: 'absolute', left: cx - rr, top: cy - rr, width: 2 * rr, height: 2 * rr, borderRadius: rr, borderWidth: on ? 3 : 2, borderColor: cor, backgroundColor: on ? 'rgba(111,207,87,0.13)' : 'rgba(0,0,0,0.22)', opacity: on ? 1 : 0.7 }}
          >
            <View style={{ position: 'absolute', left: rr - 9, top: rr - 1, width: 18, height: 2, backgroundColor: cor }} />
            <View style={{ position: 'absolute', left: rr - 1, top: rr - 9, width: 2, height: 18, backgroundColor: cor }} />
          </View>
        );
      })}

      {/* Camada de gestos (criar / ativar / mover). */}
      <View style={StyleSheet.absoluteFill} {...pan.panHandlers} />

      {zonas.length === 0 && (
        <View pointerEvents="none" style={estilos.dica}>
          <MaterialCommunityIcons name="gesture-tap" size={22} color="#fff" />
          <Text style={estilos.dicaTxt}>Toque no ponto de mira p/ criar uma área de interesse</Text>
        </View>
      )}

      {sel >= 0 && zonas[sel] && (
        <Pressable
          onPress={() => {
            onChange(zonas.filter((_, j) => j !== sel));
            onSel(-1);
          }}
          style={[estilos.remover, { left: zonas[sel].x * w + zonas[sel].r * w * 0.7 - 13, top: zonas[sel].y * h - zonas[sel].r * w * 0.7 - 13 }]}
        >
          <MaterialCommunityIcons name="close" size={16} color="#fff" />
        </Pressable>
      )}
    </View>
  );
}

// Barra de tamanho (tipo volume) horizontal — controla o raio do círculo ativo.
// Renderizada FORA da foto (abaixo), então não interfere nos toques da imagem.
export function BarraTamanho({ valor, aoMudar }: { valor: number; aoMudar: (r: number) => void }) {
  const C = useC();
  const barra = useMemo(() => criarBarra(C), [C]);
  const [larg, setLarg] = useState(1);
  const lRef = useRef(1);
  lRef.current = larg;
  // Ref p/ o callback atual — o PanResponder é criado só uma vez e, sem isso,
  // ficaria preso no `aoMudar` do 1º render (mexendo sempre no círculo errado).
  const cb = useRef(aoMudar);
  cb.current = aoMudar;
  const set = (x: number) => cb.current(R_MIN + clamp(x / lRef.current, 0, 1) * (R_MAX - R_MIN));
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => set(e.nativeEvent.locationX),
      onPanResponderMove: (e) => set(e.nativeEvent.locationX),
    })
  ).current;
  const frac = clamp((valor - R_MIN) / (R_MAX - R_MIN), 0, 1);
  return (
    <View style={barra.wrap}>
      <MaterialCommunityIcons name="circle-small" size={20} color={C.suave} />
      <View style={barra.track} onLayout={(e) => setLarg(e.nativeEvent.layout.width)} {...pan.panHandlers}>
        <View style={[barra.fill, { width: `${frac * 100}%` }]} />
        <View style={[barra.thumb, { left: `${frac * 100}%` }]} />
      </View>
      <MaterialCommunityIcons name="circle-outline" size={20} color={C.suave} />
    </View>
  );
}

// Overlays sobre a FOTO: pílula/texto ficam fixos (claros) p/ legibilidade.
const criarEstilos = (C: CoresAlvo) =>
  StyleSheet.create({
    remover: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: C.perigo, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
    dica: { position: 'absolute', left: 16, right: 16, bottom: 14, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(12,18,10,0.7)', borderRadius: 10, padding: 10 },
    dicaTxt: { flex: 1, fontWeight: '400', color: '#fff', fontSize: 12.5, lineHeight: 17 },
  });

// BarraTamanho fica ABAIXO da foto (no fundo do tema) -> tematizada.
const criarBarra = (C: CoresAlvo) =>
  StyleSheet.create({
    wrap: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
    track: { flex: 1, height: 34, borderRadius: 17, backgroundColor: C.superficie2, borderWidth: 1, borderColor: C.borda, overflow: 'hidden', justifyContent: 'center' },
    fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: C.acento, opacity: 0.3 },
    thumb: { position: 'absolute', width: 22, height: 22, marginLeft: -11, borderRadius: 11, backgroundColor: C.acento, borderWidth: 2, borderColor: C.sobreAcento },
  });
