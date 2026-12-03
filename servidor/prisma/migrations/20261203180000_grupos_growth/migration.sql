-- CreateTable: grupos-alvo de growth (entrar/sair pelo backoffice).
CREATE TABLE `grupos_growth` (
    `id` VARCHAR(191) NOT NULL,
    `codigo` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NULL,
    `jid` VARCHAR(191) NULL,
    `membros` INTEGER NULL,
    `dentro` BOOLEAN NOT NULL DEFAULT false,
    `obs` TEXT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `grupos_growth_codigo_key`(`codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
