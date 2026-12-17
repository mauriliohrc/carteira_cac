'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import type { GatilhoMensagem, ModeloMensagem } from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';

const ROTULO_CANAL: Record<string, string> = { WHATSAPP: 'WhatsApp', PUSH: 'Notificação (push)' };

export default function PaginaAutomacoes() {
  return (
    <Protegido>
      <Automacoes />
    </Protegido>
  );
}

function Automacoes() {
  const [ativo, setAtivo] = useState(true);
  const [gatilhos, setGatilhos] = useState<GatilhoMensagem[]>([]);
  const [modelos, setModelos] = useState<ModeloMensagem[]>([]);
  const [retroativo, setRetroativo] = useState<Record<string, boolean>>({});
  const [desde, setDesde] = useState<Record<string, string | null>>({});
  const [carregando, setCarregando] = useState(true);
  const [aba, setAba] = useState('');

  const carregar = useCallback(async () => {
    const r = await api<{
      ativo: boolean;
      gatilhos: GatilhoMensagem[];
      modelos: ModeloMensagem[];
      retroativo?: Record<string, boolean>;
      desde?: Record<string, string | null>;
    }>('/api/admin/mensagens-automaticas');
    setAtivo(r.ativo);
    setGatilhos(r.gatilhos);
    setModelos(r.modelos);
    setRetroativo(r.retroativo ?? {});
    setDesde(r.desde ?? {});
    setCarregando(false);
  }, []);

  async function mudarRetroativo(gatilho: string, valor: boolean) {
    // Otimista; o servidor devolve a nova data de ativação ao recarregar.
    setRetroativo((r) => ({ ...r, [gatilho]: valor }));
    await api('/api/admin/mensagens-automaticas/retroativo', {
      metodo: 'PATCH',
      corpo: { gatilho, retroativo: valor },
    });
    await carregar();
  }

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function alternarMestre(v: boolean) {
    setAtivo(v); // otimista
    await api('/api/admin/mensagens-automaticas/config', { metodo: 'PATCH', corpo: { ativo: v } });
  }

  if (carregando) return <div className="vazio">Carregando…</div>;

  const sel = aba || gatilhos[0]?.id;

  return (
    <>
      <h1>Mensagens automáticas</h1>
      <p className="subtitulo">
        Relacionamento automático com aquele toque pessoal: use <code>{'{{nome}}'}</code> para o
        primeiro nome. Cada gatilho pode ser enviado por WhatsApp e/ou push.
      </p>

      <div className="cartao">
        <label className="radio-opcao" style={{ width: 'fit-content' }}>
          <input
            type="checkbox"
            checked={ativo}
            onChange={(e) => alternarMestre(e.target.checked)}
            style={{ width: 'auto' }}
          />
          <strong>Mensagens automáticas {ativo ? 'ativadas' : 'desativadas'}</strong>
        </label>
        <p className="subtitulo" style={{ marginBottom: 0 }}>
          Interruptor-geral. Desligado, nenhum gatilho dispara — mesmo com modelos ativos abaixo.
        </p>
      </div>

      <div className="filtros" style={{ margin: '16px 0' }}>
        <div className="filtro-grupo">
          {gatilhos.map((g) => (
            <button
              key={g.id}
              className={`filtro-chip ${sel === g.id ? 'ativo' : ''}`}
              onClick={() => setAba(g.id)}
            >
              {g.rotulo}
            </button>
          ))}
        </div>
      </div>

      {gatilhos
        .filter((g) => g.id === sel)
        .map((g) => (
          <div key={g.id} style={{ opacity: ativo ? 1 : 0.6 }}>
            <p className="subtitulo" style={{ marginTop: 0 }}>{g.descricao}</p>
            {g.tempo && (
              <ModoRetroativo
                retroativo={!!retroativo[g.id]}
                desde={desde[g.id] ?? null}
                aoMudar={(v) => mudarRetroativo(g.id, v)}
              />
            )}
            {modelos
              .filter((m) => m.gatilho === g.id)
              .map((m) => (
                <CartaoModelo key={m.id} modelo={m} aoSalvar={carregar} />
              ))}
          </div>
        ))}
    </>
  );
}

