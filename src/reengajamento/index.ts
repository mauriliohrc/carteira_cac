/**
 * Ciclo de reengajamento. Decide, pelo ESTADO do usuário, qual sequência de push
 * manter para trazê-lo de volta — e mede. Roda a cada abertura (em AppContext),
 * logo após o agendador de vencimentos (que preserva estas notificações).
 *
 * Variantes:
 *   - 'documentacao': acervo vazio → "Sua documentação precisa de atenção",
 *     UMA notificação por dia ATÉ uma semana (todas pré-agendadas no 1º acesso).
 *   - 'presente': tem acervo, mas não é Premium → oferta do 1º mês grátis de
 *     Premium ("Seu 1º mês é grátis 🎁"), levando ao paywall. NÃO empurra a liga.
 *   - null: objetivo cumprido (tem acervo e Premium) → não agenda nada.
 *
 * A sequência é agendada UMA vez por variante (não re-arma após a semana) e é
 * cancelada quando o usuário toca a notificação (ver app/_layout) ou cumpre o
 * objetivo — aqui, quando a variante deixa de ser a agendada (ex.: subiu doc).
 */
import { lerConfig, gravarConfig } from '@/db/config';
import {
  agendarReengajamento,
  cancelarReengajamento,
  reengajamentoAgendado,
  type VarianteReengajamento,
} from '@/notificacoes';
import { registrarEvento } from '@/metricas';

/** Variantes cuja sequência já foi disparada uma vez (não re-armar). */
const CHAVE_INICIADAS = 'reeng.iniciadas';

export function varianteReengajamento(
  temAcervo: boolean,
  premium: boolean
): VarianteReengajamento | null {
  if (!temAcervo) return 'documentacao';
  if (!premium) return 'presente';
  return null;
}

async function iniciadas(): Promise<string[]> {
  return ((await lerConfig(CHAVE_INICIADAS)) ?? '').split(',').filter(Boolean);
}

/**
 * Concilia a sequência de reengajamento com o estado atual. Nunca lança — é um
 * extra, jamais um gargalo da abertura.
 */
export async function reagendarReengajamento(temAcervo: boolean, premium: boolean): Promise<void> {
  try {
    const desejada = varianteReengajamento(temAcervo, premium);
    const atual = await reengajamentoAgendado();
    if (desejada === atual) return; // já está como deveria — deixa a sequência correr

    // Mudou de variante OU objetivo cumprido: cancela a sequência atual.
    if (atual) await cancelarReengajamento();
    if (!desejada) return;

    // Agenda só UMA vez por variante (depois da semana, não re-arma).
    const jaRodou = await iniciadas();
    if (jaRodou.includes(desejada)) return;

    await agendarReengajamento(desejada);
    await gravarConfig(CHAVE_INICIADAS, [...new Set([...jaRodou, desejada])].join(','));
    void registrarEvento('reeng_agendado', { meta: { variante: desejada } });
  } catch {
    /* best-effort */
  }
}
