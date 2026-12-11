'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { ExecucaoModeracao, ProvaLiga } from '@/lib/tipos';
import { Protegido } from '../../../componentes/Protegido';
import { AbasProva } from '../../../componentes/AbasProva';
import { CartaoModeracao } from '../../../componentes/CartaoModeracao';

export default function PaginaModeracaoProva() {
  return (
    <Protegido>
      <Fila />
    </Protegido>
  );
}

function Fila() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const execDestaque = params.get('exec');
  const [nome, setNome] = useState<string | undefined>();
  const [itens, setItens] = useState<ExecucaoModeracao[] | null>(null);

  const carregar = useCallback(async () => {
    const [p, r] = await Promise.all([
      api<{ prova: ProvaLiga }>(`/api/admin/provas/${id}`),
      api<{ execucoes: ExecucaoModeracao[] }>(`/api/admin/provas/${id}/execucoes`),
    ]);
    setNome(p.prova.nome);
    setItens(r.execucoes);
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Rola até a execução indicada por ?exec= (clique vindo de inscrição/ranking).
  useEffect(() => {
    if (!execDestaque || !itens) return;
    const el = document.getElementById(`exec-${execDestaque}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [execDestaque, itens]);

  const pendentes = (itens ?? []).filter((e) => e.statusModeracao === 'PENDENTE');
  const moderadas = (itens ?? []).filter((e) => e.statusModeracao !== 'PENDENTE');

  return (
    <>
      <AbasProva provaId={id} nome={nome} ativa="moderacao" pendentes={pendentes.length || undefined} />
      <p className="subtitulo" style={{ marginTop: -8 }}>
        Confira o vídeo e o alvo e defina a pontuação. Você pode <strong>reanalisar</strong> uma
        execução a qualquer momento — marcar como válida (aprovar) ou inválida (rejeitar), mesmo já
        moderada.
      </p>

      {itens === null ? (
        <div className="cartao">
          <div className="vazio">Carregando…</div>
        </div>
      ) : itens.length === 0 ? (
        <div className="cartao">
          <div className="vazio">Nenhuma execução enviada nesta prova ainda.</div>
        </div>
      ) : (
        <>
          <h2 style={{ marginTop: 20 }}>Aguardando moderação ({pendentes.length})</h2>
          {pendentes.length === 0 ? (
            <div className="cartao">
              <div className="vazio">Nada pendente. 🎯</div>
            </div>
          ) : (
            <div className="grade" style={{ gap: 16 }}>
              {pendentes.map((e) => (
                <CartaoModeracao key={e.id} execucao={e} aoResolver={carregar} destacado={e.id === execDestaque} />
              ))}
            </div>
          )}

          {moderadas.length > 0 ? (
            <>
              <h2 style={{ marginTop: 28 }}>Já moderadas — reanalisar ({moderadas.length})</h2>
              <div className="grade" style={{ gap: 16 }}>
                {moderadas.map((e) => (
                  <CartaoModeracao key={e.id} execucao={e} aoResolver={carregar} destacado={e.id === execDestaque} />
                ))}
              </div>
            </>
          ) : null}
        </>
      )}
    </>
  );
}
