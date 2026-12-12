-- Eventos da feature Análise de Alvo (telemetria + base do perfil de tiro).
CREATE TABLE `eventos_alvo` (
    `id` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(191) NOT NULL,
    `dados` TEXT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `eventos_alvo_usuarioId_tipo_criadoEm_idx` ON `eventos_alvo`(`usuarioId`, `tipo`, `criadoEm`);
