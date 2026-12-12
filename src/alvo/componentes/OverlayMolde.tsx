// Overlay do alvo escolhido sobre a foto. No passo de encaixe, a imagem real do
// alvo (translúcida) é posicionada/redimensionada por GESTOS (arrastar move,
// pinça redimensiona). O renderizador vetorial (ContornoMolde) é usado nas
// miniaturas dos cards e como fallback do alvo personalizado.
import { useRef, useState } from 'react';
import { View, StyleSheet, PanResponder } from 'react-native';
import Svg, { Circle, Rect, Line, Ellipse, G, Polygon } from 'react-native-svg';
import { Canvas, Image as SkiaImage, Group, Skia, useImage } from '@shopify/react-native-skia';
import { useC } from '../lib/tema';
import { raioRefPadrao, type Molde, type FormaMolde } from '../lib/moldes';
import { homografia } from '../lib/homografia';
import type { Ponto } from '../lib/diagnostico';

// Âmbar fixo p/ os overlays desenhados SOBRE A FOTO (quad, cruz, alças) — precisa
// de contraste na foto, independente do tema do app.
const AMBAR = '#E0A82E';

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

// Desenha os elementos do contorno dado centro/raio em PIXELS. Usa `r` (px) para
// ambos os eixos => círculos verdadeiros na tela. `cor`/`corRef` vêm do chamador
// (tema, quando sobre card; fixo, quando sobre foto).
function elementos(forma: FormaMolde, cx: number, cy: number, r: number, COR_CONTORNO: string, COR_REF: string) {
  const refCircle = <Circle cx={cx} cy={cy} r={r} stroke={COR_REF} strokeWidth={2.5} fill="none" />;
  switch (forma.tipo) {
    case 'aneis':
      return (
        <G>
          {forma.raios.map((m, i) => (
            <Circle key={i} cx={cx} cy={cy} r={r * m} stroke={i === 0 ? COR_REF : COR_CONTORNO} strokeOpacity={i === 0 ? 1 : 0.6} strokeWidth={i === 0 ? 2.5 : 1.8} fill="none" />
          ))}
        </G>
      );
    case 'grade': {
      const half = (forma.lado / 2) * r;
      const linhas = [];
      for (let k = -forma.lado / 2; k <= forma.lado / 2; k++) {
        const off = k * r;
        const forte = k === 0;
        linhas.push(<Line key={`v${k}`} x1={cx + off} y1={cy - half} x2={cx + off} y2={cy + half} stroke={forte ? COR_REF : COR_CONTORNO} strokeOpacity={forte ? 1 : 0.4} strokeWidth={forte ? 2 : 1} />);
        linhas.push(<Line key={`h${k}`} x1={cx - half} y1={cy + off} x2={cx + half} y2={cy + off} stroke={forte ? COR_REF : COR_CONTORNO} strokeOpacity={forte ? 1 : 0.4} strokeWidth={forte ? 2 : 1} />);
      }
      return <G>{linhas}</G>;
    }
    case 'circulo':
      return refCircle;
    case 'silhueta':
      if (forma.desenho === 'animal') {
        // Corpo (elipse) + cabeça + zona vital (círculo r) na frente-centro.
        return (
          <G>
            <Ellipse cx={cx} cy={cy} rx={2.4 * r} ry={1.4 * r} stroke={COR_CONTORNO} strokeOpacity={0.6} strokeWidth={1.8} fill="none" />
            <Circle cx={cx - 2.3 * r} cy={cy - 0.2 * r} r={0.85 * r} stroke={COR_CONTORNO} strokeOpacity={0.6} strokeWidth={1.8} fill="none" />
            {refCircle}
          </G>
        );
      }
      if (forma.desenho === 'ipsc') {
        // Torso (retângulo arredondado) + cabeça (retângulo menor) + zona A (r).
        return (
          <G>
            <Rect x={cx - 1.7 * r} y={cy - 2 * r} width={3.4 * r} height={4.4 * r} rx={0.6 * r} stroke={COR_CONTORNO} strokeOpacity={0.6} strokeWidth={1.8} fill="none" />
            <Rect x={cx - 0.9 * r} y={cy - 3.4 * r} width={1.8 * r} height={1.3 * r} rx={0.3 * r} stroke={COR_CONTORNO} strokeOpacity={0.6} strokeWidth={1.8} fill="none" />
            {refCircle}
          </G>
        );
      }
      // humanoide: torso (retângulo arredondado) + cabeça (círculo) + zona central.
      return (
        <G>
          <Rect x={cx - 1.8 * r} y={cy - 2.1 * r} width={3.6 * r} height={4.6 * r} rx={0.9 * r} stroke={COR_CONTORNO} strokeOpacity={0.6} strokeWidth={1.8} fill="none" />
          <Circle cx={cx} cy={cy - 3.1 * r} r={0.95 * r} stroke={COR_CONTORNO} strokeOpacity={0.6} strokeWidth={1.8} fill="none" />
          {refCircle}
        </G>
      );
  }
}

