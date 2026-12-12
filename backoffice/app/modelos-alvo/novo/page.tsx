'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { ModeloAlvo } from '@/lib/tipos';
import { Protegido } from '../../componentes/Protegido';
import { FormularioModeloAlvo, paraPayload, type DadosModeloAlvo } from '../../componentes/FormularioModeloAlvo';

export default function NovoModeloAlvo() {
  return (
    <Protegido>
      <Criar />
    </Protegido>
  );
}

function Criar() {
  const router = useRouter();

  async function criar(d: DadosModeloAlvo) {
    const r = await api<{ modelo: ModeloAlvo }>('/api/admin/modelos-alvo', {
      metodo: 'POST',
      corpo: paraPayload(d),
    });
    router.replace(`/modelos-alvo/${r.modelo.id}`);
  }

  return (
    <>
      <p style={{ marginTop: 0 }}>
        <Link href="/modelos-alvo">← Modelos de alvo</Link>
      </p>
      <h1>Novo modelo de alvo</h1>
      <p className="subtitulo">
        Envie a foto do alvo em branco e desenhe as zonas. Depois é só escolher este modelo ao
        criar as modalidades.
      </p>
      <div style={{ marginTop: 16 }}>
        <FormularioModeloAlvo aoSalvar={criar} textoBotao="Criar modelo" />
      </div>
    </>
  );
}
