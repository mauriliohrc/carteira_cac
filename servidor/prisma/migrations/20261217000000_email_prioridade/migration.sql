-- Prioridade por campanha/agendado/gatilho de e-mail, para o teto diário por
-- usuário com arbitragem (a de maior prioridade sai; as outras esperam).
ALTER TABLE `email_campanhas` ADD COLUMN `prioridade` INTEGER NOT NULL DEFAULT 2;
ALTER TABLE `emails_agendados` ADD COLUMN `prioridade` INTEGER NOT NULL DEFAULT 2;
ALTER TABLE `emails_gatilhos` ADD COLUMN `prioridade` INTEGER NOT NULL DEFAULT 2;