/**
 * Alcance do gatilho de tempo: retroativo (toda a base histórica) ou só a partir
 * de agora (quem cruzar o prazo DEPOIS de habilitado). Ex.: "30 dias sem uso" só
 * a partir de agora — quem já estava 30+ dias inativo antes NÃO recebe; só quem
 * completar 30 dias de ausência daqui pra frente.
 */
function ModoRetroativo({
  retroativo,
  desde,
  aoMudar,
}: {
  retroativo: boolean;
  desde: string | null;
  aoMudar: (v: boolean) => void;
}) {
  const dataFmt = desde ? new Date(desde).toLocaleDateString('pt-BR') : null;
  return (
    <div className="cartao" style={{ marginBottom: 12 }}>
      <span className="etiqueta">Quem recebe</span>
      <label className="radio-opcao" style={{ width: 'fit-content', marginTop: 8 }}>
        <input
          type="radio"
          name="modo-retroativo"
          checked={!retroativo}
          onChange={() => aoMudar(false)}
          style={{ width: 'auto' }}
        />
        <span>
          <strong>Só a partir de agora</strong> — quem cruzar o prazo depois de habilitado
          {dataFmt && !retroativo ? ` (valendo desde ${dataFmt})` : ''}.
        </span>
      </label>
      <label className="radio-opcao" style={{ width: 'fit-content', marginTop: 6 }}>
        <input
          type="radio"
          name="modo-retroativo"
          checked={retroativo}
          onChange={() => aoMudar(true)}
          style={{ width: 'auto' }}
        />
        <span>
          <strong>Retroativo</strong> — inclui toda a base que já está no prazo (aos poucos, pela
          fila).
        </span>
      </label>
      <p className="subtitulo" style={{ marginBottom: 0, marginTop: 8 }}>
        Ex.: &quot;30 dias sem uso&quot; só a partir de agora não atinge quem já estava inativo há
        30+ dias antes; só quem completar 30 dias de ausência daqui pra frente.
      </p>
    </div>
  );
}

function CartaoModelo({ modelo, aoSalvar }: { modelo: ModeloMensagem; aoSalvar: () => void }) {
  const [titulo, setTitulo] = useState(modelo.titulo ?? '');
  const [corpo, setCorpo] = useState(modelo.corpo);
  const [ativo, setAtivo] = useState(modelo.ativo);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState(false);

  const alterado = titulo !== (modelo.titulo ?? '') || corpo !== modelo.corpo || ativo !== modelo.ativo;

  async function salvar() {
    setErro('');
    setOk(false);
    setSalvando(true);
    try {
      await api(`/api/admin/mensagens-automaticas/${modelo.id}`, {
        metodo: 'PATCH',
        corpo: {
          titulo: modelo.canal === 'PUSH' ? titulo || null : undefined,
          corpo,
          ativo,
        },
      });
      setOk(true);
      aoSalvar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Falha ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="cartao">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <span className="etiqueta">{ROTULO_CANAL[modelo.canal] ?? modelo.canal}</span>
        <label className="radio-opcao" style={{ width: 'fit-content' }}>
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} style={{ width: 'auto' }} />
          Ativo
        </label>
      </div>

      {modelo.canal === 'PUSH' && (
        <div className="campo">
          <label>Título (push)</label>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} />
        </div>
      )}

      <div className="campo">
        <label>{modelo.canal === 'PUSH' ? 'Corpo' : 'Mensagem'}</label>
        <textarea value={corpo} onChange={(e) => setCorpo(e.target.value)} maxLength={4096} style={{ minHeight: 100 }} />
      </div>

      {ok && <div className="resultado-ok">Salvo.</div>}
      {erro && <p className="erro">{erro}</p>}

      <button onClick={salvar} disabled={salvando || !alterado || !corpo.trim()}>
        {salvando ? 'Salvando…' : 'Salvar'}
      </button>
    </div>
  );
}
