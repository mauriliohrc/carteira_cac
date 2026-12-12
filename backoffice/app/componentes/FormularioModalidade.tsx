'use client';

import { useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import {
  ROTULO_CATEGORIA_ARMAMENTO,
  ROTULO_ORDENAMENTO,
  type CategoriaArmamento,
  type ModalidadeProva,
  type ModeloAlvo,
  type Ordenamento,
} from '@/lib/tipos';
import { campoParaCentavos } from './FormularioProva';

function centavosParaCampo(c: number | null | undefined): string {
  if (!c) return '';
  return (c / 100).toFixed(2).replace('.', ',');
}

export interface DadosModalidade {
  nome: string;
  descricao: string;
  regras: string;
  ordenamento: Ordenamento;
  categoriaArmamento: CategoriaArmamento;
  calibres: string; // separados por vírgula
  distancia: string; // metros, texto
  valor: string; // em reais, texto
  permiteMultiplasInscricoes: boolean;
  modeloAlvoId: string; // '' = nenhum
}

function inicial(m?: ModalidadeProva): DadosModalidade {
  return {
    nome: m?.nome ?? '',
    descricao: m?.descricao ?? '',
    regras: m?.regras ?? '',
    ordenamento: m?.ordenamento ?? 'MAIOR',
    categoriaArmamento: m?.categoriaArmamento ?? 'PISTOLA',
    calibres: (m?.calibresPermitidos ?? []).join(', '),
    distancia: m?.distanciaMetros != null ? String(m.distanciaMetros) : '',
    valor: centavosParaCampo(m?.valorCentavos),
    permiteMultiplasInscricoes: m?.permiteMultiplasInscricoes ?? false,
    modeloAlvoId: m?.modeloAlvoId ?? '',
  };
}

export function paraPayload(d: DadosModalidade) {
  const ou = (v: string) => (v.trim() === '' ? null : v.trim());
  const calibres = d.calibres
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const distanciaN = parseInt(d.distancia.trim(), 10);
  const distanciaMetros = Number.isFinite(distanciaN) && distanciaN > 0 ? distanciaN : null;
  return {
    nome: d.nome.trim(),
    descricao: ou(d.descricao),
    regras: ou(d.regras),
    ordenamento: d.ordenamento,
    categoriaArmamento: d.categoriaArmamento,
    calibresPermitidos: calibres,
    distanciaMetros,
    valorCentavos: campoParaCentavos(d.valor) ?? 0,
    permiteMultiplasInscricoes: d.permiteMultiplasInscricoes,
    modeloAlvoId: d.modeloAlvoId.trim() === '' ? null : d.modeloAlvoId,
  };
}

export function FormularioModalidade({
  modalidade,
  aoSalvar,
  aoCancelar,
  textoBotao = 'Salvar',
}: {
  modalidade?: ModalidadeProva;
  aoSalvar: (d: DadosModalidade) => Promise<void>;
  aoCancelar?: () => void;
  textoBotao?: string;
}) {
  const [d, setD] = useState<DadosModalidade>(inicial(modalidade));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [modelos, setModelos] = useState<ModeloAlvo[]>([]);

  useEffect(() => {
    api<{ modelos: ModeloAlvo[] }>('/api/admin/modelos-alvo')
      .then((r) => setModelos(r.modelos.filter((m) => m.ativo)))
      .catch(() => {});
  }, []);

  function set<K extends keyof DadosModalidade>(k: K, v: DadosModalidade[K]) {
    setD((atual) => ({ ...atual, [k]: v }));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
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
    <form onSubmit={enviar}>
      <div className="campo">
        <label>Nome da modalidade *</label>
        <input
          value={d.nome}
          onChange={(e) => set('nome', e.target.value)}
          placeholder="Ex.: Pistola 25m"
          required
        />
      </div>

      <div className="grade cols-2">
        <div className="campo">
          <label>Tipo de arma *</label>
          <select
            value={d.categoriaArmamento}
            onChange={(e) => set('categoriaArmamento', e.target.value as CategoriaArmamento)}
          >
            {(Object.keys(ROTULO_CATEGORIA_ARMAMENTO) as CategoriaArmamento[]).map((c) => (
              <option key={c} value={c}>
                {ROTULO_CATEGORIA_ARMAMENTO[c]}
              </option>
            ))}
          </select>
          <p className="ajuda-previa">Só armas desse tipo poderão ser usadas na inscrição.</p>
        </div>
        <div className="campo">
          <label>Ordenamento do ranking *</label>
          <select
            value={d.ordenamento}
            onChange={(e) => set('ordenamento', e.target.value as Ordenamento)}
          >
            {(Object.keys(ROTULO_ORDENAMENTO) as Ordenamento[]).map((o) => (
              <option key={o} value={o}>
                {ROTULO_ORDENAMENTO[o]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="campo">
        <label>Calibres permitidos</label>
        <input
          value={d.calibres}
          onChange={(e) => set('calibres', e.target.value)}
          placeholder="Ex.: .38, 9mm, .45 — deixe vazio para aceitar qualquer calibre"
        />
        <p className="ajuda-previa">
          Separe por vírgula. Vazio = qualquer calibre do tipo de arma escolhido.
        </p>
      </div>

      <div className="campo">
        <label>Modelo de alvo</label>
        <select value={d.modeloAlvoId} onChange={(e) => set('modeloAlvoId', e.target.value)}>
          <option value="">Nenhum (análise genérica/manual)</option>
          {modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
        <p className="ajuda-previa">
          Define a geometria das zonas para pontuar as execuções.{' '}
          <a href="/modelos-alvo" target="_blank" rel="noreferrer">
            Gerenciar modelos
          </a>
          .
        </p>
      </div>

      <div className="campo">
        <label>Distância do alvo (metros)</label>
        <input
          value={d.distancia}
          onChange={(e) => set('distancia', e.target.value)}
          inputMode="numeric"
          placeholder="Ex.: 25"
        />
        <p className="ajuda-previa">
          Mostrada no onboarding de segurança antes da gravação (critério de segurança). Deixe
          vazio se não houver distância fixa.
        </p>
      </div>

      <div className="grade cols-2">
        <div className="campo">
          <label>Valor da inscrição (R$)</label>
          <input
            value={d.valor}
            onChange={(e) => set('valor', e.target.value)}
            inputMode="decimal"
            placeholder="0,00 = grátis"
          />
        </div>
        <div className="campo">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginTop: 24 }}>
            <input
              type="checkbox"
              checked={d.permiteMultiplasInscricoes}
              onChange={(e) => set('permiteMultiplasInscricoes', e.target.checked)}
              style={{ width: 'auto' }}
            />
            Permitir mais de uma inscrição por atirador
          </label>
        </div>
      </div>

      <div className="campo">
        <label>Descrição</label>
        <textarea
          value={d.descricao}
          onChange={(e) => set('descricao', e.target.value)}
          maxLength={2000}
          style={{ minHeight: 70 }}
        />
      </div>

      <div className="campo">
        <label>Regras</label>
        <textarea
          value={d.regras}
          onChange={(e) => set('regras', e.target.value)}
          maxLength={20000}
          style={{ minHeight: 90 }}
        />
      </div>

      {erro && <p className="erro">{erro}</p>}
      <div className="linha-acoes">
        <button type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : textoBotao}
        </button>
        {aoCancelar && (
          <button type="button" className="secundario" onClick={aoCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
