'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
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
  const [nome, setNome] = useState<string | undefined>();
  const [itens, setItens] = useState<ExecucaoModeracao[] | null>(null);

  const carregar = useCallback(async () => {
    const [p, r] = await Promise.all([
      api<{ prova: ProvaLiga }>(`/api/admin/provas/${id}`),
      api<{ execucoes: ExecucaoModeracao[] }>('/api/admin/execucoes/pendentes'),
    ]);
    setNome(p.prova.nome);
    setItens(r.execucoes.filter((e) => e.provaId === id));
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <>
      <AbasProva provaId={id} nome={nome} ativa="moderacao" pendentes={itens?.length ?? undefined} />
      <p className="subtitulo" style={{ marginTop: -8 }}>
        Confira o vídeo e o alvo, confirme ou corrija a pontuação. Só o que for aprovado entra no
        ranking.
      </p>

      {itens === null ? (
        <div className="cartao">
          <div className="vazio">Carregando…</div>
        </div>
      ) : itens.length === 0 ? (
        <div className="cartao">
          <div className="vazio">Nenhuma execução desta prova aguardando moderação. 🎯</div>
        </div>
      ) : (
        <div className="grade" style={{ gap: 16 }}>
          {itens.map((e) => (
            <CartaoModeracao key={e.id} execucao={e} aoResolver={carregar} />
          ))}
        </div>
      )}
    </>
  );
}
