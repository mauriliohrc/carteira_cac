'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, ErroApi } from '@/lib/api';
import type { ModeloAlvo } from '@/lib/tipos';
import { Protegido } from '../../componentes/Protegido';
import { FormularioModeloAlvo, paraPayload, type DadosModeloAlvo } from '../../componentes/FormularioModeloAlvo';

export default function EditarModeloAlvo() {
  return (
    <Protegido>
      <Editar />
    </Protegido>
  );
}

function Editar() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [modelo, setModelo] = useState<ModeloAlvo | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const r = await api<{ modelo: ModeloAlvo }>(`/api/admin/modelos-alvo/${id}`);
      setModelo(r.modelo);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao carregar');
    }
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar(d: DadosModeloAlvo) {
    await api<{ modelo: ModeloAlvo }>(`/api/admin/modelos-alvo/${id}`, {
      metodo: 'PATCH',
      corpo: paraPayload(d),
    });
    router.replace('/modelos-alvo');
  }

  async function excluir() {
    if (!confirm('Excluir este modelo de alvo? As modalidades que o usam ficam sem modelo.')) return;
    await api(`/api/admin/modelos-alvo/${id}`, { metodo: 'DELETE' });
    router.replace('/modelos-alvo');
  }

  return (
    <>
      <p style={{ marginTop: 0 }}>
        <Link href="/modelos-alvo">← Modelos de alvo</Link>
      </p>
      {erro ? (
        <p className="erro">{erro}</p>
      ) : !modelo ? (
        <div className="vazio">Carregando…</div>
      ) : (
        <>
          <div className="cabeca-secao">
            <h1>{modelo.nome}</h1>
            <div className="linha-acoes">
              <button className="secundario perigo" onClick={excluir}>
                Excluir
              </button>
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <FormularioModeloAlvo modelo={modelo} aoSalvar={salvar} textoBotao="Salvar alterações" />
          </div>
        </>
      )}
    </>
  );
}
