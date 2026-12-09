// RF-ADM-01/02 — Importación masiva desde Excel.
// Formatos: libro histórico "Estadísticas MaIE" o plantilla oficial (.xlsx); sin CSV (decisión del usuario, 2026-12-09).
// RF-ADM-03 — Informe PDF de gastos de la Oficina de Presupuesto (PSP-GEF-FR-03): actualiza el corte de la promoción.
// Todo se guarda en UNA transacción: si alguna fila tiene errores no se guarda nada.
const path = require('path');
const ExcelJS = require('exceljs');
const db = require('../../../config/db');
const ApiError = require('../../../utils/ApiError');
const { validarFila } = require('../../../shared/crud/campos');
const { RECURSOS, porId } = require('../recursos/recursos.definicion');
const repositorios = require('../recursos/recursos.repository');
const { leerEstadisticas } = require('./lectorEstadisticas');
const { esPlantilla, leerPlantilla } = require('./lectorPlantilla');
const { leerGastosPdf } = require('./lectorGastosPdf');
const asignacion = require('./asignacionDocente');
const beneficiosEstudiante = require('./beneficiosEstudiante');
const productosEstudiantes = require('./productosEstudiantes');
const referencia = require('./estudiantesReferencia');

// Hojas de la plantilla que no son recursos (cada módulo exporta HOJA y guardar), en orden de guardado.
const HOJAS_ESPECIALES = [productosEstudiantes, asignacion, beneficiosEstudiante];

// Recursos que se pueden importar (la tabla de parámetros se alimenta aparte).
const IMPORTABLES = RECURSOS.filter((r) => r.id !== 'parametros');

class Simulacion extends Error {
  constructor(resultado) {
    super('simulacion');
    this.resultado = resultado;
  }
}

const leerArchivo = async (file) => {
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(file.buffer);
  } catch {
    throw ApiError.badRequest('No se pudo leer el archivo .xlsx (¿está dañado o protegido?)');
  }
  return esPlantilla(libro)
    ? { formato: 'plantilla', ...leerPlantilla(libro, [...IMPORTABLES.filter((r) => r.enPlantilla !== false), ...HOJAS_ESPECIALES.map((h) => h.HOJA)]) }
    : { formato: 'estadisticas', ...leerEstadisticas(libro) };
};

// Inserta/actualiza una fila aislándola con un SAVEPOINT para poder seguir validando las demás.
const upsertFila = async (cliente, repositorio, valores) => {
  await cliente.query('SAVEPOINT fila');
  try {
    const r = await repositorio.upsert(valores, cliente);
    await cliente.query('RELEASE SAVEPOINT fila');
    return { ok: true, insertado: r.insertado };
  } catch (err) {
    await cliente.query('ROLLBACK TO SAVEPOINT fila');
    return { ok: false, mensaje: err.detail || err.message };
  }
};

