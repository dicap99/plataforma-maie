// Hoja «Productos de investigación» de la plantilla con sus estudiantes vinculados (decisión del usuario,
// 2026-12-09): en lugar del texto libre «Estudiantes participantes», columnas «Estudiante 1…n» con el nombre de un
// estudiante registrado en la promoción (lista desplegable). Al importar se vinculan (producto_estudiantes) como en
// «Agregar registro»; una tesis exige al menos un estudiante y los deja como graduados (productos/graduados.js).
// Si una fila no trae estudiantes, el producto conserva los que tenía.
const db = require('../../../config/db');
const { TIPOS_PRODUCTO } = require('../recursos/recursos.definicion');
const { sincronizarGraduados } = require('../productos/graduados');
const { normalizar } = require('./excel.util');
const referencia = require('./estudiantesReferencia');

const COLUMNAS_VISIBLES = 5; // en la plantilla vacía
const MAX_ESTUDIANTES = 20; // como POST /admin/productos
const campoEstudiante = (i) => ({
  name: `estudiante_${i}`, label: `Estudiante ${i}`, type: 'estudiante',
  // Las columnas que la plantilla no trae no se avisan como faltantes.
  ...(i > 1 ? { opcionalEnArchivo: true } : {}),
});

const base = {
  id: 'productos-estudiantes',
  titulo: 'Productos de investigación con sus estudiantes',
  hoja: 'Productos de investigación',
  requisito: 'RF-ADM-04',
  campos: [
    { name: 'id_cohorte', label: 'Promoción', type: 'cohorte', required: true },
    { name: 'tipo', label: 'Tipo de producto', type: 'enum', options: TIPOS_PRODUCTO, required: true },
    { name: 'cita', label: 'Cita bibliográfica', type: 'texto', multilinea: true, required: true },
    { name: 'anio', label: 'Año', type: 'entero' },
    { name: 'enlace', label: 'Enlace (DOI o URL)', type: 'texto' },
  ],
};
// Para leer: todas las columnas posibles.
const HOJA = { ...base, campos: [...base.campos, ...Array.from({ length: MAX_ESTUDIANTES }, (_, i) => campoEstudiante(i + 1))] };

// Filas actuales (exportación) con los nombres de sus estudiantes vinculados.
const listar = async () => {
  const { rows } = await db.query(`
    SELECT h.nombre AS cohorte, p.tipo, p.cita, p.anio, p.enlace,
           COALESCE(array_agg(u.apellidos || ' ' || u.nombres ORDER BY u.apellidos, u.nombres)
                    FILTER (WHERE u.id_usuario IS NOT NULL), '{}') AS estudiantes
    FROM productos_investigacion p
    JOIN cohortes h ON h.id_cohorte = p.id_cohorte
    LEFT JOIN producto_estudiantes pe ON pe.id_producto = p.id_producto
    LEFT JOIN usuarios u ON u.id_usuario = pe.id_estudiante
    GROUP BY p.id_producto, h.periodo_inicio, h.nombre
    ORDER BY h.periodo_inicio, h.nombre, p.tipo, p.anio, p.cita`);
  return rows.map(({ estudiantes, ...p }) => ({
    ...p, ...Object.fromEntries(estudiantes.map((n, i) => [`estudiante_${i + 1}`, n.replace(/\s+/g, ' ').trim()])),
  }));
};

// Definición para la plantilla: 5 columnas de estudiantes, o las que necesite el producto con más estudiantes.
const definicion = (filas = []) => {
  const n = Math.max(COLUMNAS_VISIBLES, ...filas.map((f) => Object.keys(f).filter((k) => k.startsWith('estudiante_')).length));
  return { ...base, campos: [...base.campos, ...Array.from({ length: n }, (_, i) => campoEstudiante(i + 1))] };
};

const texto = (v) => (v === null || v === undefined ? '' : String(v).trim());

