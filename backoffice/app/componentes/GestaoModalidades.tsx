'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { reais } from '@/lib/formato';
import {
  ROTULO_CATEGORIA_ARMAMENTO,
  ROTULO_ORDENAMENTO,
  type ModalidadeProva,
} from '@/lib/tipos';
import {
  FormularioModalidade,
  paraPayload as payloadModalidade,
  type DadosModalidade,
} from './FormularioModalidade';

/** CRUD das modalidades de uma prova (usado na tela de edição). */
export function GestaoModalidades({
  provaId,
  modalidades,
  aoMudar,
}: {
  provaId: string;
  modalidades: ModalidadeProva[];
  aoMudar: () => void;
}) {
  const [adicionando, setAdicionando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);

  async function criar(d: DadosModalidade) {
    await api(`/api/admin/provas/${provaId}/modalidades`, { metodo: 'POST', corpo: payloadModalidade(d) });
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
          <FormularioModalidade aoSalvar={criar} aoCancelar={() => setAdicionando(false)} textoBotao="Criar modalidade" />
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
                <div className="cabeca-secao" style={{ marginBottom: 0 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>{m.nome}</h3>
                    <p className="subtitulo" style={{ margin: '4px 0 0' }}>
                      {ROTULO_CATEGORIA_ARMAMENTO[m.categoriaArmamento]} · {reais(m.valorCentavos, true)} ·{' '}
                      {ROTULO_ORDENAMENTO[m.ordenamento]} · {m.totalInscricoes} inscrito(s)
                    </p>
                    <p className="subtitulo" style={{ margin: '2px 0 0' }}>
                      {m.calibresPermitidos.length > 0 ? `Calibres: ${m.calibresPermitidos.join(', ')}` : 'Qualquer calibre'}
                      {m.permiteMultiplasInscricoes ? ' · múltiplas inscrições' : ''}
                    </p>
                  </div>
                  <div className="linha-acoes">
                    <button className="secundario pequeno" onClick={() => setEditandoId(m.id)}>
                      Editar
                    </button>
                    <button className="perigo pequeno" onClick={() => excluir(m.id)}>
                      Excluir
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
