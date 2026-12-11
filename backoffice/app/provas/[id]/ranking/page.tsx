'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { baixarCsv } from '@/lib/csv';
import { ROTULO_CATEGORIA_ARMAMENTO, type LinhaRankingModalidade, type ProvaLiga } from '@/lib/tipos';
import { Protegido } from '../../../componentes/Protegido';
import { AbasProva } from '../../../componentes/AbasProva';

export default function PaginaRanking() {
  return (
    <Protegido>
      <Ranking />
    </Protegido>
  );
}

function Ranking() {
  const { id } = useParams<{ id: string }>();
  const [prova, setProva] = useState<ProvaLiga | null>(null);

  const carregar = useCallback(async () => {
    const p = await api<{ prova: ProvaLiga }>(`/api/admin/provas/${id}`);
    setProva(p.prova);
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <>
      <AbasProva provaId={id} nome={prova?.nome} ativa="ranking" />
      {prova === null ? (
        <div className="cartao">
          <div className="vazio">Carregando…</div>
        </div>
      ) : !prova.modalidades || prova.modalidades.length === 0 ? (
        <div className="cartao">
          <div className="vazio">Esta prova não tem modalidades.</div>
        </div>
      ) : (
        prova.modalidades.map((m) => (
          <RankingModalidade
            key={m.id}
            provaId={id}
            modalidadeId={m.id}
            nome={m.nome}
            categoria={m.categoriaArmamento}
            provaNome={prova.nome}
          />
        ))
      )}
    </>
  );
}

function RankingModalidade({
  provaId,
  modalidadeId,
  nome,
  categoria,
  provaNome,
}: {
  provaId: string;
  modalidadeId: string;
  nome: string;
  categoria: keyof typeof ROTULO_CATEGORIA_ARMAMENTO;
  provaNome: string;
}) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<LinhaRankingModalidade[] | null>(null);

  useEffect(() => {
    api<{ ranking: LinhaRankingModalidade[] }>(`/api/admin/modalidades/${modalidadeId}/ranking`)
      .then((r) => setLinhas(r.ranking))
      .catch(() => setLinhas([]));
  }, [modalidadeId]);

  function exportar() {
    const linhasCsv: (string | number)[][] = [
      ['Posição', 'Atirador', 'Pontuação'],
      ...(linhas ?? []).map((l) => [l.posicao, l.nome, l.pontuacao]),
    ];
    baixarCsv(`ranking-${provaNome}-${nome}`, linhasCsv);
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <div className="cabeca-secao">
        <div>
          <h2 style={{ margin: 0 }}>{nome}</h2>
          <p className="subtitulo" style={{ margin: '2px 0 0' }}>
            {ROTULO_CATEGORIA_ARMAMENTO[categoria]} · {linhas?.length ?? 0} classificado(s)
          </p>
        </div>
        {linhas && linhas.length > 0 ? (
          <button className="secundario pequeno" onClick={exportar}>
            Exportar CSV
          </button>
        ) : null}
      </div>
      <div className="cartao" style={{ padding: 0 }}>
        {linhas === null ? (
          <div className="vazio">Carregando…</div>
        ) : linhas.length === 0 ? (
          <div className="vazio">Nenhuma execução aprovada ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: 60 }}>#</th>
                <th>Atirador</th>
                <th style={{ textAlign: 'right' }}>Pontuação</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr
                  key={l.usuarioId}
                  onClick={l.execucaoId ? () => router.push(`/provas/${provaId}/moderacao?exec=${l.execucaoId}`) : undefined}
                  style={l.execucaoId ? { cursor: 'pointer' } : undefined}
                  title={l.execucaoId ? 'Abrir moderação desta execução' : undefined}
                >
                  <td>{l.posicao}º</td>
                  <td>{l.nome}</td>
                  <td style={{ textAlign: 'right' }}>{l.pontuacao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