const guardar = async (lectura, simular) => {
  const errores = [];
  const resumen = {};

  const ejecutar = async (cliente) => {
    for (const recurso of IMPORTABLES) {
      const filas = lectura.datos[recurso.id];
      if (!filas) continue;
      const cuenta = { hoja: recurso.hoja, filas: filas.length, insertados: 0, actualizados: 0 };
      resumen[recurso.id] = cuenta;

      // Las promociones se guardan primero, así que ya existen al resolver las demás hojas.
      const { rows } = await cliente.query('SELECT id_cohorte, nombre FROM cohortes');
      const idPorPromocion = new Map(rows.map((r) => [r.nombre.toUpperCase(), r.id_cohorte]));
      const campoCohorte = recurso.campos.find((c) => c.type === 'cohorte');
      // Columnas con lista de estudiantes (p. ej. «Pasantías detalladas»): el nombre debe ser de un estudiante
      // registrado en la promoción de la fila; se guarda tal como lo muestra la plataforma.
      const conEstudiante = recurso.campos.filter((c) => c.lista === 'estudiante');
      const estudiante = conEstudiante.length ? await referencia.buscador(cliente) : null;

      for (const { fila, hoja, promocion, valores } of filas) {
        const crudos = { ...valores };
        if (campoCohorte) {
          // Promoción vacía solo es válida si el campo es opcional (p. ej. «Contratos OPS»).
          const idCohorte = promocion ? idPorPromocion.get(promocion.toUpperCase()) : null;
          if (!idCohorte && (promocion || campoCohorte.required)) {
            errores.push({ hoja, fila, mensaje: `La promoción "${promocion ?? ''}" no existe en "Promociones y Estudiantes"` });
            continue;
          }
          crudos.id_cohorte = idCohorte;
        }
        let ajeno = false;
        for (const c of conEstudiante) {
          if (crudos[c.name] === undefined || crudos[c.name] === null || String(crudos[c.name]).trim() === '') continue;
          const e = estudiante(promocion ?? '', crudos[c.name]);
          if (!e) {
            errores.push({ hoja, fila, mensaje: `El estudiante "${String(crudos[c.name]).trim()}" no está registrado en la promoción "${promocion ?? ''}" (Gestión académica › Usuarios)` });
            ajeno = true;
          } else crudos[c.name] = e.nombre;
        }
        if (ajeno) continue;
        const { valores: limpios, errores: erroresFila } = validarFila(recurso.campos, crudos);
        if (erroresFila.length) {
          errores.push(...erroresFila.map((mensaje) => ({ hoja, fila, mensaje })));
          continue;
        }
        const r = await upsertFila(cliente, repositorios[recurso.id], limpios);
        if (!r.ok) errores.push({ hoja, fila, mensaje: r.mensaje });
        else if (r.insertado) cuenta.insertados++;
        else cuenta.actualizados++;
      }
    }

    // Asignación docente y beneficios por estudiante (solo plantilla): van después de las hojas, que
    // crean las promociones y los docentes que referencian.
    for (const especial of HOJAS_ESPECIALES) {
      const filas = lectura.datos[especial.HOJA.id];
      if (filas) resumen[especial.HOJA.id] = await especial.guardar(cliente, filas, errores, lectura.advertencias);
    }

    for (const p of lectura.parametros) {
      // Los parámetros son internos y no se editan (2026-12-08): el libro solo agrega los que falten
      // (p. ej. el SMMLV de un año aún no registrado); los registrados se conservan.
      const existe = await cliente.query('SELECT 1 FROM parametros_programa WHERE clave = $1', [p.clave]);
      if (existe.rowCount) {
        if (p.clave.startsWith('smmlv_')) {
          lectura.advertencias.push({
            hoja: 'Punto de equilibrio',
            fila: '—',
            mensaje: `Se conservó el ${p.clave.replace('smmlv_', 'SMMLV ')} registrado; el del libro (${p.valor}) no se importó.`,
          });
        }
        continue;
      }
      await repositorios.parametros.upsert(p, cliente);
    }

    const resultado = {
      formato: lectura.formato,
      simulacion: simular,
      resumen: Object.values(resumen),
      parametros: lectura.parametros.map((p) => p.clave),
      advertencias: lectura.advertencias,
      hojasFaltantes: lectura.hojasFaltantes,
    };
    if (errores.length) {
      throw ApiError.badRequest(
        `El archivo tiene ${errores.length} error(es); no se guardó ningún dato`,
        { ...resultado, errores },
      );
    }
    if (simular) throw new Simulacion(resultado); // fuerza el ROLLBACK
    return resultado;
  };

  try {
    return await db.withTransaction(ejecutar);
  } catch (err) {
    if (err instanceof Simulacion) return err.resultado;
    throw err;
  }
};

// Informe de gastos (PDF) → corte de «Presupuesto» de la promoción, como lo registra Coordinación en el libro:
// INGRESOS = apropiación definitiva, GASTOS = comprometido y SALDO CERTIFICADO = Por_CDP.
// Un informe por mes: si la promoción ya tiene un corte en ese mes se actualiza (conserva su fecha);
// si no, se crea con el último día del mes. La distribución del saldo se deja vacía para que se
// calcule con los porcentajes de Parámetros sobre el saldo nuevo.
const DISTRIBUCION = ['transferencia_central', 'transferencia_viis', 'fondo_investigaciones', 'unidad_academica'];
const CAMBIOS = [
  { campo: 'ingresos', etiqueta: 'Ingresos (apropiación definitiva)' },
  { campo: 'gastos_comprometidos', etiqueta: 'Gastos (comprometido)' },
  { campo: 'saldo_certificado', etiqueta: 'Saldo certificado (Por_CDP)' },
];

