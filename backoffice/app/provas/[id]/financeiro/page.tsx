'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { dataHora, reais } from '@/lib/formato';
import { baixarCsv } from '@/lib/csv';
import type { InscricaoProva, ProvaLiga } from '@/lib/tipos';
import { Protegido } from '../../../componentes/Protegido';
import { AbasProva } from '../../../componentes/AbasProva';
import { RelatoriosProva } from '../../../componentes/RelatoriosProva';

export default function PaginaFinanceiro() {
  return (
    <Protegido>
      <Financeiro />
    </Protegido>
  );
}

function Financeiro() {
  const { id } = useParams<{ id: string }>();
  const [prova, setProva] = useState<ProvaLiga | null>(null);
  const [inscricoes, setInscricoes] = useState<InscricaoProva[] | null>(null);

  const carregar = useCallback(async () => {
    const [p, r] = await Promise.all([
      api<{ prova: ProvaLiga }>(`/api/admin/provas/${id}`),
      api<{ inscricoes: InscricaoProva[] }>(`/api/admin/provas/${id}/inscricoes`),
    ]);
    setProva(p.prova);
    setInscricoes(r.inscricoes);
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const pendentesModeracao = useMemo(
    () => (inscricoes ?? []).filter((i) => i.execucao?.statusModeracao === 'PENDENTE' && i.execucao?.alvoUploadId).length,
    [inscricoes]
  );

  // Arrecadação por modalidade (só pagamentos confirmados com valor > 0).
  const porModalidade = useMemo(() => {
    const mapa = new Map<string, { nome: string; qtd: number; total: number }>();
    for (const i of inscricoes ?? []) {
      if (i.status !== 'PAGA' || i.valorCentavos <= 0) continue;
      const atual = mapa.get(i.modalidadeId) ?? { nome: i.modalidadeNome ?? '—', qtd: 0, total: 0 };
      atual.qtd += 1;
      atual.total += i.valorCentavos;
      mapa.set(i.modalidadeId, atual);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  }, [inscricoes]);

  const pagamentos = useMemo(
    () => (inscricoes ?? []).filter((i) => i.status === 'PAGA' && i.valorCentavos > 0),
    [inscricoes]
  );

  function exportar() {
    const linhas: (string | number)[][] = [
      ['Atirador', 'Modalidade', 'Valor', 'Pago em'],
      ...pagamentos.map((i) => [
        i.usuarioNome,
        i.modalidadeNome ?? '',
        (i.valorCentavos / 100).toFixed(2).replace('.', ','),
        i.pagoEm ? new Date(i.pagoEm).toLocaleString('pt-BR') : '',
      ]),
    ];
    baixarCsv(`financeiro-${prova?.nome ?? id}`, linhas);
  }

  return (
    <>
      <AbasProva provaId={id} nome={prova?.nome} ativa="financeiro" pendentes={pendentesModeracao} />

      <RelatoriosProva inscricoes={inscricoes ?? []} />

      <h2 style={{ marginTop: 28 }}>Arrecadação por modalidade</h2>
      <div className="cartao" style={{ padding: 0 }}>
        {porModalidade.length === 0 ? (
          <div className="vazio">Nenhum pagamento confirmado ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Modalidade</th>
                <th>Pagamentos</th>
                <th style={{ textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {porModalidade.map((m) => (
                <tr key={m.nome}>
                  <td>{m.nome}</td>
                  <td>{m.qtd}</td>
                  <td style={{ textAlign: 'right' }}>{reais(m.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="cabeca-secao" style={{ marginTop: 28 }}>
        <h2 style={{ margin: 0 }}>Pagamentos confirmados</h2>
        <button className="secundario" onClick={exportar} disabled={pagamentos.length === 0}>
          Exportar CSV
        </button>
      </div>
      <div className="cartao" style={{ padding: 0 }}>
        {inscricoes === null ? (
          <div className="vazio">Carregando…</div>
        ) : pagamentos.length === 0 ? (
          <div className="vazio">Nenhum pagamento confirmado ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Atirador</th>
                <th>Modalidade</th>
                <th>Pago em</th>
                <th style={{ textAlign: 'right' }}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {pagamentos.map((i) => (
                <tr key={i.id}>
                  <td>{i.usuarioNome}</td>
                  <td>{i.modalidadeNome}</td>
                  <td>{i.pagoEm ? dataHora(i.pagoEm) : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{reais(i.valorCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
