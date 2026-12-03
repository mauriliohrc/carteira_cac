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
  const [aba, setAba] = useState<'grupos' | 'leads' | 'campanhas'>('grupos');
  const [leadsSel, setLeadsSel] = useState<Set<string>>(new Set());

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
        <button className={`gr-aba${aba === 'campanhas' ? ' on' : ''}`} onClick={() => setAba('campanhas')}>
          Campanhas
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
      {aba === 'leads' && (
        <Leads conectado={conectado} sel={leadsSel} setSel={setLeadsSel} onIrCampanhas={() => setAba('campanhas')} />
      )}
      {aba === 'campanhas' && <Campanhas conectado={conectado} selecionados={leadsSel} />}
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
  jaAbordado: boolean;
}

function Leads({
  conectado,
  sel,
  setSel,
  onIrCampanhas,
}: {
  conectado: boolean;
  sel: Set<string>;
  setSel: React.Dispatch<React.SetStateAction<Set<string>>>;
  onIrCampanhas: () => void;
}) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [info, setInfo] = useState({ total: 0, salvos: 0, semNumero: 0 });
  const [carregando, setCarregando] = useState(true);
  const [capturando, setCapturando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [addNome, setAddNome] = useState('');
  const [addNumero, setAddNumero] = useState('');
  const [addLoading, setAddLoading] = useState(false);
  const [csv, setCsv] = useState('');
  const [impLoading, setImpLoading] = useState(false);
  const [mostrarAdd, setMostrarAdd] = useState(false);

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

  async function adicionarManual() {
    const num = addNumero.trim();
    if (!num || addLoading) return;
    setAddLoading(true);
    try {
      const r = await api<{ jaExistia?: boolean }>('/api/admin/whatsapp/growth/leads', {
        metodo: 'POST',
        corpo: { nome: addNome, numero: num },
      });
      setAddNome('');
      setAddNumero('');
      await carregar();
      if (r.jaExistia) alert('Esse número já estava nos leads.');
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao adicionar');
    } finally {
      setAddLoading(false);
    }
  }

  async function importarCsv() {
    const t = csv.trim();
    if (!t || impLoading) return;
    setImpLoading(true);
    try {
      const r = await api<{ adicionados: number; jaExistiam: number }>('/api/admin/whatsapp/growth/leads/importar', {
        metodo: 'POST',
        corpo: { texto: t },
      });
      setCsv('');
      await carregar();
      alert(`${r.adicionados} adicionado(s)` + (r.jaExistiam ? `, ${r.jaExistiam} já existiam.` : '.'));
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao importar');
    } finally {
      setImpLoading(false);
    }
  }

  function toggle(id: string) {
    setSel((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function toggleTodos() {
    setSel((prev) => {
      const ids = leads.map((l) => l.id);
      const jaTodos = ids.length > 0 && ids.every((id) => prev.has(id));
      const n = new Set(prev);
      ids.forEach((id) => (jaTodos ? n.delete(id) : n.add(id)));
      return n;
    });
  }
  const todosMarcados = leads.length > 0 && leads.every((l) => sel.has(l.id));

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
        {sel.size > 0 && (
          <button className="gr-btn primario" onClick={onIrCampanhas}>
            Criar campanha com {sel.size} selecionado(s) →
          </button>
        )}
        <span className="gr-contagem">
          {info.total} leads · {info.salvos} na agenda · {info.semNumero} sem número
        </span>
      </div>

      <div className="gr-lote">
        <button type="button" className="gr-lote-toggle" onClick={() => setMostrarAdd((v) => !v)}>
          {mostrarAdd ? '− Fechar' : '+ Adicionar lead manualmente / importar CSV'}
        </button>
        {mostrarAdd && (
          <div className="gr-lote-box">
            <div className="gr-addlead-row">
              <input placeholder="Nome (opcional)" value={addNome} onChange={(e) => setAddNome(e.target.value)} />
              <input
                placeholder="Número com DDD (ex.: 11999998888)"
                value={addNumero}
                onChange={(e) => setAddNumero(e.target.value)}
              />
              <button className="gr-btn primario" disabled={!addNumero.trim() || addLoading} onClick={adicionarManual}>
                {addLoading ? 'Adicionando…' : 'Adicionar'}
              </button>
            </div>
            <textarea
              rows={4}
              placeholder="Ou cole uma lista (CSV) — um por linha: nome,numero (ou só o número)"
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
            />
            <div className="gr-lote-rodape">
              <span className="gr-lote-dica">Aceita “nome,numero” ou só números. Dedupe automático.</span>
              <button className="gr-lote-add" disabled={!csv.trim() || impLoading} onClick={importarCsv}>
                {impLoading ? 'Importando…' : 'Importar CSV'}
              </button>
            </div>
          </div>
        )}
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
                <th className="gr-check">
                  <input type="checkbox" checked={todosMarcados} onChange={toggleTodos} aria-label="Selecionar todos" />
                </th>
                <th>Nome na agenda</th>
                <th>Número</th>
                <th>Grupo</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td className="gr-check">
                    <input type="checkbox" checked={sel.has(l.id)} onChange={() => toggle(l.id)} aria-label="Selecionar lead" />
                  </td>
                  <td>
                    <div className="gr-nome">
                      {l.nomeAgenda}
                      {l.jaAbordado && <span className="gr-flag">já abordado</span>}
                    </div>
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

interface ContagensCamp {
  total: number;
  pendente: number;
  enviada1: number;
  enviada2: number;
  concluido: number;
  encerrado: number;
  erro: number;
}
interface Campanha {
  id: string;
  nome: string | null;
  intervaloMin: number;
  status: string;
  ultimoEnvioEm: string | null;
  criadoEm: string;
  contagens: ContagensCamp;
}

function Campanhas({ conectado, selecionados }: { conectado: boolean; selecionados: Set<string> }) {
  const [lista, setLista] = useState<Campanha[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [criando, setCriando] = useState(false);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [msg1, setMsg1] = useState('');
  const [msg2, setMsg2] = useState('');
  const [msg3, setMsg3] = useState('');
  const [intervalo, setIntervalo] = useState(10);
  const [segmento, setSegmento] = useState(selecionados.size > 0 ? 'selecionados' : 'com-numero');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await api<{ campanhas: Campanha[] }>('/api/admin/whatsapp/growth/campanhas');
      setLista(r.campanhas);
    } catch {
      /* ignore */
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (criando) return;
    if (!msg1.trim() || !msg2.trim() || !msg3.trim()) {
      alert('Preencha as 3 mensagens.');
      return;
    }
    setCriando(true);
    try {
      const corpo =
        segmento === 'selecionados'
          ? { nome, msg1, msg2, msg3, intervaloMin: intervalo, leadIds: [...selecionados] }
          : { nome, msg1, msg2, msg3, intervaloMin: intervalo, segmento };
      await api('/api/admin/whatsapp/growth/campanhas', { metodo: 'POST', corpo });
      setNome('');
      setMsg1('');
      setMsg2('');
      setMsg3('');
      await carregar();
      alert('Campanha criada como rascunho. Revise e clique em Ativar para começar o envio.');
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao criar a campanha');
    } finally {
      setCriando(false);
    }
  }

  async function mudarStatus(id: string, status: string) {
    setAcaoId(id);
    try {
      await api(`/api/admin/whatsapp/growth/campanhas/${id}/status`, { metodo: 'POST', corpo: { status } });
      await carregar();
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao mudar status');
    } finally {
      setAcaoId(null);
    }
  }

  async function excluir(id: string) {
    if (!window.confirm('Excluir esta campanha? (não desfaz os envios já feitos)')) return;
    setAcaoId(id);
    try {
      await api(`/api/admin/whatsapp/growth/campanhas/${id}`, { metodo: 'DELETE' });
      await carregar();
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao excluir');
    } finally {
      setAcaoId(null);
    }
  }

  return (
    <div>
      <div className="gr-nota">
        Campanha de 3 mensagens para <strong>lista consentida</strong>: a msg 1 sai em gotejamento (1 a cada X min);
        quando a pessoa responde, vai a msg 2; se ela confirmar, a msg 3 (o link). Para sozinha em quem não responde ou
        diz “não/sair”.
      </div>

      <form className="gr-camp-form" onSubmit={criar}>
        <input placeholder="Nome da campanha (opcional)" value={nome} onChange={(e) => setNome(e.target.value)} />
        <textarea placeholder="Mensagem 1 — a abertura" rows={2} value={msg1} onChange={(e) => setMsg1(e.target.value)} />
        <textarea
          placeholder="Mensagem 2 — enviada quando a pessoa responder"
          rows={3}
          value={msg2}
          onChange={(e) => setMsg2(e.target.value)}
        />
        <textarea
          placeholder="Mensagem 3 — enviada quando confirmar (ex.: o link)"
          rows={2}
          value={msg3}
          onChange={(e) => setMsg3(e.target.value)}
        />
        <div className="gr-camp-linha">
          <label>
            Intervalo (min)
            <input
              type="number"
              min={1}
              value={intervalo}
              onChange={(e) => setIntervalo(Math.max(1, Number(e.target.value) || 10))}
            />
          </label>
          <label>
            Público
            <select value={segmento} onChange={(e) => setSegmento(e.target.value)}>
              {selecionados.size > 0 && (
                <option value="selecionados">Selecionados na aba Leads ({selecionados.size})</option>
              )}
              <option value="com-numero">Todos os leads com número</option>
              <option value="nao-convertidos">Só não-clientes</option>
              <option value="convertidos">Só clientes</option>
            </select>
          </label>
          <button className="gr-btn primario" disabled={criando}>
            {criando ? 'Criando…' : 'Criar campanha'}
          </button>
        </div>
      </form>

      {carregando ? (
        <div className="gr-vazio">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="gr-vazio">Nenhuma campanha ainda. Crie uma acima.</div>
      ) : (
        <div className="gr-camp-lista">
          {lista.map((c) => (
            <div key={c.id} className="gr-camp-card">
              <div className="gr-camp-topo">
                <div>
                  <div className="gr-nome">{c.nome || 'Campanha sem nome'}</div>
                  <div className="gr-link">
                    intervalo {c.intervaloMin} min · {c.contagens.total} alvos
                  </div>
                </div>
                <span className={`gr-badge ${c.status === 'ATIVA' ? 'on' : c.status === 'CONCLUIDA' ? 'conv' : 'off'}`}>
                  {c.status}
                </span>
              </div>
              <div className="gr-camp-metricas">
                <span>⏳ {c.contagens.pendente} pendentes</span>
                <span>➊ {c.contagens.enviada1} abordados</span>
                <span>➋ {c.contagens.enviada2} responderam</span>
                <span>✅ {c.contagens.concluido} com link</span>
                <span>⛔ {c.contagens.encerrado} encerrados</span>
                {c.contagens.erro > 0 && <span>⚠ {c.contagens.erro} erro</span>}
              </div>
              <div className="gr-camp-acoes">
                {c.status === 'ATIVA' ? (
                  <button className="gr-btn" disabled={acaoId === c.id} onClick={() => mudarStatus(c.id, 'PAUSADA')}>
                    Pausar
                  </button>
                ) : c.status !== 'CONCLUIDA' ? (
                  <button
                    className="gr-btn primario"
                    disabled={acaoId === c.id || !conectado}
                    onClick={() => mudarStatus(c.id, 'ATIVA')}
                  >
                    Ativar
                  </button>
                ) : null}
                <button className="gr-btn" disabled={acaoId === c.id} onClick={() => excluir(c.id)}>
                  Excluir
                </button>
              </div>
            </div>
          ))}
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
.gr-camp-form{display:flex;flex-direction:column;gap:8px;border:1px solid var(--borda);border-radius:12px;padding:16px;margin-bottom:18px}
.gr-camp-form input,.gr-camp-form textarea,.gr-camp-form select{padding:9px 12px;border-radius:8px;border:1px solid var(--borda);background:var(--superficie,#fff);color:var(--texto);font:inherit;font-size:14px;resize:vertical}
.gr-camp-linha{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}
.gr-camp-linha label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--texto-suave)}
.gr-camp-linha input{width:90px}
.gr-camp-linha .gr-btn{margin-left:auto}
.gr-camp-lista{display:flex;flex-direction:column;gap:12px}
.gr-camp-card{border:1px solid var(--borda);border-radius:12px;padding:14px 16px}
.gr-camp-topo{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px}
.gr-camp-metricas{display:flex;flex-wrap:wrap;gap:12px;font-size:12.5px;color:var(--texto-suave);margin-bottom:12px}
.gr-camp-acoes{display:flex;gap:8px}
.gr-check{width:36px;text-align:center}
.gr-check input{cursor:pointer;width:16px;height:16px}
.gr-addlead-row{display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.gr-addlead-row input{flex:1;min-width:150px;padding:9px 12px;border-radius:8px;border:1px solid var(--borda);background:var(--superficie,#fff);color:var(--texto);font:inherit;font-size:14px}
.gr-flag{display:inline-block;margin-left:8px;font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:999px;background:rgba(245,158,11,.16);color:#d97706;vertical-align:middle}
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
