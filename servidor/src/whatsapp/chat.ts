import {
  downloadMediaMessage,
  jidNormalizedUser,
  getContentType,
  proto,
  WAMessageStubType,
  type WASocket,
  type WAMessage,
  type WAMessageContent,
} from 'baileys';
import pino from 'pino';
import { prisma } from '../db/cliente.js';
import type { ConversaWhats, MensagemWhats } from '@prisma/client';
import { emitirEventoChat } from './barramento.js';
import { obterSock, ehEcoDeEnvioProprio } from './cliente.js';
import { aoResponderCampanha } from './campanha.js';

/**
 * Espelhamento das conversas de WhatsApp para o backoffice (o "WhatsApp Web" do
 * Carteira CAC). Recebe as mensagens do socket Baileys, persiste (daqui pra
 * frente) e emite eventos para o stream em tempo real. Mídia recebida é baixada
 * e guardada em base64 (LONGBLOB) no banco. Captura conversas 1:1 e também
 * grupos (@g.us) — estes últimos ficam numa aba separada no backoffice.
 */

const logger = pino({ level: 'silent' });
// Teto de mídia que baixamos para o banco (evita inchar o MySQL com vídeo grande).
const TETO_MIDIA = 20 * 1024 * 1024;

/** Grupo do WhatsApp: o jid termina em @g.us (1:1 termina em @s.whatsapp.net). */
export function ehGrupo(jid: string): boolean {
  return jid.endsWith('@g.us');
}

type TipoMsg = 'TEXTO' | 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO' | 'STICKER' | 'OUTRO';

interface Conteudo {
  tipo: TipoMsg;
  texto: string | null;
  mime?: string | null;
  nome?: string | null;
  tamanho?: number;
}

