import { rm } from 'node:fs/promises';
import {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
  Browsers,
  jidNormalizedUser,
  type WASocket,
  type WAMessage,
  type WAMessageKey,
  type AnyMessageContent,
} from 'baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { ambiente } from '../config/ambiente.js';
import { CHAVE_SALVAR_CONTATO, lerBool } from '../config/configStore.js';
import { primeiroNome } from './mensagens.js';
import { conectarListenersChat, registrarMensagemEnviada } from './chat.js';

/**
 * Gerenciador da conexão de WhatsApp (Baileys) — singleton isolado do resto do
 * servidor, no mesmo espírito de `src/push/expo.ts`. Mantém UMA sessão ativa cujo
 * estado vive em memória; as credenciais ficam em disco (useMultiFileAuthState)
 * para reconectar sem novo QR após restart.
 *
 * ⚠️ WhatsApp não-oficial: disparo em massa pode levar a bloqueio do número.
 */

export type EstadoWhatsapp = 'DESCONECTADO' | 'CONECTANDO' | 'QR' | 'CONECTADO';

// Logger silencioso exigido pelo socket (não poluir os logs do Fastify).
const logger = pino({ level: 'silent' });

let sock: WASocket | null = null;
let estado: EstadoWhatsapp = 'DESCONECTADO';
let qrDataUrl: string | null = null;
let numero: string | null = null;
/** Enquanto true, quedas disparam reconexão automática. */
let conectarDesejado = false;
/** Evita duas chamadas simultâneas de iniciar(). */
let iniciando = false;
/**
 * Tentativas de reconexão seguidas sem sucesso. Usado para backoff exponencial:
 * reconectar sem intervalo martela o WhatsApp e dispara bloqueio temporário
 * (405 Connection Failure), que impede até a geração do QR. Zera ao receber QR
 * ou ao conectar.
 */
let tentativasReconexao = 0;
/** Callback do dispatcher para retomar envios quando a conexão abre. */
let aoConectar: (() => void) | null = null;
/** JIDs já presentes na agenda (sincronizados pelo WA ou salvos por nós). */
const contatosConhecidos = new Set<string>();

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function registrarAoConectar(fn: () => void) {
  aoConectar = fn;
}

export function status(): { estado: EstadoWhatsapp; qr: string | null; numero: string | null } {
  return { estado, qr: estado === 'QR' ? qrDataUrl : null, numero };
}

export function estaConectado(): boolean {
  return estado === 'CONECTADO';
}

/** Socket ativo (ou null). Usado pelo chat para buscar foto de perfil. */
export function obterSock(): WASocket | null {
  return sock;
}

