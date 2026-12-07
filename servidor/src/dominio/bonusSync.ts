import type { BonusPremium } from '@prisma/client';
import { prisma } from '../db/cliente.js';

/**
 * Reflete um BÔNUS de Premium no espelho de sincronização do usuário
 * (RegistroSync tipo 'bonus_premium'), para o app liberar o Premium pelo pull
 * enquanto `fim_em > agora` — mesmo mecanismo da filiação (filiacaoSync.ts), mas
 * SEM carteirinha/certificado nem preço de filiado.
 *
 * ADITIVO: 'bonus_premium' é um NOVO tipo de registro. Apps antigos que não o
 * conhecem simplesmente o ignoram no pull — nada quebra.
 */
export async function refletirBonusNoSync(b: BonusPremium): Promise<void> {
  const agora = new Date();
  const dados = {
    id: b.id,
    origem: b.origem,
    inicio_em: b.inicioEm.toISOString(),
    fim_em: b.fimEm.toISOString(),
    criado_em: b.criadoEm.toISOString(),
    atualizado_em: agora.toISOString(),
  };
  await prisma.registroSync.upsert({
    where: {
      usuarioId_tipo_registroId: { usuarioId: b.usuarioId, tipo: 'bonus_premium', registroId: b.id },
    },
    create: {
      usuarioId: b.usuarioId,
      tipo: 'bonus_premium',
      registroId: b.id,
      dados: JSON.stringify(dados),
      atualizadoEm: agora,
      removido: false,
    },
    update: { dados: JSON.stringify(dados), atualizadoEm: agora, removido: false },
  });
}
