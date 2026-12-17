-- Fila de envio de WhatsApp das automações (anti-ban: janela + intervalo entre
-- mensagens). Atendimento e reconquista manual não entram aqui (vão direto).

CREATE TABLE `fila_whatsapp` (
  `id` VARCHAR(191) NOT NULL,
  `usuarioId` VARCHAR(191) NULL,
  `nome` VARCHAR(191) NULL,
  `destino` VARCHAR(191) NOT NULL,
  `texto` TEXT NOT NULL,
  `tipo` VARCHAR(191) NOT NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'PENDENTE',
  `tentativas` INTEGER NOT NULL DEFAULT 0,
  `erro` TEXT NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `enviadoEm` DATETIME(3) NULL,

  INDEX `fila_whatsapp_status_criadoEm_idx`(`status`, `criadoEm`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