/** Sobe o socket. Reusa a sessão salva; só pede QR se não houver credenciais. */
export async function iniciar(): Promise<void> {
  if (estado === 'CONECTADO' || iniciando) return;
  iniciando = true;
  conectarDesejado = true;
  try {
    const { state, saveCreds } = await useMultiFileAuthState(ambiente.whatsapp.authDir);
    // Versão do protocolo: tenta a mais recente; cai no bundle se faltar rede.
    let version: [number, number, number] | undefined;
    try {
      version = (await fetchLatestBaileysVersion()).version;
    } catch {
      version = undefined;
    }

    estado = 'CONECTANDO';
    sock = makeWASocket({
      auth: state,
      version,
      logger,
      browser: Browsers.appropriate('Chrome'),
      // Não marca o número como "online" (evita parecer uso ativo o tempo todo).
      markOnlineOnConnect: false,
      // Sincroniza o histórico que o WhatsApp empurra na conexão (importado
      // pelo listener messaging-history.set). Mais antigas via fetchMessageHistory.
      syncFullHistory: true,
    });

    sock.ev.on('creds.update', saveCreds);

    // Mantém o conjunto de contatos conhecidos a partir da sincronização do WA,
    // para não re-gravar na agenda quem já é contato a cada envio.
    const registrarIds = (lista?: { id?: string | null }[]) =>
      lista?.forEach((c) => c.id && contatosConhecidos.add(c.id));
    sock.ev.on('contacts.upsert', (cs) => registrarIds(cs));
    sock.ev.on('contacts.update', (cs) => registrarIds(cs));
    sock.ev.on('messaging-history.set', ({ contacts }) => registrarIds(contacts));

    // Espelha as conversas no backoffice (recebimento + envio). Daqui pra frente.
    conectarListenersChat(sock);

    sock.ev.on('connection.update', async (u) => {
      const { connection, lastDisconnect, qr } = u;

      if (qr) {
        // Recebeu QR: o WhatsApp aceitou a conexão, então não estamos bloqueados.
        tentativasReconexao = 0;
        estado = 'QR';
        try {
          qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 300 });
        } catch {
          qrDataUrl = null;
        }
      }

      if (connection === 'open') {
        tentativasReconexao = 0;
        estado = 'CONECTADO';
        qrDataUrl = null;
        // JID próprio no formato 55DDDNUMERO:xx@s.whatsapp.net -> só os dígitos.
        numero = sock?.user?.id?.split(':')[0]?.replace(/\D/g, '') ?? null;
        aoConectar?.();
      }

      if (connection === 'close') {
        // O erro vem como Boom; só precisamos do statusCode (sem importar @hapi/boom).
        const motivo = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        numero = null;
        if (motivo === DisconnectReason.loggedOut) {
          // Sessão encerrada no celular: limpa credenciais e volta ao zero.
          await limparCredenciais();
          estado = 'DESCONECTADO';
          sock = null;
          conectarDesejado = false;
        } else if (conectarDesejado) {
          // Qualquer outra queda (incl. restartRequired=515): reconecta COM
          // backoff exponencial (2s, 4s, 8s… até 30s). Sem isso, um erro de
          // conexão (ex.: 405) vira loop instantâneo que martela o WhatsApp e
          // mantém o bloqueio — impedindo até o QR de aparecer.
          estado = 'CONECTANDO';
          sock = null;
          // Backoff 2s,4s,8s… até 5 min. Reconecta sozinho em quedas reais, mas
          // sem martelar: numa falha persistente (ex.: bloqueio 405) vira 1
          // tentativa a cada 5 min, dando folga para o bloqueio expirar.
          const espera = Math.min(300000, 2000 * 2 ** tentativasReconexao);
          tentativasReconexao++;
          void delay(espera).then(() => {
            // Só reconecta se ainda for desejado (ex.: não houve logout nesse meio-tempo).
            if (conectarDesejado && estado !== 'CONECTADO') void iniciar();
          });
        } else {
          estado = 'DESCONECTADO';
          sock = null;
        }
      }
    });
  } finally {
    iniciando = false;
  }
}

/** Desconecta e apaga as credenciais (força novo QR na próxima conexão). */
export async function logout(): Promise<void> {
  conectarDesejado = false;
  try {
    await sock?.logout();
  } catch {
    // ignora: pode já estar caído
  }
  sock = null;
  await limparCredenciais();
  estado = 'DESCONECTADO';
  qrDataUrl = null;
  numero = null;
}

async function limparCredenciais(): Promise<void> {
  try {
    await rm(ambiente.whatsapp.authDir, { recursive: true, force: true });
  } catch {
    // pasta pode não existir
  }
}

/**
 * Resolve o JID real do número no WhatsApp (resolve o 9º dígito dos celulares
 * BR). Retorna null se o número não tem WhatsApp. `celular` só com dígitos.
 */
export async function resolverJid(celular: string): Promise<string | null> {
  if (!sock) return null;
  const digitos = celular.replace(/\D/g, '');
  // Garante DDI 55 (números brasileiros são gravados sem o país).
  const comDdi = digitos.startsWith('55') ? digitos : `55${digitos}`;
  const resultado = await sock.onWhatsApp(comDdi);
  const achado = resultado?.find((r) => r.exists);
  return achado?.jid ?? null;
}

/**
 * Salva o número na agenda do WhatsApp (se ainda não for contato). WhatsApp
 * trata melhor mensagens para contatos salvos. Retorna true se gravou agora.
 */
