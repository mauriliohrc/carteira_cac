'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import type { ConfigAsaasAdmin } from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';
import { SecaoLiga } from '../componentes/SecaoLiga';

type AbaAjustes = 'whatsapp' | 'email' | 'asaas' | 'liga' | 'app';
const TABS: { id: AbaAjustes; rotulo: string }[] = [
  { id: 'whatsapp', rotulo: 'WhatsApp' },
  { id: 'email', rotulo: 'E-mail' },
  { id: 'asaas', rotulo: 'Asaas' },
  { id: 'liga', rotulo: 'Liga' },
  { id: 'app', rotulo: 'App' },
];

export default function PaginaConfig() {
  return (
    <Protegido>
      <Ajustes />
    </Protegido>
  );
}

function Ajustes() {
  const [aba, setAba] = useState<AbaAjustes>('whatsapp');
  return (
    <>
      <div className="cabeca-secao">
        <div>
          <h1>Ajustes</h1>
          <p className="subtitulo">
            Configurações do negócio por tema. As alterações valem na hora, sem atualizar o app.
          </p>
        </div>
      </div>

      <div className="filtros" style={{ marginBottom: 16 }}>
        <div className="filtro-grupo">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`filtro-chip ${aba === t.id ? 'ativo' : ''}`}
              onClick={() => setAba(t.id)}
            >
              {t.rotulo}
            </button>
          ))}
        </div>
      </div>

      {aba === 'whatsapp' && (
        <>
          <AuxilioJuridico />
          <LimitesWhats />
        </>
      )}
      {aba === 'email' && <FrequenciaEmail />}
      {aba === 'asaas' && <IntegracaoAsaas />}
      {aba === 'liga' && <SecaoLiga />}
      {aba === 'app' && <VersaoApp />}
    </>
  );
}

/**
 * Versão do app disponível na loja (iOS/Android). O app compara com a sua versão
 * e, se estiver menor, mostra um banner vermelho "desatualizado" que leva à
 * página de download. Vale na hora, sem publicar nada.
 */
