/**
 * Agendador dos alertas de vencimento.
 *
 * Esta camada só fala com o sistema: traduz os documentos do app para o
 * formato do planejador, e entrega o plano ao expo-notifications. Toda a
 * regra (teto de 10 avisos por dia, agrupamento por arma e orçamento sob o
 * limite de 64 pendentes do iOS) vive em ./planejamento.ts.
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { hojeISO } from '@/lib/data';
import { rotuloTipoDoc } from '@/domain/catalogos';
import { nomeArma } from '@/domain/rotulos';
import { avisoDeHabitualidade, calcularProgresso } from '@/domain/habitualidade';
import type { Arma, Documento, Habitualidade } from '@/domain/tipos';
import {
  CHAVE_PESSOAL,
  contarEmAlertaHoje,
  planejar,
  TETO_DIARIO,
  type EntradaAlerta,
} from './planejamento';

export { TETO_DIARIO, DIAS_DETALHADOS, ORCAMENTO_PENDENTES } from './planejamento';

export const CANAL_ANDROID = 'vencimentos';
export const HORA_PADRAO = 9;

/** Falso só na prévia web, onde não existe notificação local agendada. */
export const ALERTAS_DISPONIVEIS = true;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function prepararCanal(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CANAL_ANDROID, {
    name: 'Vencimentos de documentos',
    description: 'Avisos diários de CRAF, guias de tráfego, laudos e CR.',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#93AD65',
  });
}

export async function pedirPermissao(): Promise<boolean> {
  if (!Device.isDevice) return false;
  const atual = await Notifications.getPermissionsAsync();
  if (atual.granted) return true;
  if (!atual.canAskAgain) return false;
  const pedido = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return pedido.granted;
}

export async function permissaoConcedida(): Promise<boolean> {
  const atual = await Notifications.getPermissionsAsync();
  return atual.granted;
}

/**
 * Serviço de despachante que RENOVA/EMITE cada tipo de documento vinculado à
 * arma — a ponte do loop "vencimento → contratar em 1 toque". Só vale para
 * documentos por-arma (CRAF e Guia de Tráfego); os pessoais (CR, laudos) não
 * têm renovação por-arma e seguem abrindo o próprio documento.
 */
function servicoDeRenovacao(tipo: Documento['tipo']): string | undefined {
  if (tipo === 'CRAF') return 'RENOVACAO_CRAF';
  if (tipo === 'GUIA_TRAFEGO') return 'EMISSAO_GUIA';
  return undefined;
}

/** Traduz os documentos do app para o formato do planejador. */
export function montarEntradas(documentos: Documento[], armas: Arma[]): EntradaAlerta[] {
  const porId = new Map(armas.map((a) => [a.id, a]));

  return documentos.map((doc) => {
    const arma = doc.armaId ? porId.get(doc.armaId) : null;
    return {
      grupoChave: arma ? arma.id : CHAVE_PESSOAL,
      grupoTitulo: arma ? nomeArma(arma) : 'Meus documentos',
      rotulo: doc.titulo
        ? `${rotuloTipoDoc(doc.tipo)} (${doc.titulo})`
        : rotuloTipoDoc(doc.tipo),
      validade: doc.dataValidade,
      documentoId: doc.id,
      // Só anexa o serviço quando o documento pertence a uma arma (a renovação
      // é por-arma); CR/laudos pessoais não entram no loop de 1 toque.
      servicoDespachante: arma ? servicoDeRenovacao(doc.tipo) : undefined,
    };
  });
}

export interface ResultadoAgendamento {
  agendadas: number;
  proxima: Date | null;
  semPermissao: boolean;
}

export async function reagendarAlertas(
  documentos: Documento[],
  armas: Arma[],
  habitualidades: Habitualidade[] = [],
  gerenciar = true,
  hora: number = HORA_PADRAO
): Promise<ResultadoAgendamento> {
  // Preserva a sequência de reengajamento (ela tem ciclo de vida próprio): só
  // limpa os alertas de vencimento antes de replanejá-los.
  await cancelarAlertasVencimento();

  if (!(await permissaoConcedida())) {
    return { agendadas: 0, proxima: null, semPermissao: true };
  }

  const entradas = montarEntradas(documentos, armas);
  const hoje = hojeISO();
  // A habitualidade entra como UMA frente: concorre no teto diário em vez de
  // somar avisos, então o orçamento de 64 pendentes do iOS não se move.
  //
  // O domínio devolve os campos soltos, sem conhecer o `Aviso` do planejador —
  // a costura entre as duas formas é daqui, da camada de plataforma.
  const frente = avisoDeHabitualidade(calcularProgresso(armas, habitualidades, hoje, gerenciar));
  const extra = frente
    ? {
        aviso: {
          titulo: frente.titulo,
          subtitulo: frente.subtitulo,
          corpo: frente.corpo,
          urgente: frente.urgente,
          // Toque na habitualidade abre o painel de habitualidade.
          dados: { tipo: 'habitualidade' as const },
        },
        pior: frente.pior,
        itens: frente.itens,
      }
    : undefined;
  const plano = planejar(entradas, { hoje, hora, agora: new Date(), extra });

  for (const aviso of plano) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: aviso.titulo,
        subtitle: aviso.subtitulo,
        body: aviso.corpo,
        sound: true,
        badge: aviso.badge,
        interruptionLevel: aviso.urgente ? 'timeSensitive' : 'active',
        // Destino do toque (deep-link). Retrocompat: sem destino → caixa de avisos.
        data: (aviso.dados ?? { tela: '/(tabs)/index' }) as Record<string, unknown>,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: aviso.quando,
        channelId: CANAL_ANDROID,
      },
    });
  }

  await Notifications.setBadgeCountAsync(contarEmAlertaHoje(entradas, hoje));

  return {
    agendadas: plano.length,
    proxima: plano[0]?.quando ?? null,
    semPermissao: false,
  };
}

