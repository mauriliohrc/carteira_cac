'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import { Protegido } from '../componentes/Protegido';

const ROTULO_TIPO: Record<string, string> = {
  VERIFICACAO: 'Confirmação de e-mail',
  RESET: 'Reset de senha',
};

interface LogItem {
  id: string;
  tipo: string;
  destino: string;
  assunto: string | null;
  codigo: string | null;
  expiraEm: string | null;
  status: string;
  erro: string | null;
  criadoEm: string;
  usuario: { id: string; nome: string; email: string } | null;
}

interface Resposta {
  logs: LogItem[];
  total: number;
  pagina: number;
  totalPaginas: number;
}

export default function PaginaLogsEmail() {
  return (
    <Protegido>
      <LogsEmail />
    </Protegido>
  );
}

function LogsEmail() {
  const [tipo, setTipo] = useState('');
  const [status, setStatus] = useState('');
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const params = new URLSearchParams({ pagina: String(pagina), limite: '40' });
    if (tipo) params.set('tipo', tipo);
    if (status) params.set('status', status);
    const r = await api<Resposta>(`/api/admin/logs-email?${params.toString()}`);
    setDados(r);
    setCarregando(false);
  }, [tipo, status, pagina]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function mudarTipo(v: string) {
    setTipo(v);
    setPagina(1);
  }
  function mudarStatus(v: string) {
    setStatus(v);
    setPagina(1);
  }

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Envios de e-mail</h1>
          <p className="subtitulo">
            Códigos de confirmação de conta e de reset de senha enviados aos usuários. O código fica
            visível para informar ao usuário quando o e-mail não chega.
          </p>
        </div>
      </div>

      <div className="cartao" style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="campo" style={{ margin: 0 }}>
          <label>Tipo</label>
          <select value={tipo} onChange={(e) => mudarTipo(e.target.value)}>
            <option value="">Todos</option>
            <option value="VERIFICACAO">Confirmação de e-mail</option>
            <option value="RESET">Reset de senha</option>
          </select>
        </div>
        <div className="campo" style={{ margin: 0 }}>
          <label>Status</label>
          <select value={status} onChange={(e) => mudarStatus(e.target.value)}>
            <option value="">Todos</option>
            <option value="OK">OK</option>
            <option value="FALHOU">Falhou</option>
            <option value="PULADO">Pulado (SMTP off)</option>
          </select>
        </div>
        {dados && <span className="subtitulo" style={{ margin: 0 }}>{dados.total} envio(s)</span>}
      </div>

      <div className="cartao" style={{ padding: 0, marginTop: 16 }}>
        {carregando ? (
          <div className="vazio">Carregando…</div>
        ) : !dados || dados.logs.length === 0 ? (
          <div className="vazio">Nenhum envio registrado para o filtro atual.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Usuário</th>
                <th>Tipo</th>
                <th>Destino</th>
                <th>Código</th>
                <th>Válido até</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {dados.logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{dataHora(l.criadoEm)}</td>
                  <td>
                    {l.usuario ? (
                      <Link href={`/usuarios/${l.usuario.id}`}>{l.usuario.nome}</Link>
                    ) : (
                      <span style={{ color: 'var(--texto-suave)' }}>—</span>
                    )}
                  </td>
                  <td>{ROTULO_TIPO[l.tipo] ?? l.tipo}</td>
                  <td style={{ color: 'var(--texto-suave)', fontSize: 12.5 }}>{l.destino}</td>
                  <td style={{ fontWeight: 700, letterSpacing: 2 }}>{l.codigo ?? '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--texto-suave)', fontSize: 12.5 }}>
                    {l.expiraEm ? dataHora(l.expiraEm) : '—'}
                  </td>
                  <td>
                    <span
                      className={`etiqueta ${l.status === 'OK' ? 'publicada' : l.status === 'FALHOU' ? 'inativo' : 'rascunho'}`}
                      title={l.erro ?? ''}
                    >
                      {l.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {dados && dados.totalPaginas > 1 && (
        <div className="paginacao">
          <span className="info">
            Página {dados.pagina} de {dados.totalPaginas} · {dados.total} no total
          </span>
          <div className="controles">
            <button className="secundario pequeno" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
              Anterior
            </button>
            <button
              className="secundario pequeno"
              disabled={pagina >= dados.totalPaginas}
              onClick={() => setPagina((p) => p + 1)}
            >
              Próxima
            </button>
          </div>
        </div>
      )}
    </>
  );
}
