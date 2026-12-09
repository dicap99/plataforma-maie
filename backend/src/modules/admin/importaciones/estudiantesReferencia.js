// Estudiantes de posgrado por nombre en la plantilla (decisión del usuario, 2026-12-09): las hojas que nombran
// estudiantes (beneficios, productos de investigación y pasantías) no usan texto libre sino el nombre de un
// estudiante registrado en la promoción de la fila, elegido de la hoja «Estudiantes (referencia)».
// El nombre es «Apellidos Nombres», como en las listas de la plataforma.
const { normalizar } = require('./excel.util');

const HOJA_ESTUDIANTES = 'Estudiantes (referencia)';
const MAX_ESTUDIANTES = 2000;
// Rango de la lista desplegable (columna «Estudiante» de la hoja de referencia).
const LISTA_ESTUDIANTES = `'${HOJA_ESTUDIANTES}'!$B$2:$B$${MAX_ESTUDIANTES}`;

const nombreEstudiante = (u) => `${u.apellidos} ${u.nombres}`.replace(/\s+/g, ' ').trim();

// Estudiantes registrados en cada promoción (sin los retirados), en el orden de la plataforma.
const listar = async (q) =>
  (await q.query(`
    SELECT ce.id_cohorte, h.nombre AS cohorte, ce.id_estudiante, u.apellidos, u.nombres
    FROM cohorte_estudiantes ce
    JOIN cohortes h ON h.id_cohorte = ce.id_cohorte
    JOIN usuarios u ON u.id_usuario = ce.id_estudiante
    WHERE ce.estado <> 'retirado'
    ORDER BY h.periodo_inicio, h.nombre, u.apellidos, u.nombres`)).rows
    .map((r) => ({ ...r, nombre: nombreEstudiante(r) }));

// Buscador por promoción (nombre) y nombre del estudiante, sin distinguir tildes, mayúsculas ni espacios.
const buscador = async (q) => {
  const indice = new Map((await listar(q)).map((e) => [`${normalizar(e.cohorte)}|${normalizar(e.nombre)}`, e]));
  return (promocion, nombre) => indice.get(`${normalizar(promocion)}|${normalizar(nombre)}`) ?? null;
};

// Hoja «Estudiantes (referencia)» del libro: promoción y nombre de cada estudiante registrado.
const hojaReferencia = async (libro, q, estilo) => {
  const h = libro.addWorksheet(HOJA_ESTUDIANTES, { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = [{ header: 'Promoción', key: 'cohorte', width: 12 }, { header: 'Estudiante', key: 'nombre', width: 45 }];
  h.getRow(1).eachCell((c) => Object.assign(c, estilo));
  (await listar(q)).forEach((e) => h.addRow({ cohorte: e.cohorte, nombre: e.nombre }));
};

module.exports = { HOJA_ESTUDIANTES, LISTA_ESTUDIANTES, nombreEstudiante, listar, buscador, hojaReferencia };
