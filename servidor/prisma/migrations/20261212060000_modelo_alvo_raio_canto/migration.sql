-- Arredondamento de cantos da BORDA do modelo de alvo.
-- (As zonas guardam o raio de canto dentro do próprio JSON de `zonas`.)
ALTER TABLE `modelos_alvo`
    ADD COLUMN `bordaRaioCanto` DOUBLE NULL;