function VersaoApp() {
  const [ios, setIos] = useState('');
  const [android, setAndroid] = useState('');
  const [urlDownload, setUrlDownload] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const r = await api<{ ios: string; android: string; urlDownload: string }>(
      '/api/admin/config/app-versao'
    );
    setIos(r.ios ?? '');
    setAndroid(r.android ?? '');
    setUrlDownload(r.urlDownload ?? '');
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar() {
    setSalvando(true);
    try {
      await api('/api/admin/config/app-versao', {
        metodo: 'PUT',
        corpo: { ios: ios.trim(), android: android.trim(), urlDownload: urlDownload.trim() },
      });
      alert('Versões do app salvas.');
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="cartao" style={{ marginBottom: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Versão nas lojas</h2>
      <p className="subtitulo" style={{ marginTop: 0 }}>
        Informe a versão atual publicada em cada loja (ex.: 1.9.5). Quem estiver com uma versão
        MENOR vê um banner vermelho no app pedindo para atualizar. Deixe em branco para não avisar.
      </p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          Versão iOS (App Store)
          <input
            value={ios}
            onChange={(e) => setIos(e.target.value)}
            placeholder="1.9.5"
            style={{ width: 140 }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          Versão Android (Play)
          <input
            value={android}
            onChange={(e) => setAndroid(e.target.value)}
            placeholder="1.9.5"
            style={{ width: 140 }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          URL de download
          <input
            value={urlDownload}
            onChange={(e) => setUrlDownload(e.target.value)}
            placeholder="https://www.carteiracac.com/download"
            style={{ width: 300 }}
          />
        </label>
        <button className="secundario pequeno" disabled={salvando} onClick={salvar}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}

/** Número do Carteira CAC que o botão "Auxílio Jurídico" do app abre no WhatsApp. */
function AuxilioJuridico() {
  const [numero, setNumero] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const r = await api<{ whatsappJuridico: string }>('/api/admin/config/juridico');
    setNumero(r.whatsappJuridico ?? '');
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar() {
    setSalvando(true);
    try {
      await api('/api/admin/config/juridico', { metodo: 'PUT', corpo: { whatsappJuridico: numero } });
      alert('WhatsApp do Auxílio Jurídico salvo.');
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="cartao" style={{ marginBottom: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Auxílio Jurídico (WhatsApp)</h2>
      <p className="subtitulo" style={{ marginTop: 0 }}>
        Número que o botão &quot;Auxílio Jurídico&quot; do app (aba Serviços) abre no WhatsApp. Use
        DDI + DDD + número, só dígitos (ex.: 5531999990000).
      </p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          Número (com DDI)
          <input
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            placeholder="5531999990000"
            inputMode="numeric"
            style={{ width: 220 }}
          />
        </label>
        <button className="secundario pequeno" disabled={salvando} onClick={salvar}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}

/** Configuração da integração com o Asaas + passo a passo de setup. */
function IntegracaoAsaas() {
  const [cfg, setCfg] = useState<ConfigAsaasAdmin | null>(null);
  const [ambienteSel, setAmbienteSel] = useState<'sandbox' | 'producao'>('sandbox');
  const [apiKey, setApiKey] = useState('');
  const [webhookToken, setWebhookToken] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    const r = await api<ConfigAsaasAdmin>('/api/admin/despachante/asaas');
    setCfg(r);
    setAmbienteSel(r.ambiente);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar() {
    setSalvando(true);
    try {
      await api('/api/admin/despachante/asaas', {
        metodo: 'PUT',
        // apiKey/webhookToken vazios = mantém o atual (não reenviar o segredo).
        corpo: { ambiente: ambienteSel, apiKey: apiKey || undefined, webhookToken: webhookToken || undefined },
      });
      setApiKey('');
      setWebhookToken('');
      await carregar();
      alert('Configuração do Asaas salva.');
    } catch (e) {
      alert(e instanceof ErroApi ? e.message : 'Falha ao salvar');
    } finally {
      setSalvando(false);
    }
  }

  async function copiarWebhook() {
    if (!cfg) return;
    try {
      await navigator.clipboard.writeText(cfg.webhookUrl);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      /* clipboard pode falhar em http; ignora */
    }
  }

  if (!cfg) return null;

  const campo: React.CSSProperties = { width: '100%', maxWidth: 480 };
  const rotulo: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, marginTop: 10 };

  return (
    <div className="cartao" style={{ marginBottom: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Integração Asaas (pagamentos)</h2>
      <p className="subtitulo" style={{ marginTop: 0 }}>
        Status:{' '}
        <strong style={{ color: cfg.apiKeyDefinida ? 'var(--ok)' : 'var(--perigo)' }}>
          {cfg.apiKeyDefinida ? `chave configurada (${cfg.apiKeyDica})` : 'sem chave — pagamentos desativados'}
        </strong>{' '}
        · ambiente atual: <strong>{cfg.ambiente === 'producao' ? 'Produção' : 'Sandbox (teste)'}</strong>
      </p>

      <ol style={{ fontSize: 13, lineHeight: 1.7, paddingLeft: 18, marginTop: 8 }}>
        <li>
          No painel do Asaas, vá em <strong>Configurações → Integrações → API</strong> e copie sua{' '}
          <strong>chave de API</strong> (use a chave de <em>Sandbox</em> para testar e a de{' '}
          <em>Produção</em> para cobrar de verdade).
        </li>
        <li>
          Cole a chave abaixo, escolha o <strong>ambiente</strong> correspondente e clique em Salvar.
        </li>
        <li>
          Defina um <strong>token de webhook</strong> (qualquer texto secreto, ex.: 32 caracteres
          aleatórios) abaixo e salve.
        </li>
        <li>
          No Asaas, vá em <strong>Configurações → Integrações → Webhooks</strong>, crie um webhook
          apontando para a URL abaixo, marque os eventos de <strong>Cobranças (PAYMENT_*)</strong> e
          cole o mesmo token no campo <em>Token de autenticação</em>.
        </li>
      </ol>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 4px' }}>
        <code style={{ background: 'var(--fundo-sutil, rgba(0,0,0,.06))', padding: '6px 10px', borderRadius: 6, fontSize: 13 }}>
          {cfg.webhookUrl}
        </code>
        <button className="secundario pequeno" onClick={copiarWebhook}>
          {copiado ? 'Copiado!' : 'Copiar URL'}
        </button>
      </div>

      <label style={rotulo}>
        Ambiente
        <select value={ambienteSel} onChange={(e) => setAmbienteSel(e.target.value as 'sandbox' | 'producao')} style={{ ...campo, maxWidth: 240 }}>
          <option value="sandbox">Sandbox (teste)</option>
          <option value="producao">Produção</option>
        </select>
      </label>

      <label style={rotulo}>
        Chave de API {cfg.apiKeyDefinida ? <span className="subtitulo">(preenchida — deixe em branco para manter)</span> : null}
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={cfg.apiKeyDefinida ? `atual: ${cfg.apiKeyDica}` : 'cole a chave do Asaas'}
          autoComplete="off"
          style={campo}
        />
      </label>

      <label style={rotulo}>
        Token do webhook {cfg.webhookTokenDefinido ? <span className="subtitulo">(preenchido — deixe em branco para manter)</span> : null}
        <input
          type="password"
          value={webhookToken}
          onChange={(e) => setWebhookToken(e.target.value)}
          placeholder={cfg.webhookTokenDefinido ? `atual: ${cfg.webhookTokenDica}` : 'defina um texto secreto'}
          autoComplete="off"
          style={campo}
        />
      </label>

      <div style={{ marginTop: 12 }}>
        <button className="secundario pequeno" disabled={salvando} onClick={salvar}>
          {salvando ? 'Salvando…' : 'Salvar integração'}
        </button>
      </div>
    </div>
  );
}

/**
 * Tetos diários de envio de WhatsApp por automação (anti-ban). Centraliza aqui a
 * configuração dos limites, com barra de progresso do que já foi enviado hoje.
 */
function LimitesWhats() {
  const [gatilhos, setGatilhos] = useState<{ id: string; rotulo: string }[]>([]);
  const [limites, setLimites] = useState<Record<string, number>>({});
  const [usoHoje, setUsoHoje] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    const r = await api<{
      gatilhos: { id: string; rotulo: string }[];
      limites: Record<string, number>;
      usoHoje: Record<string, number>;
    }>('/api/admin/mensagens-automaticas');
    setGatilhos(r.gatilhos);
    setLimites(r.limites ?? {});
    setUsoHoje(r.usoHoje ?? {});
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar(id: string, valor: number) {
    const r = await api<{ limites: Record<string, number> }>(
      '/api/admin/mensagens-automaticas/limites',
      { metodo: 'PATCH', corpo: { limites: { ...limites, [id]: valor } } }
    );
    setLimites(r.limites);
  }

  const comLimite = gatilhos.filter((g) => g.id in limites);

  return (
    <div className="cartao" style={{ marginBottom: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Limites de envio por dia (WhatsApp)</h2>
      <p className="subtitulo">
        Teto diário de mensagens de WhatsApp por automação (anti-ban). O que passar do teto fica na
        fila e sai no dia seguinte. Aumente aos poucos.
      </p>
      {carregando ? (
        <p className="vazio">Carregando…</p>
      ) : (
        comLimite.map((g) => (
          <LinhaLimite
            key={g.id}
            rotulo={g.rotulo}
            limite={limites[g.id]}
            usado={usoHoje[g.id] ?? 0}
            aoSalvar={(v) => salvar(g.id, v)}
          />
        ))
      )}
    </div>
  );
}

/** Anti-flood de e-mail: teto por usuário/dia + janela do anti-duplicado. */
function FrequenciaEmail() {
  const [tetoDia, setTetoDia] = useState(1);
  const [antidupDias, setAntidupDias] = useState(7);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [ok, setOk] = useState(false);

  const carregar = useCallback(async () => {
    const r = await api<{ tetoDia: number; antidupDias: number }>('/api/admin/email/frequencia');
    setTetoDia(r.tetoDia);
    setAntidupDias(r.antidupDias);
    setCarregando(false);
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar() {
    setSalvando(true);
    setOk(false);
    try {
      await api('/api/admin/email/frequencia', { metodo: 'PATCH', corpo: { tetoDia, antidupDias } });
      setOk(true);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <div className="cartao"><p className="vazio">Carregando…</p></div>;

  return (
    <div className="cartao" style={{ marginBottom: 16 }}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Frequência de e-mail (anti-flood)</h2>
      <p className="subtitulo">
        Evita que a mesma pessoa receba muitos e-mails. O que passar do teto NÃO é descartado — fica
        na fila e sai no dia seguinte, priorizando o mais importante. E-mails transacionais
        (confirmação de conta / reset de senha) não entram nessa conta.
      </p>
      <div className="campo">
        <label>Máximo de e-mails de marketing por pessoa por dia</label>
        <input
          type="number"
          min={0}
          value={tetoDia}
          onChange={(e) => setTetoDia(Math.max(0, Number(e.target.value) || 0))}
          style={{ width: 120 }}
        />
        <p className="subtitulo" style={{ margin: '4px 0 0' }}>0 = sem teto.</p>
      </div>
      <div className="campo">
        <label>Não reenviar o mesmo assunto por (dias)</label>
        <input
          type="number"
          min={0}
          value={antidupDias}
          onChange={(e) => setAntidupDias(Math.max(0, Number(e.target.value) || 0))}
          style={{ width: 120 }}
        />
        <p className="subtitulo" style={{ margin: '4px 0 0' }}>
          Anti-duplicado: ninguém recebe o mesmo assunto duas vezes nessa janela. 0 = desligado.
        </p>
      </div>
      {ok && <div className="resultado-ok">Salvo.</div>}
      <button className="secundario pequeno" disabled={salvando} onClick={salvar}>
        {salvando ? 'Salvando…' : 'Salvar'}
      </button>
    </div>
  );
}

function LinhaLimite({
  rotulo,
  limite,
  usado,
  aoSalvar,
}: {
  rotulo: string;
  limite: number;
  usado: number;
  aoSalvar: (v: number) => Promise<void> | void;
}) {
  const [valor, setValor] = useState(limite);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => setValor(limite), [limite]);

  const pct = limite > 0 ? Math.min(100, Math.round((usado / limite) * 100)) : 100;
  const cor = pct >= 100 ? 'var(--perigo)' : pct >= 80 ? '#C9A227' : 'var(--acento)';

  async function salvar() {
    setSalvando(true);
    try {
      await aoSalvar(valor);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div style={{ padding: '12px 0', borderTop: '1px solid var(--borda)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <strong>{rotulo}</strong>
        <span style={{ fontSize: 13 }}>
          Hoje: <strong>{usado}</strong> / {limite}{' '}
          <span style={{ color: cor, fontWeight: 700 }}>({pct}%)</span>
        </span>
      </div>
      <div
        style={{
          height: 8,
          borderRadius: 999,
          background: 'var(--superficie-2)',
          overflow: 'hidden',
          margin: '8px 0 10px',
        }}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: cor, transition: 'width .3s' }} />
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="number"
          min={0}
          value={valor}
          onChange={(e) => setValor(Math.max(0, Number(e.target.value) || 0))}
          style={{ width: 110 }}
          aria-label={`Máximo por dia — ${rotulo}`}
        />
        <span className="subtitulo" style={{ margin: 0 }}>máx/dia</span>
        <button
          className="secundario pequeno"
          disabled={salvando || valor === limite}
          onClick={salvar}
        >
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}
