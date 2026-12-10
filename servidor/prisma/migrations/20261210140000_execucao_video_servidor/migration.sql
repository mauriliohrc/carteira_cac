-- AlterTable: plano B de vídeo (upload para o servidor em disco, sem YouTube).
ALTER TABLE `execucoes_prova`
    ADD COLUMN `videoArquivo` TEXT NULL,
    ADD COLUMN `videoTamanho` INTEGER NULL,
    ADD COLUMN `videoMime` VARCHAR(191) NULL,
    ADD COLUMN `videoCompactado` BOOLEAN NOT NULL DEFAULT false;
