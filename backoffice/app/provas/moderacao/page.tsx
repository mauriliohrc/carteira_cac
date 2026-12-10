'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { ExecucaoModeracao } from '@/lib/tipos';
import { Protegido } from '../../componentes/Protegido';
import { CartaoModeracao } from '../../componentes/CartaoModeracao';

export default function PaginaModeracao() {
  return (
    <Protegido>
      <Fila />
    </Protegido>
  );
}

function Fila() {
  const [itens, setItens] = useState<ExecucaoModeracao[] | null>(null);

  const carregar = useCallback(async () => {
    const r = await api<{ execucoes: ExecucaoModeracao[] }>('/api/admin/execucoes/pendentes');
    setItens(r.execucoes);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <>
      <p style={{ marginTop: 0 }}>
        <Link href="/provas">← Provas da Liga</Link>
      </p>
      <div className="cabeca-secao">
        <div>
          <h1>Moderação de execuções</h1>
          <p className="subtitulo">
            Fila de todas as provas. Confira o vídeo e o alvo, confirme ou corrija a pontuação. Só o
            que for aprovado entra no ranking.
          </p>
        </div>
      </div>

      {itens === null ? (
        <div className="cartao">
          <div className="vazio">Carregando…</div>
        </div>
      ) : itens.length === 0 ? (
        <div className="cartao">
          <div className="vazio">Nenhuma execução aguardando moderação. 🎯</div>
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
