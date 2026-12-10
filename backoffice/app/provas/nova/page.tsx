'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { ProvaLiga } from '@/lib/tipos';
import { Protegido } from '../../componentes/Protegido';
import { FormularioProva, paraPayload, type DadosProva } from '../../componentes/FormularioProva';

export default function NovaProva() {
  return (
    <Protegido>
      <Criar />
    </Protegido>
  );
}

function Criar() {
  const router = useRouter();

  async function criar(d: DadosProva) {
    const r = await api<{ prova: ProvaLiga }>('/api/admin/provas', {
      metodo: 'POST',
      corpo: paraPayload(d),
    });
    router.replace(`/provas/${r.prova.id}`);
  }

  return (
    <>
      <p style={{ marginTop: 0 }}>
        <Link href="/provas">← Provas da Liga</Link>
      </p>
      <h1>Nova prova</h1>
      <p className="subtitulo">
        Depois de criar, adicione as modalidades (tipo de arma, calibres e valor da inscrição).
      </p>
      <div style={{ marginTop: 16 }}>
        <FormularioProva aoSalvar={criar} textoBotao="Criar prova" />
      </div>
    </>
  );
}
