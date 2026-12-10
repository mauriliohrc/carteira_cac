'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { ProvaLiga } from '@/lib/tipos';
import { Protegido } from '../../../componentes/Protegido';
import { AbasProva } from '../../../componentes/AbasProva';
import { FormularioProva, paraPayload, type DadosProva } from '../../../componentes/FormularioProva';
import { GestaoModalidades } from '../../../componentes/GestaoModalidades';

export default function PaginaEditarProva() {
  return (
    <Protegido>
      <Editar />
    </Protegido>
  );
}

function Editar() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [prova, setProva] = useState<ProvaLiga | null>(null);
  const [erro, setErro] = useState('');

  const detalhe = `/api/admin/provas/${id}`;

  const carregar = useCallback(async () => {
    try {
      const r = await api<{ prova: ProvaLiga }>(detalhe);
      setProva(r.prova);
    } catch {
      setErro('Prova não encontrada.');
    }
  }, [detalhe]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar(d: DadosProva) {
    await api(detalhe, { metodo: 'PATCH', corpo: paraPayload(d) });
    await carregar();
  }

  async function excluir() {
    if (!confirm('Excluir a prova? Todas as modalidades e inscrições serão removidas.')) return;
    await api(detalhe, { metodo: 'DELETE' });
    router.replace('/provas');
  }

  return (
    <>
      <AbasProva provaId={id} nome={prova?.nome} ativa="editar" />
      {erro ? (
        <div className="vazio">{erro}</div>
      ) : !prova ? (
        <div className="centro-tela">Carregando…</div>
      ) : (
        <>
          <div className="cabeca-secao" style={{ marginTop: 0 }}>
            <h2 style={{ margin: 0 }}>Dados da prova</h2>
            <button className="perigo pequeno" onClick={excluir}>
              Excluir prova
            </button>
          </div>
          <FormularioProva prova={prova} aoSalvar={salvar} textoBotao="Salvar alterações" />

          <GestaoModalidades provaId={id} modalidades={prova.modalidades ?? []} aoMudar={carregar} />
        </>
      )}
    </>
  );
}
