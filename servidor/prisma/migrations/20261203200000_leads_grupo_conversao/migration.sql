-- AlterTable: marca de conversão (lead virou usuário do app).
ALTER TABLE `leads_grupo`
    ADD COLUMN `convertido` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `usuarioId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `leads_grupo_convertido_idx` ON `leads_grupo`(`convertido`);