// Renderizador somente-leitura: SVG posicionado sobre a área da imagem.
export function ContornoMolde({ forma, centro, raioRef, w, h }: { forma: FormaMolde; centro: Ponto; raioRef: number; w: number; h: number }) {
  const C = useC();
  if (w < 2 || h < 2 || raioRef <= 0) return null;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      {elementos(forma, centro.x * w, centro.y * h, raioRef * w, C.texto, C.objetivo)}
    </Svg>
  );
}

// Miniatura do alvo (só o contorno, centralizado) p/ os cards da lista. Mede a
// própria caixa e escolhe um raio que preencha bem o quadrado.
export function MiniaturaMolde({ molde }: { molde: Molde }) {
  const [caixa, setCaixa] = useState({ w: 1, h: 1 });
  const r = raioRefPadrao(molde, caixa.h / caixa.w);
  return (
    <View style={{ flex: 1 }} onLayout={(ev) => setCaixa({ w: ev.nativeEvent.layout.width, h: ev.nativeEvent.layout.height })}>
      <ContornoMolde forma={molde.forma} centro={{ x: 0.5, y: 0.5 }} raioRef={r} w={caixa.w} h={caixa.h} />
    </View>
  );
}

// Overlay editável em PERSPECTIVA: a imagem real do alvo é deformada (warp Skia)
// p/ caber num quadrilátero de 4 cantos. 1 dedo move tudo; 2 dedos (pinça) escalam
// e giram; cada alça de canto ajusta a perspectiva. Os cantos PODEM sair da foto
// (parte do alvo fora do enquadramento). `cantos` = frações [TL,TR,BR,BL].
// `caixa` = tamanho da FOTO (px); `offset` = posição da foto dentro do palco (px),
// que é maior que a foto p/ dar margem. `onChange(cantos)`.
const LIM = 1.8; // o quanto os cantos podem extrapolar a foto (fração)