function paraNumero(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toNumber?: () => number }).toNumber === 'function') {
    try {
      return (v as { toNumber: () => number }).toNumber();
    } catch {
      return 0;
    }
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Remove camadas de embrulho (ephemeral, viewOnce, documentWithCaption, edição). */
function desembrulhar(m: WAMessageContent | null | undefined): WAMessageContent | null | undefined {
  let x = m;
  x = x?.ephemeralMessage?.message ?? x;
  x = x?.viewOnceMessage?.message ?? x?.viewOnceMessageV2?.message ?? x?.viewOnceMessageV2Extension?.message ?? x;
  x = x?.documentWithCaptionMessage?.message ?? x;
  // Edição chega embrulhada em editedMessage (ou direto como protocolMessage).
  x = x?.editedMessage?.message ?? x;
  return x;
}

/**
 * contextInfo do nó de conteúdo (extendedText/image/video/…). Carrega a citação
 * (quotedMessage/stanzaId) e o marcador de encaminhamento (isForwarded).
 */
function obterContextInfo(m: WAMessageContent | null | undefined): proto.IContextInfo | null | undefined {
  if (!m) return null;
  const tipo = getContentType(m);
  if (!tipo) return null;
  const node = (m as Record<string, unknown>)[tipo] as { contextInfo?: proto.IContextInfo } | undefined;
  return node?.contextInfo;
}

interface ContextoMsg {
  encaminhada: boolean;
  resposta: { id: string | null; texto: string | null } | null;
}

/** Extrai encaminhamento e citação (resposta) de uma mensagem recebida. */
function extrairContexto(message: WAMessageContent | null | undefined): ContextoMsg {
  const ci = obterContextInfo(desembrulhar(message));
  if (!ci) return { encaminhada: false, resposta: null };
  const encaminhada = !!ci.isForwarded || (ci.forwardingScore ?? 0) > 0;
  let resposta: ContextoMsg['resposta'] = null;
  if (ci.quotedMessage) {
    const c = extrairConteudo(ci.quotedMessage);
    resposta = { id: ci.stanzaId ?? null, texto: c ? previewDe(c) : null };
  }
  return { encaminhada, resposta };
}

function extrairConteudo(message: WAMessageContent | null | undefined): Conteudo | null {
  const m = desembrulhar(message);
  if (!m) return null;
  if (m.conversation) return { tipo: 'TEXTO', texto: m.conversation };
  if (m.extendedTextMessage?.text) return { tipo: 'TEXTO', texto: m.extendedTextMessage.text };
  if (m.imageMessage)
    return { tipo: 'IMAGEM', texto: m.imageMessage.caption ?? null, mime: m.imageMessage.mimetype, tamanho: paraNumero(m.imageMessage.fileLength) };
  if (m.stickerMessage)
    return { tipo: 'STICKER', texto: null, mime: m.stickerMessage.mimetype ?? 'image/webp', tamanho: paraNumero(m.stickerMessage.fileLength) };
  if (m.audioMessage)
    return { tipo: 'AUDIO', texto: null, mime: m.audioMessage.mimetype ?? 'audio/ogg', tamanho: paraNumero(m.audioMessage.fileLength) };
  if (m.videoMessage)
    return { tipo: 'VIDEO', texto: m.videoMessage.caption ?? null, mime: m.videoMessage.mimetype, tamanho: paraNumero(m.videoMessage.fileLength) };
  if (m.documentMessage)
    return {
      tipo: 'DOCUMENTO',
      texto: m.documentMessage.caption ?? null,
      mime: m.documentMessage.mimetype,
      nome: m.documentMessage.fileName ?? null,
      tamanho: paraNumero(m.documentMessage.fileLength),
    };
  return { tipo: 'OUTRO', texto: null };
}

const ROTULO_MIDIA: Record<TipoMsg, string> = {
  TEXTO: '',
  IMAGEM: '📷 Foto',
  AUDIO: '🎤 Áudio',
  VIDEO: '🎥 Vídeo',
  DOCUMENTO: '📄 Documento',
  STICKER: 'Figurinha',
  OUTRO: 'Mensagem',
};

function previewDe(c: Conteudo): string {
  if (c.tipo === 'TEXTO') return (c.texto ?? '').slice(0, 120);
  const base = ROTULO_MIDIA[c.tipo] || 'Mensagem';
  return c.texto ? `${base}: ${c.texto.slice(0, 100)}` : base;
}

const TEM_MIDIA = new Set<TipoMsg>(['IMAGEM', 'AUDIO', 'VIDEO', 'DOCUMENTO', 'STICKER']);

async function baixarMidia(
  sock: WASocket,
  msg: WAMessage,
  c: Conteudo
): Promise<{ buffer: Buffer; mime: string } | null> {
  if (c.tamanho && c.tamanho > TETO_MIDIA) return null;
  try {
    const buffer = (await downloadMediaMessage(msg, 'buffer', {}, {
      logger,
      reuploadRequest: sock.updateMediaMessage,
    })) as Buffer;
    if (!buffer || buffer.length > TETO_MIDIA) return null;
    return { buffer, mime: c.mime ?? 'application/octet-stream' };
  } catch {
    return null;
  }
}

async function upsertConversa(
  jid: string,
  dados: { nome?: string | null; preview: string; timestamp: Date; incNaoLidas: boolean }
): Promise<ConversaWhats> {
  const base = jid.split('@')[0].replace(/\D/g, '');
  const celular = jid.endsWith('@s.whatsapp.net') ? celularCanonicoBR(base) : ehGrupo(jid) ? null : base;
  return prisma.conversaWhats.upsert({
    where: { jid },
    create: {
      jid,
      celular,
      nome: dados.nome ?? null,
      ultimaPreview: dados.preview,
      ultimaMensagemEm: dados.timestamp,
      naoLidas: dados.incNaoLidas ? 1 : 0,
    },
    update: {
      ultimaPreview: dados.preview,
      ultimaMensagemEm: dados.timestamp,
      ...(dados.nome ? { nome: dados.nome } : {}),
      ...(dados.incNaoLidas ? { naoLidas: { increment: 1 } } : {}),
    },
  });
}

// ------------------------------------------------------------------- DTOs
export function conversaDTO(c: ConversaWhats) {
  return {
    id: c.id,
    jid: c.jid,
    celular: c.celular,
    nome: c.nome,
    fotoUrl: c.fotoUrl,
    ultimaPreview: c.ultimaPreview,
    ultimaMensagemEm: c.ultimaMensagemEm,
    naoLidas: c.naoLidas,
    usuarioId: c.usuarioId,
    grupo: ehGrupo(c.jid),
  };
}

// Vínculo ao usuário do Carteira CAC pelo celular (best-effort, throttle).
const vinculoTentado = new Set<string>();
async function talvezVincularUsuario(conversa: ConversaWhats): Promise<void> {
  if (conversa.usuarioId || vinculoTentado.has(conversa.jid)) return;
  vinculoTentado.add(conversa.jid);
  const dig = (conversa.celular ?? conversa.jid.split('@')[0]).replace(/\D/g, '');
  const sem55 = dig.startsWith('55') ? dig.slice(2) : dig;
  const cands = new Set<string>([dig, sem55]);
  // Normalização BR do 9º dígito: WhatsApp às vezes entrega sem o 9 (DDD+8),
  // mas o app guarda com o 9 (DDD+9+8), e vice-versa.
  if (sem55.length === 10) cands.add(`${sem55.slice(0, 2)}9${sem55.slice(2)}`);
  if (sem55.length === 11 && sem55[2] === '9') cands.add(sem55.slice(0, 2) + sem55.slice(3));
  const ult8 = sem55.slice(-8);
  try {
    const user = await prisma.usuarioApp.findFirst({
      where: { OR: [...[...cands].map((c) => ({ celular: c })), { celular: { endsWith: ult8 } }] },
      select: { id: true, nome: true },
    });
    if (user) {
      const atual = await prisma.conversaWhats.update({
        where: { id: conversa.id },
        data: { usuarioId: user.id, ...(conversa.nome ? {} : { nome: user.nome }) },
      });
      emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(atual) });
    }
  } catch {
    /* best-effort */
  }
}

