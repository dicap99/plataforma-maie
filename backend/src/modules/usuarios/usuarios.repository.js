// Acceso a datos (PostgreSQL) — RNF-SEG-01 — Gestión de usuarios y roles (RBAC)
// Tablas: usuarios, docentes_perfil (perfil del docente: afiliación y campos de formación),
// cohorte_estudiantes (promoción y beca del estudiante), estudiante_beneficios (beneficios por semestre)
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');

// Separador con el que se guardan varios campos de formación en docentes_perfil.campo_formacion.
const SEPARADOR_CAMPOS = ', ';

const SELECT = `
  SELECT u.id_usuario, u.identificacion, u.nombres, u.apellidos, u.email, u.telefono, u.rol, u.activo, u.debe_cambiar_password, u.creado_en,
         d.id_docente, d.nombre_completo AS docente_vinculado, d.afiliacion, d.departamento, d.universidad, d.campo_formacion,
         he.id_cohorte, h.nombre AS cohorte, he.beca, he.estado AS estado_promocion,
         COALESCE((SELECT json_agg(json_strip_nulls(json_build_object('semestre', b.semestre, 'tipo', b.tipo, 'detalle', b.detalle))
                                   ORDER BY b.semestre, b.tipo)
                   FROM estudiante_beneficios b
                   WHERE b.id_cohorte = he.id_cohorte AND b.id_estudiante = u.id_usuario), '[]') AS beneficios
  FROM usuarios u
  LEFT JOIN docentes_perfil d ON d.id_usuario = u.id_usuario
  LEFT JOIN LATERAL (SELECT x.* FROM cohorte_estudiantes x JOIN cohortes c USING (id_cohorte)
                     WHERE x.id_estudiante = u.id_usuario ORDER BY c.periodo_inicio DESC LIMIT 1) he ON TRUE
  LEFT JOIN cohortes h ON h.id_cohorte = he.id_cohorte`;

const list = async ({ rol = null } = {}) =>
  (await db.query(`${SELECT} WHERE ($1::tipo_rol IS NULL OR u.rol = $1) ORDER BY u.rol, u.apellidos, u.nombres`, [rol])).rows;

const get = async (id) => (await db.query(`${SELECT} WHERE u.id_usuario = $1`, [id])).rows[0] ?? null;

const create = (cliente, u) =>
  cliente.query(
    `INSERT INTO usuarios (identificacion, nombres, apellidos, email, telefono, password_hash, rol, activo, debe_cambiar_password)
     VALUES ($1, $2, $3, LOWER($4), $5, $6, $7, $8, TRUE) RETURNING id_usuario`,
    [u.identificacion, u.nombres, u.apellidos, u.email, u.telefono ?? null, u.password_hash, u.rol, u.activo ?? true],
  );

const update = (cliente, id, u) =>
  cliente.query(
    `UPDATE usuarios SET identificacion = $2, nombres = $3, apellidos = $4, email = LOWER($5),
            telefono = CASE WHEN $10 THEN $6 ELSE telefono END, rol = $7,
            activo = $8, password_hash = COALESCE($9, password_hash)
     WHERE id_usuario = $1`,
    [id, u.identificacion, u.nombres, u.apellidos, u.email, u.telefono ?? null, u.rol, u.activo ?? true, u.password_hash ?? null,
      u.telefono !== undefined],
  );

// Deja el usuario vinculado a lo sumo a un perfil docente (o a ninguno si idDocente es null).
const vincularDocente = async (cliente, idUsuario, idDocente) => {
  await cliente.query('UPDATE docentes_perfil SET id_usuario = NULL WHERE id_usuario = $1', [idUsuario]);
  if (!idDocente) return 0;
  const { rowCount } = await cliente.query(
    'UPDATE docentes_perfil SET id_usuario = $2 WHERE id_docente = $1',
    [idDocente, idUsuario],
  );
  return rowCount;
};

