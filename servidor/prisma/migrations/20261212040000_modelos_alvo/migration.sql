-- Catálogo de MODELOS DE ALVO + vínculo com a modalidade.
-- A geometria das zonas (pontuação/punição) é desenhada uma vez no backoffice
-- sobre uma foto de referência; a modalidade aponta pro modelo e a execução
-- pontua por geometria (ponto-dentro-de-zona).

-- CreateTable
CREATE TABLE `modelos_alvo` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `descricao` TEXT NULL,
    `referenciaUrl` TEXT NULL,
    `larguraMm` INTEGER NULL,
    `alturaMm` INTEGER NULL,
    `bordaPontos` TEXT NULL,
    `regraLinha` VARCHAR(191) NOT NULL DEFAULT 'MAIOR',
    `zonas` LONGTEXT NOT NULL,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable: modalidade escolhe o modelo de alvo (null = genérico/manual).
ALTER TABLE `modalidades_prova`
    ADD COLUMN `modeloAlvoId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `modalidades_prova_modeloAlvoId_idx` ON `modalidades_prova`(`modeloAlvoId`);

-- AddForeignKey
ALTER TABLE `modalidades_prova` ADD CONSTRAINT `modalidades_prova_modeloAlvoId_fkey` FOREIGN KEY (`modeloAlvoId`) REFERENCES `modelos_alvo`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
