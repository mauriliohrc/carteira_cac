import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
import { ambiente } from './config/ambiente.js';
import { ErroHttp } from './http/erros.js';
import { rotasAutenticacao } from './rotas/autenticacao.js';
import { rotasAdminsAdmin } from './rotas/adminsAdmin.js';
import { rotasAuditoriaAdmin } from './rotas/auditoriaAdmin.js';
import { registrarAuditoria } from './http/auditoria.js';
import { rotasEntidades } from './rotas/entidades.js';
import { rotasEntidade } from './rotas/entidade.js';
import { rotasEntidadeCompeticoes } from './rotas/entidadeCompeticoes.js';
import { rotasAdminCompeticoes } from './rotas/adminCompeticoes.js';
import { rotasAdminProvas } from './rotas/adminProvas.js';
import { rotasAdminModelosAlvo } from './rotas/adminModelosAlvo.js';
import { rotasProvasMidia } from './rotas/provasMidia.js';
import { rotasUploads } from './rotas/uploads.js';
import { rotasPublicoCompeticoes } from './rotas/publicoCompeticoes.js';
import { rotasPublicoNoticias } from './rotas/publicoNoticias.js';
import { rotasPublicoContato } from './rotas/publicoContato.js';
import { rotasContatosAdmin } from './rotas/contatosAdmin.js';
import { rotasDashboardAdmin } from './rotas/dashboardAdmin.js';
import { rotasNoticias } from './rotas/noticias.js';
import { rotasPushAdmin } from './rotas/pushAdmin.js';
import { rotasEmailAdmin } from './rotas/emailAdmin.js';
import { rotasPublicoEmail } from './rotas/publicoEmail.js';
import { rotasLogsAdmin } from './rotas/logsAdmin.js';
import { rotasLogsEmailAdmin } from './rotas/logsEmailAdmin.js';
import { rotasWhatsChatAdmin } from './rotas/whatsChatAdmin.js';
import { rotasWhatsStream } from './rotas/whatsStream.js';
import { rotasWhatsGrowth } from './rotas/whatsGrowth.js';
import { rotasWhatsCampanha } from './rotas/whatsCampanha.js';
import { iniciarWorkerCampanhas } from './whatsapp/campanha.js';
import { rotasWhatsAdmin } from './rotas/whatsAdmin.js';
import { rotasAcervoAdmin } from './rotas/acervoAdmin.js';
import { rotasCuponsAdmin } from './rotas/cuponsAdmin.js';
import { rotasDespachanteAdmin } from './rotas/despachanteAdmin.js';
import { rotasFiliacoesAdmin } from './rotas/filiacoesAdmin.js';
import { rotasChurnAdmin } from './rotas/churnAdmin.js';
import { rotasLeadsAdmin } from './rotas/leadsAdmin.js';
import { rotasMetricasAdmin } from './rotas/metricasAdmin.js';
import { rotasAppV1 } from './rotas/v1/appAuth.js';
import { rotasNoticiasAppV1 } from './rotas/v1/appNoticias.js';
import { rotasDispositivosAppV1 } from './rotas/v1/appDispositivos.js';
import { rotasHabitualidadesAppV1 } from './rotas/v1/appHabitualidades.js';
import { rotasSyncAppV1 } from './rotas/v1/appSync.js';
import { rotasParceiroAppV1 } from './rotas/v1/appParceiro.js';
import { rotasArmasAppV1 } from './rotas/v1/appArmas.js';
import { rotasProvasAppV1 } from './rotas/v1/appProvas.js';
import { rotasAlvoAppV1 } from './rotas/v1/appAlvo.js';
import { rotasDocumentosAppV1 } from './rotas/v1/appDocumentos.js';
import { rotasCupomAppV1 } from './rotas/v1/appCupom.js';
import { rotasCompeticoesAppV1 } from './rotas/v1/appCompeticoes.js';
import { rotasDespachanteAppV1 } from './rotas/v1/appDespachante.js';
import { rotasFiliacaoAppV1 } from './rotas/v1/appFiliacao.js';
import { rotasMarketplaceAppV1 } from './rotas/v1/appMarketplace.js';
import { rotasAssinaturaAppV1 } from './rotas/v1/appAssinatura.js';
import { rotasEventosAppV1 } from './rotas/v1/appEventos.js';
import { rotasIndicacaoAppV1 } from './rotas/v1/appIndicacao.js';
import { rotasVersaoAppV1 } from './rotas/v1/appVersao.js';
import { rotasPublicoMarketplace } from './rotas/publicoMarketplace.js';
import { rotasMarketplaceAdmin } from './rotas/marketplaceAdmin.js';
import { rotasWebhookAsaas } from './rotas/webhookAsaas.js';
import { rotasPublicoFiliacao } from './rotas/publicoFiliacao.js';
import { rotasWebhookApple } from './rotas/webhookApple.js';
import { rotasWebhookGoogle } from './rotas/webhookGoogle.js';