// Guarda las filas dentro de la transacción de la importación (después de las promociones).
const guardar = async (cliente, filas, errores) => {
  const cuenta = { hoja: HOJA.hoja, filas: filas.length, insertados: 0, actualizados: 0 };
  const { rows: cohortes } = await cliente.query('SELECT id_cohorte, nombre FROM cohortes');
  const cohortePor = new Map(cohortes.map((c) => [normalizar(c.nombre), c]));
  const tipoPor = new Map(TIPOS_PRODUCTO.map((t) => [normalizar(t), t]));
  const estudiante = await referencia.buscador(cliente);
  const conTesis = new Set();

  for (const { fila, hoja, promocion, valores } of filas) {
    const error = (mensaje) => errores.push({ hoja, fila, mensaje });
    const cohorte = cohortePor.get(normalizar(promocion));
    if (!cohorte) { error(`La promoción "${texto(promocion)}" no existe en "Promociones y Estudiantes"`); continue; }
    const tipo = tipoPor.get(normalizar(valores.tipo));
    if (!tipo) { error(`Tipo de producto "${texto(valores.tipo)}" no válido (${TIPOS_PRODUCTO.join(', ')})`); continue; }
    const cita = texto(valores.cita);
    if (!cita) { error('Cita bibliográfica es obligatoria'); continue; }
    const anio = texto(valores.anio) ? Number(valores.anio) : null;
    if (anio !== null && (!Number.isInteger(anio) || anio < 1990 || anio > 2100)) { error(`Año "${texto(valores.anio)}" no válido`); continue; }
    const enlace = texto(valores.enlace) || null;
    if (enlace && enlace.length > 255) { error('El enlace admite hasta 255 caracteres'); continue; }

    const nombres = Object.entries(valores).filter(([k, v]) => k.startsWith('estudiante_') && texto(v)).map(([, v]) => texto(v));
    const encontrados = nombres.map((n) => ({ n, e: estudiante(cohorte.nombre, n) }));
    const faltan = encontrados.filter((x) => !x.e).map((x) => `"${x.n}"`);
    if (faltan.length) {
      error(`${faltan.join(', ')} no ${faltan.length === 1 ? 'está registrado' : 'están registrados'} en la promoción ${cohorte.nombre} (Gestión académica › Usuarios)`);
      continue;
    }
    const ids = [...new Set(encontrados.map((x) => x.e.id_estudiante))];

    await cliente.query('SAVEPOINT producto');
    try {
      const { rows: [p] } = await cliente.query(
        `INSERT INTO productos_investigacion (id_cohorte, tipo, cita, anio, enlace) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id_cohorte, tipo, cita) DO UPDATE SET anio = EXCLUDED.anio, enlace = EXCLUDED.enlace
         RETURNING id_producto, (xmax = 0) AS insertado`, [cohorte.id_cohorte, tipo, cita, anio, enlace]);
      if (ids.length) {
        await cliente.query('DELETE FROM producto_estudiantes WHERE id_producto = $1', [p.id_producto]);
        await cliente.query('INSERT INTO producto_estudiantes (id_producto, id_estudiante) SELECT $1, unnest($2::uuid[])', [p.id_producto, ids]);
        await cliente.query(
          `UPDATE productos_investigacion SET estudiantes = (SELECT string_agg(apellidos || ' ' || nombres, ', ' ORDER BY apellidos, nombres)
             FROM usuarios WHERE id_usuario = ANY($2::uuid[])) WHERE id_producto = $1`, [p.id_producto, ids]);
      }
      if (tipo === 'Tesis') {
        const { rows: [{ n }] } = await cliente.query('SELECT COUNT(*)::int AS n FROM producto_estudiantes WHERE id_producto = $1', [p.id_producto]);
        if (n === 0) throw new Error('La tesis debe registrarse con al menos un estudiante de su promoción');
        conTesis.add(cohorte.id_cohorte);
      }
      await cliente.query('RELEASE SAVEPOINT producto');
      if (p.insertado) cuenta.insertados += 1;
      else cuenta.actualizados += 1;
    } catch (err) {
      await cliente.query('ROLLBACK TO SAVEPOINT producto');
      error(err.detail || err.message);
    }
  }
  for (const idCohorte of conTesis) await sincronizarGraduados(cliente, idCohorte);
  return cuenta;
};

module.exports = { HOJA, listar, definicion, guardar };