export async function salvarContatoSeNovo(jid: string, nome: string): Promise<boolean> {
  if (!sock || contatosConhecidos.has(jid)) return false;
  try {
    const nomeCompleto = (nome || '').trim() || jid.split('@')[0];
    // Marca na agenda para identificar o contato como cliente do Carteira CAC.
    const SUFIXO = ' [CARTEIRA CAC]';
    const nomeMarcado = nomeCompleto.endsWith(SUFIXO) ? nomeCompleto : `${nomeCompleto}${SUFIXO}`;
    await sock.addOrEditContact(jid, {
      fullName: nomeMarcado,
      firstName: primeiroNome(nomeCompleto),
      saveOnPrimaryAddressbook: true,
    });
    contatosConhecidos.add(jid);
    return true;
  } catch {
    // Não bloqueia o envio se a gravação do contato falhar.
    return false;
  }
}

/**
 * Envia um texto. Lança se não conectado ou se o número não tem WhatsApp.
 * Se a opção estiver ligada, garante o número como contato antes de enviar.
 */
export async function enviarTexto(celular: string, texto: string, nome?: string): Promise<void> {
  if (!sock || estado !== 'CONECTADO') {
    throw new Error('WhatsApp não conectado');
  }
  const jid = await resolverJid(celular);
  if (!jid) {
    throw new Error('Número sem WhatsApp');
  }
  if (await lerBool(CHAVE_SALVAR_CONTATO, true)) {
    const gravou = await salvarContatoSeNovo(jid, nome ?? '');
    // Pequena pausa após gravar o contato, antes de mandar a mensagem.
    if (gravou) await delay(2000 + Math.floor(Math.random() * 2000));
  }
  const enviada = await sock.sendMessage(jid, { text: texto });
  const idEnviada = enviada?.key?.id ?? null;
  marcarEnvioProprio(idEnviada);
  // Espelha no histórico do Atendimento (campanhas e automações também aparecem).
  try {
    await registrarMensagemEnviada(jid, texto, idEnviada, nome);
  } catch {
    /* histórico é best-effort; não quebra o envio */
  }
}

/**
 * Guard em memória dos envios feitos por NÓS (backoffice/automação). O eco do
 * WhatsApp (messages.upsert com fromMe) às vezes chega ANTES de gravarmos a
 * linha no banco, fazendo o dedup por `waId` do espelhamento falhar e duplicar
 * a mensagem no Atendimento. Aqui marcamos o waId no instante do envio; o
 * espelhamento consome o marcador na chegada do eco (ver whatsapp/chat.ts).
 */
const enviosProprios = new Map<string, number>();
const TTL_ENVIO_PROPRIO = 2 * 60 * 1000; // 2 min basta para o eco chegar

function podarEnviosProprios(agora: number): void {
  for (const [id, t] of enviosProprios) if (agora - t > TTL_ENVIO_PROPRIO) enviosProprios.delete(id);
}

/** Marca um waId como envio nosso (chamado logo após sock.sendMessage). */
export function marcarEnvioProprio(waId: string | null): void {
  if (!waId) return;
  const agora = Date.now();
  podarEnviosProprios(agora);
  enviosProprios.set(waId, agora);
}

/** True (consumindo o marcador) se o waId é o eco de um envio nosso recente. */
export function ehEcoDeEnvioProprio(waId: string): boolean {
  const t = enviosProprios.get(waId);
  if (t == null) return false;
  enviosProprios.delete(waId);
  return Date.now() - t <= TTL_ENVIO_PROPRIO;
}

/**
 * Referência à mensagem que está sendo respondida (quoted). Reconstruímos um
 * WAMessage mínimo com o id (stanzaId) e um texto de amostra — o suficiente para
 * o WhatsApp exibir a citação ligada à mensagem original.
 */
export interface RefResposta {
  waId: string;
  texto: string | null;
  fromMe: boolean;
}

function montarQuoted(jid: string, ref: RefResposta): WAMessage {
  return {
    key: { remoteJid: jid, fromMe: ref.fromMe, id: ref.waId },
    message: { conversation: ref.texto ?? '' },
  } as WAMessage;
}

/**
 * Envia um texto para um JID já resolvido (usado pelo chat do backoffice).
 * `quoted` cita uma mensagem (responder). Retorna o id no WhatsApp (dedupe do eco).
 */
