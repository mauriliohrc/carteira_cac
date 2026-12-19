-- "Copiar campanha": guarda o público (e o deep-link, no push) usado no disparo
-- para recriar um envio/campanha idêntico, editável antes de reenviar/reagendar.
-- Null em registros antigos — nesses, a cópia traz só o conteúdo.
ALTER TABLE `envios_push` ADD COLUMN `publico` TEXT NULL;
ALTER TABLE `envios_push` ADD COLUMN `dados` TEXT NULL;
ALTER TABLE `email_campanhas` ADD COLUMN `publico` TEXT NULL;
