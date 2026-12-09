// RF-ADM-02 — Plantilla estándar .xlsx para importación masiva (sin celdas combinadas).
// Con ?datos=true incluye los registros actuales (sirve también como exportación a Excel).
const ExcelJS = require('exceljs');
const { RECURSOS, porId } = require('../recursos/recursos.definicion');
const repositorios = require('../recursos/recursos.repository');
const ApiError = require('../../../utils/ApiError');
const asignacion = require('../importaciones/asignacionDocente');
const beneficiosEstudiante = require('../importaciones/beneficiosEstudiante');
const productosEstudiantes = require('../importaciones/productosEstudiantes');
const referencia = require('../importaciones/estudiantesReferencia');
const db = require('../../../config/db');
const reflejo = require('../reportes/reflejo');

const IMPORTABLES = RECURSOS.filter((r) => r.id !== 'parametros');
// Hojas genéricas del libro (productos va en su hoja propia, con sus estudiantes vinculados).
const EN_LIBRO = IMPORTABLES.filter((r) => r.enPlantilla !== false);
// Plantilla vacía: solo lo que se diligencia. Las hojas calculadas de otra hoja y las columnas `noEditable`
// (p. ej. graduados, que salen de las tesis) se omiten; la exportación con datos sí las trae, con su origen.
const paraDiligenciar = (r) => ({ ...r, campos: r.campos.filter((c) => !c.noEditable) });
const COLOR_ENCABEZADO = 'FF0B3D6B';
const MAX_FILAS_VALIDACION = 500;

const AYUDA_TIPO = {
  periodo: 'Formato AAAA-A o AAAA-B (p. ej. 2024-A)',
  fecha: 'Fecha AAAA-MM-DD',
  cohorte: 'Nombre de la promoción (I, II, III…) tal como aparece en "Promociones y Estudiantes"',
  entero: 'Número entero ≥ 0',
  dinero: 'Valor en pesos, sin símbolos',
  semestre: 'Semestre 1 a 4',
  booleano: 'Valores: Sí, No',
  docente: 'Nombre completo del docente tal como aparece en "Docentes UDENAR-EXTERNOS"',
  estudiante: `Estudiante registrado en la promoción de la fila (Apellidos Nombres), de la hoja "${referencia.HOJA_ESTUDIANTES}"`,
};
const LISTAS = {
  cohorte: `'Promociones y Estudiantes'!$A$2:$A$${MAX_FILAS_VALIDACION}`,
  docente: `'Docentes UDENAR-EXTERNOS'!$A$2:$A$${MAX_FILAS_VALIDACION}`,
  estudiante: referencia.LISTA_ESTUDIANTES,
};

const letra = (n) => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

// `origenDe(fila)`: texto de la columna informativa «Origen» (solo hojas con reflejo, en la exportación).
const COLUMNA_ORIGEN = 'Origen (informativo)';

