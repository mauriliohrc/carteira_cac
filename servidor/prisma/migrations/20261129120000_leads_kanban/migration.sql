-- CreateTable: colunas configuráveis do quadro (kanban) de leads.
CREATE TABLE `leads_coluna` (
    `id` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(191) NOT NULL DEFAULT 'NORMAL',
    `cor` VARCHAR(191) NOT NULL DEFAULT '#5b8def',
    `ordem` INTEGER NOT NULL DEFAULT 0,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: leads (oportunidades) detectados e posicionados no quadro.
CREATE TABLE `leads` (
    `id` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NOT NULL,
    `origem` VARCHAR(191) NOT NULL,
    `referenciaId` VARCHAR(191) NOT NULL,
    `colunaId` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(191) NOT NULL,
    `valorCentavos` INTEGER NULL,
    `observacao` TEXT NULL,
    `ordem` INTEGER NOT NULL DEFAULT 0,
    `sinalEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `movidoEm` DATETIME(3) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    INDEX `leads_colunaId_idx`(`colunaId`),
    INDEX `leads_sinalEm_idx`(`sinalEm`),
    UNIQUE INDEX `leads_usuarioId_origem_referenciaId_key`(`usuarioId`, `origem`, `referenciaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios_app`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_colunaId_fkey` FOREIGN KEY (`colunaId`) REFERENCES `leads_coluna`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