// Foto de perfil: busca sob demanda e guarda a URL. Throttle por processo para
// não repetir a busca de quem oculta a foto. Best-effort, nunca lança.
const fotoTentada = new Set<string>();
async function talvezAtualizarFoto(conversa: ConversaWhats): Promise<void> {
  if (conversa.fotoUrl || fotoTentada.has(conversa.jid)) return;
  fotoTentada.add(conversa.jid);
  const sock = obterSock();
  if (!sock) return;
  try {
    const url = await sock.profilePictureUrl(conversa.jid, 'image');
    if (url) {
      const atual = await prisma.conversaWhats.update({
        where: { id: conversa.id },
        data: { fotoUrl: url },
      });
      emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(atual) });
    }
  } catch {
    /* contato pode ocultar a foto de perfil */
  }
}

// Nome do grupo: busca o "subject" nos metadados sob demanda e guarda em `nome`.
// Throttle por processo (grupo só é nomeado pelo remetente de mensagem seria
// errado — aqui pegamos o título real do grupo). Best-effort, nunca lança.
const nomeGrupoTentado = new Set<string>();
async function talvezAtualizarNomeGrupo(conversa: ConversaWhats): Promise<void> {
  if (conversa.nome || nomeGrupoTentado.has(conversa.jid)) return;
  nomeGrupoTentado.add(conversa.jid);
  const sock = obterSock();
  if (!sock) return;
  try {
    const meta = await sock.groupMetadata(conversa.jid);
    const subject = meta?.subject?.trim();
    if (subject) {
      const atual = await prisma.conversaWhats.update({
        where: { id: conversa.id },
        data: { nome: subject },
      });
      emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(atual) });
    }
  } catch {
    /* metadados do grupo podem não estar disponíveis ainda */
  }
}

export function mensagemDTO(m: MensagemWhats) {
  return {
    id: m.id,
    conversaId: m.conversaId,
    direcao: m.direcao,
    tipo: m.tipo,
    texto: m.texto,
    temMidia: !!m.midiaMime,
    midiaMime: m.midiaMime,
    midiaNome: m.midiaNome,
    status: m.status,
    remetente: m.remetente,
    apagada: m.apagada,
    editada: m.editada,
    encaminhada: m.encaminhada,
    respostaId: m.respostaId,
    respostaTexto: m.respostaTexto,
    respostaRemetente: m.respostaRemetente,
    timestamp: m.timestamp,
  };
}

// ------------------------------------------------- recebimento (inbound)
/**
 * Resolve o JID canônico (sempre o número, @s.whatsapp.net) de uma mensagem 1:1.
 * O WhatsApp novo endereça o remetente como @lid (id de privacidade); o número
 * real vem em `remoteJidAlt` (inbound) ou pelo mapeamento LID→PN do Baileys
 * (ecos fromMe). Retorna null para grupos/newsletter/broadcast ou se não resolve.
 */
/** Normaliza celular BR para DDI+DDD+9: "55" + DDD + "9" + 8 dígitos. */
export function celularCanonicoBR(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (!d) return d;
  let nac = d.startsWith('55') ? d.slice(2) : d;
  if (nac.length === 10) nac = `${nac.slice(0, 2)}9${nac.slice(2)}`; // insere o 9
  return `55${nac}`;
}

