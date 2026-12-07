import { abrirBanco } from './index';

/**
 * Leitura do BÔNUS de Premium no banco local. Server-owned: criado pelo servidor
 * (ex.: 1 mês por indicação) e espelhado aqui só pela sincronização (pull, tipo
 * 'bonus_premium'). Só LÊ — nunca faz push. Diferente da filiação, NÃO dá
 * carteirinha nem preço de filiado: é só Premium temporário.
 */
interface LinhaBonus {
  id: string;
  origem: string | null;
  inicio_em: string | null;
  fim_em: string;
  criado_em: string | null;
  atualizado_em: string;
}

export interface BonusPremiumLocal {
  id: string;
  origem: string | null;
  inicioEm: string | null;
  fimEm: string;
}

function daLinha(l: LinhaBonus): BonusPremiumLocal {
  return { id: l.id, origem: l.origem, inicioEm: l.inicio_em, fimEm: l.fim_em };
}

/** O bônus de maior validade, vigente ou não (null se nunca houve bônus). */
export async function ultimoBonusLocal(): Promise<BonusPremiumLocal | null> {
  const db = await abrirBanco();
  const l = await db.getFirstAsync<LinhaBonus>(
    'SELECT * FROM bonus_premium ORDER BY fim_em DESC LIMIT 1'
  );
  return l ? daLinha(l) : null;
}

/** O bônus vigente (fim_em no futuro), base do Premium por bônus — ou null. */
export async function bonusPremiumVigenteLocal(): Promise<BonusPremiumLocal | null> {
  const b = await ultimoBonusLocal();
  if (!b) return null;
  return new Date(b.fimEm).getTime() > Date.now() ? b : null;
}
