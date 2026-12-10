'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { abrirArquivoApi, api, ErroApi, lerToken, urlApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import {
  ROTULO_CATEGORIA_ARMAMENTO,
  ROTULO_ORDENAMENTO,
  type AnaliseAlvo,
  type ExecucaoModeracao,
} from '@/lib/tipos';
import { Protegido } from '../../componentes/Protegido';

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
            Confira o vídeo de auditoria e a foto do alvo. A IA sugere a pontuação — você confirma
            ou corrige. Só o que for aprovado entra no ranking.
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

function CartaoModeracao({
  execucao: e,
  aoResolver,
}: {
  execucao: ExecucaoModeracao;
  aoResolver: () => void;
}) {
  const gemini = (e.geminiContagem as AnaliseAlvo | null) ?? null;
  const sugerida = e.geminiPontuacao ?? gemini?.pontuacaoTotal ?? null;
  const [pontuacao, setPontuacao] = useState<string>(sugerida != null ? String(sugerida) : '');
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState<null | 'ACEITO' | 'REJEITADO'>(null);

  async function moderar(status: 'ACEITO' | 'REJEITADO') {
    setErro('');
    if (status === 'REJEITADO' && justificativa.trim().length < 3) {
      setErro('Escreva o motivo da rejeição.');
      return;
    }
    if (status === 'ACEITO' && (pontuacao.trim() === '' || Number.isNaN(Number(pontuacao)))) {
      setErro('Informe a pontuação final para aprovar.');
      return;
    }
    setEnviando(status);
    try {
      await api(`/api/admin/execucoes/${e.id}/moderar`, {
        metodo: 'PATCH',
        corpo: {
          status,
          justificativa: justificativa.trim(),
          pontuacaoFinal: status === 'ACEITO' ? Number(pontuacao) : null,
        },
      });
      aoResolver();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Falha ao salvar a moderação');
      setEnviando(null);
    }
  }

  async function verCraf() {
    try {
      await abrirArquivoApi(`/api/admin/inscricoes/${e.inscricaoId}/craf`);
    } catch (err) {
      alert(err instanceof ErroApi ? err.message : 'CRAF indisponível');
    }
  }

  return (
    <div className="cartao">
      <div className="cabeca-secao" style={{ marginBottom: 8 }}>
        <div>
          <h3 style={{ margin: 0 }}>
            {e.provaNome} — {e.modalidadeNome}
          </h3>
          <p className="subtitulo" style={{ margin: '4px 0 0' }}>
            {e.usuarioNome} · {ROTULO_ORDENAMENTO[e.ordenamento]} ·{' '}
            {e.realizadaEm ? dataHora(e.realizadaEm) : 'data não registrada'}
          </p>
          <p className="subtitulo" style={{ margin: '2px 0 0' }}>
            Arma: {e.armaEspecie ?? '—'}
            {e.armaCalibre ? ` · ${e.armaCalibre}` : ''}
            {e.crafNumero ? ` · CRAF ${e.crafNumero}` : ''}
            {' · '}
            <code>{e.identificadorAuditoria}</code>
          </p>
        </div>
        <button className="secundario pequeno" onClick={verCraf}>
          Ver CRAF
        </button>
      </div>

      <div className="grade cols-2" style={{ gap: 16, alignItems: 'start' }}>
        {/* Vídeo de auditoria */}
        <div>
          <div style={{ fontSize: 12, color: 'var(--texto-suave)', marginBottom: 6 }}>
            Vídeo de auditoria
          </div>
          {e.youtubeVideoId ? (
            <div
              style={{
                position: 'relative',
                paddingBottom: '56.25%',
                height: 0,
                borderRadius: 10,
                overflow: 'hidden',
                border: '1px solid var(--borda)',
              }}
            >
              <iframe
                src={`https://www.youtube.com/embed/${e.youtubeVideoId}`}
                title="Vídeo de auditoria"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
              />
            </div>
          ) : e.temVideoServidor ? (
            <>
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video
                controls
                preload="metadata"
                src={`${urlApi(`/api/admin/execucoes/${e.id}/video`)}?token=${encodeURIComponent(lerToken() ?? '')}`}
                style={{
                  width: '100%',
                  maxHeight: 280,
                  borderRadius: 10,
                  border: '1px solid var(--borda)',
                  background: '#000',
                }}
              />
              {e.videoCompactado && (
                <p className="subtitulo" style={{ margin: '6px 0 0' }}>
                  Vídeo arquivado (compactado após a moderação).
                </p>
              )}
            </>
          ) : (
            <div className="vazio" style={{ borderRadius: 10, border: '1px dashed var(--borda)' }}>
              Vídeo ainda não disponível.
            </div>
          )}
          {e.youtubeUrl && (
            <p style={{ margin: '6px 0 0' }}>
              <a href={e.youtubeUrl} target="_blank" rel="noreferrer">
                Abrir no YouTube ↗
              </a>
            </p>
          )}
        </div>

        {/* Foto do alvo */}
        <div>
          <div style={{ fontSize: 12, color: 'var(--texto-suave)', marginBottom: 6 }}>
            Foto do alvo
          </div>
          {e.alvoUploadId ? (
            <a href={urlApi(`/uploads/${e.alvoUploadId}`)} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlApi(`/uploads/${e.alvoUploadId}`)}
                alt="Foto do alvo"
                style={{
                  width: '100%',
                  maxHeight: 280,
                  objectFit: 'contain',
                  borderRadius: 10,
                  border: '1px solid var(--borda)',
                  background: 'var(--superficie-2)',
                }}
              />
            </a>
          ) : (
            <div className="vazio" style={{ borderRadius: 10, border: '1px dashed var(--borda)' }}>
              Foto ainda não enviada.
            </div>
          )}
        </div>
      </div>

      {/* Sugestão da IA */}
      <div
        style={{
          marginTop: 14,
          padding: 12,
          borderRadius: 10,
          background: 'var(--superficie-2)',
          border: '1px solid var(--borda)',
        }}
      >
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>🤖 Sugestão da IA</div>
        {gemini ? (
          <>
            <p className="subtitulo" style={{ margin: 0 }}>
              {gemini.quantidade} disparo(s) · pontuação sugerida{' '}
              <strong style={{ color: 'var(--texto)' }}>{gemini.pontuacaoTotal}</strong>
            </p>
            {gemini.disparos.length > 0 && (
              <p className="subtitulo" style={{ margin: '4px 0 0' }}>
                {gemini.disparos.map((d) => `${d.regiao} (${d.pontos})`).join(' · ')}
              </p>
            )}
            {gemini.observacao && (
              <p className="subtitulo" style={{ margin: '4px 0 0', fontStyle: 'italic' }}>
                “{gemini.observacao}”
              </p>
            )}
          </>
        ) : (
          <p className="subtitulo" style={{ margin: 0 }}>
            Sem sugestão automática — conte os disparos pela foto e informe a pontuação.
          </p>
        )}
      </div>

      {/* Decisão */}
      <div className="grade cols-2" style={{ gap: 16, marginTop: 14, alignItems: 'start' }}>
        <div className="campo" style={{ margin: 0 }}>
          <label>Pontuação final (ao aprovar)</label>
          <input
            value={pontuacao}
            onChange={(ev) => setPontuacao(ev.target.value)}
            inputMode="decimal"
            placeholder="Ex.: 95"
          />
        </div>
        <div className="campo" style={{ margin: 0 }}>
          <label>Justificativa (obrigatória só ao rejeitar)</label>
          <textarea
            value={justificativa}
            onChange={(ev) => setJustificativa(ev.target.value)}
            maxLength={2000}
            style={{ minHeight: 60 }}
            placeholder="Opcional ao aprovar; obrigatória ao rejeitar (o atirador vê o motivo)."
          />
        </div>
      </div>

      {erro && <p className="erro">{erro}</p>}
      <div className="linha-acoes" style={{ marginTop: 10 }}>
        <button disabled={enviando !== null} onClick={() => moderar('ACEITO')}>
          {enviando === 'ACEITO' ? 'Aprovando…' : 'Aprovar e lançar no ranking'}
        </button>
        <button
          className="perigo"
          disabled={enviando !== null}
          onClick={() => moderar('REJEITADO')}
        >
          {enviando === 'REJEITADO' ? 'Rejeitando…' : 'Rejeitar'}
        </button>
      </div>
    </div>
  );
}
