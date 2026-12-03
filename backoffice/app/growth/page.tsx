'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import { Protegido } from '../componentes/Protegido';

interface Grupo {
  id: string;
  codigo: string;
  nome: string | null;
  jid: string | null;
  membros: number | null;
  dentro: boolean;
  obs: string | null;
  link: string;
  atualizadoEm: string;
}

export default function PaginaGrowth() {
  return (
    <Protegido>
      <Growth />
    </Protegido>
  );
}

function Growth() {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [conectado, setConectado] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [link, setLink] = useState('');
  const [adicionando, setAdicionando] = useState(false);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [lote, setLote] = useState('');
  const [enviandoLote, setEnviandoLote] = useState(false);
  const [mostrarLote, setMostrarLote] = useState(false);
  const [aba, setAba] = useState<'grupos' | 'leads'>('grupos');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await api<{ grupos: Grupo[]; conectado: boolean }>('/api/admin/whatsapp/growth/grupos');
      setGrupos(r.grupos);
      setConectado(r.conectado);
    } catch {
      /* ignore */
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const trocar = (g: Grupo) => setGrupos((prev) => prev.map((x) => (x.id === g.id ? g : x)));

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const l = link.trim();
    if (!l || adicionando) return;
    setAdicionando(true);
    try {
      const r = await api<{ grupo: Grupo; jaExistia?: boolean }>('/api/admin/whatsapp/growth/grupos', {
        metodo: 'POST',
        corpo: { link: l },
      });
      setLink('');
      setGrupos((prev) => {
        const outras = prev.filter((x) => x.id !== r.grupo.id);
        return [r.grupo, ...outras];
      });
      if (r.jaExistia) alert('Esse grupo já estava na lista.');
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao adicionar');
    } finally {
      setAdicionando(false);
    }
  }

  async function adicionarLote() {
    const t = lote.trim();
    if (!t || enviandoLote) return;
    setEnviandoLote(true);
    try {
      const r = await api<{ grupos: Grupo[]; adicionados: number; jaExistiam: number }>(
        '/api/admin/whatsapp/growth/grupos/lote',
        { metodo: 'POST', corpo: { texto: t } }
      );
      setGrupos(r.grupos);
      setLote('');
      setMostrarLote(false);
      alert(`${r.adicionados} grupo(s) adicionado(s)` + (r.jaExistiam ? `, ${r.jaExistiam} já estava(m) na lista.` : '.'));
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao adicionar os links');
    } finally {
      setEnviandoLote(false);
    }
  }

  async function acao(id: string, caminho: string, confirmar?: string) {
    if (confirmar && !window.confirm(confirmar)) return;
    setAcaoId(id);
    try {
      const r = await api<{ grupo: Grupo }>(`/api/admin/whatsapp/growth/grupos/${id}/${caminho}`, { metodo: 'POST' });
      trocar(r.grupo);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha na ação');
    } finally {
      setAcaoId(null);
    }
  }

  async function remover(id: string) {
    if (!window.confirm('Remover este grupo da lista? (não sai do grupo — use "Sair" antes, se quiser)')) return;
    setAcaoId(id);
    try {
      await api(`/api/admin/whatsapp/growth/grupos/${id}`, { metodo: 'DELETE' });
      setGrupos((prev) => prev.filter((x) => x.id !== id));
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao remover');
    } finally {
      setAcaoId(null);
    }
  }

  const dentro = grupos.filter((g) => g.dentro).length;

  return (
    <div className="gr-wrap">
      <style>{CSS}</style>
      <header className="gr-topo">
        <div>
          <h1>Growth — Grupos de WhatsApp</h1>
          <p className="gr-sub">
            Entre e saia de grupos pelo número do Atendimento, 1 clique por vez. Os grupos em que você está aparecem
            também na aba <strong>Grupos</strong> do Atendimento.
          </p>
        </div>
        <div className="gr-status">
          <span className="gr-pill" data-on={conectado}>
            <span className="gr-dot" /> {conectado ? 'WhatsApp conectado' : 'desconectado'}
          </span>
          <span className="gr-contagem">
            {dentro} dentro · {grupos.length} na lista
          </span>
        </div>
      </header>

      <div className="gr-abas">
        <button className={`gr-aba${aba === 'grupos' ? ' on' : ''}`} onClick={() => setAba('grupos')}>
          Grupos
        </button>
        <button className={`gr-aba${aba === 'leads' ? ' on' : ''}`} onClick={() => setAba('leads')}>
          Leads
        </button>
      </div>

      {aba === 'grupos' && (
        <>
      <form className="gr-add" onSubmit={adicionar}>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="Cole o link de convite: https://chat.whatsapp.com/…"
          aria-label="Link de convite do grupo"
        />
        <button disabled={!link.trim() || adicionando}>{adicionando ? 'Adicionando…' : 'Adicionar'}</button>
      </form>

      <div className="gr-lote">
        <button type="button" className="gr-lote-toggle" onClick={() => setMostrarLote((v) => !v)}>
          {mostrarLote ? '− Fechar' : '+ Colar vários de uma vez'}
        </button>
        {mostrarLote && (
          <div className="gr-lote-box">
            <textarea
              value={lote}
              onChange={(e) => setLote(e.target.value)}
              placeholder="Cole vários links chat.whatsapp.com — um por linha (ou separados por espaço/vírgula)"
              rows={5}
            />
            <div className="gr-lote-rodape">
              <span className="gr-lote-dica">Só adiciona à lista — entrar continua 1 clique por grupo.</span>
              <button className="gr-lote-add" disabled={!lote.trim() || enviandoLote} onClick={adicionarLote}>
                {enviandoLote ? 'Adicionando…' : 'Adicionar todos'}
              </button>
            </div>
          </div>
        )}
      </div>

      {!conectado && (
        <div className="gr-aviso">
          WhatsApp desconectado — conecte em <strong>Configurações › WhatsApp</strong> para entrar/sair e ler o nº de
          participantes.
        </div>
      )}

      <div className="gr-nota">
        ⚠️ Entrar em muitos grupos em sequência é o que mais gera bloqueio do número. Vá devagar — poucos por dia. Entre,
        leia e ajude de verdade; não dispare mensagem automática.
      </div>

      {carregando ? (
        <div className="gr-vazio">Carregando…</div>
      ) : grupos.length === 0 ? (
        <div className="gr-vazio">Nenhum grupo ainda. Cole um link de convite acima para começar.</div>
      ) : (
        <div className="gr-tabela-rolagem">
          <table className="gr-tabela">
            <thead>
              <tr>
                <th>Grupo</th>
                <th className="num">Membros</th>
                <th>Status</th>
                <th className="acoes">Ações</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const ocupado = acaoId === g.id;
                return (
                  <tr key={g.id}>
                    <td>
                      <div className="gr-nome">{g.nome || '(sem nome ainda)'}</div>
                      <a className="gr-link" href={g.link} target="_blank" rel="noreferrer">
                        {g.link.replace('https://', '')}
                      </a>
                    </td>
                    <td className="num">{g.membros ?? '—'}</td>
                    <td>
                      <span className={`gr-badge ${g.dentro ? 'on' : 'off'}`}>{g.dentro ? 'Dentro' : 'Fora'}</span>
                    </td>
                    <td className="acoes">
                      {g.dentro ? (
                        <button
                          className="gr-btn perigo"
                          disabled={ocupado || !conectado}
                          onClick={() => acao(g.id, 'sair', `Sair do grupo "${g.nome || g.codigo}"?`)}
                        >
                          {ocupado ? '…' : 'Sair'}
                        </button>
                      ) : (
                        <button
                          className="gr-btn primario"
                          disabled={ocupado || !conectado}
                          onClick={() => acao(g.id, 'entrar')}
                        >
                          {ocupado ? 'Entrando…' : 'Entrar'}
                        </button>
                      )}
                      <button className="gr-btn" disabled={ocupado || !conectado} onClick={() => acao(g.id, 'atualizar')}>
                        Atualizar
                      </button>
                      <button className="gr-btn" disabled={ocupado} onClick={() => remover(g.id)}>
                        Remover
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
        </>
      )}
      {aba === 'leads' && <Leads conectado={conectado} />}
    </div>
  );
}

interface Lead {
  id: string;
  numero: string | null;
  nome: string | null;
  grupoNome: string | null;
  salvoAgenda: boolean;
  convertido: boolean;
  usuarioId: string | null;
  nomeAgenda: string;
}

function Leads({ conectado }: { conectado: boolean }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [info, setInfo] = useState({ total: 0, salvos: 0, semNumero: 0 });
  const [carregando, setCarregando] = useState(true);
  const [capturando, setCapturando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await api<{ leads: Lead[]; total: number; salvos: number; semNumero: number }>(
        '/api/admin/whatsapp/growth/leads?limite=300'
      );
      setLeads(r.leads);
      setInfo({ total: r.total, salvos: r.salvos, semNumero: r.semNumero });
    } catch {
      /* ignore */
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function capturar() {
    if (capturando) return;
    setCapturando(true);
    try {
      const r = await api<{ novos: number; grupos: number; total: number }>(
        '/api/admin/whatsapp/growth/leads/capturar',
        { metodo: 'POST' }
      );
      alert(`${r.novos} novo(s) lead(s) de ${r.grupos} grupo(s). Total agora: ${r.total}.`);
      await carregar();
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao capturar contatos');
    } finally {
      setCapturando(false);
    }
  }

  async function salvarAgenda() {
    if (salvando) return;
    setSalvando(true);
    try {
      const r = await api<{ salvos: number; tentados: number; restantes: number }>(
        '/api/admin/whatsapp/growth/leads/salvar-agenda',
        { metodo: 'POST', corpo: { limite: 10 } }
      );
      alert(`${r.salvos}/${r.tentados} salvos na agenda. Faltam ${r.restantes} com número.`);
      await carregar();
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao salvar na agenda');
    } finally {
      setSalvando(false);
    }
  }

  async function sincronizar() {
    if (sincronizando) return;
    setSincronizando(true);
    try {
      const r = await api<{ convertidos: number; regravados: number; analisados: number }>(
        '/api/admin/whatsapp/growth/leads/sincronizar-conversoes',
        { metodo: 'POST' }
      );
      alert(`${r.convertidos} lead(s) convertido(s) em cliente (de ${r.analisados} analisados). ${r.regravados} contato(s) regravado(s) como CLIENTE.`);
      await carregar();
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao sincronizar conversões');
    } finally {
      setSincronizando(false);
    }
  }

  return (
    <div>
      <div className="gr-nota">
        Captura os participantes dos grupos em que você está e guarda como lead. Gravar na agenda vai <strong>devagar</strong>{' '}
        (~3s cada, 10 por vez) de propósito — escrita na conta é o que mais arrisca bloqueio. Participantes com privacidade
        (LID) entram sem número e não vão pra agenda.
      </div>
      <div className="gr-leads-acoes">
        <button className="gr-btn primario" disabled={!conectado || capturando} onClick={capturar}>
          {capturando ? 'Capturando…' : 'Capturar contatos dos grupos'}
        </button>
        <button className="gr-btn" disabled={!conectado || salvando} onClick={salvarAgenda}>
          {salvando ? 'Salvando…' : 'Salvar próximos 10 na agenda'}
        </button>
        <button className="gr-btn" disabled={sincronizando} onClick={sincronizar}>
          {sincronizando ? 'Sincronizando…' : 'Sincronizar conversões'}
        </button>
        <span className="gr-contagem">
          {info.total} leads · {info.salvos} na agenda · {info.semNumero} sem número
        </span>
      </div>
      {carregando ? (
        <div className="gr-vazio">Carregando…</div>
      ) : leads.length === 0 ? (
        <div className="gr-vazio">Nenhum lead ainda. Clique em “Capturar contatos dos grupos”.</div>
      ) : (
        <div className="gr-tabela-rolagem">
          <table className="gr-tabela">
            <thead>
              <tr>
                <th>Nome na agenda</th>
                <th>Número</th>
                <th>Grupo</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td>
                    <div className="gr-nome">{l.nomeAgenda}</div>
                  </td>
                  <td>{l.numero ? `+${l.numero}` : <span className="gr-link">sem número (privado)</span>}</td>
                  <td>{l.grupoNome || '—'}</td>
                  <td>
                    {l.convertido ? (
                      <span className="gr-badge conv">Convertido</span>
                    ) : (
                      <span className={`gr-badge ${l.salvoAgenda ? 'on' : 'off'}`}>
                        {l.salvoAgenda ? 'Na agenda' : 'Pendente'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const CSS = `
.gr-wrap{max-width:980px;margin:0 auto;padding:4px 0 40px}
.gr-topo{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:18px}
.gr-topo h1{font-size:22px;margin:0 0 4px}
.gr-sub{color:var(--texto-suave);font-size:13.5px;margin:0;max-width:620px;line-height:1.5}
.gr-status{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.gr-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:3px 10px;border-radius:999px;border:1px solid var(--borda);color:var(--texto-suave)}
.gr-pill .gr-dot{width:7px;height:7px;border-radius:50%;background:var(--texto-suave)}
.gr-pill[data-on="true"]{color:#16a34a;border-color:rgba(22,163,74,.35)}
.gr-pill[data-on="true"] .gr-dot{background:#16a34a}
.gr-contagem{font-size:12px;color:var(--texto-suave)}
.gr-abas{display:flex;gap:4px;border-bottom:1px solid var(--borda);margin-bottom:16px}
.gr-aba{padding:8px 16px;border:none;background:transparent;color:var(--texto-suave);font:inherit;font-size:14px;font-weight:600;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
.gr-aba:hover{color:var(--texto)}
.gr-aba.on{color:var(--texto);border-bottom-color:var(--acento)}
.gr-leads-acoes{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px}
.gr-add{display:flex;gap:8px;margin-bottom:14px}
.gr-add input{flex:1;padding:10px 14px;border-radius:9px;border:1px solid var(--borda);background:var(--superficie,#fff);color:var(--texto);font:inherit;font-size:14px}
.gr-add button{padding:10px 18px;border-radius:9px;border:none;background:var(--acento);color:#10220a;font:inherit;font-weight:700;font-size:14px;cursor:pointer}
.gr-add button:disabled{opacity:.5;cursor:default}
.gr-lote{margin:-6px 0 14px}
.gr-lote-toggle{background:none;border:none;color:var(--acento,#5b8def);font:inherit;font-size:13px;font-weight:600;cursor:pointer;padding:2px 0}
.gr-lote-box{margin-top:8px}
.gr-lote-box textarea{width:100%;padding:10px 14px;border-radius:9px;border:1px solid var(--borda);background:var(--superficie,#fff);color:var(--texto);font:inherit;font-size:13.5px;resize:vertical}
.gr-lote-rodape{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;flex-wrap:wrap}
.gr-lote-dica{font-size:12px;color:var(--texto-suave)}
.gr-lote-add{padding:9px 16px;border-radius:9px;border:none;background:var(--acento);color:#10220a;font:inherit;font-weight:700;font-size:13.5px;cursor:pointer}
.gr-lote-add:disabled{opacity:.5;cursor:default}
.gr-aviso{background:rgba(220,38,38,.1);border:1px solid rgba(220,38,38,.3);color:var(--texto);border-radius:9px;padding:10px 14px;font-size:13px;margin-bottom:12px}
.gr-nota{background:var(--superficie-2,rgba(0,0,0,.04));border:1px solid var(--borda);border-radius:9px;padding:10px 14px;font-size:12.5px;color:var(--texto-suave);margin-bottom:18px;line-height:1.5}
.gr-vazio{padding:40px 16px;text-align:center;color:var(--texto-suave);font-size:14px}
.gr-tabela-rolagem{overflow-x:auto;border:1px solid var(--borda);border-radius:12px}
.gr-tabela{width:100%;border-collapse:collapse;font-size:14px;min-width:620px}
.gr-tabela th{text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--texto-suave);padding:11px 14px;border-bottom:1px solid var(--borda);font-weight:600}
.gr-tabela th.num,.gr-tabela td.num{text-align:center}
.gr-tabela th.acoes,.gr-tabela td.acoes{text-align:right;white-space:nowrap}
.gr-tabela td{padding:12px 14px;border-bottom:1px solid var(--borda);vertical-align:middle}
.gr-tabela tr:last-child td{border-bottom:none}
.gr-nome{font-weight:600}
.gr-link{font-size:12px;color:var(--texto-suave);text-decoration:none}
.gr-link:hover{text-decoration:underline}
.gr-badge{font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:999px}
.gr-badge.on{background:rgba(22,163,74,.15);color:#16a34a}
.gr-badge.off{background:var(--superficie-2,rgba(0,0,0,.06));color:var(--texto-suave)}
.gr-badge.conv{background:rgba(59,130,246,.16);color:#3b82f6}
.gr-btn{margin-left:6px;padding:6px 12px;border-radius:7px;border:1px solid var(--borda);background:transparent;color:var(--texto);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.gr-btn:hover:not(:disabled){background:var(--superficie-2,rgba(0,0,0,.05))}
.gr-btn:disabled{opacity:.45;cursor:default}
.gr-btn.primario{background:var(--acento);color:#10220a;border-color:var(--acento)}
.gr-btn.perigo{color:#dc2626;border-color:rgba(220,38,38,.4)}
@media (max-width:620px){
  .gr-wrap{padding:4px 0 32px}
}
`;
