-- 2026-12-09 · Se retira la opción de excluir respuestas extremas (Art. 12, Parágrafo 2 del Acuerdo 058)
-- por decisión del usuario: todas las respuestas entran en el cálculo de la evaluación docente.
ALTER TABLE evaluacion_periodos DROP COLUMN IF EXISTS excluir_extremas;
