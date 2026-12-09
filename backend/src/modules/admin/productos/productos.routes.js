// Estudiantes que participaron en un producto de investigación (Gestión académica › Datos del programa ›
// Investigación y movilidad). La producción se registra aquí, no en la gestión de usuarios (decisión del
// usuario, 2026-11-24); la ficha del estudiante solo la consulta.
// Tesis (decisión del usuario, 2026-12-08): se registra obligatoriamente con su(s) estudiante(s), que con ello
// cuentan como graduados de su promoción (reflejo.js) y quedan con estado 'graduado' en cohorte_estudiantes.
const { Router } = require('express');
const { body, param } = require('express-validator');
const authenticate = require('../../../middlewares/authenticate');
const authorize = require('../../../middlewares/authorize');
const validate = require('../../../middlewares/validate');
const asyncHandler = require('../../../utils/asyncHandler');
const { success } = require('../../../utils/apiResponse');
const ApiError = require('../../../utils/ApiError');
const { ROLES } = require('../../../utils/roles');
const db = require('../../../config/db');
const { sincronizarGraduados } = require('./graduados');
const { TIPOS_PRODUCTO } = require('../recursos/recursos.definicion');

const router = Router();
const filas = async (sql, params) => (await db.query(sql, params)).rows;
const id = [param('id').isInt({ min: 1 }).withMessage('Producto inválido').toInt()];
const soloCoord = [authenticate, authorize(ROLES.COORDINADOR)];
const SIN_ESTUDIANTES = 'La tesis debe registrarse con al menos un estudiante de su promoción';

const estudiantesDePromocion = async (cliente, idCohorte, ids) => {
  const { rows } = await cliente.query(
    'SELECT id_estudiante FROM cohorte_estudiantes WHERE id_cohorte = $1 AND id_estudiante = ANY($2::uuid[])', [idCohorte, ids]);
  const validos = new Set(rows.map((r) => r.id_estudiante));
  return ids.filter((x) => !validos.has(x));
};

const productoActual = async (idProducto) =>
  (await filas('SELECT id_producto, id_cohorte, tipo FROM productos_investigacion WHERE id_producto = $1', [idProducto]))[0] ?? null;

// POST /admin/productos con sus estudiantes: { tipo, id_cohorte, cita, anio?, enlace?, id_estudiantes: [uuid] } en
// una sola transacción (cualquier tipo, decisión del usuario, 2026-12-08). La tesis exige al menos un estudiante.
// «estudiantes» (texto) se llena con sus nombres. Sin id_estudiantes (p. ej. la importación) sigue al CRUD genérico.
router.post('/', ...soloCoord, (req, res, next) => (req.body?.tipo === 'Tesis' || Array.isArray(req.body?.id_estudiantes) ? next() : next('router')),
  body('tipo').isIn(TIPOS_PRODUCTO).withMessage(`El tipo debe ser uno de: ${TIPOS_PRODUCTO.join(', ')}`),
  body('id_cohorte').isInt({ min: 1 }).withMessage('Promoción inválida').toInt(),
  body('cita').isString().trim().notEmpty().withMessage('La cita bibliográfica es obligatoria'),
  body('anio').optional({ nullable: true }).isInt({ min: 1990, max: 2100 }).withMessage('Año inválido').toInt(),
  body('enlace').optional({ nullable: true }).isString().isLength({ max: 255 }),
  body('id_estudiantes').if(body('tipo').equals('Tesis')).isArray({ min: 1, max: 20 }).withMessage(SIN_ESTUDIANTES),
  body('id_estudiantes').optional().isArray({ max: 20 }).withMessage('Hasta 20 estudiantes por producto'),
  body('id_estudiantes.*').isUUID().withMessage('Estudiante inválido'), validate,
  asyncHandler(async (req, res) => {
    const { tipo, id_cohorte: idCohorte, cita, anio = null, enlace = null } = req.body;
    const ids = [...new Set(req.body.id_estudiantes ?? [])];
    const creado = await db.withTransaction(async (cliente) => {
      const ajenos = await estudiantesDePromocion(cliente, idCohorte, ids);
      if (ajenos.length) throw ApiError.badRequest('Hay estudiantes que no son de la promoción del producto', ajenos);
      const { rows: [nombres] } = await cliente.query(
        `SELECT string_agg(apellidos || ' ' || nombres, ', ' ORDER BY apellidos, nombres) AS texto FROM usuarios
         WHERE id_usuario = ANY($1::uuid[])`, [ids]);
      const { rows: [p] } = await cliente.query(
        `INSERT INTO productos_investigacion (id_cohorte, tipo, cita, anio, enlace, estudiantes) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id_cohorte, tipo, cita) DO NOTHING RETURNING id_producto`,
        [idCohorte, tipo, cita, anio, enlace || null, nombres?.texto ?? null]);
      if (!p) throw ApiError.conflict(`Ya existe un producto «${tipo}» con esa cita en la promoción`);
      if (ids.length) await cliente.query('INSERT INTO producto_estudiantes (id_producto, id_estudiante) SELECT $1, unnest($2::uuid[])', [p.id_producto, ids]);
      if (tipo === 'Tesis') await sincronizarGraduados(cliente, idCohorte);
      return p;
    });
    const [fila] = await filas(`SELECT p.*, h.nombre AS cohorte FROM productos_investigacion p JOIN cohortes h USING (id_cohorte)
                                WHERE p.id_producto = $1`, [creado.id_producto]);
    success(res, fila, 201);
  }));

