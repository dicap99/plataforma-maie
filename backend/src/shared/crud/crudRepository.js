// Repositorio genérico para tablas de un recurso declarativo.
// Los nombres de tabla/columna provienen de la definición del recurso (constantes del código),
// nunca de la petición; los valores siempre van parametrizados.
const db = require('../../config/db');

const id = (nombre) => `"${nombre.replace(/"/g, '""')}"`;

const crudRepository = (recurso) => {
  const { tabla, llave, campos, conflicto = llave, ordenarPor, unirCohorte, calculados = [], reflejados = [], omitibles = reflejados } = recurso;
  const columnas = campos.map((c) => c.name);
  // Campos `noEditable`: solo los escribe la importación del libro (upsert); crear y actualizar los ignoran.
  const bloqueadas = new Set(campos.filter((c) => c.noEditable).map((c) => c.name));
  const editables = columnas.filter((c) => !bloqueadas.has(c));
  const noLlave = editables.filter((c) => !llave.includes(c));
  const whereLlave = llave.map((k, i) => `t.${id(k)} = $${i + 1}`).join(' AND ');

  const extra = calculados.map((c) => `, ${c.sql} AS ${id(c.name)}`).join('');
  const select = unirCohorte
    // LEFT JOIN: en algunas hojas la promoción es opcional (p. ej. «Contratos OPS»).
    ? `SELECT t.*, c.nombre AS cohorte${extra} FROM ${id(tabla)} t LEFT JOIN cohortes c ON c.id_cohorte = t.id_cohorte`
    : `SELECT t.*${extra} FROM ${id(tabla)} t`;

  // Recarga el registro con el mismo formato que list() (p. ej. con el nombre de la promoción).
  const recargar = async (fila, cliente) => {
    const { rows } = await (cliente ?? db).query(`${select} WHERE ${whereLlave}`, llave.map((k) => fila[k]));
    return rows[0] ?? null;
  };

  const valores = (datos, cols) =>
    cols.map((c) => {
      if (datos[c] !== undefined && datos[c] !== null) return datos[c];
      const campo = campos.find((x) => x.name === c);
      if (campo?.type === 'entero' && !campo.required && tabla === 'cohorte_pasantias') return 0;
      if (campo?.type === 'booleano' && !campo.required) return false;
      return datos[c] === undefined ? null : datos[c];
    });

  return {
    async list() {
      const { rows } = await db.query(`${select} ORDER BY ${ordenarPor}`);
      return rows;
    },

    async get(llaves) {
      const { rows } = await db.query(`${select} WHERE ${whereLlave}`, llaves);
      return rows[0] ?? null;
    },

    async create(datos, cliente) {
      const ph = editables.map((_, i) => `$${i + 1}`).join(', ');
      const { rows } = await (cliente ?? db).query(
        `INSERT INTO ${id(tabla)} (${editables.map(id).join(', ')}) VALUES (${ph}) RETURNING *`,
        valores(datos, editables),
      );
      return recargar(rows[0], cliente);
    },

    // PUT reemplaza el registro, salvo las columnas `omitibles` (por defecto, `reflejados`) que no vengan:
    // se conservan, porque son el histórico de las filas que se calculan desde Gestión académica.
    async update(llaves, datos) {
      const cols = noLlave.filter((c) => !(omitibles.includes(c) && datos[c] === undefined));
      // Todas las columnas omitidas (p. ej. una fila de «Contrataciones» calculada desde Contratos OPS):
      // no hay nada que actualizar; se devuelve el registro tal como está (o null si no existe).
      if (!cols.length) {
        const { rows } = await db.query(`${select} WHERE ${whereLlave}`, llaves);
        return rows[0] ?? null;
      }
      const sets = cols.map((c, i) => `${id(c)} = $${llave.length + i + 1}`).join(', ');
      const where = llave.map((k, i) => `${id(k)} = $${i + 1}`).join(' AND ');
      const { rows } = await db.query(
        `UPDATE ${id(tabla)} SET ${sets} WHERE ${where} RETURNING *`,
        [...llaves, ...valores(datos, cols)],
      );
      return rows[0] ? recargar(rows[0]) : null;
    },

    async remove(llaves) {
      const where = llave.map((k, i) => `${id(k)} = $${i + 1}`).join(' AND ');
      const { rowCount } = await db.query(`DELETE FROM ${id(tabla)} WHERE ${where}`, llaves);
      return rowCount > 0;
    },

    // Inserta o actualiza según la restricción única del recurso (usado por la importación).
    // Al actualizar solo toca las columnas presentes en `datos` (undefined = no venía en el origen y se
    // conserva). Devuelve { insertado } para el resumen de la carga.
    async upsert(datos, cliente) {
      const ph = columnas.map((_, i) => `$${i + 1}`).join(', ');
      const actualizables = columnas.filter((c) => !conflicto.includes(c) && !llave.includes(c) && datos[c] !== undefined);
      const accion = actualizables.length
        ? `DO UPDATE SET ${actualizables.map((c) => `${id(c)} = EXCLUDED.${id(c)}`).join(', ')}`
        : 'DO NOTHING';
      const { rows } = await (cliente ?? db).query(
        `INSERT INTO ${id(tabla)} (${columnas.map(id).join(', ')}) VALUES (${ph})
         ON CONFLICT (${conflicto.map(id).join(', ')}) ${accion}
         RETURNING (xmax = 0) AS insertado`,
        valores(datos, columnas),
      );
      return { insertado: rows[0]?.insertado ?? false };
    },
  };
};

module.exports = crudRepository;