const importarGastosPdf = async (file, simular) => {
  const informe = await leerGastosPdf(file.buffer);
  const recurso = porId.presupuesto;
  const mm = String(informe.mes).padStart(2, '0');
  const periodo = `${informe.nombreMes} de ${informe.anio}`;

  const ejecutar = async (cliente) => {
    const { rows: [cohorte] } = await cliente.query(
      'SELECT id_cohorte, nombre FROM cohortes WHERE UPPER(nombre) = $1', [informe.promocion],
    );
    if (!cohorte) {
      throw ApiError.badRequest(`La promoción ${informe.promocion} del informe no existe en «Promociones y Estudiantes»`);
    }
    const { rows: cortes } = await cliente.query(
      'SELECT * FROM presupuesto_cohorte WHERE id_cohorte = $1 ORDER BY fecha_corte DESC', [cohorte.id_cohorte],
    );
    const anterior = cortes.find((c) => c.fecha_corte.startsWith(`${informe.anio}-${mm}`)) ?? null;
    const ultimoDia = new Date(Date.UTC(informe.anio, informe.mes, 0)).getUTCDate();
    const fechaCorte = anterior?.fecha_corte ?? `${informe.anio}-${mm}-${ultimoDia}`;

    const { valores, errores } = validarFila(recurso.campos, {
      id_cohorte: cohorte.id_cohorte,
      fecha_corte: fechaCorte,
      ingresos: informe.totales.definitiva,
      gastos_comprometidos: informe.totales.comprometido,
      saldo_certificado: informe.totales.por_cdp,
      ...Object.fromEntries(DISTRIBUCION.map((c) => [c, null])),
      observaciones: anterior?.observaciones || `Informe ${informe.codigo} de ${periodo} (${file.originalname})`,
    });
    if (errores.length) throw ApiError.badRequest('El informe tiene valores inválidos', { errores });

    const advertencias = [];
    const masReciente = cortes.find((c) => c.fecha_corte > fechaCorte);
    if (masReciente) {
      advertencias.push({
        hoja: 'Presupuesto',
        fila: cohorte.nombre,
        mensaje: `La promoción tiene un corte más reciente (${masReciente.fecha_corte}); los tableros seguirán mostrando ese.`,
      });
    }

    const r = simular ? { insertado: !anterior } : await repositorios.presupuesto.upsert(valores, cliente);
    return {
      formato: 'gastos-pdf',
      simulacion: simular,
      resumen: [{ hoja: 'Presupuesto', filas: 1, insertados: r.insertado ? 1 : 0, actualizados: r.insertado ? 0 : 1 }],
      parametros: [],
      advertencias,
      hojasFaltantes: [],
      informe: {
        codigo: informe.codigo,
        promocion: cohorte.nombre,
        periodo,
        impresion: informe.impresion,
        fecha_corte: fechaCorte,
        areas: informe.areas,
        cambios: CAMBIOS.map(({ campo, etiqueta }) => ({ campo, etiqueta, anterior: anterior?.[campo] ?? null, nuevo: valores[campo] })),
      },
    };
  };

  return simular ? ejecutar(db.pool) : db.withTransaction(ejecutar);
};

module.exports = {
  // POST /admin/importaciones — multipart "archivo" (.xlsx o .pdf); ?simular=true valida sin guardar.
  async importar({ file, query }) {
    if (!file) throw ApiError.badRequest('Adjunte un archivo .xlsx o .pdf en el campo "archivo"');
    if (path.extname(file.originalname).toLowerCase() === '.pdf') return importarGastosPdf(file, query.simular === 'true');
    const lectura = await leerArchivo(file);
    const totalFilas = Object.values(lectura.datos).reduce((s, f) => s + f.length, 0);
    if (totalFilas === 0) {
      throw ApiError.badRequest('No se encontraron datos para importar en el archivo', {
        hojasFaltantes: lectura.hojasFaltantes,
      });
    }
    return guardar(lectura, query.simular === 'true');
  },
};
