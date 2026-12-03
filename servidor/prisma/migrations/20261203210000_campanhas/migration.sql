-- CreateTable: campanha de outreach (3 mensagens, drip).
CREATE TABLE `campanhas` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NULL,
    `msg1` TEXT NOT NULL,
    `msg2` TEXT NOT NULL,
    `msg3` TEXT NOT NULL,
    `intervaloMin` INTEGER NOT NULL DEFAULT 10,
    `status` VARCHAR(191) NOT NULL DEFAULT 'RASCUNHO',
    `ultimoEnvioEm` DATETIME(3) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: alvos da campanha + etapa do funil.
CREATE TABLE `campanha_alvos` (
    `id` VARCHAR(191) NOT NULL,
    `campanhaId` VARCHAR(191) NOT NULL,
    `numero` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NULL,
    `jid` VARCHAR(191) NULL,
    `etapa` VARCHAR(191) NOT NULL DEFAULT 'PENDENTE',
    `motivo` VARCHAR(191) NULL,
    `ultimoEnvioEm` DATETIME(3) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    INDEX `campanha_alvos_campanhaId_idx`(`campanhaId`),
    INDEX `campanha_alvos_etapa_idx`(`etapa`),
    UNIQUE INDEX `campanha_alvos_campanhaId_numero_key`(`campanhaId`, `numero`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `campanha_alvos` ADD CONSTRAINT `campanha_alvos_campanhaId_fkey` FOREIGN KEY (`campanhaId`) REFERENCES `campanhas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
