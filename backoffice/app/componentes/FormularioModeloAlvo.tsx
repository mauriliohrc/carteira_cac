'use client';

import { useRef, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import {
  ROTULO_REGRA_LINHA,
  type ModeloAlvo,
  type PontoNorm,
  type RegraLinhaAlvo,
  type ZonaAlvo,
} from '@/lib/tipos';
import { EditorZonasAlvo } from './EditorZonasAlvo';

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

export interface DadosModeloAlvo {
  nome: string;
  descricao: string;
  referenciaUrl: string;
  larguraMm: string;
  alturaMm: string;
  regraLinha: RegraLinhaAlvo;
  zonas: ZonaAlvo[];
  borda: PontoNorm[] | null;
  bordaRaio: number;
  ativo: boolean;
}

function inicial(m?: ModeloAlvo): DadosModeloAlvo {
  return {
    nome: m?.nome ?? '',
    descricao: m?.descricao ?? '',
    referenciaUrl: m?.referenciaUrl ?? '',
    larguraMm: m?.larguraMm != null ? String(m.larguraMm) : '',
    alturaMm: m?.alturaMm != null ? String(m.alturaMm) : '',
    regraLinha: m?.regraLinha ?? 'MAIOR',
    zonas: m?.zonas ?? [],
    borda: m?.bordaPontos ?? null,
    bordaRaio: m?.bordaRaioCanto ?? 0,
    ativo: m?.ativo ?? true,
  };
}

export function paraPayload(d: DadosModeloAlvo) {
  const inteiro = (v: string) => {
    const n = parseInt(v.trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return {
    nome: d.nome.trim(),
    descricao: d.descricao.trim() === '' ? null : d.descricao.trim(),
    referenciaUrl: d.referenciaUrl.trim() === '' ? null : d.referenciaUrl.trim(),
    larguraMm: inteiro(d.larguraMm),
    alturaMm: inteiro(d.alturaMm),
    regraLinha: d.regraLinha,
    zonas: d.zonas,
    bordaPontos: d.borda && d.borda.length >= 3 ? d.borda : null,
    bordaRaioCanto: d.bordaRaio > 0 ? d.bordaRaio : null,
    ativo: d.ativo,
  };
}

export function FormularioModeloAlvo({
  modelo,
  aoSalvar,
  textoBotao = 'Salvar',
}: {
  modelo?: ModeloAlvo;
  aoSalvar: (d: DadosModeloAlvo) => Promise<void>;
  textoBotao?: string;
}) {
  const [d, setD] = useState<DadosModeloAlvo>(inicial(modelo));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroUpload, setErroUpload] = useState('');
  const inputArquivo = useRef<HTMLInputElement>(null);

  function set<K extends keyof DadosModeloAlvo>(k: K, v: DadosModeloAlvo[K]) {
    setD((atual) => ({ ...atual, [k]: v }));
  }

  async function enviarArquivo(file: File) {
    setErroUpload('');
    if (!file.type.startsWith('image/')) {
      setErroUpload('Selecione uma imagem.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErroUpload('Imagem muito grande (máx. 8 MB).');
      return;
    }
    setEnviando(true);
    try {
      const { mime, dadosBase64 } = await lerArquivoBase64(file);
      const r = await api<{ url: string }>('/api/admin/uploads', {
        metodo: 'POST',
        corpo: { mime, dadosBase64 },
      });
      set('referenciaUrl', r.url);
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
    if (!d.nome.trim()) {
      setErro('Informe o nome do modelo.');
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
    <form className="cartao" onSubmit={enviar} style={{ display: 'grid', gap: 16 }}>
      <div className="campo">
        <label>Nome do modelo *</label>
        <input
          value={d.nome}
          onChange={(e) => set('nome', e.target.value)}
          placeholder="Ex.: Alvo ISSF 25m · 3GUN retangular · Silhueta B-27"
          required
        />
      </div>

      <div className="campo">
        <label>Descrição</label>
        <textarea
          value={d.descricao}
          onChange={(e) => set('descricao', e.target.value)}
          maxLength={2000}
          style={{ minHeight: 60 }}
          placeholder="Nota interna (ex.: fabricante, calibre típico, onde é usado)."
        />
      </div>

      <div className="grade cols-2">
        <div className="campo">
          <label>Largura real (mm)</label>
          <input
            value={d.larguraMm}
            onChange={(e) => set('larguraMm', e.target.value)}
            inputMode="numeric"
            placeholder="Ex.: 550"
          />
        </div>
        <div className="campo">
          <label>Altura real (mm)</label>
          <input
            value={d.alturaMm}
            onChange={(e) => set('alturaMm', e.target.value)}
            inputMode="numeric"
            placeholder="Ex.: 550"
          />
        </div>
      </div>
      <p className="ajuda-previa" style={{ marginTop: -8 }}>
        Opcional — dá a escala real (posição dos furos em mm e tamanho esperado do furo).
      </p>

      <div className="campo">
        <label>Regra do disparo na divisa entre zonas *</label>
        <select value={d.regraLinha} onChange={(e) => set('regraLinha', e.target.value as RegraLinhaAlvo)}>
          {(Object.keys(ROTULO_REGRA_LINHA) as RegraLinhaAlvo[]).map((r) => (
            <option key={r} value={r}>
              {ROTULO_REGRA_LINHA[r]}
            </option>
          ))}
        </select>
        <p className="ajuda-previa">Quando o furo toca a linha entre duas zonas, qual valor conta.</p>
      </div>

      <div className="campo">
        <label>Foto de referência (limpa, sem disparos) *</label>
        <div className="linha-acoes" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="secundario" disabled={enviando} onClick={() => inputArquivo.current?.click()}>
            {enviando ? 'Enviando…' : d.referenciaUrl ? 'Trocar foto' : 'Enviar foto'}
          </button>
          {d.referenciaUrl ? (
            <button type="button" className="secundario" onClick={() => set('referenciaUrl', '')}>
              Remover foto
            </button>
          ) : null}
        </div>
        <input
          ref={inputArquivo}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void enviarArquivo(f);
          }}
        />
        {erroUpload && <p className="erro">{erroUpload}</p>}
        <p className="ajuda-previa">JPG, PNG ou WEBP até 8 MB. Use a foto do alvo em branco, bem enquadrada.</p>
      </div>

      {d.referenciaUrl ? (
        <div className="campo">
          <label>Zonas e borda</label>
          <EditorZonasAlvo
            referenciaUrl={d.referenciaUrl}
            zonas={d.zonas}
            borda={d.borda}
            bordaRaio={d.bordaRaio}
            onZonas={(z) => set('zonas', z)}
            onBorda={(b) => set('borda', b)}
            onBordaRaio={(r) => set('bordaRaio', r)}
          />
        </div>
      ) : (
        <p className="ajuda-previa">Envie a foto de referência para liberar o editor de zonas.</p>
      )}

      <div className="campo">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={d.ativo} onChange={(e) => set('ativo', e.target.checked)} style={{ width: 'auto' }} />
          Ativo (disponível para escolher nas modalidades)
        </label>
      </div>

      {erro && <p className="erro">{erro}</p>}
      <button type="submit" disabled={salvando}>
        {salvando ? 'Salvando…' : textoBotao}
      </button>
    </form>
  );
}
