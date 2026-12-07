-- Crescimento: desconto pessoal no despachante (presente do push do 2º dia),
-- indicação (referral) e bônus de Premium com validade (1 mês por indicação).
-- Tudo opt-in e aditivo: nada muda para quem já existe.

-- Código de indicação próprio + código usado ao cadastrar.
ALTER TABLE `usuarios_app`
  ADD COLUMN `codigoIndicacao` VARCHAR(191) NULL,
  ADD COLUMN `indicadoPor` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `usuarios_app_codigoIndicacao_key` ON `usuarios_app`(`codigoIndicacao`);

-- Desconto pessoal em serviços do despachante (ex.: 10% "presente").
CREATE TABLE `descontos_despachante` (
  `id` VARCHAR(191) NOT NULL,
  `usuarioId` VARCHAR(191) NOT NULL,
  `percentual` INTEGER NOT NULL,
  `origem` VARCHAR(191) NOT NULL,
  `expiraEm` DATETIME(3) NULL,
  `consumidoEm` DATETIME(3) NULL,
  `processoId` VARCHAR(191) NULL,
  `valorCentavos` INTEGER NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `descontos_despachante_usuarioId_consumidoEm_idx` (`usuarioId`, `consumidoEm`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `descontos_despachante`
  ADD CONSTRAINT `descontos_despachante_usuarioId_fkey`
  FOREIGN KEY (`usuarioId`) REFERENCES `usuarios_app`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Indicação (referral): indicador → indicado (único por indicado).
CREATE TABLE `indicacoes` (
  `id` VARCHAR(191) NOT NULL,
  `indicadorId` VARCHAR(191) NOT NULL,
  `indicadoId` VARCHAR(191) NOT NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `creditadaEm` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `indicacoes_indicadoId_key` (`indicadoId`),
  INDEX `indicacoes_indicadorId_idx` (`indicadorId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `indicacoes`
  ADD CONSTRAINT `indicacoes_indicadorId_fkey`
  FOREIGN KEY (`indicadorId`) REFERENCES `usuarios_app`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `indicacoes`
  ADD CONSTRAINT `indicacoes_indicadoId_fkey`
  FOREIGN KEY (`indicadoId`) REFERENCES `usuarios_app`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Premium por bônus com validade (não é filiação: sem carteirinha/preço de filiado).
CREATE TABLE `bonus_premium` (
  `id` VARCHAR(191) NOT NULL,
  `usuarioId` VARCHAR(191) NOT NULL,
  `origem` VARCHAR(191) NOT NULL,
  `inicioEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `fimEm` DATETIME(3) NOT NULL,
  `criadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `bonus_premium_usuarioId_fimEm_idx` (`usuarioId`, `fimEm`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `bonus_premium`
  ADD CONSTRAINT `bonus_premium_usuarioId_fkey`
  FOREIGN KEY (`usuarioId`) REFERENCES `usuarios_app`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