const hojaRecurso = (libro, recurso, filas, origenDe = null) => {
  const h = libro.addWorksheet(recurso.hoja, { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = [
    ...recurso.campos.map((c) => ({
      header: c.label,
      key: c.name,
      width: Math.min(Math.max(c.label.length + 4, c.multilinea ? 45 : 14), 60),
      style: c.type === 'dinero' ? { numFmt: '#,##0.00' } : c.type === 'fecha' ? { numFmt: 'yyyy-mm-dd' } : {},
    })),
    ...(origenDe ? [{ header: COLUMNA_ORIGEN, key: '__origen', width: 60 }] : []),
  ];

  const encabezado = h.getRow(1);
  recurso.campos.forEach((campo, i) => {
    const celda = encabezado.getCell(i + 1);
    celda.font = { bold: campo.required, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_ENCABEZADO } };
    celda.alignment = { wrapText: true, vertical: 'middle' };
    const ayuda = [campo.type === 'enum' ? `Valores: ${campo.options.join(', ')}` : AYUDA_TIPO[campo.type], campo.ayuda]
      .filter(Boolean).join('. ') || null;
    if (ayuda || campo.required) celda.note = [campo.required ? 'Obligatorio.' : '', ayuda ?? ''].join(' ').trim();
    if (campo.required) celda.value = `${campo.label} *`;
  });
  encabezado.height = 32;

  // Listas desplegables
  recurso.campos.forEach((campo, i) => {
    const col = letra(i + 1);
    let regla = null;
    if (campo.type === 'enum') regla = { type: 'list', formulae: [`"${campo.options.join(',')}"`] };
    if (campo.type === 'booleano') regla = { type: 'list', formulae: ['"Sí,No"'] };
    if (campo.type === 'semestre') regla = { type: 'whole', operator: 'between', formulae: [1, 4] };
    const lista = LISTAS[campo.lista ?? campo.type];
    if (lista) regla = { type: 'list', formulae: [lista] };
    if (!regla) return;
    h.dataValidations.add(`${col}2:${col}${MAX_FILAS_VALIDACION}`, {
      ...regla,
      allowBlank: !campo.required,
      showErrorMessage: true,
      error: `Valor no válido para "${campo.label}"`,
    });
  });

  for (const fila of filas) {
    h.addRow({
      ...Object.fromEntries(
        recurso.campos.map((c) => {
          if (c.type === 'cohorte') return [c.name, fila.cohorte];
          if (c.type === 'booleano') return [c.name, fila[c.name] ? 'Sí' : 'No'];
          if (c.type === 'fecha' && fila[c.name]) return [c.name, new Date(`${String(fila[c.name]).slice(0, 10)}T00:00:00Z`)];
          return [c.name, fila[c.name]];
        }),
      ),
      ...(origenDe ? { __origen: origenDe(fila) } : {}),
    });
  }
};

// Para cada hoja con reflejo, una función fila → texto de origen con las cifras que muestra la plataforma.
const origenesDeReflejo = async (datos) => {
  const combinado = await reflejo.aplicar(datos);
  const clave = (recurso, fila) => recurso.llave.map((k) => fila[k]).join('|');
  return Object.fromEntries(
    IMPORTABLES.filter((r) => r.reflejados?.length).map((recurso) => {
      const calculadas = new Map((combinado[recurso.id] ?? []).map((f) => [clave(recurso, f), f]));
      const origenDe = (fila) => {
        const f = calculadas.get(clave(recurso, fila));
        if (!f || f.origen !== 'gestion') return 'Registro histórico (la plataforma muestra estas cifras)';
        const columnas = f.reflejados ?? recurso.reflejados;
        const cifras = recurso.campos
          .filter((c) => columnas.includes(c.name) && !c.multilinea)
          .map((c) => `${c.label}: ${f[c.name] ?? '—'}`)
          .join('; ');
        return `Calculado desde Gestión académica; la plataforma muestra ${cifras}`;
      };
      return [recurso.id, origenDe];
    }),
  );
};

module.exports = {
  // Devuelve { nombreArchivo, buffer }
  async generar({ query }) {
    const conDatos = query.datos === 'true';
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Plataforma MaIE';
    libro.created = new Date();
    const datos = conDatos
      ? Object.fromEntries(await Promise.all(IMPORTABLES.map(async (r) => [r.id, await repositorios[r.id].list()])))
      : {};
    const origenes = conDatos ? await origenesDeReflejo(datos) : {};
    for (const recurso of EN_LIBRO) {
      if (conDatos) hojaRecurso(libro, recurso, datos[recurso.id] ?? [], origenes[recurso.id] ?? null);
      else if (!recurso.calculadaDesde) hojaRecurso(libro, paraDiligenciar(recurso), []);
    }
    const especial = (r) => (conDatos ? r : paraDiligenciar(r));
    const productos = conDatos ? await productosEstudiantes.listar() : [];
    hojaRecurso(libro, productosEstudiantes.definicion(productos), productos);
    hojaRecurso(libro, especial(await asignacion.definicion()), conDatos ? await asignacion.listar() : []);
    hojaRecurso(libro, especial(beneficiosEstudiante.BENEFICIOS_ESTUDIANTE), conDatos ? await beneficiosEstudiante.listar() : []);
    await referencia.hojaReferencia(libro, db, {
      font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_ENCABEZADO } },
    });
    const fecha = new Date().toISOString().slice(0, 10);
    return {
      nombreArchivo: conDatos ? `MaIE_datos_administrativos_${fecha}.xlsx` : 'MaIE_plantilla_importacion.xlsx',
      buffer: await libro.xlsx.writeBuffer(),
    };
  },

  // Exporta un único recurso tabular a Excel (.xlsx), aplicando el reflejo si corresponde (p. ej. Contratos OPS,
  // Contrataciones, Pasantías, Presupuesto, etc.).
  async exportarRecurso({ params }) {
    const recurso = porId[params.recurso];
    if (!recurso) throw ApiError.notFound('Recurso no encontrado');
    let filas = await repositorios[recurso.id].list();
    if (reflejo.RECURSOS_REFLEJADOS.includes(recurso.id) || recurso.id === 'contrataciones' || recurso.id === 'pregrado') {
      const todas = Object.fromEntries(await Promise.all(RECURSOS.map(async (r) => [r.id, await repositorios[r.id].list()])));
      const combinado = await reflejo.aplicar(todas);
      filas = combinado[recurso.id] ?? filas;
    }
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Plataforma MaIE';
    libro.created = new Date();
    const conCalculados = recurso.calculados?.length
      ? { ...recurso, campos: [...recurso.campos, ...recurso.calculados.map((c) => ({ name: c.name, label: c.label, type: 'texto' }))] }
      : recurso;
    const tieneOrigen = filas.some((f) => f.origen);
    hojaRecurso(libro, conCalculados, filas, tieneOrigen ? (f) => (f.origen === 'gestion' ? 'Calculado desde Gestión académica' : 'Registro histórico') : null);
    const fecha = new Date().toISOString().slice(0, 10);
    return {
      nombreArchivo: `MaIE_${recurso.id}_${fecha}.xlsx`,
      buffer: await libro.xlsx.writeBuffer(),
    };
  },
};
