// RNF-SEG-01 — Gestión de usuarios y roles (RBAC)
const bcrypt = require('bcryptjs');
const env = require('../../config/env');
const { generarPasswordTemporal } = require('../../utils/passwordTemporal');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { ROLES } = require('../../utils/roles');
const repository = require('./usuarios.repository');

const noEncontrado = () => ApiError.notFound('Usuario no encontrado');

// Docente: deja la cuenta vinculada a un perfil del directorio (el indicado, el que ya tenía o uno sin cuenta
// con el mismo nombre) y le pone al perfil el nombre de la cuenta. La afiliación, la formación y el resto del
// perfil se editan solo en Datos del programa → Docentes (decisión del usuario, 2026-12-08).
const guardarPerfilDocente = async (cliente, idUsuario, body) => {
  const nombre = `${body.nombres.trim()} ${body.apellidos.trim()}`;
  let idDocente = body.id_docente;
  if (idDocente) {
    const perfil = await repository.perfilPorId(cliente, idDocente);
    if (!perfil) throw ApiError.badRequest('El perfil docente indicado no existe');
    if (perfil.id_usuario && perfil.id_usuario !== idUsuario) throw ApiError.conflict('El perfil docente indicado ya está vinculado a otra cuenta');
    await repository.vincularDocente(cliente, idUsuario, idDocente);
  } else {
    idDocente = (await repository.perfilDe(cliente, idUsuario))?.id_docente;
    if (!idDocente) {
      const homonimo = await repository.perfilPorNombre(cliente, nombre);
      if (homonimo?.id_usuario) throw ApiError.conflict(`Ya existe un perfil docente de «${nombre}» vinculado a otra cuenta`);
      if (!homonimo) throw ApiError.badRequest('Seleccione el perfil del docente; si no existe, regístrelo primero en Datos del programa → Docentes');
      idDocente = homonimo.id_docente;
      await repository.vincularDocente(cliente, idUsuario, idDocente);
    }
  }
  await repository.renombrarPerfil(cliente, idDocente, nombre);
};

// Crea/actualiza el usuario con lo propio de su rol (perfil docente, o promoción del estudiante) en una
// sola transacción. La beca y los beneficios por semestre no se editan aquí sino en la pestaña
// «Beneficios» (beneficios.service.js), como se acordó en la asesoría del 20-oct-2026.
// `passwordHash`: solo lo fija la plataforma (contraseña temporal al crear); nunca sale del cuerpo de la petición.
const guardar = async (id, body, passwordHash = null) => {
  // Teléfono: sin enviar se conserva; vacío lo borra.
  const datos = { ...body, telefono: body.telefono === undefined ? undefined : body.telefono?.trim() || null, password_hash: passwordHash };
  const esDocente = body.rol === ROLES.DOCENTE;
  const esEstudiante = body.rol === ROLES.ESTUDIANTE;
  if (body.id_docente && !esDocente) throw ApiError.badRequest('El perfil docente es solo para el rol docente');
  if (body.id_cohorte && !esEstudiante) throw ApiError.badRequest('La promoción es solo para el rol estudiante');
  if (body.estado_promocion && !body.id_cohorte) throw ApiError.badRequest('El estado en la promoción requiere la promoción del estudiante');
  if (body.id_cohorte && !(await repository.existeCohorte(body.id_cohorte))) throw ApiError.badRequest('La promoción indicada no existe');

  return db.withTransaction(async (cliente) => {
    let idUsuario = id;
    if (id) {
      const { rowCount } = await repository.update(cliente, id, datos);
      if (!rowCount) throw noEncontrado();
    } else {
      idUsuario = (await repository.create(cliente, datos)).rows[0].id_usuario;
    }
    if (esDocente) {
      await guardarPerfilDocente(cliente, idUsuario, body);
    } else if (body.id_docente !== undefined || id) {
      await repository.vincularDocente(cliente, idUsuario, null);
    }
    if (esEstudiante && body.id_cohorte) {
      await repository.asignarPromocion(cliente, idUsuario, body.id_cohorte);
      if (body.estado_promocion) await repository.cambiarEstadoPromocion(cliente, idUsuario, body.id_cohorte, body.estado_promocion);
    } else if (esEstudiante && body.id_cohorte === null) await repository.quitarPromocion(cliente, idUsuario);
    else if (!esEstudiante && id) await repository.quitarPromocion(cliente, idUsuario);
    return idUsuario;
  });
};

module.exports = {
  listar: ({ query }) => repository.list({ rol: query.rol ?? null }),

  camposFormacion: () => repository.camposFormacion(),

  async obtener({ params }) {
    const usuario = await repository.get(params.id);
    if (!usuario) throw noEncontrado();
    return usuario;
  },

  // La contraseña la genera la plataforma (temporal); se devuelve una sola vez para entregarla al usuario.
  async crear({ body }) {
    const passwordTemporal = generarPasswordTemporal();
    const id = await guardar(null, body, await bcrypt.hash(passwordTemporal, env.bcryptCost));
    return { ...(await repository.get(id)), password_temporal: passwordTemporal };
  },

  // Restablece la contraseña a una temporal nueva (Coordinación no ve las contraseñas de los usuarios).
  async restablecerPassword({ params, user }) {
    if (params.id === user.id) throw ApiError.badRequest('Para cambiar su propia contraseña use «Mi cuenta»');
    const passwordTemporal = generarPasswordTemporal();
    if (!(await repository.restablecerPassword(params.id, await bcrypt.hash(passwordTemporal, env.bcryptCost)))) throw noEncontrado();
    return { password_temporal: passwordTemporal };
  },

  async actualizar({ params, body }) {
    return repository.get(await guardar(params.id, body));
  },

  async eliminar({ params, user }) {
    if (params.id === user.id) throw ApiError.badRequest('No puede eliminar su propio usuario');
    if (!(await repository.remove(params.id))) throw noEncontrado();
    return { eliminado: true };
  },
};
