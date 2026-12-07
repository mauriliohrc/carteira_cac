/**
 * Semeia o FORMULÁRIO de documentos e o TERMO DE USO de cada serviço do
 * despachante, com os requisitos reais de cada processo. Em TODOS os serviços:
 *   - Acesso gov.br (CPF + senha) [SENHA_GOV]
 *   - Confirmação de que a verificação em duas etapas (2FA) está DESABILITADA [CHECKBOX]
 * Certidões obtidas por consulta (criminais/eleitoral) NÃO são pedidas ao usuário.
 *
 * Também CRIA (se ainda não existir) os serviços listados em SERVICOS_CRIAR —
 * hoje o "Quero me tornar um CAC", que conduz o registro de CAC no Exército.
 * Serviços legados são apenas atualizados (campos + termo); nunca recriados.
 *
 * Idempotente: REcria os campos do serviço (apaga os existentes e insere a lista
 * abaixo) e define o termo. Rode quando quiser repor os padrões:
 *   npx tsx scripts/seed-formularios-despachante.ts         # aplica
 *   npx tsx scripts/seed-formularios-despachante.ts --dry   # só lista
 *
 * No servidor de produção o DATABASE_URL já é o MySQL local (sem túnel).
 */
import { prisma } from '../src/db/cliente.js';

/** Código estável do serviço de registro de CAC (o app referencia este código). */
const COD_TORNAR_CAC = 'QUERO_SER_CAC';

/**
 * Serviços CRIADOS por este seed quando ausentes (o catálogo dinâmico não os
 * semeia porque só semeia os legados quando a tabela está vazia). Os valores de
 * preço/descrição são o PADRÃO — o backoffice pode editá-los sem update do app.
 */
const SERVICOS_CRIAR = [
  {
    codigo: COD_TORNAR_CAC,
    nome: 'Quero me tornar um CAC',
    subtitulo: 'Seu registro de CAC do início ao fim',
    descricao:
      'Cuidamos de todo o processo para você se tornar um CAC — Atirador desportivo, ' +
      'Caçador ou Colecionador — e obter o seu CR (Certificado de Registro) junto ao ' +
      'Comando do Exército. Do protocolo no SisGCAC ao acompanhamento, orientando você ' +
      'em cada etapa e dizendo exatamente quais documentos reunir.',
    icone: 'medal-outline',
    // Taxa de concessão do CR de pessoa física (R$100) + honorário do serviço.
    gruCentavos: 10000,
    servicoCentavos: 30000,
    unidade: 'por processo',
    ordem: 5,
  },
];

type Tipo = 'ARQUIVO' | 'TEXTO' | 'CHECKBOX' | 'SENHA_GOV';
interface CampoSeed {
  tipo: Tipo;
  nome: string;
  descricao: string;
  obrigatorio: boolean;
}

const dry = process.argv.includes('--dry');
/**
 * Por padrão, SÓ semeia o formulário de serviços que ainda NÃO têm campos (ex.:
 * o novo "Quero me tornar um CAC") — assim rodar em produção nunca re-chaveia os
 * campos de serviços legados (o que "perderia" o vínculo de documentos já
 * enviados em processos em andamento, pois ValorCampo.campoId é solto, sem FK).
 * Use --forcar para RE-aplicar (apagar e recriar) os padrões em todos.
 */
const forcar = process.argv.includes('--forcar');

/** Campos comuns a todos os processos (acesso gov.br + 2FA + identificação). */
const COMUNS: CampoSeed[] = [
  {
    tipo: 'SENHA_GOV',
    nome: 'Acesso gov.br (CPF + senha)',
    descricao:
      'Informe o CPF e a senha do seu login gov.br. Usamos apenas para dar andamento ao seu ' +
      'processo nos sistemas oficiais (Exército/SIGMA, Polícia Federal/SINARM, IBAMA).',
    obrigatorio: true,
  },
  {
    tipo: 'CHECKBOX',
    nome: 'Verificação em duas etapas (2FA) do gov.br DESABILITADA',
    descricao:
      'Para acessarmos os sistemas em seu nome, a verificação em duas etapas do gov.br precisa ' +
      'estar DESATIVADA. Acesse sua conta gov.br → Segurança → Verificação em duas etapas e desative. ' +
      'Marque para confirmar que está desabilitada.',
    obrigatorio: true,
  },
  {
    tipo: 'ARQUIVO',
    nome: 'Documento de identificação (CNH ou RG)',
    descricao: 'Foto ou PDF legível da sua CNH ou RG (frente e verso).',
    obrigatorio: true,
  },
  {
    tipo: 'ARQUIVO',
    nome: 'Comprovante de endereço (últimos 90 dias)',
    descricao: 'Conta de água, luz, telefone ou internet em seu nome dos últimos 90 dias.',
    obrigatorio: true,
  },
];