async function jidCanonico(sock: WASocket, msg: WAMessage): Promise<string | null> {
  const jid = msg.key?.remoteJid;
  if (!jid) return null;
  // jidNormalizedUser remove o sufixo de device (":0") — senão duplica conversa.
  if (jid.endsWith('@s.whatsapp.net')) return jidNormalizedUser(jid);
  if (jid.endsWith('@lid')) {
    const alt = (msg.key as { remoteJidAlt?: string }).remoteJidAlt;
    if (alt && alt.endsWith('@s.whatsapp.net')) return jidNormalizedUser(alt);
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(jid);
      if (pn) return jidNormalizedUser(pn.endsWith('@s.whatsapp.net') ? pn : `${pn.replace(/@.*/, '')}@s.whatsapp.net`);
    } catch {
      /* mapping indisponível */
    }
    return jid; // fallback: mantém o lid (ainda assim exibe a mensagem)
  }
  return null; // @g.us, @newsletter, @broadcast, status@broadcast…
}

/**
 * Marca uma alteração (apagada/editada) numa mensagem já persistida, localizada
 * pelo waId (id da mensagem no WhatsApp). Emite o evento ao vivo. Idempotente —
 * chamada tanto pelo upsert (protocolMessage) quanto pelo messages.update.
 */
async function marcarAlteracao(
  waId: string | null | undefined,
  dados: { apagada?: boolean; editada?: boolean; texto?: string | null }
): Promise<void> {
  if (!waId) return;
  const alvo = await prisma.mensagemWhats.findFirst({ where: { waId }, orderBy: { criadoEm: 'desc' }, select: { id: true } });
  if (!alvo) return;
  const atual = await prisma.mensagemWhats.update({ where: { id: alvo.id }, data: dados });
  emitirEventoChat({ tipo: 'mensagem-alterada', conversaId: atual.conversaId, mensagem: mensagemDTO(atual) });
}

/**
 * Ticks de entrega (estilo WhatsApp) para mensagens de SAÍDA:
 *   ENVIADA   → um tick  (recebida no servidor do WhatsApp)
 *   ENTREGUE  → dois ticks (chegou no celular do destinatário)
 *   LIDA      → dois ticks azuis (lida/ouvida)
 * O ack chega no messages.update como `update.status` (enum numérico do Baileys).
 * Ranque garante que o status só AVANÇA — um ack atrasado nunca regride o tick.
 */
const RANK_STATUS: Record<string, number> = { FALHOU: 0, ENVIADA: 1, ENTREGUE: 2, LIDA: 3 };

type StatusTick = 'ENVIADA' | 'ENTREGUE' | 'LIDA';

/** Converte o status numérico do Baileys no nosso rótulo de tick (ou null). */
function statusDoAck(n: number | null | undefined): StatusTick | null {
  switch (n) {
    case proto.WebMessageInfo.Status.SERVER_ACK: // 2 — um tick (no servidor)
      return 'ENVIADA';
    case proto.WebMessageInfo.Status.DELIVERY_ACK: // 3 — dois ticks (no celular)
      return 'ENTREGUE';
    case proto.WebMessageInfo.Status.READ: // 4 — dois ticks azuis (lida)
    case proto.WebMessageInfo.Status.PLAYED: // 5 — áudio ouvido (também azul)
      return 'LIDA';
    default:
      return null;
  }
}

/**
 * Avança o status de entrega de uma mensagem de SAÍDA (localizada pelo waId),
 * sem nunca regredir o tick. Emite o evento ao vivo para o backoffice.
 */
async function marcarStatus(waId: string | null | undefined, novo: StatusTick): Promise<void> {
  if (!waId) return;
  const alvo = await prisma.mensagemWhats.findFirst({
    where: { waId, direcao: 'SAIDA' },
    orderBy: { criadoEm: 'desc' },
    select: { id: true, status: true },
  });
  if (!alvo) return;
  const atualRank = RANK_STATUS[alvo.status ?? ''] ?? 0;
  if ((RANK_STATUS[novo] ?? 0) <= atualRank) return; // já está igual ou à frente
  const atual = await prisma.mensagemWhats.update({ where: { id: alvo.id }, data: { status: novo } });
  emitirEventoChat({ tipo: 'mensagem-alterada', conversaId: atual.conversaId, mensagem: mensagemDTO(atual) });
}

