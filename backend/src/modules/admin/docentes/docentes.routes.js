const { Router } = require('express');
const { body, param } = require('express-validator');
const authenticate = require('../../../middlewares/authenticate');
const authorize = require('../../../middlewares/authorize');
const validate = require('../../../middlewares/validate');
const { ROLES } = require('../../../utils/roles');
const { PERIODO_REGEX } = require('../../../shared/crud/campos');
const controller = require('./docentes.controller');
const repository = require('./docentes.repository');

const { DOCENTE, COORDINADOR } = ROLES;
const router = Router();

const soloDocente = [authenticate, authorize(DOCENTE)];
const soloCoord = [authenticate, authorize(COORDINADOR)];
const idDocente = param('id').isUUID().withMessage('Docente inválido');
const idCurso = param('idCurso').isInt({ min: 1 }).withMessage('Curso inválido').toInt();
// Participación en una oferta: promoción, periodo y curso (clase del plan).
const participacion = [
  body('id_cohorte').isInt({ min: 1 }).withMessage('Indique la promoción').toInt(),
  body('periodo').matches(PERIODO_REGEX).withMessage('El periodo debe tener formato AAAA-A o AAAA-B'),
  body('id_clase').isInt({ min: 1 }).withMessage('Indique el curso').toInt(),
];

// Montado en /api/v1/admin/docentes (antes del CRUD genérico, para que "me" no se tome como :id_docente).
// El docente solo consulta su perfil; el perfil y los cursos los registra Coordinación.
router.get('/me/perfil', ...soloDocente, controller.obtenerPerfilPropio);

router.get('/:id/perfil', ...soloCoord, idDocente, validate, controller.obtenerPerfil);
router.post('/:id/cursos', ...soloCoord, idDocente, ...participacion, validate, controller.agregarCurso);
router.delete('/:id/cursos/:idCurso', ...soloCoord, idDocente, idCurso, validate, controller.quitarCurso);

// PUT del CRUD genérico («Docentes» en Datos del programa): el nombre de un perfil con cuenta se toma de los
// nombres y apellidos de la cuenta (Usuarios) y aquí no cambia (decisión del usuario, 2026-12-08).
router.put('/:id', ...soloCoord, async (req, res, next) => {
  try {
    const perfil = /^[0-9a-f-]{36}$/i.test(req.params.id) ? await repository.findById(req.params.id) : null;
    if (perfil?.id_usuario && req.body) req.body.nombre_completo = perfil.nombre_completo;
    next('router');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
