'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { abrirArquivoApi, api, ErroApi } from '@/lib/api';
import { reais } from '@/lib/formato';
import {
  ROTULO_ABRANGENCIA,
  ROTULO_CATEGORIA_ARMAMENTO,
  ROTULO_ORDENAMENTO,
  ROTULO_STATUS_INSCRICAO,
  ROTULO_STATUS_MODERACAO,
  type InscricaoProva,
  type LinhaRankingModalidade,
  type ModalidadeProva,
  type ProvaLiga,
} from '@/lib/tipos';
import {
  FormularioProva,
  paraPayload as payloadProva,
  type DadosProva,
} from './FormularioProva';
import {
  FormularioModalidade,
  paraPayload as payloadModalidade,
  type DadosModalidade,
} from './FormularioModalidade';
import { RelatoriosProva } from './RelatoriosProva';

function formatarData(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function GestaoProva({ provaId }: { provaId: string }) {
  const router = useRouter();
  const [prova, setProva] = useState<ProvaLiga | null>(null);
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState('');

  const detalhe = `/api/admin/provas/${provaId}`;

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
    await api(detalhe, { metodo: 'PATCH', corpo: payloadProva(d) });
    setEditando(false);
    await carregar();
  }

  async function excluir() {
    if (!confirm('Excluir a prova? Todas as modalidades e inscrições serão removidas.')) return;
    await api(detalhe, { metodo: 'DELETE' });
    router.replace('/provas');
  }

  if (erro) {
    return (
      <>
        <p style={{ marginTop: 0 }}>
          <Link href="/provas">← Provas da Liga</Link>
        </p>
        <div className="vazio">{erro}</div>
      </>
    );
  }
  if (!prova) return <div className="centro-tela">Carregando…</div>;

  return (
    <>
      <p style={{ marginTop: 0 }}>
        <Link href="/provas">← Provas da Liga</Link>
      </p>

      {editando ? (
        <>
          <h1>Editar prova</h1>
          <div style={{ marginTop: 16 }}>
            <FormularioProva prova={prova} aoSalvar={salvar} textoBotao="Salvar alterações" />
            <button className="secundario" style={{ marginTop: 12 }} onClick={() => setEditando(false)}>
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="cabeca-secao">
            <div>
              <h1>{prova.nome}</h1>
              <p className="subtitulo">
                {formatarData(prova.dataInicio)} – {formatarData(prova.dataFim)}
                {' · '}
                {ROTULO_ABRANGENCIA[prova.abrangencia]}
                {prova.ativo ? '' : ' · inativa'}
              </p>
            </div>
            <div className="linha-acoes">
              <button className="secundario pequeno" onClick={() => setEditando(true)}>
                Editar
              </button>
              <button className="perigo pequeno" onClick={excluir}>
                Excluir
              </button>
            </div>
          </div>

          {prova.bannerUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={prova.bannerUrl}
              alt={prova.nome}
              style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 12, marginBottom: 16 }}
            />
          )}
          {prova.valorPacoteCentavos ? (
            <p style={{ marginTop: 0 }}>
              <span className="etiqueta">Pacote: {reais(prova.valorPacoteCentavos)}</span>{' '}
              <span className="subtitulo">(todas as modalidades por um valor único)</span>
            </p>
          ) : null}
          {prova.descricao && <p style={{ marginTop: 0 }}>{prova.descricao}</p>}
          {prova.regras && (
            <details className="cartao" style={{ marginBottom: 16 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Regulamento</summary>
              <p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{prova.regras}</p>
            </details>
          )}
        </>
      )}

      <Modalidades prova={prova} aoMudar={carregar} />
      <Inscricoes provaId={provaId} />
    </>
  );
}

