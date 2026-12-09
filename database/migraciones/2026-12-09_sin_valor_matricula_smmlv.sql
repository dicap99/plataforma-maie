-- 2026-12-09 · Se retira el valor de la matrícula semestral en SMMLV del punto de equilibrio (decisión del
-- usuario): ninguna pantalla ni cálculo lo usa (la viabilidad sale de los ingresos proyectados).
ALTER TABLE cohorte_punto_equilibrio DROP COLUMN IF EXISTS valor_matricula_smmlv;
