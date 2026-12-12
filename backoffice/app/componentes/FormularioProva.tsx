'use client';

import { useEffect, useRef, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import {
  ABRANGENCIAS_COM_ENTIDADE,
  ROTULO_ABRANGENCIA,
  type AbrangenciaProva,
  type Entidade,
  type ProvaLiga,
} from '@/lib/tipos';

/** Lê um arquivo como base64 (sem o prefixo `data:`). */
function lerArquivoBase64(file: File): Promise<{ mime: string; dadosBase64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo'));
    reader.onload = () => {
      const r = String(reader.result ?? '');
      const base64 = r.includes(',') ? r.slice(r.indexOf(',') + 1) : r;
      resolve({ mime: file.type || 'image/jpeg', dadosBase64: base64 });
    };
    reader.readAsDataURL(file);
  });
}

/** 'YYYY-MM-DD' para <input type="date"> a partir de um ISO (ou null). */
function paraData(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

/** centavos -> "123,45" (campo em reais); null/0 -> ''. */
function centavosParaCampo(c: number | null | undefined): string {
  if (!c) return '';
  return (c / 100).toFixed(2).replace('.', ',');
}

/** "123,45" / "123.45" / "R$ 123" -> centavos (null se vazio). */
export function campoParaCentavos(v: string): number | null {
  const limpo = v.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.');
  if (limpo.trim() === '') return null;
  const n = Number(limpo);
  if (Number.isNaN(n) || n < 0) return null;
  return Math.round(n * 100);
}

export interface DadosProva {
  nome: string;
  descricao: string;
  bannerUrl: string;
  regras: string;
  abrangencia: AbrangenciaProva;
  entidadeIds: string[];
  valorPacote: string; // em reais, texto
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
  ativo: boolean;
  disponivel: boolean;
}

/** True se a abrangência escolhida exige lista de entidades. */
function exigeEntidade(a: AbrangenciaProva): boolean {
  return ABRANGENCIAS_COM_ENTIDADE.includes(a);
}

function inicial(p?: ProvaLiga): DadosProva {
  return {
    nome: p?.nome ?? '',
    descricao: p?.descricao ?? '',
    bannerUrl: p?.bannerUrl ?? '',
    regras: p?.regras ?? '',
    abrangencia: p?.abrangencia ?? 'NACIONAL',
    entidadeIds: p?.entidadeIds ?? [],
    valorPacote: centavosParaCampo(p?.valorPacoteCentavos),
    dataInicio: paraData(p?.dataInicio ?? null),
    dataFim: paraData(p?.dataFim ?? null),
    ativo: p?.ativo ?? true,
    disponivel: p?.disponivel ?? false,
  };
}

export function paraPayload(d: DadosProva) {
  const ou = (v: string) => (v.trim() === '' ? null : v.trim());
  return {
    nome: d.nome.trim(),
    descricao: ou(d.descricao),
    bannerUrl: ou(d.bannerUrl),
    regras: ou(d.regras),
    abrangencia: d.abrangencia,
    entidadeIds: exigeEntidade(d.abrangencia) ? d.entidadeIds : [],
    valorPacoteCentavos: campoParaCentavos(d.valorPacote),
    dataInicio: d.dataInicio,
    dataFim: d.dataFim,
    ativo: d.ativo,
    disponivel: d.disponivel,
  };
}

export function FormularioProva({
  prova,
  aoSalvar,
  textoBotao = 'Salvar',
}: {
  prova?: ProvaLiga;
  aoSalvar: (d: DadosProva) => Promise<void>;
  textoBotao?: string;
}) {
  const [d, setD] = useState<DadosProva>(inicial(prova));
  const [entidades, setEntidades] = useState<Entidade[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroUpload, setErroUpload] = useState('');
  const inputArquivo = useRef<HTMLInputElement>(null);

  function set<K extends keyof DadosProva>(k: K, v: DadosProva[K]) {
    setD((atual) => ({ ...atual, [k]: v }));
  }

  // Carrega as entidades só quando a abrangência pode exigir seleção.
  useEffect(() => {
    if (entidades.length > 0) return;
    api<{ entidades: Entidade[] }>('/api/admin/entidades')
      .then((r) => setEntidades(r.entidades.filter((e) => e.ativo)))
      .catch(() => {});
  }, [entidades.length]);

  function alternarEntidade(id: string) {
    setD((atual) => ({
      ...atual,
      entidadeIds: atual.entidadeIds.includes(id)
        ? atual.entidadeIds.filter((x) => x !== id)
        : [...atual.entidadeIds, id],
    }));
  }

  async function enviarArquivo(file: File) {
    setErroUpload('');
    if (!file.type.startsWith('image/')) {
      setErroUpload('Selecione uma imagem.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErroUpload('Imagem muito grande (máx. 5 MB).');
      return;
    }
    setEnviando(true);
    try {
      const { mime, dadosBase64 } = await lerArquivoBase64(file);
      const r = await api<{ url: string }>('/api/admin/uploads', {
        metodo: 'POST',
        corpo: { mime, dadosBase64 },
      });
      set('bannerUrl', r.url);
    } catch (err) {
      setErroUpload(err instanceof ErroApi ? err.message : 'Falha ao enviar a imagem');
    } finally {
      setEnviando(false);
      if (inputArquivo.current) inputArquivo.current.value = '';
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (!d.dataInicio || !d.dataFim) {
      setErro('Informe as datas de início e fim.');
      return;
    }
    if (new Date(d.dataFim) < new Date(d.dataInicio)) {
      setErro('A data de fim não pode ser antes do início.');
      return;
    }
    if (exigeEntidade(d.abrangencia) && d.entidadeIds.length === 0) {
      setErro('Escolha ao menos uma entidade para este público.');
      return;
    }
    setSalvando(true);
    try {
      await aoSalvar(d);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Falha ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form className="cartao" onSubmit={enviar}>
      <div className="campo">
        <label>Nome da prova *</label>
        <input
          value={d.nome}
          onChange={(e) => set('nome', e.target.value)}
          placeholder="Ex.: Copa Liga de Precisão 2027"
          required
        />
      </div>

      <div className="campo">
        <label>Descrição (aparece no app)</label>
        <textarea
          value={d.descricao}
          onChange={(e) => set('descricao', e.target.value)}
          maxLength={2000}
          style={{ minHeight: 90 }}
          placeholder="Resumo curto que o atirador lê antes de se inscrever."
        />
      </div>

      <div className="campo">
        <label>Banner / foto</label>
        {d.bannerUrl ? (
          <div style={{ marginBottom: 10 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={d.bannerUrl}
              alt="Prévia do banner"
              style={{
                width: '100%',
                maxHeight: 200,
                objectFit: 'cover',
                borderRadius: 10,
                border: '1px solid var(--borda)',
              }}
            />
          </div>
        ) : null}
        <div className="linha-acoes" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="secundario"
            disabled={enviando}
            onClick={() => inputArquivo.current?.click()}
          >
            {enviando ? 'Enviando…' : d.bannerUrl ? 'Trocar imagem' : 'Enviar imagem'}
          </button>
          {d.bannerUrl ? (
            <button type="button" className="secundario" onClick={() => set('bannerUrl', '')}>
              Remover
            </button>
          ) : null}
        </div>
        <input
          ref={inputArquivo}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void enviarArquivo(f);
          }}
        />
        {erroUpload && <p className="erro">{erroUpload}</p>}
        <input
          value={d.bannerUrl}
          onChange={(e) => set('bannerUrl', e.target.value)}
          placeholder="ou cole uma URL: https://…"
          style={{ marginTop: 8 }}
        />
        <p className="ajuda-previa">JPG, PNG, WEBP ou GIF até 5 MB.</p>
      </div>

      <div className="campo">
        <label>Quem pode participar *</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(Object.keys(ROTULO_ABRANGENCIA) as AbrangenciaProva[]).map((a) => (
            <label key={a} className="radio-opcao" style={{ width: 'fit-content' }}>
              <input
                type="radio"
                name="abrangencia"
                checked={d.abrangencia === a}
                onChange={() => set('abrangencia', a)}
                style={{ width: 'auto' }}
              />
              {ROTULO_ABRANGENCIA[a]}
            </label>
          ))}
        </div>
        {exigeEntidade(d.abrangencia) && (
          <div
            style={{
              marginTop: 10,
              border: '1px solid var(--borda)',
              borderRadius: 10,
              padding: 12,
              maxHeight: 220,
              overflowY: 'auto',
              display: 'grid',
              gap: 6,
            }}
          >
            {entidades.length === 0 ? (
              <p className="subtitulo" style={{ margin: 0 }}>
                Carregando entidades…
              </p>
            ) : (
              entidades.map((e) => (
                <label key={e.id} className="radio-opcao" style={{ width: 'fit-content' }}>
                  <input
                    type="checkbox"
                    checked={d.entidadeIds.includes(e.id)}
                    onChange={() => alternarEntidade(e.id)}
                    style={{ width: 'auto' }}
                  />
                  {e.nome}
                  {e.uf ? ` · ${e.uf}` : ''}
                </label>
              ))
            )}
          </div>
        )}
        <p className="ajuda-previa">
          <strong>Nacional:</strong> todo filiado ativo da liga.{' '}
          <strong>Entidades específicas:</strong> filiados vinculados às entidades escolhidas.{' '}
          <strong>Aberta a todos:</strong> qualquer usuário do app, sem exigir filiação nem
          vínculo. <strong>Entidade:</strong> quem tem vínculo com as entidades escolhidas, mesmo
          sem ser filiado à liga.
        </p>
      </div>

      <div className="grade cols-2">
        <div className="campo">
          <label>Data de início *</label>
          <input
            type="date"
            value={d.dataInicio}
            onChange={(e) => set('dataInicio', e.target.value)}
            required
          />
        </div>
        <div className="campo">
          <label>Data de fim *</label>
          <input
            type="date"
            value={d.dataFim}
            onChange={(e) => set('dataFim', e.target.value)}
            required
          />
        </div>
      </div>

      <div className="campo">
        <label>Pacote: todas as modalidades por um valor único (opcional)</label>
        <input
          value={d.valorPacote}
          onChange={(e) => set('valorPacote', e.target.value)}
          inputMode="decimal"
          placeholder="Ex.: 150,00 — deixe vazio para cobrar por modalidade"
        />
        <p className="ajuda-previa">
          Deixe vazio para que cada modalidade seja cobrada pelo seu próprio valor.
        </p>
      </div>

      <div className="campo">
        <label>Regras / regulamento</label>
        <textarea
          value={d.regras}
          onChange={(e) => set('regras', e.target.value)}
          maxLength={20000}
          style={{ minHeight: 120 }}
        />
      </div>

      <div className="campo">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={d.disponivel}
            onChange={(e) => set('disponivel', e.target.checked)}
            style={{ width: 'auto' }}
          />
          Disponível no app (publicada — aparece na listagem para quem tem acesso)
        </label>
        <p className="ajuda-previa">
          Desmarque para manter como rascunho: a prova não é listada na API do app.
        </p>
      </div>

      <div className="campo">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={d.ativo}
            onChange={(e) => set('ativo', e.target.checked)}
            style={{ width: 'auto' }}
          />
          Ativa (não arquivada; respeita o prazo de início/fim)
        </label>
      </div>

      {erro && <p className="erro">{erro}</p>}
      <button type="submit" disabled={salvando}>
        {salvando ? 'Salvando…' : textoBotao}
      </button>
    </form>
  );
}