/**
 * Trata uma mensagem de protocolo (vinda do upsert): REVOKE marca a mensagem como
 * apagada (sem removê-la); MESSAGE_EDIT atualiza o texto.
 */
async function tratarProtocolo(pm: proto.Message.IProtocolMessage): Promise<void> {
  if (pm.type === proto.Message.ProtocolMessage.Type.REVOKE) {
    await marcarAlteracao(pm.key?.id, { apagada: true });
  } else if (pm.type === proto.Message.ProtocolMessage.Type.MESSAGE_EDIT) {
    const novo = extrairConteudo(pm.editedMessage);
    await marcarAlteracao(pm.key?.id, { editada: true, texto: novo?.texto ?? undefined });
  }
}

async function processarMensagem(
  sock: WASocket,
  msg: WAMessage,
  opts: { historico?: boolean } = {}
): Promise<void> {
  try {
    // Grupo (@g.us) usa o próprio jid; 1:1 resolve o número canônico.
    const jidRaw = msg.key?.remoteJid ?? null;
    const grupo = !!jidRaw && ehGrupo(jidRaw);
    const jid = grupo ? (jidRaw as string) : await jidCanonico(sock, msg);
    if (!jid) return;
    if (!msg.message) return;

    // Edição/exclusão chegam no upsert como protocolMessage (MESSAGE_EDIT/REVOKE).
    // Sem isto, a edição vira uma linha "OUTRO" → "[mensagem não suportada]".
    const pm = desembrulhar(msg.message)?.protocolMessage;
    if (pm && (pm.type === proto.Message.ProtocolMessage.Type.REVOKE || pm.type === proto.Message.ProtocolMessage.Type.MESSAGE_EDIT)) {
      if (!opts.historico) await tratarProtocolo(pm);
      return;
    }

    const waId = msg.key.id ?? null;
    if (waId) {
      // Eco do nosso próprio envio (backoffice/automação): o guard em memória
      // fecha a corrida em que o eco chega ANTES de registrarmos a linha — aí o
      // dedup por banco abaixo ainda não veria nada e a mensagem duplicaria.
      if (msg.key.fromMe && ehEcoDeEnvioProprio(waId)) return;
      const existe = await prisma.mensagemWhats.findFirst({ where: { waId }, select: { id: true } });
      if (existe) return; // eco já persistido ou duplicata
    }

    const conteudo = extrairConteudo(msg.message);
    if (!conteudo) return;
    const contexto = extrairContexto(msg.message);

    const fromMe = !!msg.key.fromMe;
    const ts = new Date(paraNumero(msg.messageTimestamp) * 1000 || Date.now());
    const remetente = !fromMe ? msg.pushName ?? null : null;
    // 1:1 é nomeado pelo contato (pushName); grupo é nomeado pelo assunto real,
    // buscado à parte — o pushName aqui é só quem falou dentro do grupo.
    const nome = grupo ? null : remetente;

    let midia: { buffer: Buffer; mime: string } | null = null;
    if (TEM_MIDIA.has(conteudo.tipo) && !opts.historico) midia = await baixarMidia(sock, msg, conteudo);

    // Mensagens de sistema do WhatsApp (ex.: "este usuário usa um número seguro",
    // mudança de chave de segurança, etc.) chegam como OUTRO. Elas são exibidas
    // na conversa, mas NÃO atualizam o resumo/ordenação da lista nem marcam
    // não-lida — senão a conversa "sobe" sozinha sem ninguém ter falado nada.
    // O histórico (mensagens antigas) também não mexe no resumo, para não regredir.
    const bumpResumo = !opts.historico && conteudo.tipo !== 'OUTRO';

    const conversa = bumpResumo
      ? await upsertConversa(jid, { nome, preview: previewDe(conteudo), timestamp: ts, incNaoLidas: !fromMe })
      : await prisma.conversaWhats.upsert({
          where: { jid },
          create: {
            jid,
            celular: jid.endsWith('@s.whatsapp.net') ? celularCanonicoBR(jid.split('@')[0]) : jid.split('@')[0].replace(/\D/g, ''),
            nome,
            ultimaPreview: previewDe(conteudo),
            ultimaMensagemEm: ts,
          },
          update: {},
        });

    // Nome legível de quem escreveu a mensagem citada (quando a achamos no banco).
    let respostaRemetente: string | null = null;
    if (contexto.resposta?.id) {
      const citada = await prisma.mensagemWhats.findFirst({
        where: { conversaId: conversa.id, waId: contexto.resposta.id },
        select: { direcao: true, remetente: true },
      });
      if (citada) respostaRemetente = citada.direcao === 'SAIDA' ? 'Você' : citada.remetente ?? (nome ?? null);
    }

    const criada = await prisma.mensagemWhats.create({
      data: {
        conversaId: conversa.id,
        waId,
        direcao: fromMe ? 'SAIDA' : 'ENTRADA',
        tipo: conteudo.tipo,
        texto: conteudo.texto ?? null,
        midiaDados: midia ? new Uint8Array(midia.buffer) : null,
        midiaMime: midia?.mime ?? null,
        midiaNome: conteudo.nome ?? null,
        status: fromMe ? 'ENVIADA' : null,
        remetente,
        encaminhada: contexto.encaminhada,
        respostaId: contexto.resposta?.id ?? null,
        respostaTexto: contexto.resposta?.texto ?? null,
        respostaRemetente,
        timestamp: ts,
      },
    });

    // No histórico não emite nada ao vivo (uma importação grande emitiria
    // milhares de eventos). As conversas aparecem ao recarregar a lista.
    // A mensagem é sempre emitida (aparece na conversa aberta na hora); o evento
    // "conversa" (que reordena a lista) só sai quando o resumo muda — mensagens
    // de sistema (OUTRO) aparecem sem reordenar a lista.
    if (!opts.historico) {
      emitirEventoChat({ tipo: 'mensagem', conversaId: conversa.id, mensagem: mensagemDTO(criada) });
      if (bumpResumo) emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(conversa) });
    }
    void talvezAtualizarFoto(conversa);
    if (grupo) void talvezAtualizarNomeGrupo(conversa);
    else void talvezVincularUsuario(conversa);

    // Resposta 1:1 de texto de um contato: avança o funil de campanha (se houver).
    if (!opts.historico && !fromMe && !grupo && conteudo.tipo === 'TEXTO' && conversa.celular) {
      void aoResponderCampanha(conversa.celular, conteudo.texto ?? '');
    }
  } catch (e) {
    // Nunca derrubar o socket por causa do espelhamento de chat.
    console.error('[chat] erro ao processar mensagem recebida', e);
  }
}

