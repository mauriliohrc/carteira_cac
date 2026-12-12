import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, G, Line } from 'react-native-svg';
import { useC } from '../lib/tema';
import { DIR_ZONA, type Zona } from '../lib/fundamentos';

const ACircle = Animated.createAnimatedComponent(Circle);
const JITTER = [
  { x: -3, y: -2 },
  { x: 4, y: 1 },
  { x: -1, y: 4 },
  { x: 3, y: -4 },
  { x: 0.5, y: 1.5 },
  { x: -4, y: -3 },
];

/**
 * Alvo animado: mostra os disparos agrupados na ZONA do erro e os "puxa" para o
 * centro em loop — ilustra o objetivo da correção. Sem Lottie (SVG + Animated).
 */
export function AlvoAnimado({ zona, tamanho = 200 }: { zona?: Zona; tamanho?: number }) {
  const C = useC();
  const a = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        Animated.delay(500),
        Animated.timing(a, { toValue: 0, duration: 800, easing: Easing.in(Easing.quad), useNativeDriver: false }),
        Animated.delay(700),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [a]);

  const dir = zona ? DIR_ZONA[zona] : { x: 0, y: 0 };
  const R = 27; // distância do grupo "errado" ao centro

  return (
    <Svg width={tamanho} height={tamanho} viewBox="0 0 100 100">
      {/* anéis do alvo */}
      <G fill="none" stroke={C.aviso}>
        <Circle cx={50} cy={50} r={44} strokeWidth={1.6} opacity={0.8} />
        <Circle cx={50} cy={50} r={30} strokeWidth={1.6} opacity={0.6} />
        <Circle cx={50} cy={50} r={16} strokeWidth={1.6} opacity={0.45} />
      </G>
      <G stroke={C.texto} strokeWidth={1.4} strokeLinecap="round" opacity={0.3}>
        <Line x1={50} y1={3} x2={50} y2={12} />
        <Line x1={50} y1={88} x2={50} y2={97} />
        <Line x1={3} y1={50} x2={12} y2={50} />
        <Line x1={88} y1={50} x2={97} y2={50} />
      </G>
      {/* objetivo */}
      <Circle cx={50} cy={50} r={3} fill={C.texto} opacity={0.55} />

      {/* disparos: da zona (errado) -> centro (corrigido) */}
      {JITTER.map((j, i) => {
        const fromX = 50 + dir.x * R + j.x;
        const fromY = 50 + dir.y * R + j.y;
        const toX = 50 + j.x * 0.45;
        const toY = 50 + j.y * 0.45;
        const cx = a.interpolate({ inputRange: [0, 1], outputRange: [fromX, toX] });
        const cy = a.interpolate({ inputRange: [0, 1], outputRange: [fromY, toY] });
        return <ACircle key={i} cx={cx} cy={cy} r={3.2} fill={C.acento} />;
      })}
    </Svg>
  );
}
