import { agoraISO } from '@/lib/data';
import { abrirBanco } from './index';

/**
 * Perfil de habitualidade do usuário: o "ano de início" da contagem.
 *
 * Linha única (id = 'perfil'). `manual` distingue a escolha explícita (fixar um
 * ano) do automático (derivar do CR). Sincroniza como o tipo 'perfil' — o
 * backoffice também grava aqui, e o last-write-wins concilia os dois lados.
 */
export interface PerfilHabitualidade {
  /** Ano fixado; só vale quando `manual`. Null = automático. */
  anoInicio: number | null;
  /** O usuário (ou o admin) fixou o ano? Se falso, o app deriva do CR. */
  manual: boolean;
}

const ID = 'perfil';

export async function lerPerfilHabitualidade(): Promise<PerfilHabitualidade | null> {
  const db = await abrirBanco();
  const r = await db.getFirstAsync<{
    ano_inicio_habitualidade: number | null;
    inicio_habitualidade_manual: number;
  }>(
    'SELECT ano_inicio_habitualidade, inicio_habitualidade_manual FROM perfil WHERE id = ?',
    ID
  );
  if (!r) return null;
  return {
    anoInicio: r.ano_inicio_habitualidade ?? null,
    manual: r.inicio_habitualidade_manual === 1,
  };
}

/**
 * Grava a escolha do usuário. `ano` nulo = voltar ao automático (grava uma linha
 * com manual=0, para vencer por LWW um ajuste anterior — do próprio app ou do
 * backoffice). O carimbo novo é o que faz esta escolha prevalecer no sync.
 */
export async function gravarPerfilHabitualidade(ano: number | null): Promise<void> {
  const db = await abrirBanco();
  const agora = agoraISO();
  const manual = ano != null ? 1 : 0;
  await db.runAsync(
    `INSERT INTO perfil (id, ano_inicio_habitualidade, inicio_habitualidade_manual, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       ano_inicio_habitualidade = excluded.ano_inicio_habitualidade,
       inicio_habitualidade_manual = excluded.inicio_habitualidade_manual,
       atualizado_em = excluded.atualizado_em`,
    ID,
    ano,
    manual,
    agora,
    agora
  );
}
