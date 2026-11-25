-- CreateTable
CREATE TABLE `conversas_whats` (
  `id` VARCHAR(191) NOT NULL,
  `jid` VARCHAR(191) NOT NULL,
  `celular` VARCHAR(191) NULL,
  `nome` VARCHAR(191) NULL,
  `ultimaPreview` TEXT NULL,
  `ultimaMensagemEm` DATETIME(3) NULL,
  `naoLidas` INTEGER NOT NULL DEFAULT 0,
  `usuarioId` VARCHAR(191) NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `atualizadoEm` DATETIME(3) NOT NULL,

  UNIQUE INDEX `conversas_whats_jid_key`(`jid`),
  INDEX `conversas_whats_ultimaMensagemEm_idx`(`ultimaMensagemEm`),
  INDEX `conversas_whats_usuarioId_idx`(`usuarioId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mensagens_whats` (
  `id` VARCHAR(191) NOT NULL,
  `conversaId` VARCHAR(191) NOT NULL,
  `waId` VARCHAR(191) NULL,
  `direcao` VARCHAR(191) NOT NULL,
  `tipo` VARCHAR(191) NOT NULL,
  `texto` TEXT NULL,
  `midiaDados` LONGBLOB NULL,
  `midiaMime` VARCHAR(191) NULL,
  `midiaNome` VARCHAR(191) NULL,
  `status` VARCHAR(191) NULL,
  `remetente` VARCHAR(191) NULL,
  `timestamp` DATETIME(3) NOT NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `mensagens_whats_conversaId_timestamp_idx`(`conversaId`, `timestamp`),
  INDEX `mensagens_whats_waId_idx`(`waId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `conversas_whats` ADD CONSTRAINT `conversas_whats_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios_app`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mensagens_whats` ADD CONSTRAINT `mensagens_whats_conversaId_fkey` FOREIGN KEY (`conversaId`) REFERENCES `conversas_whats`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