// Promoción del estudiante: queda en una sola promoción. Si ya estaba en ella conserva su estado, beca
// y beneficios; al cambiar de promoción los de la anterior se borran (ON DELETE CASCADE).
const asignarPromocion = async (cliente, idUsuario, idCohorte) => {
  await cliente.query('DELETE FROM cohorte_estudiantes WHERE id_estudiante = $1 AND id_cohorte <> $2', [idUsuario, idCohorte]);
  await cliente.query(
    `INSERT INTO cohorte_estudiantes (id_cohorte, id_estudiante) VALUES ($1, $2)
     ON CONFLICT (id_cohorte, id_estudiante) DO NOTHING`,
    [idCohorte, idUsuario],
  );
};

// Estudiantes de una promoción con su beca y sus beneficios por semestre (pestaña «Beneficios»).
// Con `idUsuario`, solo ese estudiante (vacío si no está en la promoción).
const estudiantesConBeneficios = async (idCohorte, idUsuario = null, cliente = db) =>
  (await cliente.query(
    `SELECT u.id_usuario, u.identificacion, u.nombres, u.apellidos, u.activo, ce.beca, ce.estado AS estado_promocion,
            COALESCE((SELECT json_agg(json_strip_nulls(json_build_object('semestre', b.semestre, 'tipo', b.tipo, 'detalle', b.detalle))
                                      ORDER BY b.semestre, b.tipo)
                      FROM estudiante_beneficios b
                      WHERE b.id_cohorte = ce.id_cohorte AND b.id_estudiante = u.id_usuario), '[]') AS beneficios
     FROM cohorte_estudiantes ce
     JOIN usuarios u ON u.id_usuario = ce.id_estudiante
     WHERE ce.id_cohorte = $1 AND ($2::uuid IS NULL OR u.id_usuario = $2) AND u.rol = 'estudiante'
     ORDER BY u.apellidos, u.nombres`,
    [idCohorte, idUsuario],
  )).rows;

// Beneficios del estudiante en cada semestre de UNA promoción: quedan exactamente los indicados y la
// beca que los resume (cohorte_estudiantes.beca) se actualiza con ellos; las demás promociones no se tocan.
const reemplazarBeneficios = async (cliente, idUsuario, idCohorte, beneficios, beca) => {
  await cliente.query('UPDATE cohorte_estudiantes SET beca = $3 WHERE id_cohorte = $1 AND id_estudiante = $2', [idCohorte, idUsuario, beca]);
  await cliente.query('DELETE FROM estudiante_beneficios WHERE id_estudiante = $1 AND id_cohorte = $2', [idUsuario, idCohorte]);
  if (!beneficios.length) return;
  await cliente.query(
    `INSERT INTO estudiante_beneficios (id_cohorte, id_estudiante, semestre, tipo, detalle)
     SELECT $1, $2, x.semestre, x.tipo, NULLIF(TRIM(x.detalle), '')
     FROM unnest($3::smallint[], $4::varchar[], $5::text[]) AS x(semestre, tipo, detalle)
     ON CONFLICT DO NOTHING`,
    [idCohorte, idUsuario, beneficios.map((b) => b.semestre), beneficios.map((b) => b.tipo), beneficios.map((b) => b.detalle ?? null)],
  );
};

