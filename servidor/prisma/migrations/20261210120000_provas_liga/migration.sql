-- CreateTable
CREATE TABLE `provas_liga` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `descricao` TEXT NULL,
    `bannerUrl` TEXT NULL,
    `regras` LONGTEXT NULL,
    `abrangencia` VARCHAR(191) NOT NULL DEFAULT 'NACIONAL',
    `valorPacoteCentavos` INTEGER NULL,
    `dataInicio` DATETIME(3) NOT NULL,
    `dataFim` DATETIME(3) NOT NULL,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    INDEX `provas_liga_ativo_dataFim_idx`(`ativo`, `dataFim`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `provas_entidades` (
    `id` VARCHAR(191) NOT NULL,
    `provaId` VARCHAR(191) NOT NULL,
    `entidadeId` VARCHAR(191) NOT NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `provas_entidades_entidadeId_idx`(`entidadeId`),
    UNIQUE INDEX `provas_entidades_provaId_entidadeId_key`(`provaId`, `entidadeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `modalidades_prova` (
    `id` VARCHAR(191) NOT NULL,
    `provaId` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(191) NOT NULL,
    `descricao` TEXT NULL,
    `regras` LONGTEXT NULL,
    `ordenamento` VARCHAR(191) NOT NULL DEFAULT 'MAIOR',
    `categoriaArmamento` VARCHAR(191) NOT NULL,
    `calibresPermitidos` TEXT NULL,
    `valorCentavos` INTEGER NOT NULL DEFAULT 0,
    `permiteMultiplasInscricoes` BOOLEAN NOT NULL DEFAULT false,
    `dataInicio` DATETIME(3) NULL,
    `dataFim` DATETIME(3) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    INDEX `modalidades_prova_provaId_idx`(`provaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inscricoes_prova` (
    `id` VARCHAR(191) NOT NULL,
    `provaId` VARCHAR(191) NOT NULL,
    `modalidadeId` VARCHAR(191) NOT NULL,
    `usuarioId` VARCHAR(191) NOT NULL,
    `armaId` VARCHAR(191) NOT NULL,
    `armaEspecie` VARCHAR(191) NULL,
    `armaCalibre` VARCHAR(191) NULL,
    `armaNumeroSerie` VARCHAR(191) NULL,
    `crafNumero` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDENTE_PAGAMENTO',
    `valorCentavos` INTEGER NOT NULL DEFAULT 0,
    `asaasPaymentId` VARCHAR(191) NULL,
    `invoiceUrl` TEXT NULL,
    `pagoEm` DATETIME(3) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `inscricoes_prova_asaasPaymentId_key`(`asaasPaymentId`),
    INDEX `inscricoes_prova_provaId_idx`(`provaId`),
    INDEX `inscricoes_prova_modalidadeId_idx`(`modalidadeId`),
    INDEX `inscricoes_prova_usuarioId_idx`(`usuarioId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `crafs_inscricao` (
    `id` VARCHAR(191) NOT NULL,
    `inscricaoId` VARCHAR(191) NOT NULL,
    `mime` VARCHAR(191) NOT NULL,
    `tamanho` INTEGER NOT NULL,
    `dados` LONGBLOB NOT NULL,
    `numero` VARCHAR(191) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `crafs_inscricao_inscricaoId_key`(`inscricaoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `execucoes_prova` (
    `id` VARCHAR(191) NOT NULL,
    `inscricaoId` VARCHAR(191) NOT NULL,
    `identificadorAuditoria` VARCHAR(191) NOT NULL,
    `realizadaEm` DATETIME(3) NULL,
    `youtubeVideoId` VARCHAR(191) NULL,
    `youtubeUrl` TEXT NULL,
    `statusUpload` VARCHAR(191) NOT NULL DEFAULT 'PENDENTE',
    `alvoUploadId` VARCHAR(191) NULL,
    `geminiContagem` LONGTEXT NULL,
    `geminiPontuacao` DOUBLE NULL,
    `statusModeracao` VARCHAR(191) NOT NULL DEFAULT 'PENDENTE',
    `pontuacaoFinal` DOUBLE NULL,
    `justificativa` TEXT NULL,
    `moderadorId` VARCHAR(191) NULL,
    `moderadoEm` DATETIME(3) NULL,
    `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizadoEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `execucoes_prova_inscricaoId_key`(`inscricaoId`),
    UNIQUE INDEX `execucoes_prova_identificadorAuditoria_key`(`identificadorAuditoria`),
    INDEX `execucoes_prova_statusModeracao_idx`(`statusModeracao`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `provas_entidades` ADD CONSTRAINT `provas_entidades_provaId_fkey` FOREIGN KEY (`provaId`) REFERENCES `provas_liga`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `provas_entidades` ADD CONSTRAINT `provas_entidades_entidadeId_fkey` FOREIGN KEY (`entidadeId`) REFERENCES `entidades_tiro`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `modalidades_prova` ADD CONSTRAINT `modalidades_prova_provaId_fkey` FOREIGN KEY (`provaId`) REFERENCES `provas_liga`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inscricoes_prova` ADD CONSTRAINT `inscricoes_prova_provaId_fkey` FOREIGN KEY (`provaId`) REFERENCES `provas_liga`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inscricoes_prova` ADD CONSTRAINT `inscricoes_prova_modalidadeId_fkey` FOREIGN KEY (`modalidadeId`) REFERENCES `modalidades_prova`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inscricoes_prova` ADD CONSTRAINT `inscricoes_prova_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios_app`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `crafs_inscricao` ADD CONSTRAINT `crafs_inscricao_inscricaoId_fkey` FOREIGN KEY (`inscricaoId`) REFERENCES `inscricoes_prova`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `execucoes_prova` ADD CONSTRAINT `execucoes_prova_inscricaoId_fkey` FOREIGN KEY (`inscricaoId`) REFERENCES `inscricoes_prova`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