export type VarianteReengajamento = 'documentacao' | 'presente';

/** Copy e destino do push do 2º dia, por variante (ver reengajamento/index.ts). */
const COPY_REENGAJAMENTO: Record<
  VarianteReengajamento,
  { titulo: string; corpo: string; tela: string }
> = {
  documentacao: {
    titulo: 'Sua documentação precisa de atenção',
    corpo: 'Faltam documentos no seu acervo. Organize tudo em minutos e nunca perca um prazo.',
    tela: '/onboarding-fluxo',
  },
  presente: {
    titulo: 'Seu 1º mês de Premium é grátis 🎁',
    corpo: 'Experimente o Premium sem pagar nada: análise de alvo ilimitada, todas as armas liberadas e suporte prioritário.',
    tela: '/premium',
  },
};

/**
 * Agenda o REENGAJAMENTO do 2º dia (e um reforço no 5º) com a copy da variante.
 * Deve ser chamado LOGO DEPOIS de {@link reagendarAlertas} (que cancela tudo):
 * assim estes avisos sobrevivem até o próximo reagendamento, e como o app
 * reagenda a cada abertura, o push só dispara se o usuário NÃO voltar. Quando o
 * objetivo é cumprido, o chamador passa `variante=null` e nada fica pendente.
 */
/** Prefixo dos identificadores da sequência de reengajamento. */
const REENG_PREFIXO = 'reeng-';
/** Documentação: um lembrete por dia ATÉ uma semana. Presente: um toque só. */
const REENG_DIAS: Record<VarianteReengajamento, number> = { documentacao: 7, presente: 1 };

/**
 * Agenda a SEQUÊNCIA de reengajamento de uma vez (no primeiro acesso): uma
 * notificação por dia, de amanhã até `REENG_DIAS[variante]` dias. Cada dia
 * dispara sozinho se o usuário não voltar; tocar numa delas ou cumprir o
 * objetivo cancela o resto (ver cancelarReengajamento / reengajamento/index.ts).
 * Identificadores estáveis — reagendar com o mesmo id apenas substitui.
 */
export async function agendarReengajamento(
  variante: VarianteReengajamento | null,
  hora: number = HORA_PADRAO
): Promise<void> {
  if (!variante) return;
  if (!(await permissaoConcedida())) return;
  const copy = COPY_REENGAJAMENTO[variante];
  const dias = REENG_DIAS[variante];
  for (let i = 1; i <= dias; i++) {
    const quando = new Date();
    quando.setDate(quando.getDate() + i);
    quando.setHours(hora, 0, 0, 0);
    await Notifications.scheduleNotificationAsync({
      identifier: `${REENG_PREFIXO}${variante}-${i}`,
      content: {
        title: copy.titulo,
        body: copy.corpo,
        sound: true,
        interruptionLevel: 'active',
        data: { tipo: 'reengajamento', variante, tela: copy.tela, dia: i } as Record<string, unknown>,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: quando,
        channelId: CANAL_ANDROID,
      },
    });
  }
}

/** Variante da sequência de reengajamento ATUALMENTE agendada (ou null). */
export async function reengajamentoAgendado(): Promise<VarianteReengajamento | null> {
  const ns = await Notifications.getAllScheduledNotificationsAsync();
  const r = ns.find((n) => (n.content.data as { tipo?: string } | undefined)?.tipo === 'reengajamento');
  const v = (r?.content.data as { variante?: string } | undefined)?.variante;
  return v === 'documentacao' || v === 'presente' ? v : null;
}

/** Cancela toda a sequência de reengajamento pendente (tocou ou cumpriu o objetivo). */
export async function cancelarReengajamento(): Promise<void> {
  const ns = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    ns
      .filter((n) => (n.content.data as { tipo?: string } | undefined)?.tipo === 'reengajamento')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

/** Cancela só os alertas de VENCIMENTO, preservando a sequência de reengajamento. */
async function cancelarAlertasVencimento(): Promise<void> {
  const ns = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    ns
      .filter((n) => (n.content.data as { tipo?: string } | undefined)?.tipo !== 'reengajamento')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

export async function limparAlertas(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.setBadgeCountAsync(0);
}

/** Quantos avisos de vencimento estão agendados no sistema agora. */
export async function contarAgendadas(): Promise<number> {
  const lista = await Notifications.getAllScheduledNotificationsAsync();
  return lista.length;
}
