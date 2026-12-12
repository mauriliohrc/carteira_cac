-- Marcação do moderador sobre a foto do alvo (alinhamento + disparos + total).
ALTER TABLE `execucoes_prova`
    ADD COLUMN `marcacaoAlvo` LONGTEXT NULL;
