'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { reais } from '@/lib/formato';
import { baixarCsv } from '@/lib/csv';
import {
  ROTULO_STATUS_INSCRICAO,
  ROTULO_STATUS_MODERACAO,
  type InscricaoProva,
  type ProvaLiga,
} from '@/lib/tipos';
import { Protegido } from '../../componentes/Protegido';
import { AbasProva } from '../../componentes/AbasProva';

export default function PaginaVisaoProva() {
  return (
    <Protegido>
      <Visao />
    </Protegido>
  );
}

function Tile({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div className="cartao" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 22, fontWeight: 700, color: cor ?? 'var(--texto)' }}>{valor}</span>
      <span className="subtitulo" style={{ margin: 0, fontSize: 12 }}>
        {rotulo}
      </span>
    </div>
  );
}

function Visao() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [prova, setProva] = useState<ProvaLiga | null>(null);
  const [inscricoes, setInscricoes] = useState<InscricaoProva[] | null>(null);
  const [filtroMod, setFiltroMod] = useState<string>('');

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

  const r = useMemo(() => {
    const ins = inscricoes ?? [];
    return {
      total: ins.length,
      pagos: ins.filter((i) => i.status === 'PAGA' && i.valorCentavos > 0).length,
      arrecadado: ins.filter((i) => i.status === 'PAGA').reduce((s, i) => s + i.valorCentavos, 0),
      realizadas: ins.filter((i) => i.execucao?.realizadaEm).length,
      aprovadas: ins.filter((i) => i.execucao?.statusModeracao === 'ACEITO').length,
      pendentes: ins.filter((i) => i.execucao && i.execucao.statusModeracao === 'PENDENTE' && i.execucao.alvoUploadId).length,
    };
  }, [inscricoes]);

  const filtradas = useMemo(
    () => (inscricoes ?? []).filter((i) => !filtroMod || i.modalidadeId === filtroMod),
    [inscricoes, filtroMod]
  );

  function exportar() {
    const linhas: (string | number)[][] = [
      ['Atirador', 'Modalidade', 'Arma', 'Calibre', 'Nº série', 'CRAF', 'Pagamento', 'Valor', 'Execução', 'Pontuação', 'Inscrito em'],
      ...filtradas.map((i) => [
        i.usuarioNome,
        i.modalidadeNome ?? '',
        i.armaEspecie ?? '',
        i.armaCalibre ?? '',
        i.armaNumeroSerie ?? '',
        i.crafNumero ?? '',
        ROTULO_STATUS_INSCRICAO[i.status].rotulo,
        (i.valorCentavos / 100).toFixed(2).replace('.', ','),
        i.execucao ? ROTULO_STATUS_MODERACAO[i.execucao.statusModeracao].rotulo : '—',
        i.execucao?.pontuacaoFinal != null ? i.execucao.pontuacaoFinal : '',
        new Date(i.criadoEm).toLocaleString('pt-BR'),
      ]),
    ];
    baixarCsv(`competidores-${prova?.nome ?? id}`, linhas);
  }

  return (
    <>
      <AbasProva provaId={id} nome={prova?.nome} ativa="visao" pendentes={r.pendentes} />

      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
        <Tile rotulo="Inscritos" valor={String(r.total)} />
        <Tile rotulo="Pagamentos confirmados" valor={String(r.pagos)} cor="var(--ok)" />
        <Tile rotulo="Arrecadado" valor={reais(r.arrecadado)} cor="var(--latao)" />
        <Tile rotulo="Provas realizadas" valor={String(r.realizadas)} />
        <Tile rotulo="Aprovadas" valor={String(r.aprovadas)} cor="var(--ok)" />
        <Tile rotulo="Aguardando moderação" valor={String(r.pendentes)} cor="var(--latao)" />
      </div>

      <div className="cabeca-secao" style={{ marginTop: 28 }}>
        <div>
          <h2 style={{ margin: 0 }}>Competidores</h2>
          <p className="subtitulo" style={{ margin: '2px 0 0' }}>
            {filtradas.length} inscrição(ões){filtroMod ? ' na modalidade filtrada' : ''}.
          </p>
        </div>
        <div className="linha-acoes">
          {prova && prova.modalidades && prova.modalidades.length > 0 ? (
            <select value={filtroMod} onChange={(e) => setFiltroMod(e.target.value)} style={{ width: 'auto' }}>
              <option value="">Todas as modalidades</option>
              {prova.modalidades.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          ) : null}
          <button className="secundario" onClick={exportar} disabled={!inscricoes || inscricoes.length === 0}>
            Exportar CSV
          </button>
        </div>
      </div>

      <div className="cartao" style={{ padding: 0 }}>
        {inscricoes === null ? (
          <div className="vazio">Carregando…</div>
        ) : filtradas.length === 0 ? (
          <div className="vazio">Nenhum competidor ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Atirador</th>
                <th>Modalidade</th>
                <th>Arma</th>
                <th>Pagamento</th>
                <th>Execução</th>
                <th style={{ textAlign: 'right' }}>Pontuação</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((i) => {
                const pg = ROTULO_STATUS_INSCRICAO[i.status];
                const mod = i.execucao ? ROTULO_STATUS_MODERACAO[i.execucao.statusModeracao] : null;
                const execId = i.execucao?.id;
                return (
                  <tr
                    key={i.id}
                    onClick={execId ? () => router.push(`/provas/${id}/moderacao?exec=${execId}`) : undefined}
                    style={execId ? { cursor: 'pointer' } : undefined}
                    title={execId ? 'Abrir moderação desta execução' : undefined}
                  >
                    <td>{i.usuarioNome}</td>
                    <td>{i.modalidadeNome}</td>
                    <td>
                      {i.armaEspecie ?? '—'}
                      {i.armaCalibre ? ` · ${i.armaCalibre}` : ''}
                    </td>
                    <td>
                      <span className={`etiqueta ${pg.classe}`}>{pg.rotulo}</span>
                    </td>
                    <td>{mod ? <span className={`etiqueta ${mod.classe}`}>{mod.rotulo}</span> : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {i.execucao?.pontuacaoFinal != null ? i.execucao.pontuacaoFinal : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
