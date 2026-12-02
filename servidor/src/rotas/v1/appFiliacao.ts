import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db/cliente.js';
import { exigirApp } from '../../http/guardas.js';
import { invalido } from '../../http/erros.js';
import { garantirCertificadoNoAcervo, refletirFiliacaoNoSync } from '../../dominio/filiacaoSync.js';
import { abrirAssinaturaFiliacao, apresentarFiliacao, MESES_VINCULO } from '../../dominio/filiacao.js';
import { resolverConfigFiliacao } from '../../dominio/filiacaoConfig.js';
import { registrarEventoUsuario } from '../../dominio/eventoUsuario.js';

const enderecoSchema = z.object({
  cep: z.string().trim().max(12).optional().nullable(),
  logradouro: z.string().trim().max(160).optional().nullable(),
  numero: z.string().trim().max(20).optional().nullable(),
  complemento: z.string().trim().max(80).optional().nullable(),
  bairro: z.string().trim().max(80).optional().nullable(),
  cidade: z.string().trim().max(80).optional().nullable(),
  uf: z.string().trim().length(2).optional().nullable(),
});

const DOC_TIPOS = ['CNH', 'RG', 'RNE', 'OUTRO'] as const;

const filiarSchema = z.object({
  nomeCompleto: z.string().trim().min(3).max(160),
  // Data de nascimento YYYY-MM-DD (para a carteira de filiado). Opcional.
  dataNascimento: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
    .optional()
    .nullable(),
  endereco: enderecoSchema.optional(),
  docTipo: z.enum(DOC_TIPOS).optional(),
  // registroId de um ArquivoSync já enviado pelo app via POST /app/sync/arquivo.
  docArquivoId: z.string().trim().max(80).optional(),
});

const documentoSchema = z.object({
  docTipo: z.enum(DOC_TIPOS),
  docArquivoId: z.string().trim().min(1).max(80),
});

/**
 * Filiação à liga esportiva (produto principal). Cobrada como ASSINATURA ANUAL
 * recorrente no Asaas — fora do IAP, por ser serviço do mundo real. Ativa o
 * Premium no app, gera carteirinha e certificado. Espelha o fluxo do despachante
 * (appDespachante.ts), mas com assinatura em vez de cobrança avulsa.
 */
export async function rotasFiliacaoAppV1(app: FastifyInstance) {
  app.addHook('preHandler', exigirApp());

  // Status da filiação do usuário + preço/identidade da liga (para a tela).
  app.get('/app/filiacao', async (req) => {
    const [filiacao, config] = await Promise.all([
      prisma.filiacaoLiga.findFirst({
        where: { usuarioId: req.usuario!.id },
        orderBy: { criadoEm: 'desc' },
      }),
      resolverConfigFiliacao(),
    ]);
    // Garante (lazy, idempotente) o certificado no acervo também para filiados
    // ATUAIS que ativaram antes deste recurso existir. Não bloqueia a resposta.
    if (filiacao) void garantirCertificadoNoAcervo(filiacao).catch(() => {});
    return {
      filiacao: filiacao ? apresentarFiliacao(filiacao) : null,
      config: {
        valorCentavos: config.valorCentavos,
        ativo: config.ativo,
        nomeLiga: config.nomeLiga,
        logoUrl: config.logoUrl,
        conteudo: config.conteudo,
        mesesVinculo: MESES_VINCULO,
      },
    };
  });

  // Solicita a filiação e abre a assinatura anual no Asaas. O núcleo vive em
  // abrirAssinaturaFiliacao (compartilhado com o backoffice/atendimento).
  app.post('/app/filiacao', async (req) => {
    const dados = filiarSchema.parse(req.body);
    const { filiacao, invoiceUrl } = await abrirAssinaturaFiliacao({
      usuarioId: req.usuario!.id,
      dados,
    });
    return { filiacao: apresentarFiliacao(filiacao), invoiceUrl };
  });

  // Envia/atualiza o documento de identificação (CNH/RG). O arquivo já foi
  // subido pelo app via POST /app/sync/arquivo; aqui só vinculamos o registroId.
  // Caminho principal dos legados cortesia (ativos, pendentes só de documento).
  app.post('/app/filiacao/documento', async (req) => {
    const { docTipo, docArquivoId } = documentoSchema.parse(req.body);
    const filiacao = await prisma.filiacaoLiga.findFirst({
      where: { usuarioId: req.usuario!.id },
      orderBy: { criadoEm: 'desc' },
    });
    if (!filiacao) throw invalido('sem_filiacao');

    const atualizada = await prisma.filiacaoLiga.update({
      where: { id: filiacao.id },
      data: { docTipo, docArquivoId, documentacaoCompleta: true },
    });
    await refletirFiliacaoNoSync(atualizada);
    await registrarEventoUsuario(req.usuario!.id, 'FILIACAO_DOC_ENVIADO', {
      origem: 'APP',
      descricao: `Enviou documento de identificação (${docTipo})`,
    });
    return { filiacao: apresentarFiliacao(atualizada) };
  });
}