/** Catálogo de campos específicos por código de serviço (legados mantidos). */
const POR_SERVICO: Record<string, { termo: string; campos: CampoSeed[] }> = {
  CADASTRO_RENOVACAO_IBAMA: {
    termo: termo('Cadastro / Renovação no IBAMA (CTF)'),
    campos: [
      ...COMUNS,
      {
        tipo: 'TEXTO',
        nome: 'Categoria/atividade no CTF',
        descricao: 'Ex.: atirador desportivo, colecionador, caçador. Se não souber, deixe em branco.',
        obrigatorio: false,
      },
    ],
  },
  AQUISICAO_TRANSFERENCIA: {
    termo: termo('Aquisição / Transferência de Equipamento (CAC)'),
    campos: [
      ...COMUNS,
      arq('CR — Certificado de Registro (vigente)', 'Seu CR de CAC em vigência (frente e verso).', true),
      arq('Comprovante de habitualidade', 'Comprovante de habitualidade/atividade no clube (para atirador).', false),
      arq('Comprovante de filiação a clube/entidade', 'Declaração de filiação ativa a clube de tiro ou entidade.', false),
      arq('Laudo de capacidade técnica', 'Laudo de capacidade técnica para manuseio (quando exigido).', false),
      arq('Laudo de aptidão psicológica', 'Laudo psicológico válido (quando exigido).', false),
      arq('Nota fiscal / documento da arma', 'Nota fiscal ou documento da arma a ser adquirida/transferida.', false),
    ],
  },
  POSSE_PF: {
    termo: termo('Posse de Arma de Fogo — Polícia Federal'),
    campos: [
      ...COMUNS,
      arq('Comprovante de ocupação lícita / renda', 'Declaração/comprovante de ocupação lícita e de renda.', true),
      arq('Laudo de aptidão psicológica', 'Laudo psicológico para manuseio de arma de fogo (psicólogo credenciado PF).', true),
      arq('Laudo de capacidade técnica', 'Laudo de capacidade técnica para manuseio (instrutor credenciado).', true),
      {
        tipo: 'CHECKBOX',
        nome: 'Declaro possuir local seguro para guarda do acervo',
        descricao: 'Cofre ou local seguro que impeça o acesso de menores e terceiros não autorizados.',
        obrigatorio: true,
      },
    ],
  },
  PORTE_PF: {
    termo: termo('Porte de Arma de Fogo — Polícia Federal'),
    campos: [
      ...COMUNS,
      arq('Comprovante de ocupação lícita / renda', 'Declaração/comprovante de ocupação lícita e de renda.', true),
      arq('Laudo de aptidão psicológica', 'Laudo psicológico para manuseio de arma de fogo (psicólogo credenciado PF).', true),
      arq('Laudo de capacidade técnica', 'Laudo de capacidade técnica para manuseio (instrutor credenciado).', true),
      {
        tipo: 'TEXTO',
        nome: 'Justificativa da efetiva necessidade do porte',
        descricao: 'Descreva a efetiva necessidade (atividade de risco, ameaça concreta, etc.).',
        obrigatorio: true,
      },
      arq('Comprovante da atividade de risco (se aplicável)', 'Documento que comprove a atividade de risco alegada.', false),
    ],
  },
  RENOVACAO_CRAF: {
    termo: termo('Renovação de CRAF'),
    campos: [
      ...COMUNS.map((c) =>
        c.nome.startsWith('Comprovante de endereço')
          ? { ...c, nome: 'Comprovante de endereço (histórico dos últimos 5 anos)', descricao: 'Comprovantes que demonstrem a residência nos últimos 5 anos (exigência da renovação).' }
          : c
      ),
      arq('CR — Certificado de Registro (vigente)', 'Seu CR de CAC em vigência.', true),
      arq('CRAF atual da arma', 'O CRAF vigente/vencido da arma a ser renovada.', true),
      arq('Laudo de aptidão psicológica (renovado)', 'Laudo psicológico válido, renovado (psicólogo credenciado PF).', true),
      arq('Comprovante de habitualidade (últimos 12 meses)', 'Comprovante de habitualidade do último ano (colecionador é dispensado).', false),
    ],
  },
  EMISSAO_GUIA: {
    termo: termo('Emissão de Guia de Tráfego'),
    campos: [
      ...COMUNS.filter((c) => c.nome !== 'Comprovante de endereço (últimos 90 dias)'),
      arq('CR — Certificado de Registro (vigente)', 'Seu CR de CAC em vigência.', true),
      arq('CRAF da arma', 'CRAF da arma que será transportada.', true),
      txt('Origem (cidade/UF)', 'Cidade e estado de onde a arma vai sair.', true),
      txt('Destino (cidade/UF)', 'Cidade e estado para onde a arma vai.', true),
      txt('Motivo do transporte', 'Ex.: competição, mudança, manutenção.', false),
    ],
  },
  // Registro de CAC (CR) no Comando do Exército — Decreto 11.615/2023 e IN
  // 311/2025 (COLOG/DFPC). As certidões criminais (Federal, Estadual, Eleitoral,
  // Militar) são obtidas por consulta pelo despachante e NÃO são pedidas aqui.
  [COD_TORNAR_CAC]: {
    termo: termoTornarCac(),
    campos: [
      ...COMUNS.map((c) =>
        c.nome.startsWith('Comprovante de endereço')
          ? {
              ...c,
              nome: 'Comprovante de residência (últimos 5 anos)',
              descricao:
                'Comprovantes que demonstrem seus domicílios nos últimos 5 anos (exigência do registro de CAC).',
            }
          : c
      ),
      txt(
        'Categoria pretendida',
        'Qual registro você quer: Atirador desportivo, Caçador e/ou Colecionador. Pode marcar mais de uma.',
        true
      ),
      {
        tipo: 'CHECKBOX' as const,
        nome: 'Declaro cumprir a idade mínima da categoria',
        descricao:
          '18 anos para Atirador desportivo; 25 anos para Caçador e Colecionador (Decreto 11.615/2023). ' +
          'Marque para confirmar que cumpre a idade mínima da categoria pretendida.',
        obrigatorio: true,
      },
      arq(
        'Laudo de aptidão psicológica',
        'Laudo psicológico para manuseio de arma de fogo, por psicólogo credenciado na PF. Validade máxima de 1 ano.',
        true
      ),
      arq(
        'Comprovante de capacidade técnica',
        'Comprovante de capacidade técnica para manuseio de arma de fogo, por instrutor credenciado na PF.',
        true
      ),
      arq(
        'Comprovante de ocupação lícita / renda',
        'Declaração ou comprovante da sua ocupação lícita e de renda.',
        true
      ),
      {
        tipo: 'CHECKBOX' as const,
        nome: 'Declaro ter local seguro para guarda do acervo (DSA)',
        descricao:
          'Cofre ou local seguro com tranca, que impeça o acesso de menores e de terceiros não autorizados ' +
          '(Declaração de Segurança do Acervo).',
        obrigatorio: true,
      },
      arq(
        'Filiação a entidade de tiro (Atirador)',
        'Comprovante de filiação a clube/entidade de tiro registrada no Exército. Obrigatório para Atirador desportivo.',
        false
      ),
      arq(
        'Filiação a entidade de caça (Caçador)',
        'Comprovante de filiação a entidade de caça registrada. Para Caçador.',
        false
      ),
      arq(
        'Autorização do IBAMA (Caçador)',
        'Documento do IBAMA que comprove a necessidade de manejo/abate de fauna exótica invasora (ex.: javali). Para Caçador.',
        false
      ),
      txt(
        'Temática da coleção (Colecionador)',
        'Descreva a temática/projeto da sua coleção (ex.: armas de uma época, país ou fabricante). Para Colecionador.',
        false
      ),
    ],
  },
};

