'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { tempoRelativo } from '@/lib/formato';
import { Protegido } from '../componentes/Protegido';
import { formatarCelular } from '../componentes/ColunasUsuario';

// ---------------------------------------------------------------- tipos
type Origem = 'PROCESSO' | 'LIGA' | 'PREMIUM';

interface Coluna {
  id: string;
  titulo: string;
  tipo: 'ENTRADA' | 'NORMAL' | 'SUCESSO' | 'PERDIDO';
  cor: string;
  ordem: number;
}

interface LeadUsuario {
  id: string;
  nome: string;
  email: string;
  cpf: string;
  celular: string | null;
  premium: boolean;
  premiumTipo: string | null;
  entidades: { id: string; nome: string }[];
  plataformas: string[];
  ultimoAcessoEm: string | null;
  online: boolean;
  criadoEm: string;
}

interface Lead {
  id: string;
  origem: Origem;
  referenciaId: string;
  colunaId: string;
  titulo: string;
  valorCentavos: number | null;
  observacao: string | null;
  ordem: number;
  sinalEm: string;
  movidoEm: string | null;
  criadoEm: string;
  usuario: LeadUsuario;
}

interface Quadro {
  colunas: Coluna[];
  leads: Lead[];
  resumo: Record<Origem, number>;
  total: number;
}

// ---------------------------------------------------------------- meta
const ORIGEM_META: Record<Origem, { rotulo: string; cor: string; dica: string }> = {
  PROCESSO: { rotulo: 'Processo', cor: '#5b8def', dica: 'Abriu um processo e não pagou' },
  LIGA: { rotulo: 'Liga', cor: '#c99a2e', dica: 'Pediu a filiação e não concluiu' },
  PREMIUM: { rotulo: 'Premium', cor: '#8b5cf6', dica: 'Tentou assinar e não concluiu' },
};

const PERIODOS = [
  { id: '7', rotulo: 'Semana' },
  { id: '15', rotulo: '15 dias' },
  { id: '30', rotulo: '1 mês' },
  { id: '60', rotulo: '2 meses' },
  { id: 'all', rotulo: 'Tudo' },
];

