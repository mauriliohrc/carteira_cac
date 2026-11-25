-- CreateTable
CREATE TABLE `logs_email` (
  `id` VARCHAR(191) NOT NULL,
  `usuarioId` VARCHAR(191) NULL,
  `tipo` VARCHAR(191) NOT NULL,
  `destino` VARCHAR(191) NOT NULL,
  `assunto` TEXT NULL,
  `codigo` VARCHAR(191) NULL,
  `expiraEm` DATETIME(3) NULL,
  `status` VARCHAR(191) NOT NULL,
  `erro` TEXT NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `logs_email_usuarioId_criadoEm_idx`(`usuarioId`, `criadoEm`),
  INDEX `logs_email_tipo_criadoEm_idx`(`tipo`, `criadoEm`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `logs_email` ADD CONSTRAINT `logs_email_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `usuarios_app`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
