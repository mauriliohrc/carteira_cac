'use client';

import { useParams } from 'next/navigation';
import { Protegido } from '../../componentes/Protegido';
import { GestaoProva } from '../../componentes/GestaoProva';

export default function PaginaDetalheProva() {
  const { id } = useParams<{ id: string }>();
  return (
    <Protegido>
      <GestaoProva provaId={id} />
    </Protegido>
  );
}
