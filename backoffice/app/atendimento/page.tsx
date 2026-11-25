'use client';
/* eslint-disable @next/next/no-img-element, jsx-a11y/media-has-caption */

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, urlApi, urlWs, lerToken, ErroApi } from '@/lib/api';
import { Protegido } from '../componentes/Protegido';

interface Conversa {
  id: string;
  jid: string;
  celular: string | null;
  nome: string | null;
  ultimaPreview: string | null;
  ultimaMensagemEm: string | null;
  naoLidas: number;
  usuarioId: string | null;
}

interface Mensagem {
  id: string;
  conversaId: string;
  direcao: 'ENTRADA' | 'SAIDA';
  tipo: 'TEXTO' | 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO' | 'STICKER' | 'OUTRO';
  texto: string | null;
  temMidia: boolean;
  midiaMime: string | null;
  midiaNome: string | null;
  status: string | null;
  remetente: string | null;
  timestamp: string;
}

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function dataLista(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return hora(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
function titulo(c: Conversa) {
  return c.nome || c.celular || c.jid.split('@')[0];
}
function midiaUrl(id: string) {
  return `${urlApi(`/api/admin/whatsapp/midia/${id}`)}?token=${encodeURIComponent(lerToken() ?? '')}`;
}

export default function PaginaAtendimento() {
  return (
    <Protegido>
      <Atendimento />
    </Protegido>
  );
}

function Atendimento() {
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [sel, setSel] = useState<Conversa | null>(null);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState('');
  const [conectado, setConectado] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [aoVivo, setAoVivo] = useState(false);

  const selRef = useRef<Conversa | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);

  const rolarFim = useCallback(() => {
    setTimeout(() => fimRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, []);

  const upsertConversa = useCallback((c: Conversa) => {
    setConversas((prev) => {
      const outras = prev.filter((x) => x.id !== c.id);
      const aberta = selRef.current?.id === c.id;
      const nova = aberta ? { ...c, naoLidas: 0 } : c;
      return [nova, ...outras].sort((a, b) =>
        (b.ultimaMensagemEm ?? '').localeCompare(a.ultimaMensagemEm ?? '')
      );
    });
  }, []);

  const adicionarMensagem = useCallback(
    (m: Mensagem) => {
      if (selRef.current && m.conversaId === selRef.current.id) {
        setMensagens((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        rolarFim();
      }
    },
    [rolarFim]
  );

  const carregarConversas = useCallback(async (b: string) => {
    const r = await api<{ conversas: Conversa[]; conectado: boolean }>(
      `/api/admin/whatsapp/conversas?busca=${encodeURIComponent(b)}`
    );
    setConversas(r.conversas);
    setConectado(r.conectado);
  }, []);

  // Carga inicial + busca (debounce).
  useEffect(() => {
    const t = setTimeout(() => carregarConversas(busca).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [busca, carregarConversas]);

  // Stream em tempo real (WebSocket) com reconexão.
  useEffect(() => {
    let ws: WebSocket | null = null;
    let fechado = false;
    let tentativa = 0;
    let timer: ReturnType<typeof setTimeout>;

    function conectar() {
      try {
        ws = new WebSocket(urlWs('/api/admin/whatsapp/stream'));
      } catch {
        return;
      }
      ws.onopen = () => {
        tentativa = 0;
        setAoVivo(true);
      };
      ws.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data as string);
          if (d.tipo === 'mensagem') adicionarMensagem(d.mensagem);
          else if (d.tipo === 'conversa') upsertConversa(d.conversa);
        } catch {
          /* ignore */
        }
      };
      ws.onclose = () => {
        setAoVivo(false);
        if (fechado) return;
        tentativa += 1;
        timer = setTimeout(conectar, Math.min(1000 * tentativa, 10000));
      };
      ws.onerror = () => ws?.close();
    }
    conectar();
    return () => {
      fechado = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [adicionarMensagem, upsertConversa]);

  const selecionar = useCallback(
    async (c: Conversa) => {
      setSel(c);
      selRef.current = c;
      setMensagens([]);
      try {
        const r = await api<{ mensagens: Mensagem[] }>(`/api/admin/whatsapp/conversas/${c.id}/mensagens`);
        setMensagens(r.mensagens);
        rolarFim();
      } catch {
        /* ignore */
      }
      if (c.naoLidas > 0) {
        api(`/api/admin/whatsapp/conversas/${c.id}/lida`, { metodo: 'POST' }).catch(() => {});
        setConversas((prev) => prev.map((x) => (x.id === c.id ? { ...x, naoLidas: 0 } : x)));
      }
    },
    [rolarFim]
  );

  async function enviar() {
    const corpo = texto.trim();
    if (!sel || !corpo || enviando) return;
    setEnviando(true);
    try {
      const r = await api<{ mensagem: Mensagem; conversa: Conversa }>(
        `/api/admin/whatsapp/conversas/${sel.id}/enviar`,
        { metodo: 'POST', corpo: { texto: corpo } }
      );
      setTexto('');
      adicionarMensagem(r.mensagem);
      upsertConversa(r.conversa);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao enviar');
    } finally {
      setEnviando(false);
    }
  }

  async function novaConversa() {
    const celular = prompt('Número com DDD (ex.: 11999998888):');
    if (!celular) return;
    const msg = prompt('Primeira mensagem:');
    if (!msg) return;
    try {
      const r = await api<{ conversa: Conversa; mensagem: Mensagem }>(
        '/api/admin/whatsapp/conversas/iniciar',
        { metodo: 'POST', corpo: { celular, texto: msg } }
      );
      upsertConversa(r.conversa);
      await selecionar(r.conversa);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao iniciar conversa');
    }
  }

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Atendimento</h1>
          <p className="subtitulo">
            WhatsApp do Carteira CAC no backoffice. Histórico guardado a partir de agora.{' '}
            <span style={{ color: aoVivo ? 'var(--ok, #16a34a)' : 'var(--texto-suave)' }}>
              {aoVivo ? '● ao vivo' : '○ reconectando…'}
            </span>
          </p>
        </div>
        <button className="secundario pequeno" onClick={novaConversa}>
          Nova conversa
        </button>
      </div>

      {!conectado && (
        <div className="cartao" style={{ marginBottom: 12, borderColor: 'var(--perigo)' }}>
          WhatsApp desconectado. Conecte em <strong>Configurações › WhatsApp</strong> para enviar/receber.
        </div>
      )}

      <div
        className="cartao"
        style={{ padding: 0, display: 'grid', gridTemplateColumns: '320px 1fr', height: 'calc(100vh - 220px)', minHeight: 420, overflow: 'hidden' }}
      >
        {/* Lista de conversas */}
        <div style={{ borderRight: '1px solid var(--borda)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ padding: 10, borderBottom: '1px solid var(--borda)' }}>
            <input
              placeholder="Buscar conversa…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
            {conversas.length === 0 ? (
              <div className="vazio" style={{ padding: 20 }}>
                Nenhuma conversa ainda.
              </div>
            ) : (
              conversas.map((c) => (
                <button
                  key={c.id}
                  onClick={() => selecionar(c)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    border: 'none',
                    borderBottom: '1px solid var(--borda)',
                    background: sel?.id === c.id ? 'var(--superficie-2, rgba(128,128,128,.12))' : 'transparent',
                    cursor: 'pointer',
                    font: 'inherit',
                    color: 'inherit',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {titulo(c)}
                    </strong>
                    <span style={{ fontSize: 11, color: 'var(--texto-suave)', whiteSpace: 'nowrap' }}>
                      {dataLista(c.ultimaMensagemEm)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                    <span style={{ fontSize: 12.5, color: 'var(--texto-suave)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.ultimaPreview ?? ''}
                    </span>
                    {c.naoLidas > 0 && (
                      <span
                        style={{
                          background: 'var(--ok, #16a34a)',
                          color: '#fff',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '0 7px',
                          lineHeight: '18px',
                          minWidth: 18,
                          textAlign: 'center',
                        }}
                      >
                        {c.naoLidas}
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Thread */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {!sel ? (
            <div className="vazio" style={{ margin: 'auto' }}>
              Selecione uma conversa à esquerda.
            </div>
          ) : (
            <>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--borda)' }}>
                <strong>{titulo(sel)}</strong>
                {sel.celular && <span style={{ color: 'var(--texto-suave)', fontSize: 12.5 }}> · {sel.celular}</span>}
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: 16, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {mensagens.map((m) => (
                  <Balao key={m.id} m={m} />
                ))}
                <div ref={fimRef} />
              </div>

              <div style={{ borderTop: '1px solid var(--borda)', padding: 10, display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <textarea
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      enviar();
                    }
                  }}
                  placeholder="Escreva uma mensagem… (Enter envia, Shift+Enter quebra linha)"
                  rows={1}
                  style={{ flex: 1, resize: 'none', maxHeight: 120, font: 'inherit' }}
                />
                <button onClick={enviar} disabled={enviando || !texto.trim()}>
                  Enviar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Balao({ m }: { m: Mensagem }) {
  const saida = m.direcao === 'SAIDA';
  return (
    <div style={{ alignSelf: saida ? 'flex-end' : 'flex-start', maxWidth: '72%' }}>
      <div
        style={{
          background: saida ? 'var(--acento, #2563eb)' : 'var(--superficie-2, rgba(128,128,128,.14))',
          color: saida ? '#fff' : 'inherit',
          borderRadius: 12,
          padding: '8px 11px',
          fontSize: 14,
          lineHeight: 1.4,
          wordBreak: 'break-word',
        }}
      >
        <Conteudo m={m} />
        <div style={{ fontSize: 10.5, opacity: 0.7, marginTop: 3, textAlign: 'right' }}>
          {hora(m.timestamp)}
          {saida && m.status === 'FALHOU' ? ' · falhou' : ''}
        </div>
      </div>
    </div>
  );
}

function Conteudo({ m }: { m: Mensagem }) {
  if (m.tipo !== 'TEXTO' && !m.temMidia && m.tipo !== 'OUTRO') {
    return <em style={{ opacity: 0.8 }}>[mídia indisponível]</em>;
  }
  const url = m.temMidia ? midiaUrl(m.id) : '';
  return (
    <>
      {m.tipo === 'IMAGEM' || m.tipo === 'STICKER' ? (
        <a href={url} target="_blank" rel="noreferrer">
          <img src={url} alt="imagem" style={{ maxWidth: m.tipo === 'STICKER' ? 120 : 240, borderRadius: 8, display: 'block' }} />
        </a>
      ) : m.tipo === 'AUDIO' ? (
        <audio controls src={url} style={{ maxWidth: 240 }} />
      ) : m.tipo === 'VIDEO' ? (
        <video controls src={url} style={{ maxWidth: 260, borderRadius: 8, display: 'block' }} />
      ) : m.tipo === 'DOCUMENTO' ? (
        <a href={url} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>
          📄 {m.midiaNome || 'Documento'}
        </a>
      ) : null}
      {m.texto && <div style={{ whiteSpace: 'pre-wrap', marginTop: m.temMidia ? 6 : 0 }}>{m.texto}</div>}
      {m.tipo === 'OUTRO' && !m.texto && <em style={{ opacity: 0.8 }}>[mensagem não suportada]</em>}
    </>
  );
}