export async function enviarTextoJid(jid: string, texto: string, quoted?: RefResposta): Promise<string | null> {
  if (!sock || estado !== 'CONECTADO') {
    throw new Error('WhatsApp não conectado');
  }
  const enviada = await sock.sendMessage(jid, { text: texto }, quoted ? { quoted: montarQuoted(jid, quoted) } : undefined);
  const id = enviada?.key?.id ?? null;
  marcarEnvioProprio(id);
  return id;
}

/** Apaga uma mensagem para todos (revoke). `fromMe` indica se a mensagem é nossa. */
export async function apagarMensagem(jid: string, waId: string, fromMe: boolean): Promise<void> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  const key: WAMessageKey = { remoteJid: jid, fromMe, id: waId };
  await sock.sendMessage(jid, { delete: key });
}

/** Resolve um celular para JID do WhatsApp (ou null). Exposto para o chat. */
export async function numeroParaJid(celular: string): Promise<string | null> {
  return resolverJid(celular);
}

export type TipoMidiaEnvio = 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO' | 'STICKER';

/** Envia mídia para um JID. Retorna o id da mensagem no WhatsApp. */
export async function enviarMidiaJid(
  jid: string,
  m: {
    tipo: TipoMidiaEnvio;
    buffer: Buffer;
    mime: string;
    nome?: string;
    caption?: string;
    ptt?: boolean;
    // Para nota de voz: duração (s) e waveform (64 bytes) calculados por nós. Sem
    // eles o baileys tenta deduzir via music-metadata/audio-decode e, quando
    // falha (silenciosamente), o áudio vai sem duração e o WhatsApp do CELULAR
    // recusa tocar (o Web é tolerante). Ver rotas/whatsChatAdmin.ts.
    seconds?: number;
    waveform?: Uint8Array;
  },
  quoted?: RefResposta
): Promise<string | null> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  let conteudo: AnyMessageContent;
  if (m.tipo === 'IMAGEM') conteudo = { image: m.buffer, caption: m.caption, mimetype: m.mime };
  else if (m.tipo === 'VIDEO') conteudo = { video: m.buffer, caption: m.caption, mimetype: m.mime };
  else if (m.tipo === 'AUDIO')
    conteudo = {
      audio: m.buffer,
      mimetype: m.mime || 'audio/mp4',
      ptt: m.ptt ?? true,
      ...(m.seconds != null ? { seconds: Math.max(1, Math.round(m.seconds)) } : {}),
      ...(m.waveform ? { waveform: m.waveform } : {}),
    };
  else if (m.tipo === 'STICKER') conteudo = { sticker: m.buffer };
  else conteudo = { document: m.buffer, mimetype: m.mime || 'application/octet-stream', fileName: m.nome || 'arquivo', caption: m.caption };
  const enviada = await sock.sendMessage(jid, conteudo, quoted ? { quoted: montarQuoted(jid, quoted) } : undefined);
  const id = enviada?.key?.id ?? null;
  marcarEnvioProprio(id);
  return id;
}

// ------------------------------------------------------------- grupos (growth)

/** Extrai o código do convite de um link chat.whatsapp.com ou do código cru. */
export function codigoConvite(entrada: string): string | null {
  const s = (entrada ?? '').trim();
  const m = s.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{8,})/i);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{8,}$/.test(s)) return s;
  return null;
}

/** Extrai TODOS os códigos de convite de um texto (links ou códigos soltos). */
export function codigosConvite(texto: string): string[] {
  const out = new Set<string>();
  const re = /chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{8,})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto ?? '')) !== null) out.add(m[1]);
  for (const linha of (texto ?? '').split(/[\s,;]+/)) {
    const c = codigoConvite(linha);
    if (c) out.add(c);
  }
  return [...out];
}

/** JIDs de todos os grupos em que o número participa agora (vazio em erro). */
export async function gruposParticipando(): Promise<Set<string>> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  try {
    const mapa = await sock.groupFetchAllParticipating();
    return new Set(Object.keys(mapa ?? {}));
  } catch {
    return new Set();
  }
}

