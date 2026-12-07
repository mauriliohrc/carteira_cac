-- AlterTable: ações e marcadores de mensagem (apagar/editar/encaminhar/responder).
ALTER TABLE `mensagens_whats`
    ADD COLUMN `apagada` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `editada` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `encaminhada` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `respostaId` VARCHAR(191) NULL,
    ADD COLUMN `respostaTexto` TEXT NULL,
    ADD COLUMN `respostaRemetente` VARCHAR(191) NULL;
