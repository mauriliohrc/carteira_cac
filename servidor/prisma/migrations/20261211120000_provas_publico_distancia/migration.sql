-- Provas da Liga: públicos abertos + publicação + distância do alvo.
-- `abrangencia` é String (TODOS/ENTIDADE já cabem, sem DDL de enum).

-- Prova publicada pela liga (listada na API do app) vs. rascunho.
ALTER TABLE `provas_liga`
    ADD COLUMN `disponivel` BOOLEAN NOT NULL DEFAULT true;

-- Índice de listagem passa a considerar `disponivel`.
DROP INDEX `provas_liga_ativo_dataFim_idx` ON `provas_liga`;
CREATE INDEX `provas_liga_disponivel_ativo_dataFim_idx`
    ON `provas_liga`(`disponivel`, `ativo`, `dataFim`);

-- Modalidade: distância do alvo (metros) para o onboarding de segurança.
ALTER TABLE `modalidades_prova`
    ADD COLUMN `distanciaMetros` INTEGER NULL;
