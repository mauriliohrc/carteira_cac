// Área com pinça (2 dedos) p/ zoom + pan, funcionando em iOS E Android.
// O ScrollView do RN só faz pinch-zoom no iOS (maximumZoomScale et al. são
// iOS-only), então aqui usamos PanResponder (sem dependência nativa extra).
//
// Importante: gestos de 1 dedo NÃO são capturados — passam para o filho (ex.:
// um Pressable que marca disparos). Como `locationX/Y` do toque são medidos no
// espaço LOCAL (pré-transform) do filho, o mapeamento de coordenadas do filho
// continua correto em qualquer nível de zoom.
import { useRef } from 'react';
import { Animated, PanResponder, StyleSheet, type ViewStyle, type StyleProp, type LayoutChangeEvent } from 'react-native';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function ZoomArea({
  width,
  height,
  children,
  style,
  onLayout,
  maxScale = 5,
}: {
  width: number; // largura em px da área (p/ limitar o pan)
  height: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onLayout?: (e: LayoutChangeEvent) => void;
  maxScale?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const translate = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  const cur = useRef({ scale: 1, tx: 0, ty: 0 }); // estado ao vivo
  const base = useRef({ scale: 1, tx: 0, ty: 0 }); // estado no início do gesto
  const ini = useRef({ dist: 0, cx: 0, cy: 0 }); // distância/centroide iniciais

  const distancia = (t: readonly any[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
  const centro = (t: readonly any[]) => ({ x: (t[0].pageX + t[1].pageX) / 2, y: (t[0].pageY + t[1].pageY) / 2 });

  const finalizar = () => {
    if (cur.current.scale <= 1.01) {
      cur.current = { scale: 1, tx: 0, ty: 0 };
      base.current = { ...cur.current };
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, bounciness: 0 }),
        Animated.spring(translate, { toValue: { x: 0, y: 0 }, useNativeDriver: true, bounciness: 0 }),
      ]).start();
    } else {
      base.current = { ...cur.current };
    }
  };

  const pan = useRef(
    PanResponder.create({
      // 1 dedo nunca captura (vai p/ o filho). Só assume no gesto de 2 dedos.
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2,
      onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length === 2,
      onPanResponderGrant: (e) => {
        const t = e.nativeEvent.touches;
        if (t.length < 2) return;
        base.current = { ...cur.current };
        const c = centro(t);
        ini.current = { dist: distancia(t) || 1, cx: c.x, cy: c.y };
      },
      onPanResponderMove: (e) => {
        const t = e.nativeEvent.touches;
        if (t.length < 2) return;
        const s = clamp((base.current.scale * distancia(t)) / ini.current.dist, 1, maxScale);
        const c = centro(t);
        const maxTx = ((s - 1) * width) / 2;
        const maxTy = ((s - 1) * height) / 2;
        const tx = clamp(base.current.tx + (c.x - ini.current.cx), -maxTx, maxTx);
        const ty = clamp(base.current.ty + (c.y - ini.current.cy), -maxTy, maxTy);
        cur.current = { scale: s, tx, ty };
        scale.setValue(s);
        translate.setValue({ x: tx, y: ty });
      },
      onPanResponderRelease: finalizar,
      onPanResponderTerminate: finalizar,
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  return (
    <Animated.View style={[styles.wrap, style]} onLayout={onLayout} {...pan.panHandlers}>
      <Animated.View
        style={{
          width: width || '100%',
          height: height || '100%',
          transform: [{ translateX: translate.x }, { translateY: translate.y }, { scale }],
        }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
});
