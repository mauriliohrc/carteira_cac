-- Push AGENDADO: dispara automaticamente no horário de Brasília, repetindo nos
-- dias da semana escolhidos (opcionalmente dentro de um intervalo de datas).
-- O agendador (cron) garante no máximo um disparo por dia por agendamento.

-- CreateTable
CREATE TABLE `pushes_agendados` (
    `id` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(191) NOT NULL,
    `corpo` TEXT NOT NULL,
    `dados` TEXT NULL,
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

    INDEX `pushes_agendados_ativo_idx`(`ativo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