function arq(nome: string, descricao: string, obrigatorio: boolean): CampoSeed {
  return { tipo: 'ARQUIVO', nome, descricao, obrigatorio };
}
function txt(nome: string, descricao: string, obrigatorio: boolean): CampoSeed {
  return { tipo: 'TEXTO', nome, descricao, obrigatorio };
}

function termo(nomeServico: string): string {
  return (
    `TERMO DE USO — ${nomeServico}\n\n` +
    'O valor pago refere-se EXCLUSIVAMENTE ao serviço de despachante e às taxas administrativas ' +
    'correspondentes. NÃO estão incluídos valores de serviços de terceiros, como laudos de ' +
    'capacidade técnica, laudos psicológicos, taxas e emolumentos de órgãos (GRU/Exército, Polícia ' +
    'Federal, IBAMA) ou quaisquer custos externos.\n\n' +
    'O DEFERIMENTO do processo NÃO depende de nós: a análise e a decisão cabem exclusivamente aos ' +
    'órgãos competentes (Exército, Polícia Federal, IBAMA, Justiça). O pagamento do serviço NÃO ' +
    'garante a aprovação/deferimento do pedido.\n\n' +
    'O resultado depende de variáveis do próprio cliente — como antecedentes e histórico criminal, ' +
    'cumprimento dos requisitos legais, veracidade e completude da documentação — e da legislação ' +
    'vigente, que pode mudar a qualquer tempo.\n\n' +
    'Você é responsável por fornecer documentação verdadeira, completa e legível, e por manter os ' +
    'requisitos exigidos pela lei. Ao marcar "Li e concordo", você declara estar ciente e de acordo ' +
    'com todas estas condições.'
  );
}

