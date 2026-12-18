-- Padronização de datas e anos.
--   student_data.birthday:   VARCHAR "DD/MM/YYYY"  -> DATE
--   student_data.data_triagem, data_consulta, data_entrega_oculos: DATETIME -> DATE
--   classroom.year, classroom.meuben_source_year: VARCHAR -> INT
--
-- Segurança: diferente da conversão anterior (que gravava NULL em silêncio),
-- esta migração PARA antes de alterar qualquer dado se existir valor que não
-- possa ser convertido. A trava insere duas linhas iguais em uma tabela de
-- chave única; o erro "Duplicate entry ... for key '_migracao_datas_trava.PRIMARY'"
-- indica o motivo na própria chave. Para investigar:
--   SELECT id, birthday FROM student_data
--    WHERE NOT (birthday REGEXP '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' OR birthday REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
--   SELECT id, year, meuben_source_year FROM classroom
--    WHERE NOT TRIM(year) REGEXP '^[0-9]{4}$' OR NOT TRIM(meuben_source_year) REGEXP '^[0-9]{4}$';
-- Datas no formato certo mas inexistentes (ex.: 31/02/2014) param no UPDATE
-- com "Incorrect datetime value", também antes do ALTER.

DROP TABLE IF EXISTS `_migracao_datas_trava`;
CREATE TABLE `_migracao_datas_trava` (`motivo` VARCHAR(64) NOT NULL PRIMARY KEY);

-- 1) Travas (nenhum dado é alterado até aqui)
INSERT INTO `_migracao_datas_trava` (`motivo`)
SELECT 'birthday_fora_do_formato' FROM (SELECT 1 AS n UNION ALL SELECT 2) AS dup
WHERE EXISTS (
  SELECT 1 FROM `student_data`
  WHERE `birthday` IS NULL
     OR NOT (`birthday` REGEXP '^[0-9]{2}/[0-9]{2}/[0-9]{4}$'
          OR `birthday` REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
);

-- Formato certo, mas data inexistente (ex.: 31/02/2014). Checagem aritmética
-- (mês 1..12, dia 1..último dia do mês), pois o MySQL 5.7 aceita 2014-02-31
-- em funções de data dependendo do sql_mode.
INSERT INTO `_migracao_datas_trava` (`motivo`)
SELECT 'birthday_data_inexistente' FROM (SELECT 1 AS n UNION ALL SELECT 2) AS dup
WHERE EXISTS (
  SELECT 1 FROM (
    SELECT
      CASE WHEN `birthday` REGEXP '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' THEN SUBSTRING(`birthday`, 7, 4)
           ELSE SUBSTRING(`birthday`, 1, 4) END + 0 AS y,
      CASE WHEN `birthday` REGEXP '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' THEN SUBSTRING(`birthday`, 4, 2)
           ELSE SUBSTRING(`birthday`, 6, 2) END + 0 AS m,
      CASE WHEN `birthday` REGEXP '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' THEN SUBSTRING(`birthday`, 1, 2)
           ELSE SUBSTRING(`birthday`, 9, 2) END + 0 AS d
    FROM `student_data`
  ) AS parts
  WHERE y < 1900 OR m NOT BETWEEN 1 AND 12 OR d < 1
     OR d > DAY(LAST_DAY(MAKEDATE(y, 1) + INTERVAL (m - 1) MONTH))
);

INSERT INTO `_migracao_datas_trava` (`motivo`)
SELECT 'classroom_year_nao_numerico' FROM (SELECT 1 AS n UNION ALL SELECT 2) AS dup
WHERE EXISTS (
  SELECT 1 FROM `classroom`
  WHERE (`year` IS NOT NULL AND TRIM(`year`) <> '' AND NOT TRIM(`year`) REGEXP '^[0-9]{4}$')
     OR (`meuben_source_year` IS NOT NULL AND TRIM(`meuben_source_year`) <> ''
         AND NOT TRIM(`meuben_source_year`) REGEXP '^[0-9]{4}$')
);

-- 2) birthday: DD/MM/YYYY -> YYYY-MM-DD (texto) -> DATE.
--    Linhas já em YYYY-MM-DD são mantidas (migração pode ser reexecutada).
UPDATE `student_data`
   SET `birthday` = DATE_FORMAT(STR_TO_DATE(`birthday`, '%d/%m/%Y'), '%Y-%m-%d')
 WHERE `birthday` REGEXP '^[0-9]{2}/[0-9]{2}/[0-9]{4}$';

ALTER TABLE `student_data` MODIFY `birthday` DATE NOT NULL;

-- 3) Datas do atendimento: somente a data.
--    Valores com horário vieram de new Date() (instante em UTC); a data correta
--    é a do dia em Brasília (UTC-3), não a do dia em UTC.
UPDATE `student_data`
   SET `data_triagem` = DATE(CONVERT_TZ(`data_triagem`, '+00:00', '-03:00'))
 WHERE `data_triagem` IS NOT NULL AND TIME(`data_triagem`) <> '00:00:00';
UPDATE `student_data`
   SET `data_consulta` = DATE(CONVERT_TZ(`data_consulta`, '+00:00', '-03:00'))
 WHERE `data_consulta` IS NOT NULL AND TIME(`data_consulta`) <> '00:00:00';
UPDATE `student_data`
   SET `data_entrega_oculos` = DATE(CONVERT_TZ(`data_entrega_oculos`, '+00:00', '-03:00'))
 WHERE `data_entrega_oculos` IS NOT NULL AND TIME(`data_entrega_oculos`) <> '00:00:00';

ALTER TABLE `student_data`
  MODIFY `data_triagem` DATE NULL,
  MODIFY `data_consulta` DATE NULL,
  MODIFY `data_entrega_oculos` DATE NULL;

-- 4) Anos da turma: texto -> INT (vazio vira NULL).
UPDATE `classroom`
   SET `year` = NULLIF(TRIM(`year`), ''),
       `meuben_source_year` = NULLIF(TRIM(`meuben_source_year`), '');

ALTER TABLE `classroom`
  MODIFY `year` INT NULL,
  MODIFY `meuben_source_year` INT NULL;

DROP TABLE `_migracao_datas_trava`;
