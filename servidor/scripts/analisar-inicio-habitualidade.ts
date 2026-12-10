/**
 * Análise (somente leitura) do "ano de início das habitualidades" dos usuários.
 *
 * Modelo: o padrão é 2022 para TODOS. Não derivamos do CR (validar/renovar o CR
 * daria emissão recente e empurraria o início pra frente, gerando falsos
 * "irregular"). Quem precisa de ano diferente ajusta na mão — no app ou pelo
 * backoffice — e isso vira um registro 'perfil' sincronizado. Este script conta
 * quantos têm override manual e para qual ano.
 *
 * NÃO escreve nada. Uso (na raiz de servidor/, com o banco configurado):
 *   npx tsx scripts/analisar-inicio-habitualidade.ts            # resumo
 *   npx tsx scripts/analisar-inicio-habitualidade.ts --detalhe  # linha por override
 */
import { prisma } from '../src/db/cliente.js';

const ANO_PADRAO = 2022;

async function main() {
  const detalhe = process.argv.includes('--detalhe');

  const totalUsuarios = await prisma.usuarioApp.count();
  const registros = await prisma.registroSync.findMany({
    where: { tipo: 'perfil', removido: false },
    select: { usuarioId: true, dados: true },
  });

  // Overrides manuais (manual=1) e para qual ano.
  const porAno = new Map<number, number>();
  const overrides: { usuarioId: string; ano: number }[] = [];
  for (const r of registros) {
    let d: { ano_inicio_habitualidade?: number | null; inicio_habitualidade_manual?: number };
    try {
      d = JSON.parse(r.dados);
    } catch {
      continue;
    }
    if (d.inicio_habitualidade_manual !== 1) continue;
    const ano = Number(d.ano_inicio_habitualidade) || ANO_PADRAO;
    porAno.set(ano, (porAno.get(ano) ?? 0) + 1);
    overrides.push({ usuarioId: r.usuarioId, ano });
  }

  console.log('\n=== Início das habitualidades — análise ===\n');
  console.log(`Usuários no total ............... ${totalUsuarios}`);
  console.log(`No padrão (${ANO_PADRAO}) ................. ${totalUsuarios - overrides.length}`);
  console.log(`Com ano fixado manualmente ...... ${overrides.length}`);

  if (porAno.size) {
    console.log('\nDistribuição dos ajustes manuais:');
    for (const ano of [...porAno.keys()].sort((a, b) => a - b)) {
      console.log(`  ${ano}: ${porAno.get(ano)}`);
    }
  }

  if (detalhe && overrides.length) {
    const usuarios = await prisma.usuarioApp.findMany({
      where: { id: { in: overrides.map((o) => o.usuarioId) } },
      select: { id: true, cpf: true, nome: true },
    });
    const porId = new Map(usuarios.map((u) => [u.id, u]));
    console.log('\n--- Detalhe dos ajustes manuais ---');
    for (const o of overrides) {
      const u = porId.get(o.usuarioId);
      console.log(`  ${u?.nome ?? '(?)'} · CPF ${u?.cpf ?? '?'} → início ${o.ano}`);
    }
  }

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
