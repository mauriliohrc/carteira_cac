import { existsSync } from 'node:fs';
import { ambiente } from './config/ambiente.js';
import { construirApp } from './app.js';
import { iniciar as iniciarWhatsapp } from './whatsapp/cliente.js';
import { registrarRetomada, retomar } from './whatsapp/dispatcher.js';
import { iniciarAgendador, iniciarCronFilaWhats } from './whatsapp/automacoes.js';
import { iniciarCronAssinaturas } from './dominio/assinaturaCron.js';
import { iniciarCronBonus } from './dominio/crescimentoCron.js';
import { iniciarCronPushAgendado } from './dominio/pushAgendadoCron.js';
import { iniciarCronEmail } from './dominio/emailCron.js';

const app = construirApp();

app
  .listen({ port: ambiente.porta, host: '0.0.0.0' })
  .then(async () => {
    app.log.info(`API no ar em http://localhost:${ambiente.porta}`);

    // WhatsApp (Baileys): liga o laço de disparo ao evento de reconexão e, se já
    // houver uma sessão salva em disco, reconecta sem exigir novo QR.
    registrarRetomada();
    if (existsSync(ambiente.whatsapp.authDir)) {
      iniciarWhatsapp().catch((e) => app.log.error({ e }, 'falha ao iniciar WhatsApp'));
    }
    retomar(); // retoma campanhas EM_ANDAMENTO após restart
    iniciarAgendador(); // varredura: enfileira as automações de WhatsApp
    iniciarCronFilaWhats(); // dreno da fila de WhatsApp (janela + intervalo anti-ban)
    iniciarCronAssinaturas(app.log); // rede de segurança: expira assinaturas vencidas
    iniciarCronBonus(app.log); // rede de segurança: rebaixa premium de bônus/indicação vencido
    iniciarCronPushAgendado(app.log); // dispara os pushes agendados no horário de Brasília
    iniciarCronEmail(app.log); // drena a fila de e-mail, dispara agendados e avalia gatilhos
  })
  .catch((erro) => {
    app.log.error(erro);
    process.exit(1);
  });
