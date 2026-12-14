-- Auditoria das ações do backoffice: uma linha por requisição que altera algo
-- (POST/PATCH/PUT/DELETE em /api/admin/*) feita por um admin autenticado.

-- CreateTable
CREATE TABLE `logs_auditoria` (
  `id` VARCHAR(191) NOT NULL,
  `adminId` VARCHAR(191) NULL,
  `adminNome` VARCHAR(191) NULL,
  `adminEmail` VARCHAR(191) NULL,
  `metodo` VARCHAR(191) NOT NULL,
  `rota` TEXT NOT NULL,
  `corpo` TEXT NULL,
  `status` INTEGER NOT NULL,
  `ip` VARCHAR(191) NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `logs_auditoria_adminId_criadoEm_idx`(`adminId`, `criadoEm`),
  INDEX `logs_auditoria_criadoEm_idx`(`criadoEm`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