/** Liga o listener de mensagens recebidas ao socket (chamado em cada iniciar()). */
export function conectarListenersChat(sock: WASocket): void {
  // Exclusão/edição chegam pelo messages.update (caminho canônico do Baileys): o
  // REVOKE vira { message:null, messageStubType:REVOKE }; a edição traz o novo
  // conteúdo em update.message.editedMessage. (O upsert também cobre a edição.)
  sock.ev.on('messages.update', async (updates) => {
    for (const u of updates) {
      try {
        const waId = u.key?.id;
        if (!waId) continue;
        const upd = u.update as { message?: WAMessageContent | null; messageStubType?: number; status?: number | null };
        if (upd.messageStubType === WAMessageStubType.REVOKE || upd.message === null) {
          await marcarAlteracao(waId, { apagada: true });
        } else if (upd.message) {
          const novo = extrairConteudo(desembrulhar(upd.message));
          if (novo && (novo.tipo === 'TEXTO' || novo.texto)) {
            await marcarAlteracao(waId, { editada: true, texto: novo.texto ?? undefined });
          }
        }
        // Ack de entrega/leitura (um/dois/dois-azul). Vem em updates próprios, só
        // com `status` — por isso é avaliado fora do if de edição/revoke.
        const tick = statusDoAck(upd.status);
        if (tick) await marcarStatus(waId, tick);
      } catch (e) {
        console.error('[chat] erro no messages.update', e);
      }
    }
  });

  sock.ev.on('messages.upsert', async (ev) => {
    if (ev.type !== 'notify' && ev.type !== 'append') return;
    for (const msg of ev.messages) await processarMensagem(sock, msg);
  });

  // Importação de histórico: on-connect sync (syncFullHistory) e on-demand
  // (fetchMessageHistory) chegam aqui. Persiste como histórico (sem flood/unread).
  sock.ev.on('messaging-history.set', async (ev) => {
    const { messages, lidPnMappings } = ev as { messages?: WAMessage[]; lidPnMappings?: unknown[] };
    if (lidPnMappings?.length) {
      try {
        await (sock.signalRepository as { lidMapping?: { storeLIDPNMappings?: (p: unknown[]) => Promise<void> } })
          ?.lidMapping?.storeLIDPNMappings?.(lidPnMappings);
      } catch {
        /* ignore */
      }
    }
    if (!messages?.length) return;
    console.log(`[chat] histórico recebido: ${messages.length} mensagem(ns)`);
    for (const msg of messages) await processarMensagem(sock, msg, { historico: true });
  });
}

