-- 2026-12-08 · Parámetros internos del programa (decisión del usuario).
-- Se retiran los créditos por semestre (se calculan de la oferta registrada en Gestión académica) y la meta
-- de RA satisfactorio (sin respaldo en la documentación del programa). Solo datos: el esquema no cambia.
DELETE FROM parametros_programa
WHERE clave IN ('creditos_semestre_1', 'creditos_semestre_2', 'creditos_semestre_3', 'creditos_semestre_4',
                'meta_ra_satisfactorio_pct');