export function construirApp() {
  // bodyLimit alto: uploads de PDF/foto em base64 na sincronização.
  const app = Fastify({ logger: true, bodyLimit: 30 * 1024 * 1024 });

  app.register(cors, {
    // Libera o backoffice e QUALQUER subdomínio de carteiracac.com — as páginas
    // públicas de ranking agora rodam em 3gun.carteiracac.com, clube-x..., etc.
    // Reflete a origem (não usa '*') porque credentials:true exige origem exata.
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // sem Origin: curl, app nativo, mesma origem
      try {
        const host = new URL(origin).hostname;
        const ok =
          origin === ambiente.backofficeOrigem ||
          host === 'carteiracac.com' ||
          host.endsWith('.carteiracac.com');
        return cb(null, ok);
      } catch {
        return cb(null, false);
      }
    },
    credentials: true,
  });

  // WebSocket (stream do chat de WhatsApp no backoffice). bodyLimit não se aplica.
  app.register(websocket);

  // Tratamento central de erros: Zod -> 400 com detalhes; ErroHttp -> status.
  app.setErrorHandler((erro, _req, reply) => {
    if (erro instanceof ZodError) {
      return reply.code(400).send({
        erro: 'Dados inválidos',
        detalhes: erro.issues.map((i) => ({
          campo: i.path.join('.'),
          mensagem: i.message,
        })),
      });
    }
    if (erro instanceof ErroHttp) {
      return reply.code(erro.status).send({ erro: erro.message });
    }
    app.log.error(erro);
    return reply.code(500).send({ erro: 'Erro interno do servidor' });
  });

  app.get('/api/saude', async () => ({ ok: true, agora: new Date().toISOString() }));

  // Auditoria: hook global (registrado ANTES das rotas) que grava toda ação de
  // admin que altera algo no backoffice.
  registrarAuditoria(app);

  // Backoffice (admin do app e usuários de entidade).
  app.register(rotasAutenticacao);
  app.register(rotasAdminsAdmin);
  app.register(rotasAuditoriaAdmin);
  app.register(rotasEntidades);
  app.register(rotasEntidade);
  app.register(rotasEntidadeCompeticoes);
  app.register(rotasAdminCompeticoes);
  app.register(rotasAdminProvas);
  app.register(rotasAdminModelosAlvo);
  app.register(rotasProvasMidia);
  app.register(rotasUploads);
  app.register(rotasPublicoCompeticoes);
  app.register(rotasPublicoNoticias);
  app.register(rotasPublicoContato);
  app.register(rotasContatosAdmin);
  app.register(rotasNoticias);
  app.register(rotasPushAdmin);
  app.register(rotasEmailAdmin);
  app.register(rotasPublicoEmail);
  app.register(rotasLogsAdmin);
  app.register(rotasLogsEmailAdmin);
  app.register(rotasWhatsAdmin);
  app.register(rotasWhatsChatAdmin);
  app.register(rotasWhatsStream);
  app.register(rotasWhatsGrowth);
  app.register(rotasWhatsCampanha);
  // Worker de drip das campanhas (guarda contra início duplo e contra off-line).
  iniciarWorkerCampanhas();
  app.register(rotasDashboardAdmin);
  app.register(rotasAcervoAdmin);
  app.register(rotasCuponsAdmin);
  app.register(rotasDespachanteAdmin);
  app.register(rotasFiliacoesAdmin);
  app.register(rotasChurnAdmin);
  app.register(rotasLeadsAdmin);
  app.register(rotasMetricasAdmin);
  app.register(rotasMarketplaceAdmin);
  app.register(rotasPublicoMarketplace);

  // API pública do aplicativo — versionada. Novas versões entram como /api/v2
  // sem mexer nas rotas abaixo, preservando apps já instalados.
  app.register(rotasAppV1, { prefix: '/api/v1' });
  app.register(rotasNoticiasAppV1, { prefix: '/api/v1' });
  app.register(rotasDispositivosAppV1, { prefix: '/api/v1' });
  app.register(rotasHabitualidadesAppV1, { prefix: '/api/v1' });
  app.register(rotasSyncAppV1, { prefix: '/api/v1' });
  app.register(rotasParceiroAppV1, { prefix: '/api/v1' });
  app.register(rotasArmasAppV1, { prefix: '/api/v1' });
  app.register(rotasProvasAppV1, { prefix: '/api/v1' });
  app.register(rotasAlvoAppV1, { prefix: '/api/v1' });
  app.register(rotasDocumentosAppV1, { prefix: '/api/v1' });
  app.register(rotasCupomAppV1, { prefix: '/api/v1' });
  app.register(rotasCompeticoesAppV1, { prefix: '/api/v1' });
  app.register(rotasDespachanteAppV1, { prefix: '/api/v1' });
  app.register(rotasFiliacaoAppV1, { prefix: '/api/v1' });
  app.register(rotasMarketplaceAppV1, { prefix: '/api/v1' });
  app.register(rotasAssinaturaAppV1, { prefix: '/api/v1' });
  app.register(rotasEventosAppV1, { prefix: '/api/v1' });
  app.register(rotasIndicacaoAppV1, { prefix: '/api/v1' });
  app.register(rotasVersaoAppV1, { prefix: '/api/v1' });

  // Webhook do Asaas — público (autenticado por token no header), sem prefixo.
  app.register(rotasWebhookAsaas);
  // Verificação pública da filiação (destino do QR do certificado), sem prefixo.
  app.register(rotasPublicoFiliacao);
  // Webhook da Apple (App Store Server Notifications V2) — público, autenticado
  // pela assinatura JWS da própria Apple. Sem prefixo.
  app.register(rotasWebhookApple);
  app.register(rotasWebhookGoogle);

  return app;
}
