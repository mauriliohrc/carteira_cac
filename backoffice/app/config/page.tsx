'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import type { ConfigAsaasAdmin } from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';
import { SecaoLiga } from '../componentes/SecaoLiga';

type AbaAjustes = 'whatsapp' | 'asaas' | 'liga' | 'app';
const TABS: { id: AbaAjustes; rotulo: string }[] = [
  { id: 'whatsapp', rotulo: 'WhatsApp' },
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

      {aba === 'whatsapp' && <AuxilioJuridico />}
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