// Estado del estudiante en su promoción (Gestión académica › Usuarios, 2026-12-09). «Graduado» sale de la tesis
// registrada con el estudiante (productos/graduados.js): no se elige ni se quita aquí.
const cambiarEstadoPromocion = async (cliente, idUsuario, idCohorte, estado) => {
  const { rows: [actual] } = await cliente.query(
    `SELECT ce.estado, EXISTS (SELECT 1 FROM producto_estudiantes pe JOIN productos_investigacion p USING (id_producto)
                               WHERE p.tipo = 'Tesis' AND p.id_cohorte = ce.id_cohorte AND pe.id_estudiante = ce.id_estudiante) AS con_tesis
     FROM cohorte_estudiantes ce WHERE ce.id_cohorte = $1 AND ce.id_estudiante = $2`, [idCohorte, idUsuario]);
  if (!actual || actual.estado === estado) return;
  if (actual.con_tesis) {
    throw ApiError.badRequest('El estudiante es graduado por su tesis registrada: para cambiar su estado, quítelo de la tesis en Investigación y movilidad');
  }
  if (estado === 'graduado') {
    throw ApiError.badRequest('«Graduado» no se elige: el estudiante queda graduado al registrar su tesis en Investigación y movilidad');
  }
  await cliente.query('UPDATE cohorte_estudiantes SET estado = $3 WHERE id_cohorte = $1 AND id_estudiante = $2', [idCohorte, idUsuario, estado]);
};

const quitarPromocion = (cliente, idUsuario) =>
  cliente.query('DELETE FROM cohorte_estudiantes WHERE id_estudiante = $1', [idUsuario]);

const existeCohorte = async (id) => (await db.query('SELECT 1 FROM cohortes WHERE id_cohorte = $1', [id])).rowCount > 0;

const perfilDe = async (cliente, idUsuario) =>
  (await cliente.query('SELECT id_docente FROM docentes_perfil WHERE id_usuario = $1', [idUsuario])).rows[0] ?? null;

const perfilPorNombre = async (cliente, nombre) =>
  (await cliente.query('SELECT id_docente, id_usuario FROM docentes_perfil WHERE LOWER(nombre_completo) = LOWER($1)', [nombre])).rows[0] ?? null;

const perfilPorId = async (cliente, idDocente) =>
  (await cliente.query('SELECT id_docente, id_usuario FROM docentes_perfil WHERE id_docente = $1', [idDocente])).rows[0] ?? null;

// El nombre del perfil de un docente con cuenta sale de sus nombres y apellidos (en mayúsculas, como en el libro).
const renombrarPerfil = async (cliente, idDocente, nombre) => {
  try {
    await cliente.query('UPDATE docentes_perfil SET nombre_completo = UPPER($2) WHERE id_docente = $1', [idDocente, nombre]);
  } catch (err) {
    if (err.code === '23505') throw ApiError.conflict(`Ya existe otro perfil docente con el nombre «${nombre}»`);
    throw err;
  }
};

// Campos de formación registrados (para el selector con buscador del formulario).
const camposFormacion = async () =>
  (await db.query(
    `SELECT DISTINCT TRIM(c) AS campo
     FROM docentes_perfil, regexp_split_to_table(COALESCE(campo_formacion, ''), '\\s*(,|\\n|\\s-\\s|\\+)\\s*') AS c
     WHERE TRIM(BOTH ' -•' FROM c) <> ''
     ORDER BY 1`,
  )).rows
    .map((r) => r.campo.replace(/^[-•\s]+/, '').trim())
    .filter((c, i, todos) => c && todos.indexOf(c) === i)
    .sort((a, b) => a.localeCompare(b, 'es'));

const remove = async (id) => (await db.query('DELETE FROM usuarios WHERE id_usuario = $1', [id])).rowCount > 0;

// Contraseña temporal: queda marcada para que el usuario la cambie al ingresar.
const restablecerPassword = async (id, passwordHash) =>
  (await db.query('UPDATE usuarios SET password_hash = $2, debe_cambiar_password = TRUE WHERE id_usuario = $1', [id, passwordHash])).rowCount > 0;

module.exports = {
  cambiarEstadoPromocion,
  restablecerPassword,
  SEPARADOR_CAMPOS,
  list,
  get,
  create,
  update,
  vincularDocente,
  asignarPromocion,
  estudiantesConBeneficios,
  reemplazarBeneficios,
  quitarPromocion,
  existeCohorte,
  perfilDe,
  perfilPorNombre,
  perfilPorId,
  renombrarPerfil,
  camposFormacion,
  remove,
};
