-- CreateTable: leads capturados dos participantes dos grupos (Growth › Leads).
CREATE TABLE `leads_grupo` (
    `id` VARCHAR(191) NOT NULL,
    `jid` VARCHAR(191) NOT NULL,
    `numero` VARCHAR(191) NULL,
    `nome` VARCHAR(191) NULL,
    `nomeAgenda` VARCHAR(191) NULL,
    `ordem` INTEGER NOT NULL DEFAULT 0,
    `grupoCodigo` VARCHAR(191) NULL,
    `grupoNome` VARCHAR(191) NULL,
    `salvoAgenda` BOOLEAN NOT NULL DEFAULT false,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leads_grupo_jid_key`(`jid`),
    INDEX `leads_grupo_salvoAgenda_idx`(`salvoAgenda`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