// PUT /admin/productos/:id: una tesis no cambia de tipo ni de promoción (sus estudiantes son de esa promoción),
// y ningún producto se convierte en tesis por edición (se registra como tesis, con sus estudiantes).
router.put('/:id', ...soloCoord, ...id, validate, asyncHandler(async (req, res, next) => {
  const actual = await productoActual(req.params.id);
  if (actual && (actual.tipo === 'Tesis') !== (req.body?.tipo === 'Tesis')) {
    throw ApiError.badRequest(actual.tipo === 'Tesis'
      ? 'Una tesis no puede cambiar de tipo: elimínela y registre el producto correcto'
      : 'Para registrar una tesis use «Agregar registro» con el tipo Tesis (requiere sus estudiantes)');
  }
  if (actual?.tipo === 'Tesis' && Number(req.body?.id_cohorte) !== actual.id_cohorte) {
    throw ApiError.badRequest('Una tesis no puede cambiar de promoción: elimínela y regístrela en la promoción correcta');
  }
  next();
}));

// DELETE /admin/productos/:id de una tesis: sus estudiantes dejan de contar como graduados.
router.delete('/:id', ...soloCoord, ...id, validate, asyncHandler(async (req, res, next) => {
  const actual = await productoActual(req.params.id);
  if (actual?.tipo !== 'Tesis') return next();
  await db.withTransaction(async (cliente) => {
    await cliente.query('DELETE FROM productos_investigacion WHERE id_producto = $1', [actual.id_producto]);
    await sincronizarGraduados(cliente, actual.id_cohorte);
  });
  return success(res, { eliminado: true });
}));

const consultar = async (idProducto) => {
  const [producto] = await filas(`SELECT p.id_producto, p.id_cohorte, h.nombre AS cohorte, p.tipo, p.cita, p.estudiantes
                                  FROM productos_investigacion p JOIN cohortes h USING (id_cohorte) WHERE p.id_producto = $1`, [idProducto]);
  if (!producto) throw ApiError.notFound('Producto no encontrado');
  const estudiantes = await filas(
    `SELECT u.id_usuario, u.identificacion, u.nombres, u.apellidos,
            EXISTS (SELECT 1 FROM producto_estudiantes pe WHERE pe.id_producto = $1 AND pe.id_estudiante = u.id_usuario) AS vinculado
     FROM cohorte_estudiantes ce JOIN usuarios u ON u.id_usuario = ce.id_estudiante
     WHERE ce.id_cohorte = $2 ORDER BY u.apellidos, u.nombres`, [idProducto, producto.id_cohorte]);
  return { producto, estudiantes };
};

// GET /admin/productos/:id/estudiantes — estudiantes de la promoción del producto, con los vinculados marcados
router.get('/:id/estudiantes', authenticate, authorize(ROLES.COORDINADOR), ...id, validate,
  asyncHandler(async (req, res) => success(res, await consultar(req.params.id))));

// PUT /admin/productos/:id/estudiantes — { estudiantes: [uuid] } reemplaza los participantes registrados
router.put('/:id/estudiantes', authenticate, authorize(ROLES.COORDINADOR), ...id,
  body('estudiantes').isArray({ max: 200 }).withMessage('estudiantes debe ser una lista'),
  body('estudiantes.*').isUUID().withMessage('Estudiante inválido'), validate,
  asyncHandler(async (req, res) => {
    const { producto, estudiantes } = await consultar(req.params.id);
    const validos = new Set(estudiantes.map((e) => e.id_usuario));
    const ids = [...new Set(req.body.estudiantes)];
    const ajenos = ids.filter((x) => !validos.has(x));
    if (ajenos.length) throw ApiError.badRequest(`Hay estudiantes que no son de la promoción ${producto.cohorte}`, ajenos);
    if (producto.tipo === 'Tesis' && !ids.length) throw ApiError.badRequest(SIN_ESTUDIANTES);
    await db.withTransaction(async (cliente) => {
      await cliente.query('DELETE FROM producto_estudiantes WHERE id_producto = $1', [producto.id_producto]);
      if (ids.length) {
        await cliente.query('INSERT INTO producto_estudiantes (id_producto, id_estudiante) SELECT $1, unnest($2::uuid[])', [producto.id_producto, ids]);
      }
      if (producto.tipo === 'Tesis') await sincronizarGraduados(cliente, producto.id_cohorte);
    });
    success(res, await consultar(producto.id_producto));
  }));

module.exports = router;