// ----------------------------------------------------------- modalidades
function Modalidades({ prova, aoMudar }: { prova: ProvaLiga; aoMudar: () => void }) {
  const modalidades = prova.modalidades ?? [];
  const [adicionando, setAdicionando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [rankingId, setRankingId] = useState<string | null>(null);

  async function criar(d: DadosModalidade) {
    await api(`/api/admin/provas/${prova.id}/modalidades`, {
      metodo: 'POST',
      corpo: payloadModalidade(d),
    });
    setAdicionando(false);
    aoMudar();
  }

  async function salvar(id: string, d: DadosModalidade) {
    await api(`/api/admin/modalidades/${id}`, { metodo: 'PATCH', corpo: payloadModalidade(d) });
    setEditandoId(null);
    aoMudar();
  }

  async function excluir(id: string) {
    if (!confirm('Excluir a modalidade e todas as suas inscrições?')) return;
    await api(`/api/admin/modalidades/${id}`, { metodo: 'DELETE' });
    if (rankingId === id) setRankingId(null);
    aoMudar();
  }

  return (
    <>
      <div className="cabeca-secao" style={{ marginTop: 28 }}>
        <h2 style={{ margin: 0 }}>Modalidades</h2>
        {!adicionando && <button onClick={() => setAdicionando(true)}>+ Nova modalidade</button>}
      </div>

      {adicionando && (
        <div className="cartao" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Nova modalidade</h3>
          <FormularioModalidade
            aoSalvar={criar}
            aoCancelar={() => setAdicionando(false)}
            textoBotao="Criar modalidade"
          />
        </div>
      )}

      {modalidades.length === 0 && !adicionando ? (
        <div className="cartao">
          <p className="subtitulo" style={{ margin: 0 }}>
            Nenhuma modalidade ainda. Crie uma para abrir as inscrições.
          </p>
        </div>
      ) : (
        <div className="grade" style={{ gap: 14 }}>
          {modalidades.map((m) => (
            <div className="cartao" key={m.id}>
              {editandoId === m.id ? (
                <>
                  <h3 style={{ marginTop: 0 }}>Editar modalidade</h3>
                  <FormularioModalidade
                    modalidade={m}
                    aoSalvar={(d) => salvar(m.id, d)}
                    aoCancelar={() => setEditandoId(null)}
                    textoBotao="Salvar"
                  />
                </>
              ) : (
                <>
                  <div className="cabeca-secao" style={{ marginBottom: 8 }}>
                    <div>
                      <h3 style={{ margin: 0 }}>{m.nome}</h3>
                      <p className="subtitulo" style={{ margin: '4px 0 0' }}>
                        {ROTULO_CATEGORIA_ARMAMENTO[m.categoriaArmamento]}
                        {' · '}
                        {reais(m.valorCentavos, true)}
                        {' · '}
                        {ROTULO_ORDENAMENTO[m.ordenamento]}
                        {' · '}
                        {m.totalInscricoes} inscrito(s)
                      </p>
                      <p className="subtitulo" style={{ margin: '2px 0 0' }}>
                        {m.calibresPermitidos.length > 0
                          ? `Calibres: ${m.calibresPermitidos.join(', ')}`
                          : 'Qualquer calibre'}
                        {m.permiteMultiplasInscricoes ? ' · múltiplas inscrições' : ''}
                      </p>
                    </div>
                    <div className="linha-acoes">
                      <button
                        className="secundario pequeno"
                        onClick={() => setRankingId(rankingId === m.id ? null : m.id)}
                      >
                        {rankingId === m.id ? 'Fechar' : 'Ranking'}
                      </button>
                      <button className="secundario pequeno" onClick={() => setEditandoId(m.id)}>
                        Editar
                      </button>
                      <button className="perigo pequeno" onClick={() => excluir(m.id)}>
                        Excluir
                      </button>
                    </div>
                  </div>
                  {m.descricao && <p style={{ marginTop: 0 }}>{m.descricao}</p>}
                  {rankingId === m.id && (
                    <div style={{ marginTop: 12, borderTop: '1px solid var(--borda)', paddingTop: 16 }}>
                      <RankingModalidade modalidade={m} />
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function RankingModalidade({ modalidade }: { modalidade: ModalidadeProva }) {
  const [linhas, setLinhas] = useState<LinhaRankingModalidade[] | null>(null);

  useEffect(() => {
    api<{ ranking: LinhaRankingModalidade[] }>(`/api/admin/modalidades/${modalidade.id}/ranking`)
      .then((r) => setLinhas(r.ranking))
      .catch(() => setLinhas([]));
  }, [modalidade.id]);

  if (linhas === null) return <p className="subtitulo">Carregando ranking…</p>;
  if (linhas.length === 0)
    return (
      <p className="subtitulo" style={{ margin: 0 }}>
        Nenhuma execução aprovada ainda. O ranking aparece após a moderação.
      </p>
    );

  return (
    <table>
      <thead>
        <tr>
          <th style={{ width: 48 }}>#</th>
          <th>Atirador</th>
          <th style={{ textAlign: 'right' }}>Pontuação</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.usuarioId}>
            <td>{l.posicao}º</td>
            <td>{l.nome}</td>
            <td style={{ textAlign: 'right' }}>{l.pontuacao}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ----------------------------------------------------------- inscrições
function Inscricoes({ provaId }: { provaId: string }) {
  const [itens, setItens] = useState<InscricaoProva[] | null>(null);

  useEffect(() => {
    api<{ inscricoes: InscricaoProva[] }>(`/api/admin/provas/${provaId}/inscricoes`)
      .then((r) => setItens(r.inscricoes))
      .catch(() => setItens([]));
  }, [provaId]);

  async function verCraf(inscricaoId: string) {
    try {
      await abrirArquivoApi(`/api/admin/inscricoes/${inscricaoId}/craf`);
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'CRAF indisponível');
    }
  }

  return (
    <>
      <RelatoriosProva inscricoes={itens ?? []} />

      <h2 style={{ marginTop: 28 }}>Inscritos</h2>
      <div className="cartao" style={{ padding: 0 }}>
        {itens === null ? (
          <div className="vazio">Carregando…</div>
        ) : itens.length === 0 ? (
          <div className="vazio">Nenhuma inscrição ainda.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Atirador</th>
                <th>Modalidade</th>
                <th>Arma</th>
                <th>Pagamento</th>
                <th>Execução</th>
                <th>CRAF</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => {
                const pg = ROTULO_STATUS_INSCRICAO[i.status];
                const mod = i.execucao ? ROTULO_STATUS_MODERACAO[i.execucao.statusModeracao] : null;
                return (
                  <tr key={i.id}>
                    <td>{i.usuarioNome}</td>
                    <td>{i.modalidadeNome}</td>
                    <td>
                      {i.armaEspecie ?? '—'}
                      {i.armaCalibre ? ` · ${i.armaCalibre}` : ''}
                      {i.armaNumeroSerie ? (
                        <span className="subtitulo"> · nº {i.armaNumeroSerie}</span>
                      ) : null}
                    </td>
                    <td>
                      <span className={`etiqueta ${pg.classe}`}>{pg.rotulo}</span>
                      {i.valorCentavos > 0 && (
                        <span className="subtitulo"> · {reais(i.valorCentavos)}</span>
                      )}
                    </td>
                    <td>
                      {mod ? <span className={`etiqueta ${mod.classe}`}>{mod.rotulo}</span> : '—'}
                    </td>
                    <td>
                      {i.crafNumero || i.execucao ? (
                        <button className="secundario pequeno" onClick={() => verCraf(i.id)}>
                          Ver CRAF
                        </button>
                      ) : (
                        '—'
                      )}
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