// ------------------------------------------------- envio pelo backoffice
/**
 * Persiste e emite uma mensagem de TEXTO enviada pelo backoffice OU por
 * campanha/automação. `nome` (quando conhecido) nomeia a conversa.
 */
/** Metadados opcionais de saída: resposta (quoted) e encaminhamento. */
export interface ExtraEnvio {
  encaminhada?: boolean;
  respostaId?: string | null;
  respostaTexto?: string | null;
  respostaRemetente?: string | null;
}

export async function registrarMensagemEnviada(
  jid: string,
  texto: string,
  waId: string | null,
  nome?: string | null,
  extra?: ExtraEnvio
) {
  const ts = new Date();
  const conversa = await upsertConversa(jid, {
    nome: nome ?? undefined,
    preview: texto.slice(0, 120),
    timestamp: ts,
    incNaoLidas: false,
  });
  const criada = await prisma.mensagemWhats.create({
    data: {
      conversaId: conversa.id,
      waId,
      direcao: 'SAIDA',
      tipo: 'TEXTO',
      texto,
      status: 'ENVIADA',
      encaminhada: extra?.encaminhada ?? false,
      respostaId: extra?.respostaId ?? null,
      respostaTexto: extra?.respostaTexto ?? null,
      respostaRemetente: extra?.respostaRemetente ?? null,
      timestamp: ts,
    },
  });
  emitirEventoChat({ tipo: 'mensagem', conversaId: conversa.id, mensagem: mensagemDTO(criada) });
  emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(conversa) });
  void talvezAtualizarFoto(conversa);
  void talvezVincularUsuario(conversa);
  return { conversa: conversaDTO(conversa), mensagem: mensagemDTO(criada) };
}

/**
 * Abre (ou recupera) uma conversa por JID sem enviar mensagem — para a tela de
 * chat já iniciar normal, sem formulário. Dispara foto/vínculo best-effort.
 */
export async function abrirConversa(jid: string) {
  const celular = jid.split('@')[0].replace(/\D/g, '');
  const conversa = await prisma.conversaWhats.upsert({
    where: { jid },
    create: { jid, celular },
    update: {},
  });
  void talvezAtualizarFoto(conversa);
  void talvezVincularUsuario(conversa);
  return conversaDTO(conversa);
}

/** Persiste e emite uma mídia enviada pelo backoffice (guarda os bytes). */
export async function registrarMidiaEnviada(
  jid: string,
  m: { tipo: TipoMsg; buffer: Buffer; mime: string; nome?: string | null; caption?: string | null },
  waId: string | null,
  nome?: string | null,
  extra?: ExtraEnvio
) {
  const ts = new Date();
  const preview = previewDe({ tipo: m.tipo, texto: m.caption ?? null, nome: m.nome ?? null });
  const conversa = await upsertConversa(jid, { nome: nome ?? undefined, preview, timestamp: ts, incNaoLidas: false });
  const criada = await prisma.mensagemWhats.create({
    data: {
      conversaId: conversa.id,
      waId,
      direcao: 'SAIDA',
      tipo: m.tipo,
      texto: m.caption ?? null,
      midiaDados: new Uint8Array(m.buffer),
      midiaMime: m.mime,
      midiaNome: m.nome ?? null,
      status: 'ENVIADA',
      encaminhada: extra?.encaminhada ?? false,
      respostaId: extra?.respostaId ?? null,
      respostaTexto: extra?.respostaTexto ?? null,
      respostaRemetente: extra?.respostaRemetente ?? null,
      timestamp: ts,
    },
  });
  emitirEventoChat({ tipo: 'mensagem', conversaId: conversa.id, mensagem: mensagemDTO(criada) });
  emitirEventoChat({ tipo: 'conversa', conversa: conversaDTO(conversa) });
  void talvezAtualizarFoto(conversa);
  void talvezVincularUsuario(conversa);
  return { conversa: conversaDTO(conversa), mensagem: mensagemDTO(criada) };
}
