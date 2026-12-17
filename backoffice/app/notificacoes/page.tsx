'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import { Protegido } from '../componentes/Protegido';

const ROTULO_TIPO: Record<string, string> = {
  BOAS_VINDAS: 'Boas-vindas',
  PREMIUM_1D: 'Oferta Premium (1 dia)',
  SEM_ARMA_7D: '7 dias sem cadastro',
  INATIVO_30D: '30 dias sem acessar',
  WINBACK: 'Reconquista (churn)',
  NOTICIA: 'Notícia',
  CAMPANHA: 'E-mail (campanha)',
};

const ROTULO_CANAL: Record<string, string> = {
  WHATSAPP: 'WhatsApp',
  PUSH: 'Push',
  EMAIL: 'E-mail',
};

interface LogItem {
  id: string;
  canal: string;
  tipo: string;
  titulo: string | null;
  corpo: string | null;
  destino: string | null;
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

export default function PaginaAuditoria() {
  return (
    <Protegido>
      <Auditoria />
    </Protegido>
  );
}

function Auditoria() {
  const [canal, setCanal] = useState('');
  const [tipo, setTipo] = useState('');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  // Debounce da busca por usuário (nome/e-mail/CPF/destino).
  useEffect(() => {
    const t = setTimeout(() => {
      setBuscaAplicada(busca.trim());
      setPagina(1);
    }, 400);
    return () => clearTimeout(t);
  }, [busca]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const params = new URLSearchParams({ pagina: String(pagina), limite: '40' });
    if (canal) params.set('canal', canal);
    if (tipo) params.set('tipo', tipo);
    if (buscaAplicada) params.set('busca', buscaAplicada);
    const r = await api<Resposta>(`/api/admin/logs-notificacao?${params.toString()}`);
    setDados(r);
    setCarregando(false);
  }, [canal, tipo, buscaAplicada, pagina]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Trocar filtro volta para a página 1.
  function mudarCanal(v: string) {
    setCanal(v);
    setPagina(1);
  }
  function mudarTipo(v: string) {
    setTipo(v);
    setPagina(1);
  }

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Auditoria de envios</h1>
          <p className="subtitulo">
            Mensagens automáticas (WhatsApp/push), notícias e campanhas de e-mail enviadas aos usuários.
          </p>
        </div>
      </div>

      <div className="cartao" style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="campo" style={{ margin: 0, flex: '1 1 220px' }}>
          <label>Usuário</label>
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, e-mail, CPF ou destino…"
          />
        </div>
        <div className="campo" style={{ margin: 0 }}>
          <label>Canal</label>
          <select value={canal} onChange={(e) => mudarCanal(e.target.value)}>
            <option value="">Todos</option>
            <option value="WHATSAPP">WhatsApp</option>
            <option value="PUSH">Push</option>
            <option value="EMAIL">E-mail</option>
          </select>
        </div>
        <div className="campo" style={{ margin: 0 }}>
          <label>Tipo</label>
          <select value={tipo} onChange={(e) => mudarTipo(e.target.value)}>
            <option value="">Todos</option>
            <option value="BOAS_VINDAS">Boas-vindas</option>
            <option value="PREMIUM_1D">Oferta Premium (1 dia)</option>
            <option value="SEM_ARMA_7D">7 dias sem cadastro</option>
            <option value="INATIVO_30D">30 dias sem acessar</option>
            <option value="WINBACK">Reconquista (churn)</option>
            <option value="NOTICIA">Notícia</option>
            <option value="CAMPANHA">E-mail (campanha)</option>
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
                <th>Canal</th>
                <th>Mensagem</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {dados.logs.map((l) => (
                <tr key={l.id}>
                  <td>{dataHora(l.criadoEm)}</td>
                  <td>
                    {l.usuario ? (
                      <Link href={`/usuarios/${l.usuario.id}`}>{l.usuario.nome}</Link>
                    ) : (
                      <span style={{ color: 'var(--texto-suave)' }}>—</span>
                    )}
                  </td>
                  <td>{ROTULO_TIPO[l.tipo] ?? l.tipo}</td>
                  <td>{ROTULO_CANAL[l.canal] ?? l.canal}</td>
                  <td style={{ maxWidth: 420 }}>
                    {l.titulo && <div style={{ fontWeight: 600 }}>{l.titulo}</div>}
                    {l.corpo ? (
                      <div style={{ color: 'var(--texto-suave)', fontSize: 13, whiteSpace: 'pre-wrap' }}>
                        {l.corpo}
                      </div>
                    ) : (
                      !l.titulo && <span style={{ color: 'var(--texto-suave)' }}>{l.destino ?? '—'}</span>
                    )}
                    {l.destino && (l.titulo || l.corpo) && (
                      <div style={{ color: 'var(--texto-suave)', fontSize: 11 }}>→ {l.destino}</div>
                    )}
                  </td>
                  <td>
                    <span
                      className={`etiqueta ${l.status === 'OK' ? 'publicada' : 'rascunho'}`}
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
