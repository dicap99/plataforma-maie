-- 2026-12-09 · Se retira el «Programa de pregrado» de los estudiantes de pregrado (decisión del usuario):
-- la plataforma no lo usa; tampoco está en la plantilla de pregrado.
ALTER TABLE curso_estudiantes_pregrado DROP COLUMN IF EXISTS programa;
