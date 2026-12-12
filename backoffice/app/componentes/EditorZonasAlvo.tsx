'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormaZonaAlvo, GeomZona, PontoNorm, ZonaAlvo } from '@/lib/tipos';

/**
 * Editor visual das ZONAS de um modelo de alvo. SVG sobreposto à foto de
 * referência: o usuário desenha a BORDA (gabarito de alinhamento) e as ZONAS
 * (círculo/elipse/retângulo/polígono), define valor e tipo de cada uma e a ordem
 * (zona de cima vence quando sobrepõe). Coords sempre normalizadas 0..1 — o raio
 * do círculo é normalizado pela LARGURA (mantém-se circular ao preservar aspecto).
 */
type Ferramenta = 'SELECIONAR' | 'BORDA' | FormaZonaAlvo;

const FERRAMENTAS: { id: Ferramenta; rotulo: string; dica: string }[] = [
  { id: 'SELECIONAR', rotulo: 'Selecionar', dica: 'Clique numa zona para editar; arraste para mover.' },
  { id: 'BORDA', rotulo: 'Borda do alvo', dica: 'Clique nos cantos do alvo; conclua para fechar o contorno.' },
  { id: 'CIRCULO', rotulo: 'Círculo', dica: 'Pressione no centro e arraste até a borda do anel.' },
  { id: 'ELIPSE', rotulo: 'Elipse', dica: 'Arraste para desenhar a caixa da elipse.' },
  { id: 'RETANGULO', rotulo: 'Retângulo', dica: 'Arraste para desenhar o retângulo.' },
  { id: 'POLIGONO', rotulo: 'Polígono', dica: 'Clique nos vértices; conclua para fechar.' },
];

let seq = 0;
function novoId(): string {
  seq += 1;
  return `z${Date.now().toString(36)}${seq}`;
}

function corZona(z: ZonaAlvo, selecionada: boolean): string {
  if (z.tipo === 'PUNICAO') return selecionada ? '#f87171' : '#ef4444';
  return selecionada ? '#34d399' : '#10b981';
}

/** Caminho SVG de um polígono FECHADO com cantos arredondados (raio r em px).
 *  r=0 → cantos retos. O raio é limitado a metade da menor aresta de cada canto. */
function caminhoArredondado(pts: [number, number][], r: number): string {
  const n = pts.length;
  if (n < 3) return '';
  if (r <= 0) return `M${pts.map((p) => `${p[0]},${p[1]}`).join(' L')} Z`;
  const d: string[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const v1 = [p0[0] - p1[0], p0[1] - p1[1]];
    const v2 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l1 = Math.hypot(v1[0], v1[1]) || 1;
    const l2 = Math.hypot(v2[0], v2[1]) || 1;
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const a = [p1[0] + (v1[0] / l1) * rr, p1[1] + (v1[1] / l1) * rr];
    const b = [p1[0] + (v2[0] / l2) * rr, p1[1] + (v2[1] / l2) * rr];
    d.push(`${i === 0 ? 'M' : 'L'}${a[0]},${a[1]} Q${p1[0]},${p1[1]} ${b[0]},${b[1]}`);
  }
  d.push('Z');
  return d.join(' ');
}

/** Raio de canto (normalizado pela largura) de uma zona retângulo/polígono. */
function raioDaZona(z: ZonaAlvo): number {
  const g = z.geom;
  return 'r' in g || 'rx' in g ? 0 : g.raioCanto ?? 0;
}

