'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { ModeloAlvo } from '@/lib/tipos';
import {
  aplicarH,
  homografiaQuad,
  pontuarPonto,
  zonasEmPoligonos,
  type Pt,
} from '@/lib/geometriaAlvo';

export interface MarcacaoAlvo {
  /** 4 cantos do modelo sobre a foto, normalizados 0..1 (p0..p3 = TL,TR,BR,BL). */
  cantos: Pt[];
  /** Disparos marcados (normalizados 0..1 na foto) + pontuação de cada. */
  disparos: { x: number; y: number; valor: number; regiao: string }[];
  total: number;
}

const CANTOS_PADRAO: Pt[] = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

export function MarcadorAlvo({
  execId,
  alvoUrl,
  modelo,
  inicial,
  onChange,
}: {
  execId: string;
  alvoUrl: string;
  modelo: ModeloAlvo;
  inicial?: MarcacaoAlvo | null;
  onChange: (m: MarcacaoAlvo) => void;
}) {
  const [cantos, setCantos] = useState<Pt[]>(inicial?.cantos ?? CANTOS_PADRAO);
  const [disparos, setDisparos] = useState<Pt[]>(inicial?.disparos ?? []);
  const [modo, setModo] = useState<'posicionar' | 'marcar'>(inicial?.cantos ? 'marcar' : 'posicionar');
  const [aspecto, setAspecto] = useState(1);
  const [alinhando, setAlinhando] = useState(false);
  const [avisoAlinhar, setAvisoAlinhar] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const arrastando = useRef<number | null>(null);

  const autoAlinhar = useCallback(async () => {
    setAlinhando(true);
    setAvisoAlinhar('');
    try {
      const r = await api<{ ok: boolean; cantos?: [number, number][]; erro?: string }>(
        `/api/admin/execucoes/${execId}/alinhar`,
        { metodo: 'POST' }
      );
      if (r.ok && r.cantos && r.cantos.length === 4) {
        setCantos(r.cantos.map(([x, y]) => ({ x, y })));
        setModo('marcar');
      } else {
        setAvisoAlinhar('Não consegui alinhar sozinho — posicione os 4 cantos na mão.');
        setModo('posicionar');
      }
    } catch {
      setAvisoAlinhar('Falha no alinhamento automático — posicione na mão.');
      setModo('posicionar');
    } finally {
      setAlinhando(false);
    }
  }, [execId]);

  // Alinha automaticamente ao abrir (se ainda não há marcação salva).
  useEffect(() => {
    if (!inicial?.cantos) void autoAlinhar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const medir = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [alvoUrl]);

  // Aspecto da referência (p/ zonas circulares ficarem redondas).
  useEffect(() => {
    if (!modelo.referenciaUrl) return;
    const img = new Image();
    img.onload = () => img.naturalHeight && setAspecto(img.naturalWidth / img.naturalHeight);
    img.src = modelo.referenciaUrl;
  }, [modelo.referenciaUrl]);

  const H = useMemo(() => homografiaQuad(cantos), [cantos]);
  const polis = useMemo(
    () => zonasEmPoligonos(modelo.zonas, H, aspecto),
    [modelo.zonas, H, aspecto]
  );

  const disparosPontuados = useMemo(
    () => disparos.map((d) => ({ ...d, ...pontuarPonto(polis, d) })),
    [disparos, polis]
  );
  const total = useMemo(
    () => disparosPontuados.reduce((s, d) => s + d.valor, 0),
    [disparosPontuados]
  );

  // Emite a marcação pro pai sempre que muda.
  useEffect(() => {
    onChange({
      cantos,
      disparos: disparosPontuados.map((d) => ({ x: d.x, y: d.y, valor: d.valor, regiao: d.regiao })),
      total,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cantos, disparosPontuados, total]);

  const ponto = useCallback((e: React.PointerEvent): Pt => {
    const r = boxRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  }, []);

  function aoClicarArea(e: React.PointerEvent) {
    if (modo !== 'marcar') return;
    setDisparos((d) => [...d, ponto(e)]);
  }

  const borda = modelo.bordaPontos;
  const px = (p: Pt) => ({ x: p.x * box.w, y: p.y * box.h });

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="linha-acoes" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          className={modo === 'posicionar' ? '' : 'secundario'}
          onClick={() => setModo('posicionar')}
          style={{ fontSize: 13 }}
        >
          1 · Posicionar modelo
        </button>
        <button
          type="button"
          className={modo === 'marcar' ? '' : 'secundario'}
          onClick={() => setModo('marcar')}
          style={{ fontSize: 13 }}
        >
          2 · Marcar disparos ({disparos.length})
        </button>
        <button
          type="button"
          className="secundario pequeno"
          onClick={() => void autoAlinhar()}
          disabled={alinhando}
          title="Reposiciona o modelo automaticamente"
        >
          {alinhando ? 'Alinhando…' : '↻ Realinhar'}
        </button>
        {disparos.length > 0 && (
          <button type="button" className="secundario pequeno" onClick={() => setDisparos([])}>
            Limpar disparos
          </button>
        )}
        <span style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 15 }}>
          Total: <span style={{ color: 'var(--acento-forte)' }}>{total}</span>
        </span>
      </div>
      <p className="ajuda-previa" style={{ margin: 0 }}>
        {alinhando
          ? 'Alinhando o modelo à foto…'
          : modo === 'posicionar'
          ? 'Arraste os 4 cantos até as linhas do modelo encaixarem no alvo da foto.'
          : 'Clique em cima de cada disparo (um ponto por furo; sobrepostos = vários pontos). Clique num ponto para removê-lo.'}
      </p>
      {avisoAlinhar && <p className="erro" style={{ margin: 0 }}>{avisoAlinhar}</p>}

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
          cursor: modo === 'marcar' ? 'crosshair' : 'default',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={alvoUrl} alt="Foto do alvo" style={{ width: '100%', display: 'block' }} draggable={false} />
        <svg
          width={box.w}
          height={box.h}
          style={{ position: 'absolute', inset: 0 }}
          onPointerDown={aoClicarArea}
          onPointerMove={(e) => {
            if (arrastando.current === null) return;
            const p = ponto(e);
            setCantos((cs) => cs.map((c, i) => (i === arrastando.current ? p : c)));
          }}
          onPointerUp={() => (arrastando.current = null)}
        >
          {/* Zonas do modelo deformadas pela homografia */}
          {polis.map(({ zona, poly }) => (
            <polygon
              key={zona.id}
              points={poly.map((p) => `${p.x * box.w},${p.y * box.h}`).join(' ')}
              fill="none"
              stroke={zona.tipo === 'PUNICAO' ? '#ef4444' : '#22c55e'}
              strokeWidth={1.5}
              opacity={0.85}
            />
          ))}
          {/* Borda do modelo */}
          {borda && borda.length >= 2 && (
            <polygon
              points={borda.map((p) => { const q = aplicarH(H, p.x, p.y); return `${q.x * box.w},${q.y * box.h}`; }).join(' ')}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              opacity={0.8}
            />
          )}

          {/* Disparos marcados */}
          {disparosPontuados.map((d, i) => {
            const q = px(d);
            return (
              <g key={i}>
                <circle
                  cx={q.x}
                  cy={q.y}
                  r={5}
                  fill="#ef4444"
                  stroke="#fff"
                  strokeWidth={1.5}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDisparos((ds) => ds.filter((_, j) => j !== i));
                  }}
                />
                <text x={q.x + 7} y={q.y - 7} fontSize={13} fontWeight={700} fill="#ef4444" stroke="#fff" strokeWidth={0.5}>
                  {d.valor}
                </text>
              </g>
            );
          })}

          {/* Handles dos 4 cantos (só no modo posicionar) */}
          {modo === 'posicionar' &&
            cantos.map((c, i) => {
              const q = px(c);
              return (
                <circle
                  key={i}
                  cx={q.x}
                  cy={q.y}
                  r={10}
                  fill="rgba(56,189,248,0.5)"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  style={{ cursor: 'grab' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.target as Element).setPointerCapture?.(e.pointerId);
                    arrastando.current = i;
                  }}
                />
              );
            })}
        </svg>
      </div>

      {disparosPontuados.length > 0 && (
        <p className="ajuda-previa" style={{ margin: 0 }}>
          {disparosPontuados.map((d, i) => `#${i + 1} ${d.regiao} (${d.valor})`).join(' · ')}
        </p>
      )}
    </div>
  );
}
