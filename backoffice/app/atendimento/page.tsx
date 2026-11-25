'use client';
/* eslint-disable @next/next/no-img-element, jsx-a11y/media-has-caption */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, urlApi, urlWs, lerToken, ErroApi } from '@/lib/api';
import { Protegido } from '../componentes/Protegido';

interface Conversa {
  id: string;
  jid: string;
  celular: string | null;
  nome: string | null;
  fotoUrl: string | null;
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
  const ontem = new Date(Date.now() - 86400000);
  if (d.toDateString() === hoje.toDateString()) return hora(iso);
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
function diaSeparador(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(Date.now() - 86400000);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}
function titulo(c: Conversa) {
  return c.nome || (c.celular ? `+${c.celular}` : c.jid.split('@')[0]);
}
function iniciais(c: Conversa) {
  const base = c.nome || c.celular || c.jid;
  const partes = base.trim().split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
  return base.replace(/\D/g, '').slice(-2) || base.slice(0, 2).toUpperCase();
}
const CORES_AVATAR = ['#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#10b981', '#14b8a6', '#ef4444', '#6366f1'];
function corAvatar(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return CORES_AVATAR[h % CORES_AVATAR.length];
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

function Avatar({ c, tamanho = 44 }: { c: Conversa; tamanho?: number }) {
  const [erro, setErro] = useState(false);
  const mostrarFoto = c.fotoUrl && !erro;
  return (
    <div
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: '50%',
        flexShrink: 0,
        overflow: 'hidden',
        background: corAvatar(c.jid),
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: tamanho * 0.36,
        userSelect: 'none',
      }}
    >
      {mostrarFoto ? (
        <img
          src={c.fotoUrl!}
          alt=""
          onError={() => setErro(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        iniciais(c)
      )}
    </div>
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
  const [modoNovo, setModoNovo] = useState(false);
  const [novoCel, setNovoCel] = useState('');
  const [novoMsg, setNovoMsg] = useState('');

  const selRef = useRef<Conversa | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);

  const rolarFim = useCallback((suave = true) => {
    setTimeout(() => fimRef.current?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto' }), 40);
  }, []);

  const upsertConversa = useCallback((c: Conversa) => {
    setConversas((prev) => {
      const anterior = prev.find((x) => x.id === c.id);
      const aberta = selRef.current?.id === c.id;
      // Preserva nome/foto já conhecidos se o evento vier sem eles.
      const mesclada: Conversa = {
        ...c,
        nome: c.nome ?? anterior?.nome ?? null,
        fotoUrl: c.fotoUrl ?? anterior?.fotoUrl ?? null,
        naoLidas: aberta ? 0 : c.naoLidas,
      };
      const outras = prev.filter((x) => x.id !== c.id);
      return [mesclada, ...outras].sort((a, b) =>
        (b.ultimaMensagemEm ?? '').localeCompare(a.ultimaMensagemEm ?? '')
      );
    });
    if (selRef.current?.id === c.id) {
      setSel((s) => (s ? { ...s, nome: c.nome ?? s.nome, fotoUrl: c.fotoUrl ?? s.fotoUrl } : s));
    }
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

  useEffect(() => {
    const t = setTimeout(() => carregarConversas(busca).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [busca, carregarConversas]);

  // Tempo real (WebSocket) com reconexão exponencial.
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
      setModoNovo(false);
      setSel(c);
      selRef.current = c;
      setMensagens([]);
      try {
        const r = await api<{ mensagens: Mensagem[] }>(`/api/admin/whatsapp/conversas/${c.id}/mensagens`);
        setMensagens(r.mensagens);
        rolarFim(false);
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

  function abrirNovo() {
    setSel(null);
    selRef.current = null;
    setModoNovo(true);
    setNovoCel('');
    setNovoMsg('');
  }

  async function iniciarConversa() {
    const cel = novoCel.replace(/\D/g, '');
    const msg = novoMsg.trim();
    if (cel.length < 10 || !msg) return;
    try {
      const r = await api<{ conversa: Conversa; mensagem: Mensagem }>(
        '/api/admin/whatsapp/conversas/iniciar',
        { metodo: 'POST', corpo: { celular: cel, texto: msg } }
      );
      upsertConversa(r.conversa);
      await selecionar(r.conversa);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao iniciar conversa');
    }
  }

  const aberto = !!sel || modoNovo;

  return (
    <>
      <style>{CSS}</style>
      <div className="cabeca-secao" style={{ marginBottom: 12 }}>
        <div>
          <h1 style={{ marginBottom: 2 }}>Atendimento</h1>
          <p className="subtitulo" style={{ margin: 0 }}>
            WhatsApp do Carteira CAC. Histórico a partir de agora.{' '}
            <span className="at-pill" data-on={aoVivo}>
              <span className="at-dot" /> {aoVivo ? 'ao vivo' : 'reconectando…'}
            </span>
          </p>
        </div>
      </div>

      {!conectado && (
        <div className="cartao at-aviso">
          WhatsApp desconectado. Conecte em <strong>Configurações › WhatsApp</strong> para enviar e receber.
        </div>
      )}

      <div className={`at-card${aberto ? ' at-aberto' : ''}`}>
        {/* LISTA */}
        <aside className="at-list">
          <div className="at-list-topo">
            <input
              className="at-busca"
              placeholder="Buscar conversa…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <button className="at-novo" title="Nova conversa" onClick={abrirNovo} aria-label="Nova conversa">
              ✎
            </button>
          </div>
          <div className="at-conversas">
            {conversas.length === 0 ? (
              <div className="at-vazio-lista">Nenhuma conversa ainda.</div>
            ) : (
              conversas.map((c) => (
                <button
                  key={c.id}
                  className={`at-item${sel?.id === c.id ? ' sel' : ''}`}
                  onClick={() => selecionar(c)}
                >
                  <Avatar c={c} />
                  <div className="at-item-corpo">
                    <div className="at-item-linha">
                      <span className="at-item-nome">{titulo(c)}</span>
                      <span className="at-item-hora">{dataLista(c.ultimaMensagemEm)}</span>
                    </div>
                    <div className="at-item-linha">
                      <span className="at-item-preview">{c.ultimaPreview ?? ''}</span>
                      {c.naoLidas > 0 && <span className="at-badge">{c.naoLidas}</span>}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* THREAD / NOVO / VAZIO */}
        <section className="at-thread">
          {modoNovo ? (
            <NovoContato
              cel={novoCel}
              msg={novoMsg}
              onCel={setNovoCel}
              onMsg={setNovoMsg}
              onCancelar={() => setModoNovo(false)}
              onEnviar={iniciarConversa}
              conectado={conectado}
            />
          ) : !sel ? (
            <div className="at-empty">
              <div className="at-empty-icone">💬</div>
              <p>Selecione uma conversa para ver as mensagens</p>
              <button className="secundario pequeno" onClick={abrirNovo}>
                Nova conversa
              </button>
            </div>
          ) : (
            <>
              <header className="at-thread-topo">
                <button className="at-voltar" onClick={() => setSel(null)} aria-label="Voltar">
                  ‹
                </button>
                <Avatar c={sel} tamanho={40} />
                <div>
                  <div className="at-thread-nome">{titulo(sel)}</div>
                  {sel.celular && <div className="at-thread-cel">+{sel.celular}</div>}
                </div>
              </header>

              <div className="at-mensagens">
                <Thread mensagens={mensagens} />
                <div ref={fimRef} />
              </div>

              <div className="at-compor">
                <textarea
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      enviar();
                    }
                  }}
                  placeholder="Escreva uma mensagem"
                  rows={1}
                />
                <button className="at-enviar" onClick={enviar} disabled={enviando || !texto.trim()} aria-label="Enviar">
                  ➤
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function Thread({ mensagens }: { mensagens: Mensagem[] }) {
  const blocos = useMemo(() => {
    const out: { dia: string; itens: Mensagem[] }[] = [];
    for (const m of mensagens) {
      const dia = diaSeparador(m.timestamp);
      const ultimo = out[out.length - 1];
      if (ultimo && ultimo.dia === dia) ultimo.itens.push(m);
      else out.push({ dia, itens: [m] });
    }
    return out;
  }, [mensagens]);

  return (
    <>
      {blocos.map((b) => (
        <div key={b.dia}>
          <div className="at-sep">
            <span>{b.dia}</span>
          </div>
          {b.itens.map((m) => (
            <Balao key={m.id} m={m} />
          ))}
        </div>
      ))}
    </>
  );
}

function Balao({ m }: { m: Mensagem }) {
  const saida = m.direcao === 'SAIDA';
  return (
    <div className={`at-balao-linha ${saida ? 'saida' : 'entrada'}`}>
      <div className={`at-balao ${saida ? 'saida' : 'entrada'}`}>
        <Conteudo m={m} />
        <span className="at-balao-meta">
          {hora(m.timestamp)}
          {saida && (m.status === 'FALHOU' ? ' ⚠' : ' ✓')}
        </span>
      </div>
    </div>
  );
}

function Conteudo({ m }: { m: Mensagem }) {
  const url = m.temMidia ? midiaUrl(m.id) : '';
  const faltaMidia = !m.temMidia && m.tipo !== 'TEXTO' && m.tipo !== 'OUTRO';
  return (
    <>
      {faltaMidia && <em className="at-indisponivel">[mídia indisponível]</em>}
      {m.temMidia && (m.tipo === 'IMAGEM' || m.tipo === 'STICKER') && (
        <a href={url} target="_blank" rel="noreferrer">
          <img src={url} alt="imagem" className="at-img" style={{ maxWidth: m.tipo === 'STICKER' ? 120 : 240 }} />
        </a>
      )}
      {m.temMidia && m.tipo === 'AUDIO' && <audio controls src={url} className="at-audio" />}
      {m.temMidia && m.tipo === 'VIDEO' && <video controls src={url} className="at-video" />}
      {m.temMidia && m.tipo === 'DOCUMENTO' && (
        <a href={url} target="_blank" rel="noreferrer" className="at-doc">
          📄 {m.midiaNome || 'Documento'}
        </a>
      )}
      {m.texto && <div className="at-texto">{m.texto}</div>}
      {m.tipo === 'OUTRO' && !m.texto && <em className="at-indisponivel">[mensagem não suportada]</em>}
    </>
  );
}

function NovoContato({
  cel,
  msg,
  onCel,
  onMsg,
  onCancelar,
  onEnviar,
  conectado,
}: {
  cel: string;
  msg: string;
  onCel: (v: string) => void;
  onMsg: (v: string) => void;
  onCancelar: () => void;
  onEnviar: () => void;
  conectado: boolean;
}) {
  const valido = cel.replace(/\D/g, '').length >= 10 && msg.trim().length > 0;
  return (
    <div className="at-novo-wrap">
      <header className="at-thread-topo">
        <button className="at-voltar" onClick={onCancelar} aria-label="Voltar">
          ‹
        </button>
        <strong>Nova conversa</strong>
      </header>
      <div className="at-novo-form">
        <label>
          Número (com DDD)
          <input
            placeholder="11999998888"
            value={cel}
            onChange={(e) => onCel(e.target.value)}
            inputMode="numeric"
          />
        </label>
        <label>
          Mensagem
          <textarea placeholder="Escreva a primeira mensagem…" value={msg} rows={4} onChange={(e) => onMsg(e.target.value)} />
        </label>
        {!conectado && <p className="at-aviso-inline">WhatsApp desconectado — conecte antes de enviar.</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onEnviar} disabled={!valido || !conectado}>
            Enviar e abrir conversa
          </button>
          <button className="secundario" onClick={onCancelar}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

const CSS = `
.at-pill{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:1px 9px;border-radius:999px;border:1px solid var(--borda);color:var(--texto-suave);vertical-align:middle}
.at-pill .at-dot{width:7px;height:7px;border-radius:50%;background:var(--texto-suave)}
.at-pill[data-on="true"]{color:#16a34a;border-color:rgba(22,163,74,.35)}
.at-pill[data-on="true"] .at-dot{background:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.18)}
.at-aviso{margin-bottom:12px;border-color:var(--perigo)}
.at-aviso-inline{color:var(--perigo);font-size:13px;margin:0}

.at-card{display:grid;grid-template-columns:340px 1fr;height:calc(100vh - 210px);min-height:460px;border:1px solid var(--borda);border-radius:14px;overflow:hidden;background:var(--superficie,#fff)}

.at-list{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--borda)}
.at-list-topo{display:flex;gap:8px;padding:10px;border-bottom:1px solid var(--borda)}
.at-busca{flex:1;border-radius:999px;padding:8px 14px;border:1px solid var(--borda);background:var(--fundo,transparent);color:var(--texto);font:inherit;font-size:13px}
.at-novo{width:38px;flex-shrink:0;border-radius:999px;border:1px solid var(--borda);background:transparent;color:var(--texto);cursor:pointer;font-size:15px}
.at-novo:hover{background:rgba(128,128,128,.12)}
.at-conversas{overflow-y:auto;flex:1;min-height:0}
.at-vazio-lista{padding:28px 16px;text-align:center;color:var(--texto-suave);font-size:13px}

.at-item{display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:10px 12px;border:none;border-bottom:1px solid var(--borda);background:transparent;cursor:pointer;color:inherit;font:inherit}
.at-item:hover{background:rgba(128,128,128,.07)}
.at-item.sel{background:rgba(128,128,128,.14)}
.at-item-corpo{min-width:0;flex:1}
.at-item-linha{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.at-item-nome{font-weight:600;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.at-item-hora{font-size:11px;color:var(--texto-suave);white-space:nowrap;flex-shrink:0}
.at-item-preview{font-size:13px;color:var(--texto-suave);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.at-badge{background:#16a34a;color:#fff;border-radius:999px;font-size:11px;font-weight:700;padding:0 7px;line-height:18px;min-width:18px;text-align:center;flex-shrink:0}

.at-thread{display:flex;flex-direction:column;min-height:0}
.at-thread-topo{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--borda)}
.at-thread-nome{font-weight:700;font-size:15px}
.at-thread-cel{font-size:12.5px;color:var(--texto-suave)}
.at-voltar{display:none;background:none;border:none;color:var(--texto);font-size:24px;cursor:pointer;line-height:1;padding:0 4px}

.at-mensagens{flex:1;overflow-y:auto;min-height:0;padding:18px 20px;display:flex;flex-direction:column;gap:3px;background:
  radial-gradient(circle at 20% 15%, rgba(128,128,128,.06), transparent 60%),
  radial-gradient(circle at 80% 85%, rgba(128,128,128,.06), transparent 60%)}
.at-sep{display:flex;justify-content:center;margin:14px 0 10px}
.at-sep span{font-size:11.5px;color:var(--texto-suave);background:rgba(128,128,128,.14);padding:3px 12px;border-radius:999px}

.at-balao-linha{display:flex;margin-top:3px}
.at-balao-linha.saida{justify-content:flex-end}
.at-balao{max-width:68%;border-radius:12px;padding:7px 11px 5px;font-size:14px;line-height:1.42;position:relative;box-shadow:0 1px 1px rgba(0,0,0,.06)}
.at-balao.entrada{background:var(--superficie-2,rgba(128,128,128,.14));border-top-left-radius:4px}
.at-balao.saida{background:var(--acento,#2563eb);color:#fff;border-top-right-radius:4px}
.at-texto{white-space:pre-wrap;word-break:break-word}
.at-balao-meta{display:block;text-align:right;font-size:10.5px;opacity:.7;margin-top:2px}
.at-img{border-radius:8px;display:block}
.at-audio{display:block;max-width:240px;margin:2px 0}
.at-video{max-width:260px;border-radius:8px;display:block}
.at-doc{color:inherit;text-decoration:underline;display:inline-block}
.at-indisponivel{opacity:.8}

.at-compor{display:flex;gap:8px;align-items:flex-end;padding:10px 12px;border-top:1px solid var(--borda)}
.at-compor textarea{flex:1;resize:none;max-height:120px;min-height:40px;border-radius:20px;padding:9px 15px;border:1px solid var(--borda);background:var(--fundo,transparent);color:var(--texto);font:inherit;font-size:14px}
.at-enviar{width:42px;height:42px;flex-shrink:0;border-radius:50%;border:none;background:var(--acento,#2563eb);color:#fff;cursor:pointer;font-size:16px;display:flex;align-items:center;justify-content:center}
.at-enviar:disabled{opacity:.45;cursor:default}

.at-empty{margin:auto;text-align:center;color:var(--texto-suave);display:flex;flex-direction:column;align-items:center;gap:10px}
.at-empty-icone{font-size:48px;opacity:.5}

.at-novo-wrap{display:flex;flex-direction:column;min-height:0}
.at-novo-form{padding:24px;max-width:440px;display:flex;flex-direction:column;gap:16px}
.at-novo-form label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--texto-suave)}
.at-novo-form input,.at-novo-form textarea{border-radius:10px;padding:10px 12px;border:1px solid var(--borda);background:var(--fundo,transparent);color:var(--texto);font:inherit;font-size:14px}

@media (max-width:760px){
  .at-card{grid-template-columns:1fr;height:calc(100vh - 180px)}
  .at-card .at-thread{display:none}
  .at-card.at-aberto .at-list{display:none}
  .at-card.at-aberto .at-thread{display:flex}
  .at-voltar{display:block}
}
`;
