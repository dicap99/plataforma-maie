// Recursos tabulares del Módulo 1 (Procesos Administrativos), uno por hoja de "Estadísticas MaIE".
// Esta definición alimenta: API CRUD, validación, plantilla .xlsx, importación y las tablas del frontend.
//
// - llave: columnas que identifican el registro en la URL (/:k1/:k2)
// - campos: columnas editables, en el orden de la plantilla; la llave serial/uuid no se incluye
// - conflicto: restricción única usada al importar (por defecto, la llave)
// - rolesLectura / rolesEscritura: RBAC. Toda información financiera es solo de Coordinación (RNF-SEG-01).
// - nota: aviso que el frontend muestra sobre la tabla
// - reflejados: columnas que, en las promociones con registros en Gestión académica, se calculan desde ahí
//   (reportes/reflejo.js) y por eso no se editan en esas filas
// - omitibles: columnas que el PUT puede omitir para conservar lo guardado (por defecto, `reflejados`)
// - noEditable (en un campo): se muestra y se importa del libro, pero la API no lo crea ni lo modifica.
// - calculados: columnas de solo lectura que se derivan de otras tablas ({ name, label, sql } con alias t).
// - calculadaDesde: la hoja se calcula de otra (texto con la fuente); no va en la plantilla vacía, solo en la
//   exportación con datos y en la importación del histórico.
// - ayuda (en un campo): indicación que la plantilla muestra en la nota del encabezado.
// - lista (en un campo): lista desplegable de la plantilla (p. ej. 'estudiante': estudiantes registrados).
// - enPlantilla: false → la plantilla usa una hoja propia con el mismo nombre (importaciones/productosEstudiantes.js).
const { ROLES } = require('../../../utils/roles');

const { COORDINADOR, DOCENTE } = ROLES;
const SOLO_COORD = [COORDINADOR];
const ACADEMICO = [COORDINADOR, DOCENTE];

const cohorte = { name: 'id_cohorte', label: 'Promoción', type: 'cohorte', required: true };
// Tipos de producto en el orden de las columnas de «Producción científica» (reflejo.js).
const TIPOS_PRODUCTO = ['Artículo', 'Ponencia', 'Software', 'Prototipo', 'Tesis'];
const ORDEN_COHORTE = 'c.periodo_inicio, c.nombre';
const AYUDA_ESTUDIANTES = 'En las promociones con estudiantes registrados en Gestión académica la plataforma la calcula; diligénciela solo para el histórico.';
const AYUDA_DISTRIBUCION = 'Opcional: si se deja vacía, la plataforma la calcula con el porcentaje del programa sobre el saldo.';

