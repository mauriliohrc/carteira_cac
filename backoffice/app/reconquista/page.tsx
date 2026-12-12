'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Protegido } from '../componentes/Protegido';

interface Gatilho {
  tipo: string;
  rotulo: string;
  acaoRotulo: string;
  temAcao: boolean;
  enviados: number;
  voltaram: number;
  converteram: number;
  janela24: number;
  janela72: number;
  janela7d: number;
  comLogAcesso: number;
}

interface Conversao {
  dias: number;
  gatilhos: Gatilho[];
}

const PERIODOS = [
  { dias: 7, rotulo: '7 dias' },
  { dias: 14, rotulo: '14 dias' },
  { dias: 30, rotulo: '30 dias' },
  { dias: 90, rotulo: '90 dias' },
  { dias: 180, rotulo: '180 dias' },
];

function pct(parte: number, base: number): number {
  if (!base) return 0;
  return Math.round((parte / base) * 100);
}

function Barra({ parte, base, cor }: { parte: number; base: number; cor: string }) {
  const p = pct(parte, base);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div
        style={{
          flex: 1,
          height: 10,
          borderRadius: 999,
          background: 'var(--superficie-2)',
          overflow: 'hidden',
        }}
      >
        <div style={{ width: `${p}%`, height: '100%', background: cor, borderRadius: 999 }} />
      </div>
      <div style={{ minWidth: 118, textAlign: 'right', fontSize: 13, color: 'var(--texto-suave)' }}>
        <strong style={{ color: 'var(--texto)' }}>{parte}</strong> / {base} · {p}%
      </div>
    </div>
  );
}

function CartaoGatilho({ g }: { g: Gatilho }) {
  return (
    <div className="cartao" style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
        <h3 style={{ margin: 0 }}>{g.rotulo}</h3>
        <span style={{ fontSize: 13, color: 'var(--texto-suave)' }}>
          <strong style={{ color: 'var(--texto)', fontSize: 18 }}>{g.enviados}</strong> receberam
        </span>
      </div>

      {g.enviados === 0 ? (
        <p className="subtitulo" style={{ marginTop: 10, marginBottom: 0 }}>
          Nenhum push deste tipo no período (automação pode estar desligada).
        </p>
      ) : (
        <div style={{ marginTop: 14, display: 'grid', gap: 14 }}>
          <div>
            <div style={{ fontSize: 13, color: 'var(--texto-suave)', marginBottom: 6 }}>
              Voltaram a acessar <span style={{ color: 'var(--texto-fraco)' }}>(aproximado)</span>
            </div>
            <Barra parte={g.voltaram} base={g.enviados} cor="var(--acento)" />
          </div>

          {g.temAcao && (
            <div>
              <div style={{ fontSize: 13, color: 'var(--texto-suave)', marginBottom: 6 }}>
                Converteram — {g.acaoRotulo}
              </div>
              <Barra parte={g.converteram} base={g.enviados} cor="var(--latao)" />
            </div>
          )}

          <div
            style={{
              borderTop: '1px solid var(--borda)',
              paddingTop: 12,
              fontSize: 12,
              color: 'var(--texto-suave)',
            }}
          >
            Voltas por janela de tempo (precisas, só a partir do início do registro de acesso):{' '}
            <strong style={{ color: 'var(--texto)' }}>24h {g.janela24}</strong> ·{' '}
            <strong style={{ color: 'var(--texto)' }}>72h {g.janela72}</strong> ·{' '}
            <strong style={{ color: 'var(--texto)' }}>7d {g.janela7d}</strong>
            {g.comLogAcesso === 0 ? (
              <span style={{ color: 'var(--texto-fraco)' }}> — ainda sem dados de acesso recentes</span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function Reconquista() {
  const [dias, setDias] = useState(30);
  const [d, setD] = useState<Conversao | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setD(await api<Conversao>(`/api/admin/metricas/push-conversao?dias=${dias}`));
    } finally {
      setCarregando(false);
    }
  }, [dias]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <>
      <div className="cabeca-secao" style={{ marginTop: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>Reconquista</h2>
          <p className="subtitulo" style={{ margin: 0 }}>
            Conversão das automações de reengajamento (push enviado pelo servidor). Quantos usuários
            ausentes voltaram a acessar e completaram a ação depois de receber o push.
          </p>
        </div>
        <div className="linha-acoes" style={{ flexWrap: 'wrap' }}>
          {PERIODOS.map((pr) => (
            <button
              key={pr.dias}
              className={dias === pr.dias ? '' : 'secundario'}
              onClick={() => setDias(pr.dias)}
            >
              {pr.rotulo}
            </button>
          ))}
        </div>
      </div>

      {carregando && !d ? (
        <div className="vazio">Carregando…</div>
      ) : (
        <>
          {d?.gatilhos.map((g) => (
            <CartaoGatilho key={g.tipo} g={g} />
          ))}
          <p className="subtitulo" style={{ marginTop: 6, fontSize: 12 }}>
            <strong>Aproximado:</strong> &quot;voltaram&quot; usa o último acesso de cada usuário
            (um único carimbo) — indica que voltou em algum momento após o push, sem janela exata e
            podendo ser subestimado se o usuário recebeu outro push depois. As janelas 24h/72h/7d são
            precisas, mas só contam a partir de agora (quando passamos a registrar cada acesso).
          </p>
        </>
      )}
    </>
  );
}

export default function PaginaReconquista() {
  return (
    <Protegido>
      <Reconquista />
    </Protegido>
  );
}
