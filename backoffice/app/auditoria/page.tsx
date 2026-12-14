'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import { useSessao } from '@/lib/sessao';
import { Protegido } from '../componentes/Protegido';

interface LogAuditoria {
  id: string;
  adminId: string | null;
  adminNome: string | null;
  adminEmail: string | null;
  metodo: string;
  rota: string;
  corpo: string | null;
  status: number;
  ip: string | null;
  criadoEm: string;
}

interface AdminItem {
  id: string;
  nome: string;
}

/** Cor do selo por método HTTP. */
function corMetodo(m: string): { bg: string; fg: string } {
  if (m === 'POST') return { bg: 'rgba(34,197,94,.18)', fg: '#16a34a' };
  if (m === 'DELETE') return { bg: 'rgba(239,68,68,.18)', fg: '#dc2626' };
  return { bg: 'rgba(59,130,246,.18)', fg: '#2563eb' }; // PATCH/PUT
}

/** Substantivo da área a partir da rota (para um rótulo legível). */
const AREAS: [RegExp, string][] = [
  [/^\/api\/admin\/push-agendado/, 'push agendado'],
  [/^\/api\/admin\/push\/habitualidade/, 'push de habitualidade'],
  [/^\/api\/admin\/push/, 'push'],
  [/^\/api\/admin\/admins/, 'administrador'],
  [/^\/api\/admin\/auth\/senha/, 'própria senha'],
  [/^\/api\/admin\/usuarios-app[^/]*\/plano/, 'plano de usuário'],
  [/^\/api\/admin\/usuarios-app[^/]*\/vinculos/, 'vínculo de usuário'],
  [/^\/api\/admin\/usuarios-app/, 'usuário do app'],
  [/^\/api\/admin\/entidades[^/]*\/usuarios/, 'usuário de entidade'],
  [/^\/api\/admin\/entidades/, 'entidade'],
  [/^\/api\/admin\/cupons/, 'cupom'],
  [/^\/api\/admin\/noticias/, 'notícia'],
  [/^\/api\/admin\/despachante/, 'despachante'],
  [/^\/api\/admin\/filiac/, 'filiação'],
  [/^\/api\/admin\/provas/, 'prova'],
  [/^\/api\/admin\/competic/, 'competição'],
  [/^\/api\/admin\/modelos-alvo|^\/api\/admin\/modelo/, 'modelo de alvo'],
  [/^\/api\/admin\/config|^\/api\/admin\/ajuste/, 'configuração'],
  [/^\/api\/admin\/whatsapp|^\/api\/admin\/whats/, 'WhatsApp'],
  [/^\/api\/admin\/marketplace/, 'marketplace'],
];

/** "Criou push agendado", "Editou entidade", "Removeu cupom"… */
function rotuloAcao(metodo: string, rota: string): string {
  const verbo =
    metodo === 'POST' ? 'Criou' : metodo === 'DELETE' ? 'Removeu' : 'Editou';
  const area = AREAS.find(([re]) => re.test(rota))?.[1];
  return area ? `${verbo} ${area}` : `${metodo} ${rota}`;
}

export default function PaginaAuditoria() {
  return (
    <Protegido>
      <Auditoria />
    </Protegido>
  );
}

