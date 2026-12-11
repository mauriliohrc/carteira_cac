'use client';

import { useState } from 'react';
import { abrirArquivoApi, api, baixarArquivoApi, ErroApi, lerToken, urlApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import {
  ROTULO_ORDENAMENTO,
  ROTULO_STATUS_MODERACAO,
  type AnaliseAlvo,
  type ExecucaoModeracao,
} from '@/lib/tipos';

/** Card de moderação de uma execução: vídeo + alvo (original/IA) + decisão.
 *  Serve tanto para moderar pela 1ª vez quanto para REANALISAR (remarcar). */
export function CartaoModeracao({
  execucao: e,
  aoResolver,
  destacado,
}: {
  execucao: ExecucaoModeracao;
  aoResolver: () => void;
  destacado?: boolean;
}) {
  const statusAtual = ROTULO_STATUS_MODERACAO[e.statusModeracao];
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
          justificativa: justificativa.trim() || null,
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

  async function baixarVideo() {
    try {
      await baixarArquivoApi(`/api/admin/execucoes/${e.id}/video`, `video-${e.identificadorAuditoria}.mp4`);
    } catch (err) {
      alert(err instanceof ErroApi ? err.message : 'Vídeo indisponível');
    }
  }

  async function baixarAlvo() {
    if (!e.alvoUploadId) return;
    try {
      await baixarArquivoApi(`/uploads/${e.alvoUploadId}`, `alvo-${e.identificadorAuditoria}.jpg`);
    } catch (err) {
      alert(err instanceof ErroApi ? err.message : 'Foto indisponível');
    }
  }

  const alvoUrl = e.alvoUploadId ? urlApi(`/uploads/${e.alvoUploadId}`) : null;
  const disparos = gemini?.disparos ?? [];

  return (
    <div
      className="cartao"
      id={`exec-${e.id}`}
      style={destacado ? { borderColor: 'var(--acento)', boxShadow: '0 0 0 2px var(--acento)' } : undefined}
    >
      <div className="cabeca-secao" style={{ marginBottom: 8 }}>
        <div>
          <h3 style={{ margin: 0 }}>
            {e.provaNome} — {e.modalidadeNome}{' '}
            <span className={`etiqueta ${statusAtual.classe}`} style={{ verticalAlign: 'middle' }}>
              {statusAtual.rotulo}
            </span>
          </h3>
          <p className="subtitulo" style={{ margin: '4px 0 0' }}>
            {e.usuarioNome} · {ROTULO_ORDENAMENTO[e.ordenamento]} ·{' '}
            {e.realizadaEm ? dataHora(e.realizadaEm) : 'data não registrada'}
          </p>
          <p className="subtitulo" style={{ margin: '2px 0 0' }}>
            Arma: {e.armaEspecie ?? '—'}
            {e.armaCalibre ? ` · ${e.armaCalibre}` : ''}
            {e.crafNumero ? ` · CRAF ${e.crafNumero}` : ''} · <code>{e.identificadorAuditoria}</code>
          </p>
        </div>
        <button className="secundario pequeno" onClick={verCraf}>
          Ver CRAF
        </button>
      </div>

      <div className="grade cols-2" style={{ gap: 16, alignItems: 'start' }}>
        {/* Vídeo de auditoria */}
        <div>
          <div style={{ fontSize: 12, color: 'var(--texto-suave)', marginBottom: 6 }}>Vídeo de auditoria</div>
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
                style={{ width: '100%', maxHeight: 280, borderRadius: 10, border: '1px solid var(--borda)', background: '#000' }}
              />
              <div className="linha-acoes" style={{ marginTop: 6 }}>
                <button className="secundario pequeno" onClick={baixarVideo}>
                  ⬇ Baixar vídeo
                </button>
                {e.videoCompactado && (
                  <span className="subtitulo" style={{ fontSize: 12 }}>Arquivado (compactado)</span>
                )}
              </div>
            </>
          ) : (
            <div className="vazio" style={{ borderRadius: 10, border: '1px dashed var(--borda)' }}>
              Vídeo ainda não disponível.
            </div>
          )}
        </div>

        {/* Foto do alvo com marcação da IA */}
        <div>
          <div style={{ fontSize: 12, color: 'var(--texto-suave)', marginBottom: 6 }}>Foto do alvo</div>
          {alvoUrl ? (
            <>
              {/* Análise da IA (original + marcação dos disparos sobreposta) */}
              {disparos.length > 0 ? (
                <>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--latao)', marginBottom: 4 }}>
                    Análise da IA
                  </div>
                  <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--borda)', background: 'var(--superficie-2)' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={alvoUrl} alt="Alvo analisado pela IA" style={{ display: 'block', width: '100%', maxHeight: 260, objectFit: 'contain' }} />
                    {disparos.map((d, i) => (
                      <span
                        key={i}
                        title={`${d.regiao} · ${d.pontos} pts`}
                        style={{
                          position: 'absolute',
                          left: `${(d.x ?? 0) * 100}%`,
                          top: `${(d.y ?? 0) * 100}%`,
                          transform: 'translate(-50%, -50%)',
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          border: '2px solid #F2C94C',
                          background: 'rgba(242,201,76,0.28)',
                          color: '#fff',
                          fontSize: 11,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {i + 1}
                      </span>
                    ))}
                  </div>
                </>
              ) : null}

              {/* Original (clicável: abre em tela cheia em nova aba) */}
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--texto-suave)', margin: '10px 0 4px' }}>
                Original
              </div>
              <a href={alvoUrl} target="_blank" rel="noreferrer" title="Ver original em tela cheia">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={alvoUrl}
                  alt="Foto original do alvo"
                  style={{ display: 'block', width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 10, border: '1px solid var(--borda)', background: 'var(--superficie-2)', cursor: 'zoom-in' }}
                />
              </a>

              <div className="linha-acoes" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                <a href={alvoUrl} target="_blank" rel="noreferrer">
                  <button className="secundario pequeno">Ver original</button>
                </a>
                <button className="secundario pequeno" onClick={baixarAlvo}>
                  ⬇ Baixar foto
                </button>
                <button className="secundario pequeno" onClick={verCraf}>
                  Ver CRAF
                </button>
              </div>
            </>
          ) : (
            <div className="vazio" style={{ borderRadius: 10, border: '1px dashed var(--borda)' }}>
              Foto ainda não enviada.
            </div>
          )}
        </div>
      </div>

      {/* Sugestão da IA */}
      <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: 'var(--superficie-2)', border: '1px solid var(--borda)' }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>🤖 Sugestão da IA</div>
        {gemini ? (
          <>
            <p className="subtitulo" style={{ margin: 0 }}>
              {gemini.quantidade} disparo(s) · pontuação sugerida{' '}
              <strong style={{ color: 'var(--texto)' }}>{gemini.pontuacaoTotal}</strong>
            </p>
            {disparos.length > 0 && (
              <p className="subtitulo" style={{ margin: '4px 0 0' }}>
                {disparos.map((d, i) => `#${i + 1} ${d.regiao} (${d.pontos})`).join(' · ')}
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
          <input value={pontuacao} onChange={(ev) => setPontuacao(ev.target.value)} inputMode="decimal" placeholder="Ex.: 95" />
        </div>
        <div className="campo" style={{ margin: 0 }}>
          <label>Justificativa (obrigatória só ao rejeitar)</label>
          <textarea
            value={justificativa}
            onChange={(ev) => setJustificativa(ev.target.value)}
            maxLength={2000}
            style={{ minHeight: 60 }}
            placeholder="Opcional ao aprovar; obrigatória ao rejeitar."
          />
        </div>
      </div>

      {erro && <p className="erro">{erro}</p>}
      <div className="linha-acoes" style={{ marginTop: 10 }}>
        <button disabled={enviando !== null} onClick={() => moderar('ACEITO')}>
          {enviando === 'ACEITO' ? 'Aprovando…' : 'Aprovar e lançar no ranking'}
        </button>
        <button className="perigo" disabled={enviando !== null} onClick={() => moderar('REJEITADO')}>
          {enviando === 'REJEITADO' ? 'Rejeitando…' : 'Rejeitar'}
        </button>
      </div>
    </div>
  );
}
