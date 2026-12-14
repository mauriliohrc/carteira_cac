-- Idempotência do envio de push: evita disparo em dobro (duplo-clique, retry).
-- Coluna única e anulável — vários NULL são permitidos no MySQL, então envios
-- antigos e disparos sem chave convivem sem colidir.

-- AlterTable
ALTER TABLE `envios_push` ADD COLUMN `idempotencia` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `envios_push_idempotencia_key` ON `envios_push`(`idempotencia`);