function tamanhoGrupo(meta: { size?: number | null; participants?: unknown[] | null } | null | undefined): number | null {
  if (!meta) return null;
  if (typeof meta.size === 'number') return meta.size;
  if (Array.isArray(meta.participants)) return meta.participants.length;
  return null;
}

/** Prévia de um convite SEM entrar: jid, nome e nº de participantes (null em erro). */
export async function infoConvite(code: string): Promise<{ jid: string | null; nome: string | null; membros: number | null } | null> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  try {
    const meta = await sock.groupGetInviteInfo(code);
    return { jid: (meta as { id?: string })?.id ?? null, nome: meta?.subject ?? null, membros: tamanhoGrupo(meta) };
  } catch {
    return null;
  }
}

/** Entra num grupo pelo código do convite. Retorna o JID. Lança em erro. */
export async function entrarGrupo(code: string): Promise<string> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  const jid = await sock.groupAcceptInvite(code);
  if (!jid) throw new Error('Não foi possível entrar (convite inválido ou expirado)');
  return jid;
}

/** Sai de um grupo pelo JID. */
export async function sairGrupo(jid: string): Promise<void> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  await sock.groupLeave(jid);
}

/** Nome e nº de participantes de um grupo em que já estamos (null em erro). */
export async function infoGrupo(jid: string): Promise<{ nome: string | null; membros: number | null } | null> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  try {
    const meta = await sock.groupMetadata(jid);
    return { nome: meta?.subject ?? null, membros: tamanhoGrupo(meta) };
  } catch {
    return null;
  }
}

export interface ParticipanteLead {
  jid: string; // id do participante (lid ou pn) — chave de dedupe
  numero: string | null; // dígitos, quando resolvível (phoneNumber/pn)
  nome: string | null; // notify/name/verifiedName, quando houver
}

/** Lista os participantes de um grupo com número/nome resolvíveis (best-effort). */
export async function participantesGrupo(jid: string): Promise<ParticipanteLead[]> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  const meta = await sock.groupMetadata(jid);
  const out: ParticipanteLead[] = [];
  for (const p of meta?.participants ?? []) {
    const pnJid = p.phoneNumber ?? (p.id.endsWith('@s.whatsapp.net') ? p.id : null);
    const numero = pnJid ? pnJid.split('@')[0].replace(/\D/g, '') : null;
    const nome = (p.notify ?? p.name ?? p.verifiedName ?? '').trim() || null;
    out.push({ jid: p.id, numero, nome });
  }
  return out;
}

/** Grava (ou edita) um contato na agenda com o nome EXATO informado. */
export async function salvarContatoLead(numero: string, nomeAgenda: string): Promise<boolean> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  const jid = `${numero.replace(/\D/g, '')}@s.whatsapp.net`;
  try {
    await sock.addOrEditContact(jid, {
      fullName: nomeAgenda,
      firstName: primeiroNome(nomeAgenda),
      saveOnPrimaryAddressbook: true,
    });
    contatosConhecidos.add(jid);
    return true;
  } catch {
    return false;
  }
}

/**
 * Pede ao WhatsApp mensagens MAIS ANTIGAS de uma conversa (on-demand). O
 * resultado chega pelo evento messaging-history.set e é importado. `oldestTs`
 * em segundos; a key é a mensagem mais antiga que já temos (âncora).
 */
export async function pedirHistorico(
  remoteJid: string,
  msgId: string,
  fromMe: boolean,
  oldestTs: number,
  count = 50
): Promise<void> {
  if (!sock || estado !== 'CONECTADO') throw new Error('WhatsApp não conectado');
  await sock.fetchMessageHistory(count, { remoteJid, id: msgId, fromMe }, oldestTs);
}

/** Número e foto de perfil do próprio Carteira CAC (para exibir no chat). */
export async function meuPerfil(): Promise<{ numero: string | null; fotoUrl: string | null }> {
  if (!sock || estado !== 'CONECTADO' || !sock.user?.id) return { numero, fotoUrl: null };
  let fotoUrl: string | null = null;
  try {
    fotoUrl = (await sock.profilePictureUrl(jidNormalizedUser(sock.user.id), 'image')) ?? null;
  } catch {
    /* sem foto ou oculta */
  }
  return { numero, fotoUrl };
}
