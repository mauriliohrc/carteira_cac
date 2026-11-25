/**
 * Normaliza as conversas do WhatsApp (Atendimento):
 *  - remove sufixo de device do jid (":0") e MESCLA conversas duplicadas;
 *  - canoniza o celular para DDI+DDD+9 (55 + DDD + 9 + 8 dígitos);
 *  - vincula a conversa ao usuário do app pelo celular;
 *  - apaga as mensagens de teste enviadas durante o desenvolvimento.
 *
 * Uso (de dentro de servidor/, com o túnel do banco ativo):
 *   npx tsx scripts/normalizar-whatsapp.ts            # DRY-RUN (só mostra)
 *   npx tsx scripts/normalizar-whatsapp.ts --apply    # aplica de verdade
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

// Textos exatos das mensagens de teste que EU (assistente) enviei.
const TEXTOS_TESTE = ['Oi', 'olá', 'opa', 'agora parece q ta ok ein', 'bao ou nao?'];

function normJid(jid: string): string {
  // remove ":<device>" antes do @  (ex.: 556281262614:0@s.whatsapp.net)
  return jid.replace(/:\d+@/, '@');
}
function digitos(s: string): string {
  return (s || '').replace(/\D/g, '');
}
function celularCanonicoBR(raw: string): string {
  const d = digitos(raw);
  if (!d) return d;
  let nac = d.startsWith('55') ? d.slice(2) : d;
  if (nac.length === 10) nac = `${nac.slice(0, 2)}9${nac.slice(2)}`;
  return `55${nac}`;
}

async function main() {
  console.log(APPLY ? '>>> MODO APPLY (vai gravar)\n' : '>>> DRY-RUN (nada será gravado)\n');

  // 1) Apagar mensagens de teste.
  const testeWhere = { direcao: 'SAIDA', texto: { in: TEXTOS_TESTE } } as const;
  const nTeste = await prisma.mensagemWhats.count({ where: testeWhere });
  console.log(`Mensagens de teste a apagar: ${nTeste}`);
  if (APPLY && nTeste) await prisma.mensagemWhats.deleteMany({ where: testeWhere });

  // 2) Mapa de usuários por celular canônico (para vínculo).
  const usuarios = await prisma.usuarioApp.findMany({
    where: { celular: { not: null } },
    select: { id: true, nome: true, celular: true },
  });
  const porCelular = new Map<string, { id: string; nome: string }>();
  for (const u of usuarios) {
    const c = celularCanonicoBR(u.celular ?? '');
    if (c && !porCelular.has(c)) porCelular.set(c, { id: u.id, nome: u.nome });
  }
  console.log(`Usuários com celular: ${usuarios.length} (chaves canônicas: ${porCelular.size})`);

  // 3) Agrupar conversas por jid normalizado.
  const conversas = await prisma.conversaWhats.findMany({
    include: { _count: { select: { mensagens: true } } },
  });
  const grupos = new Map<string, typeof conversas>();
  for (const c of conversas) {
    const chave = normJid(c.jid);
    (grupos.get(chave) ?? grupos.set(chave, []).get(chave)!).push(c);
  }

  let mescladas = 0;
  let vinculadas = 0;
  let renomeadas = 0;

  for (const [chave, grupo] of grupos) {
    // Primária: a de jid já limpo, senão a com mais mensagens.
    grupo.sort((a, b) => b._count.mensagens - a._count.mensagens);
    const primaria = grupo.find((c) => c.jid === chave) ?? grupo[0];
    const ehWhats = chave.endsWith('@s.whatsapp.net');
    const celular = ehWhats ? celularCanonicoBR(chave.split('@')[0]) : digitos(chave.split('@')[0]);
    const user = ehWhats ? porCelular.get(celular) : undefined;

    // Mesclar as demais na primária.
    const outras = grupo.filter((c) => c.id !== primaria.id);
    for (const o of outras) {
      mescladas++;
      console.log(`  mesclar ${o.jid} (${o._count.mensagens} msgs) -> ${chave}`);
      if (APPLY) {
        await prisma.mensagemWhats.updateMany({ where: { conversaId: o.id }, data: { conversaId: primaria.id } });
        await prisma.conversaWhats.update({
          where: { id: primaria.id },
          data: { naoLidas: { increment: o.naoLidas } },
        });
        await prisma.conversaWhats.delete({ where: { id: o.id } });
      }
    }

    // Atualizar a primária: jid limpo, celular canônico, vínculo e nome.
    const data: Record<string, unknown> = {};
    if (primaria.jid !== chave) data.jid = chave;
    if (primaria.celular !== celular) data.celular = celular;
    if (user && !primaria.usuarioId) {
      data.usuarioId = user.id;
      if (!primaria.nome) data.nome = user.nome;
      vinculadas++;
    }
    if (Object.keys(data).length) {
      renomeadas++;
      if (APPLY) await prisma.conversaWhats.update({ where: { id: primaria.id }, data });
    }
  }

  console.log(`\nResumo: ${grupos.size} conversas canônicas | mescladas: ${mescladas} | vinculadas: ${vinculadas} | ajustadas: ${renomeadas}`);
  if (!APPLY) console.log('\n(Rode com --apply para gravar.)');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