const RECURSOS = [
  {
    id: 'cohortes',
    titulo: 'Promociones y estudiantes',
    hoja: 'Promociones y Estudiantes',
    requisito: 'RF-ADM-01',
    tabla: 'cohortes',
    categoria: 'academico',
    llave: ['id_cohorte'],
    conflicto: ['nombre'],
    ordenarPor: 't.periodo_inicio, t.nombre',
    reflejados: ['inscritos', 'matriculados', 'egresados', 'graduados'],
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    campos: [
      { name: 'nombre', label: 'Promoción', type: 'texto', required: true },
      { name: 'periodo_inicio', label: 'Inicio', type: 'periodo', required: true },
      { name: 'periodo_fin', label: 'Fin', type: 'periodo', required: true },
      { name: 'inscritos', label: 'Inscritos al I semestre', type: 'entero', required: true, ayuda: AYUDA_ESTUDIANTES },
      { name: 'matriculados', label: 'Matriculados al I semestre', type: 'entero', required: true, ayuda: AYUDA_ESTUDIANTES },
      { name: 'aprobados_sem1', label: 'Aprobaron I semestre', type: 'entero' },
      { name: 'aprobados_sem2', label: 'Aprobaron II semestre', type: 'entero' },
      { name: 'aprobados_sem3', label: 'Aprobaron III semestre', type: 'entero' },
      { name: 'egresados', label: 'Aprobaron IV semestre (egresados)', type: 'entero', ayuda: AYUDA_ESTUDIANTES },
      // No se edita (decisión del usuario, 2026-12-08): se calcula de las tesis registradas con sus estudiantes
      // (reflejo.js); el valor guardado es el histórico del libro para las promociones sin registros.
      { name: 'graduados', label: 'Graduados', type: 'entero', noEditable: true },
    ],
  },
  {
    id: 'punto-equilibrio',
    titulo: 'Punto de equilibrio',
    hoja: 'Punto de equilibrio',
    requisito: 'RF-ADM-03',
    tabla: 'cohorte_punto_equilibrio',
    categoria: 'financiero',
    llave: ['id_cohorte'],
    unirCohorte: true,
    ordenarPor: ORDEN_COHORTE,
    rolesLectura: SOLO_COORD,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'estudiantes_equilibrio', label: 'Estudiantes del punto de equilibrio', type: 'entero', required: true },
      { name: 'ingresos_proyectados', label: 'Ingresos/gastos proyectados (COP)', type: 'dinero', required: true },
    ],
  },
  {
    id: 'cohorte-semestres',
    titulo: 'Cursos y docentes por semestre',
    hoja: 'Cursos y Docentes',
    requisito: 'RF-ADM-01',
    tabla: 'cohorte_semestres',
    categoria: 'academico',
    llave: ['id_cohorte', 'semestre'],
    unirCohorte: true,
    ordenarPor: `${ORDEN_COHORTE}, t.semestre`,
    rolesLectura: ACADEMICO,
    // Nadie la edita: se calcula de los cursos asignados a los docentes (reflejo.js); las filas
    // guardadas son el histórico del libro para promociones sin cursos registrados.
    rolesEscritura: [],
    calculadaDesde: '«Asignación docente»',
    nota: 'Se calcula sola con los cursos que Coordinación registra a cada docente (Gestión académica › Usuarios › Cursos). '
      + 'Los semestres sin cursos registrados muestran el histórico del libro «Estadísticas MaIE».',
    campos: [
      cohorte,
      { name: 'semestre', label: 'Semestre', type: 'semestre', required: true },
      { name: 'n_cursos', label: 'N.° cursos', type: 'entero', required: true },
      { name: 'docentes_udenar', label: 'Docentes invitados UDENAR', type: 'entero', required: true },
      { name: 'docentes_externos', label: 'Docentes invitados externos', type: 'entero', required: true },
    ],
  },
  {
    id: 'docentes',
    titulo: 'Docentes',
    hoja: 'Docentes UDENAR-EXTERNOS',
    requisito: 'RF-ADM-06',
    tabla: 'docentes_perfil',
    categoria: 'academico',
    llave: ['id_docente'],
    conflicto: ['nombre_completo'],
    ordenarPor: 't.afiliacion DESC, t.nombre_completo',
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    campos: [
      // `deCuenta`: en un perfil con cuenta el nombre sale de Usuarios (nombres y apellidos) y aquí no se edita.
      { name: 'nombre_completo', label: 'Docente', type: 'texto', required: true, deCuenta: true },
      { name: 'formacion_profesional', label: 'Formación profesional', type: 'texto', multilinea: true },
      { name: 'campo_formacion', label: 'Campo de formación', type: 'texto' },
      { name: 'afiliacion', label: 'Afiliación', type: 'enum', options: ['UDENAR', 'EXTERNO'], required: true },
      { name: 'departamento', label: 'Departamento o unidad', type: 'texto' },
      { name: 'universidad', label: 'Universidad (externos)', type: 'texto' },
      { name: 'vinculacion_tipo', label: 'Tipo de vinculación', type: 'texto' },
      { name: 'linea_investigacion', label: 'Línea de investigación', type: 'texto' },
      { name: 'grupo_investigacion', label: 'Grupo de investigación', type: 'texto' },
      { name: 'enlace_perfil', label: 'Enlace a perfil', type: 'texto' },
    ],
    // Cursos y componentes salen de las asignaciones del docente (curso_docentes).
    calculados: [
      {
        name: 'cursos_asignados',
        label: 'Cursos en los que participa',
        sql: `(SELECT string_agg(DISTINCT cl.nombre, ', ' ORDER BY cl.nombre)
               FROM curso_docentes cd JOIN cursos o ON o.id_curso = cd.id_curso JOIN clases cl ON cl.id_clase = o.id_clase
               WHERE cd.id_docente = t.id_docente)`,
      },
      {
        name: 'componentes_apoya',
        label: 'Componentes de formación que apoya',
        sql: `(SELECT string_agg(DISTINCT m.nombre, ', ' ORDER BY m.nombre)
               FROM curso_docentes cd JOIN cursos o ON o.id_curso = cd.id_curso
               JOIN cursos_catalogo k ON k.id_catalogo = o.id_catalogo JOIN modulos_curriculares m ON m.id_modulo = k.id_modulo
               WHERE cd.id_docente = t.id_docente)`,
      },
    ],
  },
  {
    id: 'presupuesto',
    titulo: 'Presupuesto por promoción',
    hoja: 'Presupuesto',
    requisito: 'RF-ADM-03',
    tabla: 'presupuesto_cohorte',
    categoria: 'financiero',
    llave: ['id_presupuesto'],
    conflicto: ['id_cohorte', 'fecha_corte'],
    unirCohorte: true,
    ordenarPor: `t.fecha_corte DESC, ${ORDEN_COHORTE}`,
    rolesLectura: SOLO_COORD,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'fecha_corte', label: 'Fecha de corte', type: 'fecha', required: true },
      { name: 'ingresos', label: 'Ingresos', type: 'dinero', required: true },
      { name: 'gastos_comprometidos', label: 'Gastos (comprometido)', type: 'dinero', required: true },
      { name: 'saldo_certificado', label: 'Saldo certificado Oficina de Presupuesto', type: 'dinero' },
      { name: 'transferencia_central', label: 'Transferencias Central', type: 'dinero', ayuda: AYUDA_DISTRIBUCION },
      { name: 'transferencia_viis', label: 'Transferencias VIIS', type: 'dinero', ayuda: AYUDA_DISTRIBUCION },
      { name: 'fondo_investigaciones', label: 'Fondo de Investigaciones', type: 'dinero', ayuda: AYUDA_DISTRIBUCION },
      { name: 'unidad_academica', label: 'Unidad Académica', type: 'dinero', ayuda: AYUDA_DISTRIBUCION },
      { name: 'observaciones', label: 'Observaciones', type: 'texto', multilinea: true },
    ],
  },
  {
    id: 'pregrado',
    titulo: 'Estudiantes de pregrado',
    hoja: 'Estudiantes Pregrado',
    requisito: 'RF-ADM-01',
    tabla: 'pregrado_periodo',
    calculadaDesde: 'la matrícula académica y financiera de pregrado (Gestión académica)',
    categoria: 'financiero',
    llave: ['id_cohorte', 'periodo'],
    unirCohorte: true,
    ordenarPor: `${ORDEN_COHORTE}, t.periodo`,
    rolesLectura: SOLO_COORD,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'periodo', label: 'Periodo', type: 'periodo', required: true },
      { name: 'estudiantes', label: 'Estudiantes', type: 'entero', required: true },
      { name: 'inscripciones', label: 'Total inscripciones', type: 'entero', required: true },
      { name: 'ingreso', label: 'Ingreso (COP)', type: 'dinero', required: true },
    ],
  },
  {
    id: 'transferencias',
    titulo: 'Transferencias Vicerrectoría Académica',
    hoja: 'Transferencias ViceAcad',
    requisito: 'RF-ADM-03',
    tabla: 'transferencias_periodo',
    categoria: 'financiero',
    llave: ['periodo'],
    ordenarPor: 't.periodo',
    rolesLectura: SOLO_COORD,
    rolesEscritura: SOLO_COORD,
    campos: [
      { name: 'periodo', label: 'Periodo', type: 'periodo', required: true },
      { name: 'n_docentes', label: 'N.° docentes', type: 'entero', required: true },
      { name: 'valor', label: 'Valor transferido', type: 'dinero', required: true },
    ],
  },
  {
    id: 'contrataciones',
    titulo: 'Contrataciones OPS',
    hoja: 'Contrataciones',
    requisito: 'RF-ADM-03',
    tabla: 'contrataciones_periodo',
    categoria: 'financiero',
    llave: ['periodo'],
    ordenarPor: 't.periodo',
    // Los periodos con contratos en «Contratos OPS» calculan estas columnas (reflejo.js).
    reflejados: ['n_ops', 'valor'],
    calculadaDesde: '«Contratos OPS»',
    nota: 'Los periodos con contratos registrados en «Contratos OPS» se calculan de ahí; los demás conservan el histórico del libro.',
    rolesLectura: SOLO_COORD,
    rolesEscritura: SOLO_COORD,
    campos: [
      { name: 'periodo', label: 'Periodo', type: 'periodo', required: true },
      { name: 'promociones', label: 'Promociones', type: 'texto' },
      { name: 'n_ops', label: 'N.° OPS', type: 'entero', required: true },
      { name: 'valor', label: 'Valor OPS', type: 'dinero', required: true },
    ],
  },
  {
    // Registro interno con nombres (asesoría del 20-oct-2026); reflejo.js deriva de aquí la hoja
    // «Contrataciones» de cada periodo con contratos. Las gráficas solo muestran cifras.
    id: 'contratos-ops',
    titulo: 'Contratos OPS',
    hoja: 'Contratos OPS',
    requisito: 'RF-ADM-03',
    tabla: 'contratos_ops',
    categoria: 'financiero',
    llave: ['id_contrato'],
    conflicto: ['periodo', 'contratista', 'objeto'],
    // Sin promoción (decisión del usuario, 2026-12-08): la columna contratos_ops.id_cohorte queda sin uso.
    ordenarPor: 't.periodo, t.contratista, t.objeto',
    rolesLectura: SOLO_COORD,
    rolesEscritura: SOLO_COORD,
    campos: [
      { name: 'periodo', label: 'Periodo', type: 'periodo', required: true },
      { name: 'contratista', label: 'Contratista', type: 'texto', required: true },
      { name: 'objeto', label: 'Objeto (curso o actividad)', type: 'texto', required: true },
      { name: 'numero_contrato', label: 'N.° de contrato', type: 'texto' },
      { name: 'fecha_inicio', label: 'Fecha de inicio', type: 'fecha' },
      { name: 'fecha_fin', label: 'Fecha de terminación', type: 'fecha' },
      { name: 'valor', label: 'Valor (COP)', type: 'dinero', required: true },
    ],
  },
  {
    id: 'beneficios',
    titulo: 'Beneficios',
    hoja: 'Beneficios',
    requisito: 'RF-ADM-01',
    tabla: 'cohorte_beneficios',
    categoria: 'academico',
    llave: ['id_cohorte'],
    unirCohorte: true,
    ordenarPor: ORDEN_COHORTE,
    reflejados: ['becas_100', 'becas_hora_catedra', 'becas_sintraunicol'],
    calculadaDesde: '«Beneficios por estudiante»',
    // Si la promoción registra beneficios por semestre, asistentes y ayudantes también se calculan (reflejo.js),
    // así que el PUT también puede omitirlos para conservar su histórico.
    omitibles: ['becas_100', 'becas_hora_catedra', 'becas_sintraunicol', 'asistentes_investigacion', 'ayudantes_docencia'],
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'becas_100', label: 'Becas 100%', type: 'entero', required: true },
      { name: 'becas_hora_catedra', label: 'Becas docentes hora cátedra UDENAR', type: 'entero', required: true },
      { name: 'becas_sintraunicol', label: 'Becas SINTRAUNICOL', type: 'entero', required: true },
      { name: 'asistentes_investigacion', label: 'Asistentes de investigación', type: 'entero', required: true },
      { name: 'ayudantes_docencia', label: 'Ayudantes de docencia', type: 'entero', required: true },
    ],
  },
  {
    id: 'produccion',
    titulo: 'Producción científica',
    hoja: 'Producción Científica',
    requisito: 'RF-ADM-04',
    tabla: 'cohorte_produccion',
    categoria: 'academico',
    llave: ['id_cohorte'],
    unirCohorte: true,
    ordenarPor: ORDEN_COHORTE,
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    reflejados: ['articulos', 'ponencias', 'software', 'prototipos', 'tesis', 'detalles'],
    calculadaDesde: '«Productos de investigación»',
    campos: [
      cohorte,
      { name: 'articulos', label: 'Artículos', type: 'entero', required: true },
      { name: 'ponencias', label: 'Ponencias', type: 'entero', required: true },
      { name: 'software', label: 'Software', type: 'entero', required: true },
      { name: 'prototipos', label: 'Prototipos', type: 'entero', required: true },
      { name: 'tesis', label: 'Tesis', type: 'entero', required: true },
      { name: 'detalles', label: 'Detalles (lista de productos)', type: 'texto', multilinea: true },
    ],
  },
  {
    // Un registro por producto (reunión de avances del 20-oct-2026); reflejo.js deriva de aquí los conteos
    // de «Producción científica» de cada promoción con productos registrados.
    id: 'productos',
    titulo: 'Productos de investigación',
    hoja: 'Productos de investigación',
    requisito: 'RF-ADM-04',
    tabla: 'productos_investigacion',
    categoria: 'academico',
    llave: ['id_producto'],
    conflicto: ['id_cohorte', 'tipo', 'cita'],
    enPlantilla: false,
    unirCohorte: true,
    ordenarPor: `${ORDEN_COHORTE}, t.tipo, t.anio, t.cita`,
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'tipo', label: 'Tipo de producto', type: 'enum', options: TIPOS_PRODUCTO, required: true },
      { name: 'cita', label: 'Cita bibliográfica', type: 'texto', multilinea: true, mostrarEnTabla: true, required: true },
      { name: 'anio', label: 'Año', type: 'entero' },
      { name: 'estudiantes', label: 'Estudiantes participantes', type: 'texto' },
      { name: 'enlace', label: 'Enlace (DOI o URL)', type: 'texto' },
    ],
  },
  {
    id: 'pasantias',
    titulo: 'Pasantías',
    hoja: 'Pasantías',
    requisito: 'RF-ADM-04',
    tabla: 'cohorte_pasantias',
    categoria: 'academico',
    llave: ['id_cohorte'],
    unirCohorte: true,
    ordenarPor: ORDEN_COHORTE,
    reflejados: ['nacionales', 'internacionales'],
    calculadaDesde: '«Pasantías detalladas»',
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'nacionales', label: 'Pasantías nacionales', type: 'entero' },
      { name: 'internacionales', label: 'Pasantías internacionales', type: 'entero' },
    ],
  },
  {
    // Registro detallado por pasantía (asesoría del 25-nov-2026); reflejo.js calcula de aquí los conteos
    // de «Pasantías» para cada promoción con registros detallados.
    id: 'pasantias-detalle',
    titulo: 'Pasantías detalladas',
    hoja: 'Pasantías detalladas',
    requisito: 'RF-ADM-04',
    tabla: 'pasantias_detalle',
    categoria: 'academico',
    llave: ['id_pasantia'],
    conflicto: ['id_cohorte', 'tipo', 'estudiante', 'institucion', 'fecha_inicio'],
    unirCohorte: true,
    ordenarPor: `${ORDEN_COHORTE}, t.fecha_inicio DESC, t.estudiante`,
    rolesLectura: ACADEMICO,
    rolesEscritura: SOLO_COORD,
    campos: [
      cohorte,
      { name: 'tipo', label: 'Ámbito', type: 'enum', options: ['Nacional', 'Internacional'], required: true },
      // En la plantilla: nombre de un estudiante registrado en la promoción (lista desplegable, 2026-12-09).
      { name: 'estudiante', label: 'Estudiante', type: 'texto', required: true, lista: 'estudiante' },
      { name: 'institucion', label: 'Institución o entidad', type: 'texto', required: true },
      { name: 'fecha_inicio', label: 'Fecha de inicio', type: 'fecha', required: true },
      { name: 'fecha_fin', label: 'Fecha de finalización', type: 'fecha' },
      { name: 'tiene_soporte', label: '¿Tiene soporte?', type: 'booleano' },
      { name: 'soporte_detalle', label: 'Detalle del soporte', type: 'texto' },
    ],
  },
  {
    id: 'parametros',
    titulo: 'Parámetros del programa',
    hoja: 'Parámetros',
    requisito: 'RF-ADM-05',
    tabla: 'parametros_programa',
    categoria: 'financiero',
    llave: ['clave'],
    ordenarPor: 't.clave',
    // Solo internos (decisión del usuario, 2026-12-08): se consultan en la BD y no se editan desde la
    // plataforma; los créditos obligatorios (PEP) y el plazo de titulación se muestran en el Panel general.
    rolesLectura: SOLO_COORD,
    rolesEscritura: [],
    campos: [
      { name: 'clave', label: 'Clave', type: 'texto', required: true },
      { name: 'valor', label: 'Valor', type: 'numero', required: true },
      { name: 'descripcion', label: 'Descripción', type: 'texto' },
    ],
  },
];

const porId = Object.fromEntries(RECURSOS.map((r) => [r.id, r]));

// Metadatos que se exponen al frontend (sin nombres de tablas ni SQL).
const metadatos = (rol) =>
  RECURSOS.filter((r) => r.rolesLectura.includes(rol)).map((r) => ({
    id: r.id,
    titulo: r.titulo,
    hoja: r.hoja,
    requisito: r.requisito,
    llave: r.llave,
    editable: r.rolesEscritura.includes(rol),
    campos: [...r.campos, ...(r.calculados ?? []).map(({ name, label }) => ({ name, label, type: 'texto', calculado: true }))],
    categoria: r.categoria,
    reflejados: r.reflejados ?? [],
    nota: r.nota,
  }));

module.exports = { RECURSOS, porId, metadatos, TIPOS_PRODUCTO };
