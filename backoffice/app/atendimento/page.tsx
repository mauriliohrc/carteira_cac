'use client';
/* eslint-disable @next/next/no-img-element, jsx-a11y/media-has-caption */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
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
  grupo: boolean;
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
  apagada: boolean;
  editada: boolean;
  encaminhada: boolean;
  respostaId: string | null;
  respostaTexto: string | null;
  respostaRemetente: string | null;
  timestamp: string;
}

const EMOJIS = ['😀','😁','😂','🤣','😊','😍','😘','😎','🤩','🤔','😐','😅','😇','🙃','😉','🙏','👍','👎','👏','🙌','💪','🤝','👋','✌️','🔥','✅','❌','⚠️','❤️','🧡','💚','💙','💜','🎉','🎯','📌','📎','📄','📷','🎤','⏰','💰','🚀','😢','😭','😡','🤬','😱','🤷','💯'];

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
function tituloConversa(c: Conversa) {
  if (c.nome) return c.nome;
  if (c.jid.endsWith('@g.us')) return 'Grupo';
  return c.celular ? `+${c.celular}` : c.jid.split('@')[0];
}
function iniciaisDe(base: string) {
  const partes = base.trim().split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
  return base.replace(/\D/g, '').slice(-2) || base.slice(0, 2).toUpperCase();
}
const CORES = ['#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#10b981', '#14b8a6', '#ef4444', '#6366f1'];
function corDe(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return CORES[h % CORES.length];
}
function midiaUrl(id: string) {
  return `${urlApi(`/api/admin/whatsapp/midia/${id}`)}?token=${encodeURIComponent(lerToken() ?? '')}`;
}
function fileToBase64(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function AvatarBase({ foto, seed, label, tamanho }: { foto: string | null; seed: string; label: string; tamanho: number }) {
  const [erro, setErro] = useState(false);
  useEffect(() => setErro(false), [foto]);
  return (
    <div
      className="at-av"
      style={{ width: tamanho, height: tamanho, background: corDe(seed), fontSize: tamanho * 0.38 }}
    >
      {foto && !erro ? (
        <img src={foto} alt="" onError={() => setErro(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        label
      )}
    </div>
  );
}

export default function PaginaAtendimento() {
  return (
    <Protegido>
      <Suspense fallback={<div className="vazio">Carregando…</div>}>
        <Atendimento />
      </Suspense>
    </Protegido>
  );
}

function Atendimento() {
  const sp = useSearchParams();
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
  const [abrindo, setAbrindo] = useState(false);
  const [meuFoto, setMeuFoto] = useState<string | null>(null);
  const [emojiAberto, setEmojiAberto] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [carregandoAntigas, setCarregandoAntigas] = useState(false);
  const [temMais, setTemMais] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [paginaConv, setPaginaConv] = useState(1);
  const [temMaisConv, setTemMaisConv] = useState(false);
  const [carregandoConv, setCarregandoConv] = useState(false);
  const [soNaoLidas, setSoNaoLidas] = useState(false);
  const [aba, setAba] = useState<'diretos' | 'grupos'>('diretos');
  const [fotoExpandida, setFotoExpandida] = useState<string | null>(null);
  const [respondendo, setRespondendo] = useState<Mensagem | null>(null);
  const [encaminhar, setEncaminhar] = useState<Mensagem | null>(null);

  const selRef = useRef<Conversa | null>(null);
  const abaRef = useRef(aba);
  const fimRef = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const rolarFim = useCallback((suave = true) => {
    setTimeout(() => fimRef.current?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto' }), 40);
  }, []);

  const upsertConversa = useCallback((c: Conversa) => {
    // Grupos e atendimentos vivem em abas separadas: um evento ao vivo de uma aba
    // não deve injetar a conversa na outra.
    if ((abaRef.current === 'grupos') !== c.jid.endsWith('@g.us')) return;
    setConversas((prev) => {
      const anterior = prev.find((x) => x.id === c.id);
      const aberta = selRef.current?.id === c.id;
      const mesclada: Conversa = {
        ...c,
        nome: c.nome ?? anterior?.nome ?? null,
        fotoUrl: c.fotoUrl ?? anterior?.fotoUrl ?? null,
        usuarioId: c.usuarioId ?? anterior?.usuarioId ?? null,
        naoLidas: aberta ? 0 : c.naoLidas,
      };
      const outras = prev.filter((x) => x.id !== c.id);
      return [mesclada, ...outras].sort((a, b) => (b.ultimaMensagemEm ?? '').localeCompare(a.ultimaMensagemEm ?? ''));
    });
    if (selRef.current?.id === c.id) {
      setSel((s) => (s ? { ...s, nome: c.nome ?? s.nome, fotoUrl: c.fotoUrl ?? s.fotoUrl, usuarioId: c.usuarioId ?? s.usuarioId } : s));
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

  // Mensagem editada/apagada: substitui no lugar (sem rolar).
  const atualizarMensagem = useCallback((m: Mensagem) => {
    if (selRef.current && m.conversaId === selRef.current.id) {
      setMensagens((prev) => prev.map((x) => (x.id === m.id ? m : x)));
    }
  }, []);

  const carregarConversas = useCallback(
    async (b: string, pagina = 1, append = false, naoLidas = false, tipo: 'diretos' | 'grupos' = 'diretos') => {
    setCarregandoConv(true);
    try {
      const r = await api<{ conversas: Conversa[]; conectado: boolean; pagina: number; totalPaginas: number }>(
        `/api/admin/whatsapp/conversas?busca=${encodeURIComponent(b)}&pagina=${pagina}&limite=40${naoLidas ? '&naoLidas=1' : ''}&tipo=${tipo}`
      );
      setConectado(r.conectado);
      setPaginaConv(r.pagina);
      setTemMaisConv(r.pagina < r.totalPaginas);
      setConversas((prev) => {
        if (!append) return r.conversas;
        const ids = new Set(prev.map((c) => c.id));
        return [...prev, ...r.conversas.filter((c) => !ids.has(c.id))];
      });
    } finally {
      setCarregandoConv(false);
    }
  }, []);

  useEffect(() => {
    api<{ fotoUrl: string | null }>('/api/admin/whatsapp/eu').then((r) => setMeuFoto(r.fotoUrl)).catch(() => {});
  }, []);

  useEffect(() => {
    abaRef.current = aba;
  }, [aba]);

  useEffect(() => {
    const t = setTimeout(() => carregarConversas(busca, 1, false, soNaoLidas, aba).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [busca, soNaoLidas, aba, carregarConversas]);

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
          else if (d.tipo === 'mensagem-alterada') atualizarMensagem(d.mensagem);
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
  }, [adicionarMensagem, atualizarMensagem, upsertConversa]);

  const selecionar = useCallback(
    async (c: Conversa) => {
      setModoNovo(false);
      setEmojiAberto(false);
      setRespondendo(null);
      setSel(c);
      selRef.current = c;
      setMensagens([]);
      try {
        const r = await api<{ mensagens: Mensagem[]; temMais: boolean }>(`/api/admin/whatsapp/conversas/${c.id}/mensagens`);
        setMensagens(r.mensagens);
        setTemMais(r.temMais);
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

  // Abre (ou cria) a conversa por número SEM enviar e já mostra o chat normal.
  const abrirPorCelular = useCallback(
    async (cel: string) => {
      setAbrindo(true);
      try {
        const r = await api<{ conversa: Conversa }>('/api/admin/whatsapp/conversas/abrir', {
          metodo: 'POST',
          corpo: { celular: cel },
        });
        upsertConversa(r.conversa);
        await selecionar(r.conversa);
        setModoNovo(false);
      } catch (e) {
        alert(e instanceof ErroApi ? e.message : 'Falha ao abrir conversa');
      } finally {
        setAbrindo(false);
      }
    },
    [upsertConversa, selecionar]
  );

  // Abertura direta a partir da tela do usuário: /atendimento?cel=...
  useEffect(() => {
    const cel = sp.get('cel');
    if (cel) abrirPorCelular(cel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  async function enviar() {
    const corpo = texto.trim();
    if (!sel || !corpo || enviando) return;
    setEnviando(true);
    try {
      const r = await api<{ mensagem: Mensagem; conversa: Conversa }>(`/api/admin/whatsapp/conversas/${sel.id}/enviar`, {
        metodo: 'POST',
        corpo: { texto: corpo, responderA: respondendo ? { mensagemId: respondendo.id } : undefined },
      });
      setTexto('');
      setEmojiAberto(false);
      setRespondendo(null);
      adicionarMensagem(r.mensagem);
      upsertConversa(r.conversa);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao enviar');
    } finally {
      setEnviando(false);
    }
  }

  async function enviarMidia(file: File, ptt = false) {
    if (!sel) return;
    setEnviando(true);
    try {
      const b64 = await fileToBase64(file);
      const r = await api<{ mensagem: Mensagem; conversa: Conversa }>(`/api/admin/whatsapp/conversas/${sel.id}/enviar-midia`, {
        metodo: 'POST',
        corpo: {
          dadosBase64: b64,
          mime: file.type || 'application/octet-stream',
          nome: file.name,
          caption: texto.trim() || undefined,
          ptt,
          responderA: respondendo ? { mensagemId: respondendo.id } : undefined,
        },
      });
      setTexto('');
      setRespondendo(null);
      adicionarMensagem(r.mensagem);
      upsertConversa(r.conversa);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao enviar o arquivo');
    } finally {
      setEnviando(false);
    }
  }

  function escolherArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) enviarMidia(f);
    e.target.value = '';
  }

  async function aoSoltar(e: React.DragEvent) {
    e.preventDefault();
    setArrastando(false);
    if (!sel) return;
    const arquivos = Array.from(e.dataTransfer.files || []);
    for (const f of arquivos) await enviarMidia(f);
  }

  // Scroll infinito: ao chegar no topo, carrega mais antigas do banco e, quando
  // o banco esgota, pede ao WhatsApp (importação automática — sem usar o celular).
  async function carregarMaisAntigas() {
    if (!sel || carregandoAntigas || mensagens.length === 0) return;
    setCarregandoAntigas(true);
    const el = listaRef.current;
    const alturaAntes = el?.scrollHeight ?? 0;
    const antesDe = mensagens[0].timestamp;
    const buscar = () =>
      api<{ mensagens: Mensagem[]; temMais: boolean }>(
        `/api/admin/whatsapp/conversas/${sel.id}/mensagens?antesDe=${encodeURIComponent(antesDe)}&limite=40`
      );
    try {
      let r = await buscar();
      if (r.mensagens.length === 0) {
        // Banco esgotou: importa do WhatsApp e tenta de novo.
        await api(`/api/admin/whatsapp/conversas/${sel.id}/historico`, { metodo: 'POST' }).catch(() => {});
        await new Promise((res) => setTimeout(res, 1800));
        r = await buscar();
      }
      if (r.mensagens.length) {
        setMensagens((prev) => {
          const ids = new Set(prev.map((m) => m.id));
          return [...r.mensagens.filter((m) => !ids.has(m.id)), ...prev];
        });
        setTemMais(r.temMais);
        // Preserva a posição de rolagem ao inserir no topo.
        requestAnimationFrame(() => {
          const el2 = listaRef.current;
          if (el2) el2.scrollTop += el2.scrollHeight - alturaAntes;
        });
      } else {
        setTemMais(false);
      }
    } finally {
      setCarregandoAntigas(false);
    }
  }

  async function alternarGravacao() {
    if (gravando) {
      recRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/ogg; codecs=opus' });
        await enviarMidia(new File([blob], 'audio.ogg', { type: 'audio/ogg; codecs=opus' }), true);
        setGravando(false);
      };
      mr.start();
      recRef.current = mr;
      setGravando(true);
    } catch {
      alert('Não foi possível acessar o microfone.');
    }
  }

  async function apagarMsg(m: Mensagem) {
    if (!sel) return;
    if (!confirm('Apagar esta mensagem para todos?')) return;
    try {
      const r = await api<{ mensagem: Mensagem }>(`/api/admin/whatsapp/conversas/${sel.id}/mensagens/${m.id}/apagar`, {
        metodo: 'POST',
      });
      atualizarMensagem(r.mensagem);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao apagar');
    }
  }

  // Encaminha a mensagem selecionada para outra conversa (escolhida no modal).
  async function encaminharMsg(destino: Conversa) {
    if (!encaminhar) return;
    const origemId = encaminhar.conversaId;
    try {
      await api(`/api/admin/whatsapp/conversas/${origemId}/encaminhar`, {
        metodo: 'POST',
        corpo: { mensagemId: encaminhar.id, paraConversaId: destino.id },
      });
      setEncaminhar(null);
      alert(`Encaminhada para ${tituloConversa(destino)}.`);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao encaminhar');
    }
  }

  function abrirNovo() {
    setSel(null);
    selRef.current = null;
    setModoNovo(true);
    setNovoCel('');
  }

  const aberto = !!sel || modoNovo;

  return (
    <div className="at-full">
      <style>{CSS}</style>
      <div className={`at-card${aberto ? ' at-aberto' : ''}`}>
        {/* LISTA */}
        <aside className="at-list">
          <div className="at-list-topo">
            <input className="at-busca" placeholder="Buscar conversa…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <button className="at-icone" title="Nova conversa" onClick={abrirNovo} aria-label="Nova conversa">
              ✎
            </button>
          </div>
          <div className="at-abas">
            <button className={`at-aba${aba === 'diretos' ? ' on' : ''}`} onClick={() => setAba('diretos')}>
              Atendimentos
            </button>
            <button className={`at-aba${aba === 'grupos' ? ' on' : ''}`} onClick={() => setAba('grupos')}>
              Grupos
            </button>
          </div>
          <div className="at-status">
            <button
              className={`at-filtro${soNaoLidas ? ' on' : ''}`}
              onClick={() => setSoNaoLidas((v) => !v)}
              title="Mostrar só conversas com mensagens não lidas"
            >
              Não lidas
            </button>
            <span className="at-pill" data-on={aoVivo}>
              <span className="at-dot" /> {aoVivo ? 'ao vivo' : 'reconectando…'}
            </span>
            {!conectado && <span className="at-off">off</span>}
          </div>
          <div
            className="at-conversas"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 140 && temMaisConv && !carregandoConv) {
                carregarConversas(busca, paginaConv + 1, true, soNaoLidas, aba);
              }
            }}
          >
            {conversas.length === 0 ? (
              <div className="at-vazio-lista">
                {aba === 'grupos'
                  ? 'Nenhum grupo ainda. Entre em grupos pelo celular e eles aparecem aqui.'
                  : 'Nenhuma conversa ainda.'}
              </div>
            ) : (
              conversas.map((c) => (
                <button key={c.id} className={`at-item${sel?.id === c.id ? ' sel' : ''}`} onClick={() => selecionar(c)}>
                  <AvatarBase foto={c.fotoUrl} seed={c.jid} label={iniciaisDe(tituloConversa(c))} tamanho={46} />
                  <div className="at-item-corpo">
                    <div className="at-item-linha">
                      <span className="at-item-nome">{tituloConversa(c)}</span>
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
            <NovoNumero
              cel={novoCel}
              onCel={setNovoCel}
              onCancelar={() => setModoNovo(false)}
              onAbrir={() => abrirPorCelular(novoCel)}
              conectado={conectado}
              abrindo={abrindo}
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
                <button
                  type="button"
                  className="at-av-btn"
                  onClick={() => sel.fotoUrl && setFotoExpandida(sel.fotoUrl)}
                  style={{ cursor: sel.fotoUrl ? 'zoom-in' : 'default' }}
                  aria-label="Ver foto do contato"
                >
                  <AvatarBase foto={sel.fotoUrl} seed={sel.jid} label={iniciaisDe(tituloConversa(sel))} tamanho={40} />
                </button>
                <div style={{ minWidth: 0 }}>
                  <div className="at-thread-nome">{tituloConversa(sel)}</div>
                  <div className="at-thread-cel">
                    {sel.grupo ? (
                      'Grupo do WhatsApp'
                    ) : (
                      <>
                        {sel.celular ? `+${sel.celular} · ` : ''}
                        {sel.usuarioId ? (
                          <Link href={`/usuarios/${sel.usuarioId}`}>ver perfil ›</Link>
                        ) : (
                          <Link href={`/usuarios?busca=${encodeURIComponent(sel.celular ?? tituloConversa(sel))}`}>buscar no Carteira CAC ›</Link>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </header>

              <div
                className="at-mensagens"
                ref={listaRef}
                onScroll={(e) => {
                  if (e.currentTarget.scrollTop < 60 && temMais && !carregandoAntigas) carregarMaisAntigas();
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!arrastando) setArrastando(true);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget === e.target) setArrastando(false);
                }}
                onDrop={aoSoltar}
              >
                {carregandoAntigas && <div className="at-antigas">carregando histórico…</div>}
                <Thread
                  mensagens={mensagens}
                  contato={sel}
                  meuFoto={meuFoto}
                  grupo={sel.grupo}
                  onResponder={(m) => setRespondendo(m)}
                  onEncaminhar={(m) => setEncaminhar(m)}
                  onApagar={apagarMsg}
                />
                <div ref={fimRef} />
                {arrastando && (
                  <div className="at-drop">
                    <div>📎 Solte aqui para enviar</div>
                  </div>
                )}
              </div>

              {emojiAberto && (
                <div className="at-emojis">
                  {EMOJIS.map((e) => (
                    <button key={e} onClick={() => setTexto((t) => t + e)} className="at-emoji">
                      {e}
                    </button>
                  ))}
                </div>
              )}

              {respondendo && (
                <div className="at-resp-bar">
                  <div className="at-resp-info">
                    <span className="at-resp-autor">
                      {respondendo.direcao === 'SAIDA' ? 'Você' : respondendo.remetente || tituloConversa(sel)}
                    </span>
                    <span className="at-resp-txt">{resumoMsg(respondendo)}</span>
                  </div>
                  <button className="at-resp-x" onClick={() => setRespondendo(null)} aria-label="Cancelar resposta" title="Cancelar">
                    ✕
                  </button>
                </div>
              )}

              <div className="at-compor">
                <button className="at-ico" onClick={() => setEmojiAberto((v) => !v)} aria-label="Emojis" title="Emojis">
                  😀
                </button>
                <button className="at-ico" onClick={() => fileRef.current?.click()} aria-label="Anexar" title="Anexar arquivo/foto/documento">
                  📎
                </button>
                <input ref={fileRef} type="file" hidden onChange={escolherArquivo} accept="image/*,audio/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.txt" />
                <div className="at-campo">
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
                </div>
                {texto.trim() ? (
                  <button className="at-send ativo" onClick={enviar} disabled={enviando} aria-label="Enviar" title="Enviar">
                    ➤
                  </button>
                ) : (
                  <button
                    className={`at-send${gravando ? ' gravando' : ''}`}
                    onClick={alternarGravacao}
                    aria-label={gravando ? 'Parar gravação' : 'Gravar áudio'}
                    title={gravando ? 'Parar e enviar' : 'Gravar áudio'}
                  >
                    {gravando ? '⏹' : '🎤'}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {fotoExpandida && (
        <div className="at-foto-overlay" onClick={() => setFotoExpandida(null)} role="dialog" aria-modal="true">
          <img src={fotoExpandida} alt="Foto do contato" className="at-foto-grande" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {encaminhar && (
        <EncaminharModal mensagem={encaminhar} onFechar={() => setEncaminhar(null)} onEscolher={encaminharMsg} />
      )}
    </div>
  );
}

/** Resumo curto de uma mensagem (para a barra de resposta/citação). */
function resumoMsg(m: Mensagem) {
  if (m.apagada) return 'mensagem apagada';
  if (m.texto?.trim()) return m.texto.length > 90 ? m.texto.slice(0, 90) + '…' : m.texto;
  const r: Record<string, string> = { IMAGEM: '📷 Foto', AUDIO: '🎤 Áudio', VIDEO: '🎥 Vídeo', DOCUMENTO: '📄 Documento', STICKER: 'Figurinha' };
  return r[m.tipo] ?? 'Mensagem';
}

/** Modal para escolher a conversa de destino ao encaminhar uma mensagem. */
function EncaminharModal({
  mensagem,
  onFechar,
  onEscolher,
}: {
  mensagem: Mensagem;
  onFechar: () => void;
  onEscolher: (c: Conversa) => void;
}) {
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState<Conversa[]>([]);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    const t = setTimeout(() => {
      api<{ conversas: Conversa[] }>(`/api/admin/whatsapp/conversas?busca=${encodeURIComponent(busca)}&limite=40&tipo=todos`)
        .then((r) => vivo && setLista(r.conversas))
        .catch(() => {})
        .finally(() => vivo && setCarregando(false));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [busca]);

  return (
    <div className="at-fwd-overlay" onClick={onFechar} role="dialog" aria-modal="true">
      <div className="at-fwd" onClick={(e) => e.stopPropagation()}>
        <header className="at-fwd-topo">
          <strong>Encaminhar para…</strong>
          <button className="at-resp-x" onClick={onFechar} aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="at-fwd-preview">{resumoMsg(mensagem)}</div>
        <input className="at-busca" placeholder="Buscar conversa…" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
        <div className="at-fwd-lista">
          {carregando && lista.length === 0 ? (
            <div className="at-vazio-lista">Carregando…</div>
          ) : lista.length === 0 ? (
            <div className="at-vazio-lista">Nenhuma conversa encontrada.</div>
          ) : (
            lista.map((c) => (
              <button key={c.id} className="at-fwd-item" onClick={() => onEscolher(c)}>
                <AvatarBase foto={c.fotoUrl} seed={c.jid} label={iniciaisDe(tituloConversa(c))} tamanho={38} />
                <span className="at-fwd-nome">{tituloConversa(c)}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function Thread({
  mensagens,
  contato,
  meuFoto,
  grupo,
  onResponder,
  onEncaminhar,
  onApagar,
}: {
  mensagens: Mensagem[];
  contato: Conversa;
  meuFoto: string | null;
  grupo: boolean;
  onResponder: (m: Mensagem) => void;
  onEncaminhar: (m: Mensagem) => void;
  onApagar: (m: Mensagem) => void;
}) {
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
          {b.itens.map((m, i) => (
            <Balao
              key={m.id}
              m={m}
              contato={contato}
              meuFoto={meuFoto}
              grupo={grupo}
              onResponder={onResponder}
              onEncaminhar={onEncaminhar}
              onApagar={onApagar}
              // Avatar só na 1ª mensagem de cada sequência do mesmo lado (igual
              // ao WhatsApp): deixa o visual mais limpo em rajadas de mensagens.
              mostrarAvatar={i === 0 || b.itens[i - 1].direcao !== m.direcao}
            />
          ))}
        </div>
      ))}
    </>
  );
}

/**
 * Confirmação de entrega (estilo WhatsApp) das mensagens enviadas:
 *   ENVIADA  → um tick (recebida no servidor)
 *   ENTREGUE → dois ticks (chegou no celular)
 *   LIDA     → dois ticks azuis (lida)
 *   FALHOU   → ⚠
 */
function Ticks({ status }: { status: string | null }) {
  if (status === 'FALHOU') return <span className="at-tick-erro" title="Falha no envio"> ⚠</span>;
  const duplo = status === 'ENTREGUE' || status === 'LIDA';
  const lido = status === 'LIDA';
  const titulo = lido ? 'Lida' : status === 'ENTREGUE' ? 'Entregue no celular' : 'Enviada';
  return (
    <svg className={`at-ticks${lido ? ' lido' : ''}`} viewBox="0 0 18 11" width="17" height="11" role="img" aria-label={titulo}>
      <title>{titulo}</title>
      <path d="M1.5 6.2 L4.6 9.2 L10 2.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {duplo && (
        <path d="M7 6.2 L10.1 9.2 L15.5 2.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

function Balao({
  m,
  contato,
  meuFoto,
  mostrarAvatar,
  grupo,
  onResponder,
  onEncaminhar,
  onApagar,
}: {
  m: Mensagem;
  contato: Conversa;
  meuFoto: string | null;
  mostrarAvatar: boolean;
  grupo: boolean;
  onResponder: (m: Mensagem) => void;
  onEncaminhar: (m: Mensagem) => void;
  onApagar: (m: Mensagem) => void;
}) {
  const saida = m.direcao === 'SAIDA';
  const [menu, setMenu] = useState(false);

  // Fecha o menu ao clicar em qualquer lugar (um menu aberto por vez).
  useEffect(() => {
    if (!menu) return;
    const fechar = () => setMenu(false);
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menu]);

  const temCitacao = !m.apagada && (m.respostaTexto || m.respostaRemetente);

  return (
    <div className={`at-balao-linha ${saida ? 'saida' : 'entrada'}${mostrarAvatar ? '' : ' agrupada'}${menu ? ' menu-aberto' : ''}`}>
      {!saida &&
        (mostrarAvatar ? (
          <AvatarBase foto={contato.fotoUrl} seed={contato.jid} label={iniciaisDe(tituloConversa(contato))} tamanho={26} />
        ) : (
          <span className="at-av-vazio" />
        ))}
      <div className={`at-balao ${saida ? 'saida' : 'entrada'}${m.apagada ? ' apagada' : ''}`}>
        {grupo && !saida && mostrarAvatar && m.remetente && (
          <span className="at-remetente" style={{ color: corDe(m.remetente) }}>
            {m.remetente}
          </span>
        )}

        {!m.apagada && (
          <div className={`at-acoes ${saida ? 'esq' : 'dir'}`}>
            <button
              className="at-acoes-btn"
              onClick={(e) => {
                e.stopPropagation();
                setMenu((v) => !v);
              }}
              aria-label="Ações da mensagem"
            >
              ⌄
            </button>
            {menu && (
              <div className="at-acoes-menu" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => { setMenu(false); onResponder(m); }}>↩︎ Responder</button>
                <button onClick={() => { setMenu(false); onEncaminhar(m); }}>↪︎ Encaminhar</button>
                <button className="perigo" onClick={() => { setMenu(false); onApagar(m); }}>🗑 Apagar p/ todos</button>
              </div>
            )}
          </div>
        )}

        {m.encaminhada && !m.apagada && <div className="at-encaminhada">↪︎ Encaminhada</div>}

        {temCitacao && (
          <div className="at-citacao">
            <span className="at-citacao-autor">{m.respostaRemetente || 'Mensagem'}</span>
            <span className="at-citacao-txt">{m.respostaTexto || ''}</span>
          </div>
        )}

        {m.apagada ? (
          <div className="at-texto at-apagada-txt">🚫 Esta mensagem foi apagada</div>
        ) : (
          <Conteudo m={m} />
        )}

        <span className="at-balao-meta">
          {m.editada && !m.apagada && <span className="at-editada">editada</span>}
          {hora(m.timestamp)}
          {saida && !m.apagada && <Ticks status={m.status} />}
        </span>
      </div>
      {saida &&
        (mostrarAvatar ? (
          <AvatarBase foto={meuFoto} seed="cac" label="CAC" tamanho={26} />
        ) : (
          <span className="at-av-vazio" />
        ))}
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

function NovoNumero({
  cel,
  onCel,
  onCancelar,
  onAbrir,
  conectado,
  abrindo,
}: {
  cel: string;
  onCel: (v: string) => void;
  onCancelar: () => void;
  onAbrir: () => void;
  conectado: boolean;
  abrindo: boolean;
}) {
  const valido = cel.replace(/\D/g, '').length >= 10;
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
          Número do contato (com DDD)
          <input
            placeholder="11999998888"
            value={cel}
            autoFocus
            onChange={(e) => onCel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && valido && conectado) onAbrir();
            }}
            inputMode="numeric"
          />
        </label>
        {!conectado && <p className="at-off">WhatsApp desconectado — conecte antes de abrir.</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onAbrir} disabled={!valido || !conectado || abrindo}>
            {abrindo ? 'Abrindo…' : 'Abrir conversa'}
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
.at-full{width:100vw;margin-left:calc(50% - 50vw);margin-top:-28px;margin-bottom:-60px;height:calc(100vh - 60px);border-top:1px solid var(--borda)}
.at-av{border-radius:50%;flex-shrink:0;overflow:hidden;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;user-select:none}

.at-card{display:grid;grid-template-columns:360px 1fr;height:100%;background:var(--superficie)}
.at-list{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--borda)}
.at-list-topo{display:flex;gap:8px;padding:10px;border-bottom:1px solid var(--borda)}
.at-busca{flex:1;border-radius:999px;padding:8px 14px;border:1px solid var(--borda);background:var(--fundo);color:var(--texto);font:inherit;font-size:13px}
.at-icone{min-width:40px;height:40px;flex-shrink:0;border-radius:50%;border:1px solid var(--borda);background:transparent;color:var(--texto);cursor:pointer;font-size:17px;display:flex;align-items:center;justify-content:center}
.at-icone:hover{background:var(--superficie-2)}
.at-status{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--borda)}
.at-pill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;padding:1px 9px;border-radius:999px;border:1px solid var(--borda);color:var(--texto-suave)}
.at-pill .at-dot{width:7px;height:7px;border-radius:50%;background:var(--texto-suave)}
.at-pill[data-on="true"]{color:#16a34a;border-color:rgba(22,163,74,.35)}
.at-pill[data-on="true"] .at-dot{background:#16a34a}
.at-off{color:var(--perigo);font-size:12px}
.at-filtro{border:1px solid var(--borda);background:transparent;color:var(--texto-suave);border-radius:999px;padding:2px 11px;font-size:12px;cursor:pointer;font:inherit;font-size:12px}
.at-filtro:hover{background:var(--superficie-2)}
.at-filtro.on{background:var(--acento);color:#10220a;border-color:var(--acento);font-weight:600}
.at-abas{display:flex;border-bottom:1px solid var(--borda)}
.at-aba{flex:1;padding:9px 6px;border:none;background:transparent;color:var(--texto-suave);font:inherit;font-size:13px;font-weight:600;cursor:pointer;border-bottom:2px solid transparent}
.at-aba:hover{background:var(--superficie-2)}
.at-aba.on{color:var(--texto);border-bottom-color:var(--acento)}
.at-remetente{display:block;font-size:12px;font-weight:700;margin-bottom:2px;line-height:1.2}
.at-conversas{overflow-y:auto;flex:1;min-height:0}
.at-vazio-lista{padding:28px 16px;text-align:center;color:var(--texto-suave);font-size:13px}
.at-item{display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:10px 12px;border:none;border-bottom:1px solid var(--borda);background:transparent;cursor:pointer;color:inherit;font:inherit}
.at-item:hover{background:var(--superficie-2)}
.at-item.sel{background:var(--superficie-2)}
.at-item-corpo{min-width:0;flex:1}
.at-item-linha{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.at-item-nome{font-weight:600;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.at-item-hora{font-size:11px;color:var(--texto-suave);white-space:nowrap;flex-shrink:0}
.at-item-preview{font-size:13px;color:var(--texto-suave);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.at-badge{background:#16a34a;color:#fff;border-radius:999px;font-size:11px;font-weight:700;padding:0 7px;line-height:18px;min-width:18px;text-align:center;flex-shrink:0}

.at-thread{display:flex;flex-direction:column;min-height:0}
.at-thread-topo{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--borda)}
.at-av-btn{border:none;background:none;padding:0;border-radius:50%;line-height:0;flex-shrink:0}
.at-foto-overlay{position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:60;cursor:zoom-out;padding:24px}
.at-foto-grande{max-width:min(90vw,520px);max-height:90vh;border-radius:14px;box-shadow:0 12px 50px rgba(0,0,0,.55);cursor:default}
.at-thread-nome{font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.at-thread-cel{font-size:12.5px;color:var(--texto-suave)}
.at-voltar{display:none;background:none;border:none;color:var(--texto);font-size:24px;cursor:pointer;line-height:1;padding:0 4px}

.at-mensagens{flex:1;overflow-y:auto;min-height:0;padding:16px 22px;display:flex;flex-direction:column;gap:2px;background:#0b141a;position:relative}
:root[data-theme='light'] .at-mensagens{background:#efeae2}
.at-antigas{align-self:center;margin-bottom:10px;border:1px solid var(--borda);background:var(--superficie-2);color:var(--texto);border-radius:999px;padding:5px 14px;font-size:12.5px;cursor:pointer}
.at-antigas:hover{background:var(--superficie)}
.at-antigas:disabled{opacity:.6;cursor:default}
.at-drop{position:absolute;inset:10px;background:rgba(0,0,0,.5);border:3px dashed rgba(255,255,255,.65);border-radius:12px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:18px;font-weight:600;pointer-events:none;z-index:5}
.at-sep{display:flex;justify-content:center;margin:14px 0 10px}
.at-sep span{font-size:11.5px;color:#e9edef;background:rgba(0,0,0,.35);padding:3px 12px;border-radius:999px}
:root[data-theme='light'] .at-sep span{color:#54656f;background:rgba(255,255,255,.85)}
.at-balao-linha{display:flex;align-items:flex-end;gap:7px;margin-top:3px}
.at-balao-linha.agrupada{margin-top:1px}
.at-balao-linha.saida{justify-content:flex-end}
.at-av-vazio{width:26px;flex-shrink:0}
.at-balao{max-width:64%;border-radius:12px;padding:7px 11px 5px;font-size:14px;line-height:1.42;box-shadow:0 1px 1px rgba(0,0,0,.13)}
.at-balao.entrada{background:#202c33;color:#e9edef;border-bottom-left-radius:4px}
.at-balao.saida{background:#005c4b;color:#e9edef;border-bottom-right-radius:4px}
:root[data-theme='light'] .at-balao.entrada{background:#ffffff;color:#111b21}
:root[data-theme='light'] .at-balao.saida{background:#d9fdd3;color:#111b21}
.at-balao a{color:inherit}
.at-texto{white-space:pre-wrap;word-break:break-word}
.at-balao-meta{display:block;text-align:right;font-size:10.5px;opacity:.7;margin-top:2px}
.at-ticks{display:inline-block;vertical-align:-1px;margin-left:3px}
.at-ticks.lido{color:#53bdeb}
.at-tick-erro{color:#ffcdd2}
:root[data-theme='light'] .at-tick-erro{color:#b23b2a}
.at-img{border-radius:8px;display:block}
.at-audio{display:block;max-width:240px;margin:2px 0}
.at-video{max-width:260px;border-radius:8px;display:block}
.at-doc{color:inherit;text-decoration:underline;display:inline-block}
.at-indisponivel{opacity:.8}
.at-balao{position:relative}

/* Marcadores de mensagem */
.at-balao.apagada{opacity:.85}
.at-apagada-txt{font-style:italic;opacity:.8}
.at-editada{font-style:italic;opacity:.75;margin-right:6px}
.at-encaminhada{font-size:12px;font-style:italic;opacity:.7;margin-bottom:2px;display:flex;align-items:center;gap:3px}
.at-citacao{border-left:3px solid rgba(255,255,255,.45);background:rgba(0,0,0,.18);border-radius:5px;padding:4px 8px;margin-bottom:4px;display:flex;flex-direction:column;gap:1px;max-width:100%}
:root[data-theme='light'] .at-citacao{border-left-color:#06cf9c;background:rgba(0,0,0,.05)}
.at-citacao-autor{font-size:12px;font-weight:700;color:#53bdeb}
:root[data-theme='light'] .at-citacao-autor{color:#027eb5}
.at-citacao-txt{font-size:12.5px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* Menu de ações (responder/encaminhar/apagar). O balão com menu aberto sobe no
   empilhamento para o menu não ficar atrás das mensagens seguintes. */
.at-balao-linha.menu-aberto{position:relative;z-index:20}
.at-acoes{position:absolute;top:2px;z-index:3}
.at-acoes.dir{right:2px}
.at-acoes.esq{left:2px}
.at-acoes-btn{opacity:.45;border:none;background:rgba(0,0,0,.28);color:#e9edef;width:24px;height:21px;border-radius:5px;cursor:pointer;font-size:14px;line-height:1;display:flex;align-items:center;justify-content:center;transition:opacity .12s}
.at-balao:hover .at-acoes-btn{opacity:1}
.at-acoes-btn:hover{background:rgba(0,0,0,.5)}
:root[data-theme='light'] .at-acoes-btn{background:rgba(0,0,0,.14);color:#111b21}
/* Abre para CIMA: evita o menu ser cortado pelo rodapé da área de mensagens. */
.at-acoes-menu{position:absolute;bottom:26px;min-width:184px;background:var(--superficie);border:1px solid var(--borda);border-radius:9px;box-shadow:0 8px 24px rgba(0,0,0,.28);padding:5px;display:flex;flex-direction:column;gap:1px;z-index:30}
.at-acoes.dir .at-acoes-menu{right:0}
.at-acoes.esq .at-acoes-menu{left:0}
.at-acoes-menu button{border:none;background:transparent;color:var(--texto);text-align:left;padding:9px 11px;border-radius:6px;cursor:pointer;font:inherit;font-size:13.5px;white-space:nowrap}
.at-acoes-menu button:hover{background:var(--superficie-2)}
.at-acoes-menu button.perigo{color:var(--perigo)}

/* Barra de resposta acima do compositor */
.at-resp-bar{display:flex;align-items:center;gap:10px;padding:8px 14px;border-top:1px solid var(--borda);background:var(--superficie-2)}
.at-resp-info{flex:1;min-width:0;border-left:3px solid var(--acento);padding-left:8px;display:flex;flex-direction:column;gap:1px}
.at-resp-autor{font-size:12.5px;font-weight:700;color:var(--acento)}
.at-resp-txt{font-size:13px;color:var(--texto-suave);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.at-resp-x{border:none;background:transparent;color:var(--texto-suave);cursor:pointer;font-size:16px;padding:4px 8px;border-radius:6px;flex-shrink:0}
.at-resp-x:hover{background:var(--superficie)}

/* Modal de encaminhar */
.at-fwd-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:70;padding:20px}
.at-fwd{width:420px;max-width:100%;max-height:80vh;background:var(--superficie);border:1px solid var(--borda);border-radius:14px;display:flex;flex-direction:column;overflow:hidden}
.at-fwd-topo{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--borda)}
.at-fwd-preview{padding:8px 16px;font-size:13px;color:var(--texto-suave);border-bottom:1px solid var(--borda);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.at-fwd .at-busca{margin:10px 16px}
.at-fwd-lista{overflow-y:auto;flex:1;padding:0 8px 10px}
.at-fwd-item{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:9px 10px;border:none;border-radius:8px;background:transparent;cursor:pointer;color:inherit;font:inherit}
.at-fwd-item:hover{background:var(--superficie-2)}
.at-fwd-nome{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.at-emojis{display:flex;flex-wrap:wrap;gap:2px;padding:8px 12px;border-top:1px solid var(--borda);max-height:150px;overflow-y:auto;background:var(--superficie)}
.at-emoji{border:none;background:transparent;cursor:pointer;font-size:22px;padding:5px;border-radius:8px;line-height:1}
.at-emoji:hover{background:rgba(134,150,160,.18)}
.at-compor{display:flex;gap:4px;align-items:center;padding:8px 12px;border-top:1px solid var(--borda);background:var(--superficie)}
.at-ico{width:42px;height:42px;flex-shrink:0;border:none;background:transparent;color:#8696a0;cursor:pointer;font-size:21px;border-radius:50%;display:flex;align-items:center;justify-content:center}
.at-ico:hover{background:rgba(134,150,160,.18)}
:root[data-theme='light'] .at-ico{color:#54656f}
.at-campo{flex:1;display:flex;align-items:flex-end;background:#2a3942;border-radius:10px;margin:0 4px}
:root[data-theme='light'] .at-campo{background:#fff;border:1px solid var(--borda)}
.at-campo textarea{flex:1;resize:none;max-height:120px;min-height:42px;border:none;background:transparent;color:var(--texto);font:inherit;font-size:14.5px;padding:11px 14px;outline:none}
.at-send{width:44px;height:44px;flex-shrink:0;border:none;background:transparent;color:#8696a0;cursor:pointer;font-size:20px;border-radius:50%;display:flex;align-items:center;justify-content:center}
.at-send:hover{background:rgba(134,150,160,.18)}
.at-send.ativo{color:var(--acento)}
.at-send.ativo:disabled{opacity:.5}
.at-send.gravando{color:#fff;background:var(--perigo);animation:atpulse 1s infinite}
:root[data-theme='light'] .at-send{color:#54656f}
@keyframes atpulse{0%,100%{opacity:1}50%{opacity:.6}}

.at-empty{margin:auto;text-align:center;color:var(--texto-suave);display:flex;flex-direction:column;align-items:center;gap:10px}
.at-empty-icone{font-size:48px;opacity:.5}
.at-novo-wrap{display:flex;flex-direction:column;min-height:0}
.at-novo-form{padding:24px;max-width:460px;display:flex;flex-direction:column;gap:16px}
.at-novo-form label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--texto-suave)}
.at-novo-form input,.at-novo-form textarea{border-radius:10px;padding:10px 12px;border:1px solid var(--borda);background:var(--fundo);color:var(--texto);font:inherit;font-size:14px}

@media (max-width:760px){
  .at-full{margin-top:-28px}
  .at-card{grid-template-columns:1fr}
  .at-card .at-thread{display:none}
  .at-card.at-aberto .at-list{display:none}
  .at-card.at-aberto .at-thread{display:flex}
  .at-voltar{display:block}
}
`;