function moeda(centavos: number | null): string | null {
  if (centavos == null) return null;
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ---------------------------------------------------------------- página
export default function PaginaLeads() {
  return (
    <Protegido>
      <Conteudo />
    </Protegido>
  );
}

function Conteudo() {
  const [periodo, setPeriodo] = useState('60');
  const [origem, setOrigem] = useState<Origem | null>(null);
  const [quadro, setQuadro] = useState<Quadro | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvoColuna, setAlvoColuna] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const params = new URLSearchParams();
    if (periodo !== 'all') params.set('periodo', periodo);
    if (origem) params.set('origem', origem);
    try {
      const r = await api<Quadro>(`/api/admin/leads?${params}`);
      setQuadro(r);
    } finally {
      setCarregando(false);
    }
  }, [periodo, origem]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const porColuna = useMemo(() => {
    const mapa = new Map<string, Lead[]>();
    if (quadro) {
      for (const c of quadro.colunas) mapa.set(c.id, []);
      for (const l of quadro.leads) {
        if (!mapa.has(l.colunaId)) mapa.set(l.colunaId, []);
        mapa.get(l.colunaId)!.push(l);
      }
    }
    return mapa;
  }, [quadro]);

  // ---- mover lead (otimista) ----
  async function moverLead(leadId: string, colunaId: string) {
    if (!quadro) return;
    const atual = quadro.leads.find((l) => l.id === leadId);
    if (!atual || atual.colunaId === colunaId) return;
    setQuadro({ ...quadro, leads: quadro.leads.map((l) => (l.id === leadId ? { ...l, colunaId } : l)) });
    try {
      await api(`/api/admin/leads/${leadId}`, { metodo: 'PATCH', corpo: { colunaId } });
    } catch (e) {
      alert((e as Error).message || 'Falha ao mover o lead.');
      carregar();
    }
  }

  async function removerLead(lead: Lead) {
    if (!confirm(`Remover o lead de ${lead.usuario.nome}? Ele pode reaparecer se o sinal ainda estiver no período.`))
      return;
    setOcupado(lead.id);
    try {
      await api(`/api/admin/leads/${lead.id}`, { metodo: 'DELETE' });
      setQuadro((q) => (q ? { ...q, leads: q.leads.filter((l) => l.id !== lead.id) } : q));
    } catch (e) {
      alert((e as Error).message || 'Falha ao remover.');
    } finally {
      setOcupado(null);
    }
  }

  async function editarNota(lead: Lead) {
    const nota = prompt('Anotação do lead:', lead.observacao ?? '');
    if (nota === null) return;
    try {
      await api(`/api/admin/leads/${lead.id}`, { metodo: 'PATCH', corpo: { observacao: nota } });
      setQuadro((q) =>
        q ? { ...q, leads: q.leads.map((l) => (l.id === lead.id ? { ...l, observacao: nota } : l)) } : q
      );
    } catch (e) {
      alert((e as Error).message || 'Falha ao salvar a nota.');
    }
  }

  // ---- colunas ----
  async function novaColuna() {
    const titulo = prompt('Nome da nova coluna:');
    if (!titulo?.trim()) return;
    try {
      await api('/api/admin/leads/colunas', { metodo: 'POST', corpo: { titulo: titulo.trim() } });
      carregar();
    } catch (e) {
      alert((e as Error).message || 'Falha ao criar a coluna.');
    }
  }

  async function renomearColuna(c: Coluna) {
    const titulo = prompt('Renomear coluna:', c.titulo);
    if (!titulo?.trim() || titulo.trim() === c.titulo) return;
    try {
      await api(`/api/admin/leads/colunas/${c.id}`, { metodo: 'PATCH', corpo: { titulo: titulo.trim() } });
      carregar();
    } catch (e) {
      alert((e as Error).message || 'Falha ao renomear.');
    }
  }

  async function excluirColuna(c: Coluna) {
    if (!confirm(`Excluir a coluna "${c.titulo}"? Os leads nela voltam para a coluna de entrada.`)) return;
    try {
      await api(`/api/admin/leads/colunas/${c.id}`, { metodo: 'DELETE' });
      carregar();
    } catch (e) {
      alert((e as Error).message || 'Falha ao excluir.');
    }
  }

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Leads</h1>
          <p className="subtitulo">
            Quem demonstrou interesse e não concluiu — processos parados no pagamento, filiações pendentes e
            tentativas de assinatura. Arraste cada card pelas colunas até <strong>Sucesso</strong> ou{' '}
            <strong>Perdido</strong>.
          </p>
        </div>
        <button className="secundario" onClick={novaColuna}>
          + Nova coluna
        </button>
      </div>

      {/* Resumo por origem (detectados no período) */}
      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginBottom: 16 }}
      >
        {(Object.keys(ORIGEM_META) as Origem[]).map((o) => {
          const m = ORIGEM_META[o];
          const ativo = origem === o;
          return (
            <button
              key={o}
              onClick={() => setOrigem((v) => (v === o ? null : o))}
              className="cartao"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                borderColor: ativo ? m.cor : undefined,
                boxShadow: ativo ? `inset 0 0 0 1px ${m.cor}` : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 10, height: 10, borderRadius: 999, background: m.cor, display: 'inline-block' }} />
                <span style={{ fontWeight: 600 }}>{m.rotulo}</span>
              </div>
              <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1, marginTop: 6 }}>
                {quadro?.resumo?.[o] ?? '—'}
              </div>
              <div style={{ color: 'var(--texto-suave)', fontSize: 12.5, marginTop: 2 }}>{m.dica}</div>
            </button>
          );
        })}
      </div>

      {/* Filtros */}
      <div className="filtros">
        <div className="filtro-grupo">
          <span className="rotulo">Período</span>
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              className={`filtro-chip ${periodo === p.id ? 'ativo' : ''}`}
              onClick={() => setPeriodo(p.id)}
            >
              {p.rotulo}
            </button>
          ))}
        </div>
        {origem && (
          <div className="filtro-grupo">
            <span className="rotulo">Origem</span>
            <button className="filtro-chip ativo" onClick={() => setOrigem(null)}>
              {ORIGEM_META[origem].rotulo} ✕
            </button>
          </div>
        )}
      </div>

      {carregando && !quadro ? (
        <div className="vazio">Carregando…</div>
      ) : !quadro || quadro.colunas.length === 0 ? (
        <div className="vazio">Nenhuma coluna no quadro.</div>
      ) : (
        <div style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 12, alignItems: 'flex-start' }}>
          {quadro.colunas.map((c) => {
            const cards = porColuna.get(c.id) ?? [];
            const alvo = alvoColuna === c.id;
            return (
              <div
                key={c.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (alvoColuna !== c.id) setAlvoColuna(c.id);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget === e.target) setAlvoColuna((v) => (v === c.id ? null : v));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setAlvoColuna(null);
                  if (arrastando) moverLead(arrastando, c.id);
                  setArrastando(null);
                }}
                style={{
                  flex: '0 0 300px',
                  width: 300,
                  background: 'var(--superficie-2)',
                  border: `1px solid ${alvo ? c.cor : 'var(--borda)'}`,
                  borderRadius: 12,
                  padding: 10,
                  minHeight: 120,
                  boxShadow: alvo ? `inset 0 0 0 1px ${c.cor}` : undefined,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, padding: '2px 4px' }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: c.cor, display: 'inline-block' }} />
                  <strong style={{ flex: 1, minWidth: 0 }}>{c.titulo}</strong>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--texto-suave)',
                      background: 'var(--superficie)',
                      borderRadius: 999,
                      padding: '1px 8px',
                    }}
                  >
                    {cards.length}
                  </span>
                  {c.tipo === 'NORMAL' && (
                    <span style={{ display: 'flex', gap: 2 }}>
                      <button
                        className="secundario pequeno"
                        title="Renomear"
                        onClick={() => renomearColuna(c)}
                        style={{ padding: '2px 6px' }}
                      >
                        ✎
                      </button>
                      <button
                        className="secundario pequeno"
                        title="Excluir coluna"
                        onClick={() => excluirColuna(c)}
                        style={{ padding: '2px 6px' }}
                      >
                        🗑
                      </button>
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {cards.length === 0 ? (
                    <div style={{ color: 'var(--texto-suave)', fontSize: 12.5, padding: '12px 4px', textAlign: 'center' }}>
                      {c.tipo === 'ENTRADA' ? 'Sem leads novos no período.' : 'Arraste leads para cá.'}
                    </div>
                  ) : (
                    cards.map((l) => (
                      <CardLead
                        key={l.id}
                        lead={l}
                        ocupado={ocupado === l.id}
                        aoArrastar={() => setArrastando(l.id)}
                        aoFim={() => {
                          setArrastando(null);
                          setAlvoColuna(null);
                        }}
                        aoRemover={() => removerLead(l)}
                        aoNota={() => editarNota(l)}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- card
function CardLead({
  lead,
  ocupado,
  aoArrastar,
  aoFim,
  aoRemover,
  aoNota,
}: {
  lead: Lead;
  ocupado: boolean;
  aoArrastar: () => void;
  aoFim: () => void;
  aoRemover: () => void;
  aoNota: () => void;
}) {
  const m = ORIGEM_META[lead.origem];
  const valor = moeda(lead.valorCentavos);
  const u = lead.usuario;
  return (
    <div
      draggable
      onDragStart={aoArrastar}
      onDragEnd={aoFim}
      style={{
        background: 'var(--superficie)',
        border: '1px solid var(--borda)',
        borderLeft: `3px solid ${m.cor}`,
        borderRadius: 10,
        padding: 10,
        cursor: 'grab',
        opacity: ocupado ? 0.5 : 1,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
        <span className="etiqueta" style={{ borderColor: m.cor, color: m.cor, fontSize: 11 }}>
          {m.rotulo}
        </span>
        {valor && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--texto)' }}>{valor}</span>}
        <span style={{ flex: 1 }} />
        <button
          className="secundario pequeno"
          title="Anotação"
          onClick={aoNota}
          style={{ padding: '1px 6px', lineHeight: 1 }}
        >
          📝
        </button>
        <button
          className="secundario pequeno"
          title="Remover lead"
          onClick={aoRemover}
          style={{ padding: '1px 6px', lineHeight: 1 }}
        >
          ✕
        </button>
      </div>

      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{lead.titulo}</div>

      <Link href={`/usuarios/${u.id}`} style={{ fontSize: 13, fontWeight: 600 }}>
        {u.nome}
      </Link>
      <div style={{ color: 'var(--texto-suave)', fontSize: 11.5 }}>{u.email}</div>
      {u.celular && (
        <div style={{ color: 'var(--texto-suave)', fontSize: 11.5 }}>{formatarCelular(u.celular)}</div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          marginTop: 6,
          fontSize: 11,
          color: 'var(--texto-suave)',
        }}
      >
        <span className={`ponto ${u.online ? 'online' : 'offline'}`} />
        <span>{u.online ? 'online' : tempoRelativo(u.ultimoAcessoEm)}</span>
        <span>·</span>
        <span title={new Date(lead.sinalEm).toLocaleString('pt-BR')}>{tempoRelativo(lead.sinalEm)}</span>
      </div>

      {lead.observacao && (
        <div
          style={{
            marginTop: 6,
            fontSize: 12,
            color: 'var(--texto)',
            background: 'var(--superficie-2)',
            borderRadius: 6,
            padding: '5px 7px',
            whiteSpace: 'pre-wrap',
          }}
        >
          {lead.observacao}
        </div>
      )}
    </div>
  );
}
