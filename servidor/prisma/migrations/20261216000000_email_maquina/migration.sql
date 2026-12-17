-- Máquina de e-mail (marketing/conversão): campanhas com rastreamento por
-- destinatário (abertura/clique), atribuição de conversão via eventos_usuario,
-- agendamento recorrente e gatilhos comportamentais. Espelha a mecânica de push.

-- Opt-out de marketing (não afeta e-mails transacionais).
ALTER TABLE `usuarios_app` ADD COLUMN `emailMarketingOptOutEm` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `email_campanhas` (
  `id` VARCHAR(191) NOT NULL,
  `assunto` VARCHAR(191) NOT NULL,
  `titulo` VARCHAR(191) NOT NULL,
  `corpo` TEXT NOT NULL,
  `imagemUrl` TEXT NULL,
  `ctaTexto` VARCHAR(191) NULL,
  `ctaUrl` TEXT NULL,
  `objetivo` VARCHAR(191) NULL,
  `alvoResumo` VARCHAR(191) NULL,
  `origem` VARCHAR(191) NOT NULL DEFAULT 'MANUAL',
  `refId` VARCHAR(191) NULL,
  `autorId` VARCHAR(191) NULL,
  `idempotencia` VARCHAR(191) NULL,
  `totalDestinatarios` INTEGER NOT NULL DEFAULT 0,
  `totalEnviados` INTEGER NOT NULL DEFAULT 0,
  `totalFalhas` INTEGER NOT NULL DEFAULT 0,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `email_campanhas_idempotencia_key`(`idempotencia`),
  INDEX `email_campanhas_criadoEm_idx`(`criadoEm`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_destinatarios` (
  `id` VARCHAR(191) NOT NULL,
  `campanhaId` VARCHAR(191) NOT NULL,
  `usuarioId` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'PENDENTE',
  `erro` TEXT NULL,
  `enviadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `abriuEm` DATETIME(3) NULL,
  `aberturas` INTEGER NOT NULL DEFAULT 0,
  `clicouEm` DATETIME(3) NULL,
  `cliques` INTEGER NOT NULL DEFAULT 0,

  INDEX `email_destinatarios_usuarioId_idx`(`usuarioId`),
  UNIQUE INDEX `email_destinatarios_campanhaId_usuarioId_key`(`campanhaId`, `usuarioId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `emails_agendados` (
  `id` VARCHAR(191) NOT NULL,
  `assunto` VARCHAR(191) NOT NULL,
  `titulo` VARCHAR(191) NOT NULL,
  `corpo` TEXT NOT NULL,
  `imagemUrl` TEXT NULL,
  `ctaTexto` VARCHAR(191) NULL,
  `ctaUrl` TEXT NULL,
  `objetivo` VARCHAR(191) NULL,
  `publico` TEXT NOT NULL,
  `resumoPublico` VARCHAR(191) NULL,
  `horario` VARCHAR(191) NOT NULL,
  `diasSemana` VARCHAR(191) NOT NULL,
  `inicioEm` DATE NOT NULL,
  `fimEm` DATE NULL,
  `ativo` BOOLEAN NOT NULL DEFAULT true,
  `ultimoDisparoEm` DATETIME(3) NULL,
  `ultimaExecucaoResumo` VARCHAR(191) NULL,
  `autorId` VARCHAR(191) NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `atualizadoEm` DATETIME(3) NOT NULL,

  INDEX `emails_agendados_ativo_idx`(`ativo`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `emails_gatilhos` (
  `id` VARCHAR(191) NOT NULL,
  `nome` VARCHAR(191) NOT NULL,
  `ativo` BOOLEAN NOT NULL DEFAULT true,
  `condicao` VARCHAR(191) NOT NULL,
  `aposDias` INTEGER NOT NULL DEFAULT 2,
  `assunto` VARCHAR(191) NOT NULL,
  `titulo` VARCHAR(191) NOT NULL,
  `corpo` TEXT NOT NULL,
  `imagemUrl` TEXT NULL,
  `ctaTexto` VARCHAR(191) NULL,
  `ctaUrl` TEXT NULL,
  `objetivo` VARCHAR(191) NULL,
  `autorId` VARCHAR(191) NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `atualizadoEm` DATETIME(3) NOT NULL,

  INDEX `emails_gatilhos_ativo_idx`(`ativo`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `emails_gatilho_envios` (
  `id` VARCHAR(191) NOT NULL,
  `gatilhoId` VARCHAR(191) NOT NULL,
  `usuarioId` VARCHAR(191) NOT NULL,
  `enviadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `emails_gatilho_envios_usuarioId_idx`(`usuarioId`),
  UNIQUE INDEX `emails_gatilho_envios_gatilhoId_usuarioId_key`(`gatilhoId`, `usuarioId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `email_destinatarios` ADD CONSTRAINT `email_destinatarios_campanhaId_fkey` FOREIGN KEY (`campanhaId`) REFERENCES `email_campanhas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `emails_gatilho_envios` ADD CONSTRAINT `emails_gatilho_envios_gatilhoId_fkey` FOREIGN KEY (`gatilhoId`) REFERENCES `emails_gatilhos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