function Auditoria() {
  const { admin: eu } = useSessao();
  const souSuper = eu?.papel === 'SUPER_ADMIN';

  const [logs, setLogs] = useState<LogAuditoria[]>([]);
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [pagina, setPagina] = useState(1);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);

  // Filtros.
  const [busca, setBusca] = useState('');
  const [metodo, setMetodo] = useState('');
  const [adminId, setAdminId] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const p = new URLSearchParams();
      if (busca.trim()) p.set('busca', busca.trim());
      if (metodo) p.set('metodo', metodo);
      if (adminId) p.set('adminId', adminId);
      p.set('pagina', String(pagina));
      const r = await api<{ logs: LogAuditoria[]; total: number; totalPaginas: number }>(
        `/api/admin/auditoria?${p.toString()}`
      );
      setLogs(r.logs);
      setTotal(r.total);
      setTotalPaginas(r.totalPaginas);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao carregar a auditoria');
    } finally {
      setCarregando(false);
    }
  }, [busca, metodo, adminId, pagina]);

  useEffect(() => {
    if (!souSuper) {
      setCarregando(false);
      return;
    }
    carregar();
  }, [souSuper, carregar]);

  useEffect(() => {
    if (souSuper) api<{ admins: AdminItem[] }>('/api/admin/admins').then((r) => setAdmins(r.admins)).catch(() => {});
  }, [souSuper]);

  // Trocar filtro volta para a página 1.
  function mudarFiltro(set: (v: string) => void, v: string) {
    set(v);
    setPagina(1);
  }

  if (!souSuper) {
    return (
      <div className="cartao">
        <div className="vazio">
          A auditoria é restrita ao <strong>super admin</strong>.
        </div>
      </div>
    );
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Auditoria do painel</h2>
      <p className="subtitulo">
        Toda ação que altera algo no backoffice (criar, editar, remover, enviar) fica registrada
        aqui — quem fez, quando e o quê. {total} registro(s).
      </p>

      {/* ---------------- Filtros ---------------- */}
      <div className="cartao" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 240px' }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Buscar</div>
          <input
            value={busca}
            onChange={(e) => mudarFiltro(setBusca, e.target.value)}
            placeholder="rota, nome, e-mail ou conteúdo…"
            style={{ width: '100%' }}
          />
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Ação</div>
          <select value={metodo} onChange={(e) => mudarFiltro(setMetodo, e.target.value)}>
            <option value="">Todas</option>
            <option value="POST">Criação</option>
            <option value="PATCH">Edição</option>
            <option value="DELETE">Remoção</option>
          </select>
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Administrador</div>
          <select value={adminId} onChange={(e) => mudarFiltro(setAdminId, e.target.value)}>
            <option value="">Todos</option>
            {admins.map((a) => (
              <option key={a.id} value={a.id}>{a.nome}</option>
            ))}
          </select>
        </div>
        {(busca || metodo || adminId) && (
          <button
            type="button"
            className="secundario pequeno"
            onClick={() => {
              setBusca('');
              setMetodo('');
              setAdminId('');
              setPagina(1);
            }}
          >
            Limpar
          </button>
        )}
      </div>

      {erro && <p className="erro">{erro}</p>}

      {/* ---------------- Lista ---------------- */}
      {carregando ? (
        <div className="cartao"><div className="vazio">Carregando…</div></div>
      ) : logs.length === 0 ? (
        <div className="cartao"><div className="vazio">Nenhuma ação registrada com esses filtros.</div></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
          {logs.map((l) => {
            const cor = corMetodo(l.metodo);
            const expandido = aberto === l.id;
            const falhou = l.status >= 400;
            return (
              <div key={l.id} className="cartao" style={{ padding: 12 }}>
                <div
                  style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', cursor: l.corpo ? 'pointer' : 'default' }}
                  onClick={() => l.corpo && setAberto(expandido ? null : l.id)}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: cor.bg, color: cor.fg, minWidth: 58, textAlign: 'center' }}>
                    {l.metodo}
                  </span>
                  <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{rotuloAcao(l.metodo, l.rota)}</div>
                    <div style={{ color: 'var(--texto-suave)', fontSize: 12, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {l.rota}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 13 }}>{l.adminNome ?? '— (conta removida)'}</div>
                    <div style={{ color: 'var(--texto-suave)', fontSize: 12 }}>{dataHora(l.criadoEm)}</div>
                  </div>
                  <span
                    style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: falhou ? 'rgba(239,68,68,.15)' : 'var(--superficie-2)', color: falhou ? '#dc2626' : 'var(--texto-suave)' }}
                    title="Status HTTP"
                  >
                    {l.status}
                  </span>
                </div>
                {expandido && l.corpo && (
                  <pre
                    style={{ margin: '10px 0 0', padding: 10, background: 'var(--superficie-2)', borderRadius: 8, fontSize: 12, overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                  >
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(l.corpo), null, 2);
                      } catch {
                        return l.corpo;
                      }
                    })()}
                    {l.ip ? `\n\nIP: ${l.ip}` : ''}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ---------------- Paginação ---------------- */}
      {totalPaginas > 1 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center', marginTop: 16 }}>
          <button className="secundario pequeno" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
            ← Anterior
          </button>
          <span style={{ fontSize: 13, color: 'var(--texto-suave)' }}>
            Página {pagina} de {totalPaginas}
          </span>
          <button className="secundario pequeno" disabled={pagina >= totalPaginas} onClick={() => setPagina((p) => p + 1)}>
            Próxima →
          </button>
        </div>
      )}
    </>
  );
}
