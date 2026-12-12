'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ROTULO_REGRA_LINHA, type ModeloAlvo } from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';

export default function PaginaModelosAlvo() {
  return (
    <Protegido>
      <Lista />
    </Protegido>
  );
}

function Lista() {
  const [itens, setItens] = useState<ModeloAlvo[] | null>(null);

  const carregar = useCallback(async () => {
    const r = await api<{ modelos: ModeloAlvo[] }>('/api/admin/modelos-alvo');
    setItens(r.modelos);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Modelos de alvo</h1>
          <p className="subtitulo">
            Catálogo de alvos: desenhe uma vez as zonas de pontuação/punição sobre a foto. A
            modalidade aponta para um modelo e a execução é pontuada por geometria.
          </p>
        </div>
        <div className="linha-acoes">
          <Link href="/modelos-alvo/novo">
            <button>+ Novo modelo</button>
          </Link>
        </div>
      </div>

      <div className="cartao" style={{ padding: 0 }}>
        {itens === null ? (
          <div className="vazio">Carregando…</div>
        ) : itens.length === 0 ? (
          <div className="vazio">Nenhum modelo cadastrado. Crie o primeiro.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Zonas</th>
                <th>Regra de linha</th>
                <th>Modalidades</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link href={`/modelos-alvo/${m.id}`}>{m.nome}</Link>
                  </td>
                  <td>{m.zonas.length}</td>
                  <td>{ROTULO_REGRA_LINHA[m.regraLinha]}</td>
                  <td>{m.totalModalidades}</td>
                  <td>
                    <span className={`etiqueta ${m.ativo ? 'ok' : 'inativo'}`}>
                      {m.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
