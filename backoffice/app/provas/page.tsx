'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ROTULO_ABRANGENCIA, type ProvaLiga } from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';

export default function PaginaProvas() {
  return (
    <Protegido>
      <Lista />
    </Protegido>
  );
}

function formatarData(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function situacao(p: ProvaLiga): { rotulo: string; classe: string } {
  const agora = Date.now();
  const inicio = new Date(p.dataInicio).getTime();
  const fim = new Date(p.dataFim).getTime();
  if (!p.ativo) return { rotulo: 'Inativa', classe: 'inativo' };
  if (!p.disponivel) return { rotulo: 'Rascunho', classe: 'rascunho' };
  if (agora < inicio) return { rotulo: 'Agendada', classe: '' };
  if (agora > fim) return { rotulo: 'Encerrada', classe: 'inativo' };
  return { rotulo: 'Em andamento', classe: 'ok' };
}

function Lista() {
  const [itens, setItens] = useState<ProvaLiga[] | null>(null);
  const [pendentes, setPendentes] = useState(0);

  const carregar = useCallback(async () => {
    const r = await api<{ provas: ProvaLiga[] }>('/api/admin/provas');
    setItens(r.provas);
    api<{ execucoes: unknown[] }>('/api/admin/execucoes/pendentes')
      .then((m) => setPendentes(m.execucoes.length))
      .catch(() => {});
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Provas da Liga</h1>
          <p className="subtitulo">
            Competições de tiro criadas pela liga: inscrição, pagamento, vídeo de auditoria e
            ranking. Os filiados acompanham tudo pelo app.
          </p>
        </div>
        <div className="linha-acoes">
          <Link href="/modelos-alvo">
            <button className="secundario">Modelos de alvo</button>
          </Link>
          <Link href="/provas/moderacao">
            <button className="secundario">
              Moderação
              {pendentes > 0 && (
                <span
                  style={{
                    marginLeft: 6,
                    background: 'var(--perigo)',
                    color: '#fff',
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '0 6px',
                    lineHeight: '17px',
                    display: 'inline-block',
                    verticalAlign: 'middle',
                  }}
                >
                  {pendentes}
                </span>
              )}
            </button>
          </Link>
          <Link href="/provas/nova">
            <button>+ Nova prova</button>
          </Link>
        </div>
      </div>

      <div className="cartao" style={{ padding: 0 }}>
        {itens === null ? (
          <div className="vazio">Carregando…</div>
        ) : itens.length === 0 ? (
          <div className="vazio">Nenhuma prova cadastrada ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Situação</th>
                <th>Abrangência</th>
                <th>Modalidades</th>
                <th>Inscritos</th>
                <th>Período</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((p) => {
                const s = situacao(p);
                return (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/provas/${p.id}`}>{p.nome}</Link>
                    </td>
                    <td>
                      <span className={`etiqueta ${s.classe}`}>{s.rotulo}</span>
                    </td>
                    <td>{ROTULO_ABRANGENCIA[p.abrangencia]}</td>
                    <td>{p.totalModalidades}</td>
                    <td>{p.totalInscricoes}</td>
                    <td>
                      {formatarData(p.dataInicio)} – {formatarData(p.dataFim)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