export function EditorZonasAlvo({
  referenciaUrl,
  zonas,
  borda,
  bordaRaio,
  onZonas,
  onBorda,
  onBordaRaio,
}: {
  referenciaUrl: string;
  zonas: ZonaAlvo[];
  borda: PontoNorm[] | null;
  bordaRaio: number;
  onZonas: (z: ZonaAlvo[]) => void;
  onBorda: (b: PontoNorm[] | null) => void;
  onBordaRaio: (r: number) => void;
}) {
  const [ferramenta, setFerramenta] = useState<Ferramenta>('SELECIONAR');
  const [selId, setSelId] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  // Desenho em andamento (shapes por arraste) e vértices de polígono/borda.
  const [arrasto, setArrasto] = useState<{ ax: number; ay: number; bx: number; by: number } | null>(null);
  const [pontos, setPontos] = useState<PontoNorm[]>([]); // polígono/borda em construção
  const mover = useRef<{ id: string; ox: number; oy: number } | null>(null);

  // Mede a área renderizada da imagem para mapear normalizado <-> px.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const medir = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [referenciaUrl]);

  const ponto = useCallback(
    (e: React.PointerEvent): PontoNorm => {
      const r = boxRef.current!.getBoundingClientRect();
      return {
        x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
        y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
      };
    },
    []
  );

  const emConstrucaoPoligono = ferramenta === 'POLIGONO' || ferramenta === 'BORDA';

  function commitZona(geom: GeomZona, forma: FormaZonaAlvo) {
    const ordem = zonas.reduce((m, z) => Math.max(m, z.ordem), 0) + 1;
    const nova: ZonaAlvo = { id: novoId(), tipo: 'PONTUACAO', valor: 0, forma, geom, ordem };
    onZonas([...zonas, nova]);
    setSelId(nova.id);
    setFerramenta('SELECIONAR');
  }

  function aoPointerDown(e: React.PointerEvent) {
    if (ferramenta === 'SELECIONAR') {
      // clique no vazio limpa seleção (shapes capturam o clique antes via stopPropagation)
      setSelId(null);
      return;
    }
    if (emConstrucaoPoligono) {
      setPontos((p) => [...p, ponto(e)]);
      return;
    }
    // formas por arraste (círculo/elipse/retângulo)
    const p = ponto(e);
    setArrasto({ ax: p.x, ay: p.y, bx: p.x, by: p.y });
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function aoPointerMove(e: React.PointerEvent) {
    if (mover.current) {
      const p = ponto(e);
      transladar(mover.current.id, p.x - mover.current.ox, p.y - mover.current.oy);
      mover.current.ox = p.x;
      mover.current.oy = p.y;
      return;
    }
    if (!arrasto) return;
    const p = ponto(e);
    setArrasto({ ...arrasto, bx: p.x, by: p.y });
  }

  function aoPointerUp() {
    if (mover.current) {
      mover.current = null;
      return;
    }
    if (!arrasto) return;
    const { ax, ay, bx, by } = arrasto;
    setArrasto(null);
    const dx = bx - ax;
    const dy = by - ay;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return; // clique sem arraste
    if (ferramenta === 'CIRCULO') {
      const r = Math.hypot(dx * box.w, dy * box.h) / (box.w || 1);
      commitZona({ cx: ax, cy: ay, r }, 'CIRCULO');
    } else if (ferramenta === 'ELIPSE') {
      commitZona({ cx: (ax + bx) / 2, cy: (ay + by) / 2, rx: Math.abs(dx) / 2, ry: Math.abs(dy) / 2 }, 'ELIPSE');
    } else if (ferramenta === 'RETANGULO') {
      commitZona({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(dx), h: Math.abs(dy) }, 'RETANGULO');
    }
  }

  function concluirPoligono() {
    if (pontos.length < 3) return;
    if (ferramenta === 'BORDA') {
      onBorda(pontos);
    } else {
      commitZona({ pontos }, 'POLIGONO');
    }
    setPontos([]);
    setFerramenta('SELECIONAR');
  }

  function transladar(id: string, ddx: number, ddy: number) {
    onZonas(
      zonas.map((z) => {
        if (z.id !== id) return z;
        const g = z.geom;
        if ('pontos' in g) return { ...z, geom: { pontos: g.pontos.map((p) => ({ x: p.x + ddx, y: p.y + ddy })) } };
        if ('r' in g) return { ...z, geom: { ...g, cx: g.cx + ddx, cy: g.cy + ddy } };
        if ('rx' in g) return { ...z, geom: { ...g, cx: g.cx + ddx, cy: g.cy + ddy } };
        return { ...z, geom: { ...g, x: g.x + ddx, y: g.y + ddy } };
      })
    );
  }

  function iniciarMover(e: React.PointerEvent, id: string) {
    if (ferramenta !== 'SELECIONAR') return;
    e.stopPropagation();
    setSelId(id);
    const p = ponto(e);
    mover.current = { id, ox: p.x, oy: p.y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  // Área da zona (px²) — usada SÓ para visibilidade: a menor renderiza por cima
  // pra não ficar escondida. A PONTUAÇÃO é por valor (maior pontuação/punição
  // vence), não por área nem ordem — ver geometria do analisador.
  function areaZona(z: ZonaAlvo): number {
    const { w, h } = box;
    const g = z.geom;
    if ('r' in g) return Math.PI * (g.r * w) ** 2;
    if ('rx' in g) return Math.PI * (g.rx * w) * (g.ry * h);
    if ('pontos' in g) {
      let a = 0;
      const p = g.pontos;
      for (let i = 0; i < p.length; i++) {
        const j = (i + 1) % p.length;
        a += p[i].x * w * (p[j].y * h) - p[j].x * w * (p[i].y * h);
      }
      return Math.abs(a) / 2;
    }
    return g.w * w * (g.h * h);
  }

  const selecionada = zonas.find((z) => z.id === selId) ?? null;
  // Maior área primeiro (desenhada embaixo); menor por cima.
  const zonasOrdenadas = [...zonas].sort((a, b) => areaZona(b) - areaZona(a));

  function atualizarZona(id: string, patch: Partial<ZonaAlvo>) {
    onZonas(zonas.map((z) => (z.id === id ? { ...z, ...patch } : z)));
  }
  function setRaioCantoZona(id: string, r: number) {
    onZonas(
      zonas.map((z) => {
        if (z.id !== id) return z;
        const g = z.geom;
        if ("x" in g) return { ...z, geom: { ...g, raioCanto: r } };
        if ("pontos" in g) return { ...z, geom: { ...g, raioCanto: r } };
        return z;
      })
    );
  }
  function removerZona(id: string) {
    onZonas(zonas.filter((z) => z.id !== id));
    if (selId === id) setSelId(null);
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* Barra de ferramentas */}
      <div className="linha-acoes" style={{ flexWrap: 'wrap', gap: 6 }}>
        {FERRAMENTAS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={ferramenta === f.id ? '' : 'secundario'}
            onClick={() => {
              setFerramenta(f.id);
              setPontos([]);
              setArrasto(null);
            }}
            style={{ fontSize: 13, padding: '6px 10px' }}
          >
            {f.rotulo}
          </button>
        ))}
        {emConstrucaoPoligono && (
          <>
            <button type="button" onClick={concluirPoligono} disabled={pontos.length < 3} style={{ fontSize: 13 }}>
              Concluir {ferramenta === 'BORDA' ? 'borda' : 'polígono'} ({pontos.length})
            </button>
            <button type="button" className="secundario" onClick={() => setPontos([])} style={{ fontSize: 13 }}>
              Limpar
            </button>
          </>
        )}
      </div>
      <p className="ajuda-previa" style={{ margin: 0 }}>
        {FERRAMENTAS.find((f) => f.id === ferramenta)?.dica}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 260px', gap: 14, alignItems: 'start' }}>
        {/* Canvas */}
        <div
          ref={boxRef}
          style={{
            position: 'relative',
            width: '100%',
            userSelect: 'none',
            touchAction: 'none',
            borderRadius: 10,
            overflow: 'hidden',
            border: '1px solid var(--borda)',
            cursor: ferramenta === 'SELECIONAR' ? 'default' : 'crosshair',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={referenciaUrl} alt="Alvo de referência" style={{ width: '100%', display: 'block' }} draggable={false} />
          <svg
            width={box.w}
            height={box.h}
            style={{ position: 'absolute', inset: 0 }}
            onPointerDown={aoPointerDown}
            onPointerMove={aoPointerMove}
            onPointerUp={aoPointerUp}
          >
            {/* Tudo em px: converte normalizado (0..1) multiplicando por box.w/box.h. */}
            {/* Borda do alvo (com cantos arredondados opcionais) */}
            {borda && borda.length >= 2 && (
              <path
                d={
                  borda.length >= 3 && bordaRaio > 0
                    ? caminhoArredondado(
                        borda.map((p) => [p.x * box.w, p.y * box.h] as [number, number]),
                        bordaRaio * box.w
                      )
                    : `M${borda.map((p) => `${p.x * box.w},${p.y * box.h}`).join(' L')} Z`
                }
                fill="rgba(56,189,248,0.10)"
                stroke="#38bdf8"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            )}
            {/* Zonas (da mais externa p/ a mais interna) */}
            {zonasOrdenadas.map((z) => (
              <ZonaSvg
                key={z.id}
                zona={z}
                box={box}
                selecionada={z.id === selId}
                aoPegar={(e) => iniciarMover(e, z.id)}
              />
            ))}
            {/* Polígono/borda em construção */}
            {emConstrucaoPoligono && pontos.length > 0 && (
              <>
                <polyline
                  points={pontos.map((p) => `${p.x * box.w},${p.y * box.h}`).join(' ')}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={2}
                />
                {pontos.map((p, i) => (
                  <circle key={i} cx={p.x * box.w} cy={p.y * box.h} r={5} fill="#fbbf24" />
                ))}
              </>
            )}
            {/* Shape por arraste (prévia) */}
            {arrasto && <PreviaArrasto ferramenta={ferramenta} a={arrasto} box={box} />}
          </svg>
        </div>

        {/* Painel lateral: propriedades + lista */}
        <div style={{ display: 'grid', gap: 12 }}>
          {selecionada ? (
            <div className="cartao" style={{ padding: 12, display: 'grid', gap: 10 }}>
              <strong style={{ fontSize: 13 }}>Zona selecionada</strong>
              <div className="campo" style={{ margin: 0 }}>
                <label style={{ fontSize: 12 }}>Tipo</label>
                <select
                  value={selecionada.tipo}
                  onChange={(e) => atualizarZona(selecionada.id, { tipo: e.target.value as ZonaAlvo['tipo'] })}
                >
                  <option value="PONTUACAO">Pontuação</option>
                  <option value="PUNICAO">Punição</option>
                </select>
              </div>
              <div className="campo" style={{ margin: 0 }}>
                <label style={{ fontSize: 12 }}>Valor (pontos)</label>
                <input
                  type="number"
                  value={selecionada.valor}
                  onChange={(e) => atualizarZona(selecionada.id, { valor: Math.round(Number(e.target.value) || 0) })}
                />
                {selecionada.tipo === 'PUNICAO' && (
                  <p className="ajuda-previa" style={{ margin: '4px 0 0' }}>Punição pode ser negativa (ex.: -5).</p>
                )}
              </div>
              {(selecionada.forma === 'RETANGULO' || selecionada.forma === 'POLIGONO') && (
                <div className="campo" style={{ margin: 0 }}>
                  <label style={{ fontSize: 12 }}>
                    Arredondar cantos · {Math.round(raioDaZona(selecionada) * 400)}%
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={0.25}
                    step={0.005}
                    value={raioDaZona(selecionada)}
                    onChange={(e) => setRaioCantoZona(selecionada.id, Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                </div>
              )}
              <button type="button" className="secundario perigo" onClick={() => removerZona(selecionada.id)} style={{ fontSize: 12 }}>
                Remover zona
              </button>
            </div>
          ) : (
            <p className="ajuda-previa" style={{ margin: 0 }}>Desenhe uma zona ou selecione uma existente para definir o valor.</p>
          )}

          <div style={{ display: 'grid', gap: 4 }}>
            <strong style={{ fontSize: 12, color: 'var(--texto-fraco)' }}>
              Zonas ({zonas.length}) — de dentro p/ fora
            </strong>
            {zonas.length > 1 && (
              <p className="ajuda-previa" style={{ margin: '0 0 2px' }}>
                Na sobreposição vence a zona de <strong>maior pontuação</strong> (ou maior punição) —
                não importa a ordem nem o tamanho.
              </p>
            )}
            {[...zonasOrdenadas].reverse().map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setSelId(z.id);
                  setFerramenta('SELECIONAR');
                }}
                className="secundario"
                style={{
                  justifyContent: 'space-between',
                  display: 'flex',
                  fontSize: 12,
                  padding: '6px 8px',
                  outline: z.id === selId ? '2px solid var(--acento)' : 'none',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: corZona(z, false) }} />
                  {z.forma.toLowerCase()}
                </span>
                <span>
                  {z.tipo === 'PUNICAO' ? 'punição ' : ''}
                  {z.valor} pts
                </span>
              </button>
            ))}
          </div>

          {borda && (
            <div style={{ display: 'grid', gap: 8 }}>
              <div className="campo" style={{ margin: 0 }}>
                <label style={{ fontSize: 12 }}>
                  Arredondar cantos da borda · {Math.round(bordaRaio * 400)}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.25}
                  step={0.005}
                  value={bordaRaio}
                  onChange={(e) => onBordaRaio(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
              <button type="button" className="secundario" onClick={() => onBorda(null)} style={{ fontSize: 12 }}>
                Remover borda do alvo
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Desenha uma zona. Usa coords 0..1 (o SVG tem viewBox 0 0 1 1, escala não-uniforme). */
function ZonaSvg({
  zona,
  box,
  selecionada,
  aoPegar,
}: {
  zona: ZonaAlvo;
  box: { w: number; h: number };
  selecionada: boolean;
  aoPegar: (e: React.PointerEvent) => void;
}) {
  const cor = corZona(zona, selecionada);
  const { w, h } = box;
  const comum = {
    fill: zona.tipo === 'PUNICAO' ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.10)',
    stroke: cor,
    strokeWidth: selecionada ? 3 : 2,
    onPointerDown: aoPegar,
    style: { cursor: 'move' as const },
  };
  const g = zona.geom;
  if ('pontos' in g) {
    const pts = g.pontos.map((p) => [p.x * w, p.y * h] as [number, number]);
    const rr = (g.raioCanto ?? 0) * w;
    if (rr > 0) return <path d={caminhoArredondado(pts, rr)} {...comum} />;
    return <polygon points={pts.map((p) => `${p[0]},${p[1]}`).join(' ')} {...comum} />;
  }
  if ('r' in g) {
    // raio normalizado pela LARGURA -> raio em px = r*w (círculo verdadeiro).
    return <circle cx={g.cx * w} cy={g.cy * h} r={g.r * w} {...comum} />;
  }
  if ('rx' in g) {
    return <ellipse cx={g.cx * w} cy={g.cy * h} rx={g.rx * w} ry={g.ry * h} {...comum} />;
  }
  const rc = Math.min((g.raioCanto ?? 0) * w, (g.w * w) / 2, (g.h * h) / 2);
  return <rect x={g.x * w} y={g.y * h} width={g.w * w} height={g.h * h} rx={rc} ry={rc} {...comum} />;
}

function PreviaArrasto({
  ferramenta,
  a,
  box,
}: {
  ferramenta: Ferramenta;
  a: { ax: number; ay: number; bx: number; by: number };
  box: { w: number; h: number };
}) {
  const comum = { fill: 'rgba(251,191,36,0.15)', stroke: '#fbbf24', strokeWidth: 2 };
  const { w, h } = box;
  const dx = a.bx - a.ax;
  const dy = a.by - a.ay;
  if (ferramenta === 'CIRCULO') {
    const rpx = Math.hypot(dx * w, dy * h);
    return <circle cx={a.ax * w} cy={a.ay * h} r={rpx} {...comum} />;
  }
  if (ferramenta === 'ELIPSE') {
    return <ellipse cx={((a.ax + a.bx) / 2) * w} cy={((a.ay + a.by) / 2) * h} rx={(Math.abs(dx) / 2) * w} ry={(Math.abs(dy) / 2) * h} {...comum} />;
  }
  if (ferramenta === 'RETANGULO') {
    return <rect x={Math.min(a.ax, a.bx) * w} y={Math.min(a.ay, a.by) * h} width={Math.abs(dx) * w} height={Math.abs(dy) * h} {...comum} />;
  }
  return null;
}