export function OverlayMolde({
  imagem,
  cantos,
  caixa,
  offset,
  onChange,
}: {
  imagem?: number | string; // asset (built-in) ou URI (capa do modelo salvo)
  cantos: Ponto[];
  caixa: { w: number; h: number };
  offset: { x: number; y: number };
  onChange: (cantos: Ponto[]) => void;
}) {
  const img = useImage(imagem ?? null);

  const est = useRef({ cantos, caixa, offset, onChange });
  est.current = { cantos, caixa, offset, onChange };

  // fração <-> px (px relativo ao palco; foto começa em `offset`).
  const aPx = (c: Ponto) => ({ x: est.current.offset.x + c.x * est.current.caixa.w, y: est.current.offset.y + c.y * est.current.caixa.h });
  const aFrac = (p: { x: number; y: number }) => ({
    x: clamp((p.x - est.current.offset.x) / est.current.caixa.w, -LIM, LIM),
    y: clamp((p.y - est.current.offset.y) / est.current.caixa.h, -LIM, LIM),
  });

  // Gesto do corpo: 1 dedo move; 2 dedos escalam+giram (tudo em px, em torno do centro).
  const g = useRef({ dedos: 0, cantosPx: [] as { x: number; y: number }[], cen: { x: 0, y: 0 }, dist: 1, ang: 0, mid: { x: 0, y: 0 }, pt: { x: 0, y: 0 } });
  const baseline = (toques: readonly { pageX: number; pageY: number }[]) => {
    const pxs = est.current.cantos.map(aPx);
    g.current.dedos = toques.length;
    g.current.cantosPx = pxs;
    g.current.cen = { x: (pxs[0].x + pxs[1].x + pxs[2].x + pxs[3].x) / 4, y: (pxs[0].y + pxs[1].y + pxs[2].y + pxs[3].y) / 4 };
    if (toques.length >= 2) {
      const [a, b] = toques;
      g.current.dist = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
      g.current.ang = Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX);
      g.current.mid = { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
    } else if (toques.length === 1) {
      g.current.pt = { x: toques[0].pageX, y: toques[0].pageY };
    }
  };

  const panCorpo = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => baseline(e.nativeEvent.touches),
      onPanResponderMove: (e) => {
        const toques = e.nativeEvent.touches;
        const b = g.current;
        if (toques.length !== b.dedos) {
          baseline(toques);
          return;
        }
        if (toques.length >= 2) {
          const [t0, t1] = toques;
          const dist = Math.hypot(t0.pageX - t1.pageX, t0.pageY - t1.pageY) || 1;
          const ang = Math.atan2(t1.pageY - t0.pageY, t1.pageX - t0.pageX);
          const mid = { x: (t0.pageX + t1.pageX) / 2, y: (t0.pageY + t1.pageY) / 2 };
          const s = dist / b.dist;
          const da = ang - b.ang;
          const co = Math.cos(da), si = Math.sin(da);
          const dmx = mid.x - b.mid.x, dmy = mid.y - b.mid.y;
          est.current.onChange(b.cantosPx.map((p) => {
            const vx = p.x - b.cen.x, vy = p.y - b.cen.y;
            return aFrac({ x: b.cen.x + dmx + (vx * co - vy * si) * s, y: b.cen.y + dmy + (vx * si + vy * co) * s });
          }));
        } else if (toques.length === 1) {
          const t = toques[0];
          const dx = t.pageX - b.pt.x, dy = t.pageY - b.pt.y;
          est.current.onChange(b.cantosPx.map((p) => aFrac({ x: p.x + dx, y: p.y + dy })));
        }
      },
    })
  ).current;

  // Uma alça por canto (4) — ajuste fino da perspectiva.
  const iniCanto = useRef<Ponto>({ x: 0, y: 0 });
  const panCantos = useRef(
    [0, 1, 2, 3].map((i) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          iniCanto.current = { ...est.current.cantos[i] };
        },
        onPanResponderMove: (_e, gs) => {
          const st = est.current;
          const nx = clamp(iniCanto.current.x + gs.dx / st.caixa.w, -LIM, LIM);
          const ny = clamp(iniCanto.current.y + gs.dy / st.caixa.h, -LIM, LIM);
          st.onChange(st.cantos.map((c, j) => (j === i ? { x: nx, y: ny } : c)));
        },
      })
    )
  ).current;

  const px = cantos.map(aPx);
  const cen = { x: (px[0].x + px[1].x + px[2].x + px[3].x) / 4, y: (px[0].y + px[1].y + px[2].y + px[3].y) / 4 };
  const matriz = img ? Skia.Matrix(homografia([{ x: 0, y: 0 }, { x: img.width(), y: 0 }, { x: img.width(), y: img.height() }, { x: 0, y: img.height() }], px)) : null;

  const ALCA = 32;
  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Warp da imagem em perspectiva (pode extravasar a foto). Não interativo. */}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        {img && matriz && (
          <Group matrix={matriz}>
            <SkiaImage image={img} x={0} y={0} width={img.width()} height={img.height()} opacity={0.6} />
          </Group>
        )}
      </Canvas>

      {/* Contorno do quadrilátero + cruz de centro (não interativo). */}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Polygon points={px.map((p) => `${p.x},${p.y}`).join(' ')} stroke={AMBAR} strokeWidth={2} fill="none" />
        <Line x1={cen.x - 10} y1={cen.y} x2={cen.x + 10} y2={cen.y} stroke={AMBAR} strokeWidth={2} />
        <Line x1={cen.x} y1={cen.y - 10} x2={cen.x} y2={cen.y + 10} stroke={AMBAR} strokeWidth={2} />
      </Svg>

      {/* Corpo: move/pinça (fica atrás das alças). */}
      <View style={StyleSheet.absoluteFill} {...panCorpo.panHandlers} />

      {/* Alças de canto. */}
      {px.map((p, i) => (
        <View key={i} {...panCantos[i].panHandlers} style={[estilos.alcaCanto, { left: p.x - ALCA / 2, top: p.y - ALCA / 2, width: ALCA, height: ALCA }]} />
      ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  alcaCanto: { position: 'absolute', borderRadius: 999, borderWidth: 3, borderColor: AMBAR, backgroundColor: 'rgba(245,166,35,0.25)' },
});