/** Termo de uso específico do serviço de registro de CAC. */
function termoTornarCac(): string {
  return (
    'TERMO DE USO — Registro de CAC (Atirador, Caçador ou Colecionador)\n\n' +
    'Este serviço conduz o processo de obtenção do CR (Certificado de Registro) de CAC junto ao ' +
    'Comando do Exército (DFPC/SisGCAC), conforme o Decreto nº 11.615/2023 e a legislação vigente.\n\n' +
    'O valor pago refere-se EXCLUSIVAMENTE ao serviço de despachante e às taxas administrativas ' +
    'correspondentes. NÃO estão incluídos valores de serviços de terceiros, como laudo de aptidão ' +
    'psicológica, comprovante de capacidade técnica, filiação a entidade de tiro/caça, taxas e ' +
    'emolumentos de órgãos (Exército, Polícia Federal, IBAMA) ou quaisquer custos externos.\n\n' +
    'Você declara estar ciente de que, para se tornar CAC, deve CUMPRIR TODOS OS REQUISITOS LEGAIS ' +
    'da categoria pretendida, entre eles: idade mínima (18 anos para Atirador; 25 anos para Caçador e ' +
    'Colecionador), idoneidade e ausência de antecedentes/processos criminais, ocupação lícita, ' +
    'comprovação de residência, aptidão psicológica e capacidade técnica válidas, local seguro para ' +
    'guarda do acervo e, quando for o caso, filiação a entidade de tiro/caça registrada.\n\n' +
    'O DEFERIMENTO do processo NÃO depende de nós: a análise e a decisão cabem exclusivamente aos ' +
    'órgãos competentes. O pagamento do serviço NÃO garante a aprovação/deferimento do pedido, que ' +
    'depende de variáveis do próprio cliente (antecedentes, cumprimento dos requisitos, veracidade e ' +
    'completude da documentação) e da legislação vigente, que pode mudar a qualquer tempo.\n\n' +
    'Você é responsável por fornecer documentação verdadeira, completa e legível, e por manter os ' +
    'requisitos exigidos pela lei. Ao marcar "Li e concordo", você declara estar ciente e de acordo ' +
    'com todas estas condições.'
  );
}

async function main() {
  // 1) Cria os serviços próprios deste seed quando ainda não existem.
  for (const s of SERVICOS_CRIAR) {
    const existe = await prisma.servicoDespachante.findUnique({ where: { codigo: s.codigo } });
    if (existe) {
      console.log(`• ${s.codigo}: serviço já existe — mantendo preço/descrição`);
      continue;
    }
    console.log(`+ ${s.codigo}: CRIANDO serviço "${s.nome}"`);
    if (dry) continue;
    await prisma.servicoDespachante.create({
      data: {
        codigo: s.codigo,
        nome: s.nome,
        subtitulo: s.subtitulo,
        descricao: s.descricao,
        icone: s.icone,
        gruCentavos: s.gruCentavos,
        servicoCentavos: s.servicoCentavos,
        unidade: s.unidade,
        porArma: false,
        ativo: true,
        ordem: s.ordem,
      },
    });
  }

  // 2) (Re)aplica campos + termo de cada serviço do catálogo abaixo.
  for (const [codigo, def] of Object.entries(POR_SERVICO)) {
    const servico = await prisma.servicoDespachante.findUnique({ where: { codigo } });
    if (!servico) {
      console.log(`• ${codigo}: serviço não encontrado — pulando`);
      continue;
    }
    // Não-destrutivo por padrão: se já tem campos, não mexe (preserva edições do
    // admin e o vínculo de documentos de processos em andamento). --forcar reseta.
    const jaTemCampos = await prisma.campoServicoDespachante.count({ where: { servicoId: servico.id } });
    if (jaTemCampos > 0 && !forcar) {
      console.log(`• ${codigo}: já tem ${jaTemCampos} campo(s) — mantido (use --forcar para repor)`);
      continue;
    }
    console.log(`• ${codigo}: ${def.campos.length} campo(s) + termo`);
    if (dry) continue;
    await prisma.$transaction([
      prisma.campoServicoDespachante.deleteMany({ where: { servicoId: servico.id } }),
      ...def.campos.map((c, i) =>
        prisma.campoServicoDespachante.create({
          data: {
            servicoId: servico.id,
            tipo: c.tipo,
            nome: c.nome,
            descricao: c.descricao,
            obrigatorio: c.obrigatorio,
            ordem: (i + 1) * 10,
          },
        })
      ),
      prisma.servicoDespachante.update({ where: { id: servico.id }, data: { termoAceite: def.termo } }),
    ]);
  }
  console.log(dry ? 'Dry-run concluído.' : 'Formulários e termos aplicados.');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
