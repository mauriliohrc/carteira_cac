import type { FastifyInstance } from 'fastify';
import { exigirApp } from '../../http/guardas.js';
import {
  concederDescontoPresente,
  descontoDisponivel,
  resumoIndicacao,
} from '../../dominio/crescimento.js';

/**
 * Crescimento no app: programa de indicação (código + status) e resgate do
 * "presente" (desconto no despachante) do ciclo de reengajamento. Autenticado.
 */
export async function rotasIndicacaoAppV1(app: FastifyInstance) {
  app.addHook('preHandler', exigirApp());

  // Código de indicação do usuário + quantos convidou/creditou (para a tela
  // "indique e ganhe"). Gera o código sob demanda na 1ª visita.
  app.get('/app/indicacao', async (req) => {
    return resumoIndicacao(req.usuario!.id);
  });

  // Resgata o presente de 10% de desconto no despachante (push do 2º dia).
  // Idempotente: se já há um desconto PRESENTE_D2 ativo, devolve o mesmo.
  app.post('/app/presente/resgatar', async (req) => {
    const d = await concederDescontoPresente(req.usuario!.id, {
      percentual: 10,
      origem: 'PRESENTE_D2',
      dias: 30,
    });
    return {
      ok: true,
      desconto: { percentual: d.percentual, expiraEm: d.expiraEm?.toISOString() ?? null },
    };
  });

  // Estado do presente (o app decide se mostra o card "presente disponível").
  app.get('/app/presente', async (req) => {
    const d = await descontoDisponivel(req.usuario!.id);
    return {
      desconto: d
        ? { percentual: d.percentual, origem: d.origem, expiraEm: d.expiraEm?.toISOString() ?? null }
        : null,
    };
  });
}
