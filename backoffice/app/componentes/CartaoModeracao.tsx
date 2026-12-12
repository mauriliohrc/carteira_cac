'use client';

import { useEffect, useState } from 'react';
import { abrirArquivoApi, api, baixarArquivoApi, ErroApi, lerToken, urlApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import {
  ROTULO_ORDENAMENTO,
  ROTULO_STATUS_MODERACAO,
  type ExecucaoModeracao,
  type ModeloAlvo,
} from '@/lib/tipos';
import { MarcadorAlvo, type MarcacaoAlvo } from './MarcadorAlvo';

/** Card de moderação de uma execução: vídeo + foto do alvo + decisão.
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
  const [pontuacao, setPontuacao] = useState<string>(
    e.pontuacaoFinal != null ? String(e.pontuacaoFinal) : ''
  );
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState<null | 'ACEITO' | 'REJEITADO'>(null);
  const [modelo, setModelo] = useState<ModeloAlvo | null>(null);
  const [marcacao, setMarcacao] = useState<MarcacaoAlvo | null>(
    (e.marcacaoAlvo as MarcacaoAlvo | null) ?? null
  );

  // Carrega o modelo de alvo da modalidade (habilita a marcação sobre a foto).
  useEffect(() => {
    if (!e.modeloAlvoId) return;
    api<{ modelo: ModeloAlvo }>(`/api/admin/modelos-alvo/${e.modeloAlvoId}`)
      .then((r) => setModelo(r.modelo))
      .catch(() => {});
  }, [e.modeloAlvoId]);

  // A pontuação da marcação alimenta o campo de pontuação final.
  function aoMarcar(m: MarcacaoAlvo) {
    setMarcacao(m);
    setPontuacao(String(m.total));
  }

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
          ...(marcacao ? { marcacaoAlvo: marcacao } : {}),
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

        {/* Foto do alvo */}
        <div>
          <div style={{ fontSize: 12, color: 'var(--texto-suave)', marginBottom: 6 }}>Foto do alvo</div>
          {alvoUrl ? (
            <>
              {/* Foto original (clicável: abre em tela cheia em nova aba) */}
              <a href={alvoUrl} target="_blank" rel="noreferrer" title="Ver em tela cheia">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={alvoUrl}
                  alt="Foto do alvo"
                  style={{ display: 'block', width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 10, border: '1px solid var(--borda)', background: 'var(--superficie-2)', cursor: 'zoom-in' }}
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

      {/* Marcação dos disparos sobre a foto (quando a modalidade tem modelo de alvo) */}
      {modelo && alvoUrl ? (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
            🎯 Marcar disparos — modelo: {modelo.nome}
          </div>
          <MarcadorAlvo execId={e.id} alvoUrl={alvoUrl} modelo={modelo} inicial={marcacao} onChange={aoMarcar} />
        </div>
      ) : e.modeloAlvoId && alvoUrl ? (
        <p className="subtitulo" style={{ marginTop: 12 }}>Carregando modelo de alvo…</p>
      ) : alvoUrl ? (
        <p className="subtitulo" style={{ marginTop: 12 }}>
          Esta modalidade não tem modelo de alvo — informe a pontuação manualmente.
        </p>
      ) : null}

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
