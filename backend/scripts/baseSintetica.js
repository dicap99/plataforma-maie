#!/usr/bin/env node
// Base de datos sintética COMPLETA para revisar la plataforma (decisión del usuario, 2026-12-09), aparte de la
// base real: recrea `maie_db_sintetica` (init.sql + seed.sql) y la llena con cinco promociones coherentes entre sí,
// de modo que cada pantalla y cada campo tenga datos:
//   - Promociones I–IV terminadas (2021-A … 2025-B) y V en su III semestre en el periodo actual (2026-B).
//   - Docentes con cuenta y perfil completo; ofertas de todas las materias con su docente (o dos).
//   - Calificaciones de RA de todos los cursos (la calificación de 2026-B queda abierta).
//   - Evaluación docente (EE, EC y AE) cerrada y publicada en los periodos anteriores; 2026-B habilitada y sin
//     respuestas, para probarla con la promoción V y con estudiantes de pregrado.
//   - Beneficios por semestre, productos de investigación con sus estudiantes (las tesis gradúan), pasantías,
//     punto de equilibrio, cortes de presupuesto, transferencias, contratos OPS y matrícula financiera.
//   - Estudiantes de pregrado en cursos de periodos anteriores (con pago) y una lista para 2026-B en Excel
//     (formato de la plantilla de pregrado), que NO se carga: es para probar la importación.
// Los usuarios sintéticos comparten la contraseña MaIE-Sintetico-2026; la coordinación es la de seed.sql.
//   node scripts/baseSintetica.js [--salida <carpeta para el Excel de pregrado>]
// Usa la conexión de backend/.env cambiando solo el nombre de la base. Nunca toca maie_db.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const { crearPrng } = require('./sintetico/prng');
const { NOMBRES, APELLIDOS } = require('./sintetico/nombres');
const { nivelDeNota } = require('../src/modules/ra/rubrica');
const { asignacionesEstudiantes, unidadesDelPeriodo } = require('../src/modules/evalDocente/categorizacion');
const { huella } = require('../src/modules/evalDocente/anonimato');
const { becaPrincipal } = require('../src/utils/beneficios');
const env = require('../src/config/env');

const BD = 'maie_db_sintetica';
const DOMINIO = 'sintetico.maie.local';
const PASSWORD = 'MaIE-Sintetico-2026';
const ACTUAL = '2026-B';
const SEMILLA = 20261209;

const argumento = (n) => { const i = process.argv.indexOf(`--${n}`); return i === -1 ? undefined : process.argv[i + 1]; };
const urlDe = (bd) => { const u = new URL(env.databaseUrl); u.pathname = `/${bd}`; return u.toString(); };

// ---- Utilidades ------------------------------------------------------------------------------------------
const azar = crearPrng(SEMILLA);
const idx = (p) => Number(p.slice(0, 4)) * 2 + (p.endsWith('B') ? 1 : 0);
const per = (i) => `${Math.floor(i / 2)}-${i % 2 ? 'B' : 'A'}`;
const anioDe = (p) => Number(p.slice(0, 4));
const inicioPeriodo = (p) => `${anioDe(p)}-${p.endsWith('A') ? '02-01' : '08-01'}`;
const finPeriodo = (p) => `${anioDe(p)}-${p.endsWith('A') ? '06-30' : '12-15'}`;
const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const limitar = (x, a, b) => Math.min(b, Math.max(a, x));
const r2 = (x) => Math.round(x * 100) / 100;
const miles = (x) => Math.round(x / 1000) * 1000;
const SMMLV = { 2021: 908526, 2022: 1000000, 2023: 1160000, 2024: 1300000, 2025: 1423500, 2026: 1750905 };

const usados = new Set();
let consecutivo = 0;
const persona = (tipo) => {
  for (;;) {
    const nombres = azar.elegir(NOMBRES);
    const apellidos = `${azar.elegir(APELLIDOS)} ${azar.elegir(APELLIDOS)}`;
    const clave = `${nombres}|${apellidos}`;
    if (usados.has(clave) || new Set(nombres.split(' ')).size < nombres.split(' ').length || new Set(apellidos.split(' ')).size < 2) continue;
    usados.add(clave);
    consecutivo += 1;
    return {
      identificacion: `${tipo === 'D' ? '12' : '10'}${String(85000000 + consecutivo * 7919).slice(0, 8)}`,
      nombres,
      apellidos,
      email: `${sinTildes(nombres.split(' ')[0])}.${sinTildes(apellidos.split(' ')[0])}.${tipo.toLowerCase()}${consecutivo}@${DOMINIO}`,
      telefono: `+57 3${azar.entero(0, 2)}${azar.entero(0, 9)} ${azar.entero(100, 999)} ${azar.entero(1000, 9999)}`,
    };
  }
};

// ---- Docentes -------------------------------------------------------------------------------------------
const GRUPOS = ['Grupo de Investigación en Sistemas de Control y Automatización', 'Grupo de Telecomunicaciones y Señales',
  'Grupo de Energía y Sistemas de Potencia', 'Grupo de Inteligencia Computacional'];
const PERFILES = [
  // [afiliación, formación, campo, línea, grupo, departamento / universidad, vinculación]
  ['UDENAR', 'Ingeniero Electrónico; Magíster en Ingeniería Electrónica; Doctor en Ingeniería', 'Control automático', 'Automatización y Control', 0, 'Departamento de Electrónica', 'Tiempo completo'],
  ['UDENAR', 'Ingeniero Electrónico; Doctor en Ingeniería Eléctrica y Electrónica', 'Sistemas dinámicos', 'Automatización y Control', 0, 'Departamento de Electrónica', 'Tiempo completo'],
  ['UDENAR', 'Matemático; Magíster en Matemáticas; Doctor en Ciencias Matemáticas', 'Optimización', 'Machine Learning', 3, 'Departamento de Matemáticas y Estadística', 'Tiempo completo'],
  ['EXTERNO', 'Ingeniero Industrial; Doctor en Investigación de Operaciones', 'Optimización y teoría de juegos', 'Machine Learning', 3, 'Universidad del Valle', 'Docente invitado (OPS)'],
  ['UDENAR', 'Ingeniero Electrónico; Magíster en Ingeniería; Doctor en Ingeniería', 'Metodología de la investigación', 'Procesamiento de Señales', 1, 'Departamento de Electrónica', 'Tiempo completo'],
  ['UDENAR', 'Ingeniero Electrónico; Doctor en Ingeniería de Telecomunicaciones', 'Telecomunicaciones', 'Sistemas de Comunicaciones', 1, 'Departamento de Electrónica', 'Tiempo completo'],
  ['UDENAR', 'Ingeniero Electricista; Doctor en Ingeniería Eléctrica', 'Sistemas de potencia', 'Energía Eléctrica', 2, 'Departamento de Electrónica', 'Tiempo completo'],
  ['UDENAR', 'Ingeniero de Sistemas; Doctor en Ciencias de la Computación', 'Aprendizaje automático', 'Machine Learning', 3, 'Departamento de Sistemas', 'Tiempo completo'],
  ['UDENAR', 'Ingeniero Electrónico; Magíster en Energías Renovables', 'Energía solar fotovoltaica', 'Energía Eléctrica', 2, 'Departamento de Electrónica', 'Hora cátedra'],
  ['UDENAR', 'Ingeniero Mecatrónico; Doctor en Robótica', 'Robótica móvil', 'Robótica', 0, 'Departamento de Electrónica', 'Ocasional tiempo completo'],
  ['EXTERNO', 'Ingeniero Electrónico; Doctor en Ingeniería Automática', 'Control inteligente', 'Automatización y Control', 0, 'Universidad Nacional de Colombia, sede Manizales', 'Docente invitado (OPS)'],
  ['EXTERNO', 'Ingeniero de Telecomunicaciones; Doctor en Tecnologías de la Información y las Comunicaciones', 'Comunicaciones inalámbricas', 'Sistemas de Comunicaciones', 1, 'Universidad del Cauca', 'Docente invitado (OPS)'],
  ['EXTERNO', 'Ingeniero Electricista; Doctor en Ingeniería Eléctrica', 'Microrredes', 'Energía Eléctrica', 2, 'Universidad Tecnológica de Pereira', 'Docente invitado (OPS)'],
  ['EXTERNO', 'Ingeniero Electricista; Doctor en Sistemas de Energía', 'Redes inteligentes', 'Energía Eléctrica', 2, 'Universidad Politécnica de Valencia (España)', 'Docente invitado (OPS)'],
  ['EXTERNO', 'Ingeniero Electrónico; Doctor en Inteligencia Artificial', 'Aprendizaje por refuerzo', 'Machine Learning', 3, 'Universidad de los Andes', 'Docente invitado (OPS)'],
  ['EXTERNO', 'Ingeniero de Sistemas; Doctor en Visión por Computador', 'Aprendizaje profundo', 'Machine Learning', 3, 'Pontificia Universidad Javeriana, Cali', 'Docente invitado (OPS)'],
];
const docentes = PERFILES.map(([afiliacion, formacion, campo, linea, grupo, lugar, vinculacion], i) => {
  const p = persona('D');
  const nombre = `${p.nombres} ${p.apellidos}`;
  return {
    ...p, n: i + 1, nombre, afiliacion, formacion, campo, linea, grupo: GRUPOS[grupo], vinculacion,
    departamento: afiliacion === 'UDENAR' ? lugar : null, universidad: afiliacion === 'EXTERNO' ? lugar : null,
    enlace: `https://scienti.minciencias.gov.co/cvlac/visualizador/generarCurriculoCv.do?cod_rh=000${1500000 + i * 3571}`,
    // Calidad latente para la evaluación docente: el docente 9 queda por debajo (plan de mejoramiento).
    calidad: i === 8 ? -1.3 : azar.normal() * 0.5,
  };
});
const D = (n) => docentes[n - 1];

// Docentes posibles por clase (nombre de la clase de seed.sql).
const POR_CLASE = {
  'Sistemas Lineales de Múltiples Variables': [1, 2],
  Optimización: [3, 4],
  'Introducción a la Profundización': [5, 1],
  'Control Inteligente': [2, 11], 'Comunicaciones Inalámbricas': [6, 12], Microrredes: [7, 13],
  'Optimización Distribuida': [3], 'Procesos Estocásticos': [6], 'Smart Grids': [7, 14],
  'Reinforcement Learning': [8, 15], 'Ingeniería de RF': [6, 12], 'Sistemas Fotovoltaicos con Machine Learning': [9],
  Robótica: [10, 2], 'Aprendizaje Profundo': [8, 16], 'Teoría de Juegos': [3, 4],
  'Formulación de Proyectos de Investigación': [5, 9],
  'Tesis I': [1, 10], 'Redacción de Artículos Científicos': [9, 5], 'Tesis II': [1, 10],
};

// ---- Promociones ----------------------------------------------------------------------------------------
// Clases elegidas por promoción para los cursos con varias opciones; V ofrece dos electivas en su III semestre.
const PROMOCIONES = [
  { nombre: 'I', inicio: '2021-A', n: 10, inscrito: 1, retirado: 0, egresados: 1, opciones: { CP2: 'Control Inteligente', CP3: 'Optimización Distribuida', CE1: 'Reinforcement Learning', CE2: ['Robótica'] } },
  { nombre: 'II', inicio: '2022-A', n: 12, inscrito: 0, retirado: 1, egresados: 1, opciones: { CP2: 'Comunicaciones Inalámbricas', CP3: 'Procesos Estocásticos', CE1: 'Ingeniería de RF', CE2: ['Teoría de Juegos'] } },
  { nombre: 'III', inicio: '2023-A', n: 11, inscrito: 1, retirado: 0, egresados: 2, opciones: { CP2: 'Microrredes', CP3: 'Smart Grids', CE1: 'Sistemas Fotovoltaicos con Machine Learning', CE2: ['Aprendizaje Profundo', 'Robótica'] } },
  { nombre: 'IV', inicio: '2024-A', n: 12, inscrito: 0, retirado: 1, egresados: 6, opciones: { CP2: 'Control Inteligente', CP3: 'Optimización Distribuida', CE1: 'Reinforcement Learning', CE2: ['Aprendizaje Profundo'] } },
  { nombre: 'V', inicio: '2025-B', n: 10, inscrito: 1, retirado: 1, egresados: 0, opciones: { CP2: 'Microrredes', CP3: 'Smart Grids', CE1: 'Sistemas Fotovoltaicos con Machine Learning', CE2: ['Robótica', 'Aprendizaje Profundo'] } },
];
const actual = idx(ACTUAL);
const semestreEn = (h, p) => idx(p) - idx(h.inicio) + 1;

for (const h of PROMOCIONES) {
  h.fin = per(idx(h.inicio) + 3);
  h.terminada = idx(h.fin) < actual;
  h.estudiantes = Array.from({ length: h.n }, () => ({ ...persona('E'), theta: azar.normal(), delta: {}, beneficios: [] }));
  // Estado inicial: el último inscrito nunca se matriculó; el retirado deja la maestría al terminar el II semestre.
  h.estudiantes.forEach((e, i) => {
    e.estado = 'matriculado';
    e.hasta = 4; // último semestre que cursa
    if (i >= h.n - h.inscrito) { e.estado = 'inscrito'; e.hasta = 0; }
    else if (i >= h.n - h.inscrito - h.retirado) { e.estado = 'retirado'; e.hasta = 2; }
  });
  h.cursantes = h.estudiantes.filter((e) => e.hasta > 0);
  h.activos = h.estudiantes.filter((e) => e.hasta === 4);
  // Promociones terminadas: egresan los activos; los de tesis se gradúan (los últimos `egresados` aún no sustentan).
  if (h.terminada) h.activos.forEach((e, i) => { e.estado = i < h.activos.length - h.egresados ? 'graduado' : 'egresado'; });
}
const nombreEst = (e) => `${e.apellidos} ${e.nombres}`;

// ---- Ofertas (cursos) -----------------------------------------------------------------------------------
// catalogo y clases vienen de la BD; aquí se decide la clase y el docente de cada curso.
const planCursos = (catalogo) => {
  const cursos = [];
  for (const h of PROMOCIONES) {
    for (const k of catalogo) {
      const periodo = per(idx(h.inicio) + k.semestre - 1);
      if (idx(periodo) > actual) continue;
      const opcion = h.opciones[k.codigo.replace('MaIE-', '')] ?? null;
      const clases = Array.isArray(opcion) ? opcion : [opcion ?? k.clases[0].nombre];
      clases.forEach((clase, j) => {
        const pool = POR_CLASE[clase];
        const equipo = [azar.elegir(pool)];
        if (pool.length > 1 && azar.probabilidad(0.25)) equipo.push(pool.find((d) => d !== equipo[0]));
        // Con dos electivas en el semestre cada estudiante toma una.
        const cursan = h.cursantes.filter((e) => e.hasta >= k.semestre).filter((_, i) => clases.length === 1 || i % clases.length === j);
        cursos.push({ h, k, periodo, clase, docentes: equipo.map(D), estudiantes: cursan, pregrado: [] });
      });
    }
  }
  return cursos;
};

// ---- Productos de investigación ---------------------------------------------------------------------------
const TEMAS_TESIS = {
  'Automatización y Control': ['Control predictivo basado en modelo para un sistema de bombeo', 'Sintonización de controladores PID mediante algoritmos evolutivos', 'Control tolerante a fallas en un cuadricóptero'],
  'Sistemas de Comunicaciones': ['Asignación de espectro en redes 5G rurales', 'Diseño de antenas impresas para IoT en banda ISM', 'Estimación de canal con aprendizaje profundo en OFDM'],
  'Energía Eléctrica': ['Gestión de energía en una microrred aislada del Pacífico nariñense', 'Pronóstico de generación fotovoltaica con redes LSTM', 'Ubicación óptima de generación distribuida en redes de media tensión'],
  'Machine Learning': ['Detección de enfermedades del cultivo de papa con visión por computador', 'Aprendizaje por refuerzo para el despacho económico de energía', 'Clasificación de señales EEG con redes convolucionales'],
  Robótica: ['Navegación autónoma de un robot móvil en entornos agrícolas', 'Planeación de trayectorias para un brazo robótico de 6 GDL'],
};
const LINEAS = Object.keys(TEMAS_TESIS);
const REVISTAS = ['Revista Ingeniería e Investigación', 'Ingeniería y Ciencia', 'IEEE Latin America Transactions', 'Revista Facultad de Ingeniería', 'Energies', 'Sensors'];
const EVENTOS = ['Congreso Colombiano de Automática (CCAC)', 'IEEE ANDESCON', 'Congreso Internacional de Ingeniería Electrónica (CIIE)', 'IEEE Colombian Conference on Communications and Computing (COLCOM)'];
const iniciales = (e) => `${e.apellidos.split(' ')[0]}, ${e.nombres.split(' ').map((n) => `${n[0]}.`).join(' ')}`;
const autores = (lista) => lista.map(iniciales).join(', ').replace(/, ([^,]+, [^,]+)$/, ' y $1');

const productosDe = (h) => {
  const productos = [];
  const anioFin = anioDe(h.fin);
  const sustentan = h.activos.filter((e) => e.estado === 'graduado');
  // Tesis: una por graduado; en I y III una tesis se hizo en pareja.
  for (let i = 0; i < sustentan.length;) {
    const pareja = (h.nombre === 'I' || h.nombre === 'III') && i === 0 && sustentan.length > 1;
    const grupo = sustentan.slice(i, i + (pareja ? 2 : 1));
    i += grupo.length;
    const linea = azar.elegir(LINEAS);
    const anio = Math.min(anioDe(ACTUAL), anioFin + azar.entero(0, 1));
    const titulo = azar.elegir(TEMAS_TESIS[linea]);
    productos.push({
      tipo: 'Tesis', anio, estudiantes: grupo,
      cita: `${autores(grupo)} (${anio}). ${titulo} [Tesis de Maestría en Ingeniería Electrónica, Universidad de Nariño].`,
      enlace: `https://repositorio.sintetico.maie.local/tesis/${h.nombre.toLowerCase()}-${i}`,
    });
    grupo.forEach((e) => { e.fechaGrado = `${anio}-${azar.elegir(['03-20', '06-14', '09-26', '12-05'])}`; });
  }
  const investiga = idx(h.inicio) + 2 <= actual; // desde el III semestre
  if (!investiga) return productos;
  const autoresDe = () => azar.barajar(h.cursantes.filter((e) => e.hasta >= 3)).slice(0, azar.entero(1, 3));
  const anioProd = () => Math.min(anioDe(ACTUAL), anioDe(h.inicio) + azar.entero(1, 3));
  for (let i = 0; i < azar.entero(1, 3); i += 1) {
    const est = autoresDe(); const anio = anioProd();
    productos.push({ tipo: 'Artículo', anio, estudiantes: est,
      cita: `${autores(est)} (${anio}). ${azar.elegir(azar.elegir(Object.values(TEMAS_TESIS)))}: resultados experimentales. ${azar.elegir(REVISTAS)}, ${azar.entero(20, 45)}(${azar.entero(1, 4)}), ${azar.entero(10, 90)}-${azar.entero(91, 120)}.`,
      enlace: `https://doi.org/10.5555/maie.${h.nombre.toLowerCase()}.${anio}.${i + 1}` });
  }
  for (let i = 0; i < azar.entero(2, 3); i += 1) {
    const est = autoresDe(); const anio = anioProd();
    productos.push({ tipo: 'Ponencia', anio, estudiantes: est,
      cita: `${autores(est)} (${anio}). ${azar.elegir(azar.elegir(Object.values(TEMAS_TESIS)))}. Ponencia en ${azar.elegir(EVENTOS)}.`, enlace: null });
  }
  if (h.nombre !== 'II') {
    const est = autoresDe(); const anio = anioProd();
    productos.push({ tipo: 'Software', anio, estudiantes: est,
      cita: `${autores(est)} (${anio}). SimMaIE-${h.nombre}: herramienta de simulación para ${azar.elegir(['microrredes', 'controladores digitales', 'enlaces inalámbricos'])}. Registro de soporte lógico DNDA ${azar.entero(10, 13)}-${azar.entero(800, 999)}-${azar.entero(100, 499)}.`, enlace: null });
  }
  if (h.nombre !== 'I') {
    // Un prototipo sin estudiantes vinculados (producto de los docentes de la promoción).
    const anio = anioProd();
    productos.push({ tipo: 'Prototipo', anio, estudiantes: azar.probabilidad(0.5) ? autoresDe() : [],
      cita: `Prototipo de ${azar.elegir(['estación meteorológica IoT', 'inversor monofásico de 1 kW', 'robot móvil diferencial', 'sistema de monitoreo de calidad del agua'])} para la promoción ${h.nombre} (${anio}). Laboratorio de Electrónica, Universidad de Nariño.`, enlace: null });
  }
  return productos;
};

// ---- Beneficios y pasantías ---------------------------------------------------------------------------------
const PROYECTOS = ['Proyecto VIIS «Microrredes para zonas no interconectadas de Nariño»', 'Proyecto VIIS «Monitoreo IoT de cultivos andinos»',
  'Proyecto Minciencias «Robótica agrícola de bajo costo»', 'Proyecto VIIS «Pronóstico de demanda eléctrica con aprendizaje profundo»'];
const AYUDANTIAS = ['Circuitos Eléctricos I (pregrado)', 'Electrónica Digital (pregrado)', 'Señales y Sistemas (pregrado)', 'Laboratorio de Control (pregrado)'];
const asignarBeneficios = (h) => {
  const hastaSem = h.terminada ? 4 : semestreEn(h, ACTUAL);
  const candidatos = azar.barajar(h.cursantes);
  const becas = [['100', 2], ['hora_catedra', 1], ['sintraunicol', 1]];
  for (const [tipo, n] of becas) {
    for (const e of candidatos.splice(0, n)) {
      for (let s = 1; s <= Math.min(hastaSem, e.hasta); s += 1) e.beneficios.push({ semestre: s, tipo, detalle: null });
    }
  }
  // Un estudiante cambia de beca a mitad de la maestría (la beca principal es la de más semestres).
  const cambia = candidatos.shift();
  if (cambia) for (let s = 1; s <= Math.min(hastaSem, cambia.hasta); s += 1) cambia.beneficios.push({ semestre: s, tipo: s <= 1 ? 'sintraunicol' : '100', detalle: null });
  for (const e of azar.barajar(h.cursantes).slice(0, 3)) {
    const desde = azar.entero(2, 3);
    for (let s = desde; s <= Math.min(hastaSem, e.hasta); s += 1) e.beneficios.push({ semestre: s, tipo: 'asistente_investigacion', detalle: azar.elegir(PROYECTOS) });
  }
  for (const e of azar.barajar(h.cursantes).slice(0, 2)) {
    for (let s = 1; s <= Math.min(hastaSem, e.hasta, 2); s += 1) e.beneficios.push({ semestre: s, tipo: 'ayudante_docencia', detalle: azar.elegir(AYUDANTIAS) });
  }
};
const INSTITUCIONES = [['Nacional', 'Universidad del Valle'], ['Nacional', 'Universidad Nacional de Colombia, sede Medellín'], ['Nacional', 'CENSAT — Centro de investigación en energía'],
  ['Internacional', 'CINVESTAV (México)'], ['Internacional', 'Universidad Politécnica de Valencia (España)'], ['Internacional', 'Universidad de Chile']];
const pasantiasDe = (h) => {
  if (semestreEn(h, ACTUAL) < 3 && !h.terminada) return [];
  return azar.barajar(h.cursantes.filter((e) => e.hasta >= 3)).slice(0, azar.entero(2, 3)).map((e, i) => {
    const [tipo, institucion] = azar.elegir(INSTITUCIONES);
    const periodo = per(Math.min(actual, idx(h.inicio) + 2 + (i % 2)));
    const inicio = `${anioDe(periodo)}-${periodo.endsWith('A') ? '03' : '09'}-${String(azar.entero(1, 25)).padStart(2, '0')}`;
    const enCurso = idx(periodo) === actual && i === 0;
    const soporte = azar.probabilidad(0.7);
    return {
      tipo, estudiante: nombreEst(e), institucion, fecha_inicio: inicio,
      fecha_fin: enCurso ? null : `${anioDe(periodo)}-${periodo.endsWith('A') ? '05' : '11'}-${String(azar.entero(1, 28)).padStart(2, '0')}`,
      tiene_soporte: soporte, soporte_detalle: soporte ? azar.elegir(['Certificado de la institución anfitriona', 'Informe de pasantía aprobado por el tutor', 'Carta de aceptación y certificado']) : null,
    };
  });
};

// ---- Carga --------------------------------------------------------------------------------------------------
const recrear = async () => {
  if (!BD.endsWith('_sintetica')) throw new Error('Solo se recrea una base «…_sintetica» (nunca la real)');
  const admin = new Client({ connectionString: urlDe('postgres') });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${BD} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${BD}`);
  await admin.end();
  const c = new Client({ connectionString: urlDe(BD) });
  await c.connect();
  for (const f of ['init.sql', 'seed.sql']) await c.query(fs.readFileSync(path.join(__dirname, '..', '..', 'database', f), 'utf8'));
  return c;
};

const main = async () => {
  if (env.nodeEnv === 'production') throw new Error('No se crea la base sintética en producción');
  const c = await recrear();
  const q = async (sql, params) => (await c.query(sql, params)).rows;
  const hash = await bcrypt.hash(PASSWORD, 10);
  await c.query('BEGIN');

  // Catálogo sembrado.
  const catalogo = await q(`SELECT k.id_catalogo, k.codigo, k.semestre, json_agg(json_build_object('id_clase', cl.id_clase, 'nombre', cl.nombre) ORDER BY cl.codigo) AS clases
                            FROM cursos_catalogo k JOIN clases cl USING (id_catalogo) GROUP BY k.id_catalogo ORDER BY k.orden`);
  const claseId = new Map(catalogo.flatMap((k) => k.clases.map((cl) => [cl.nombre, { ...cl, id_catalogo: k.id_catalogo }])));
  const rasDe = new Map((await q('SELECT id_catalogo, array_agg(id_ra ORDER BY id_ra) AS ras FROM catalogo_ra GROUP BY id_catalogo')).map((r) => [r.id_catalogo, r.ras]));
  const criteriosDe = new Map((await q('SELECT id_ra, array_agg(id_criterio ORDER BY orden) AS ids FROM rubricas_criterios GROUP BY id_ra')).map((r) => [r.id_ra, r.ids]));
  const coordinador = (await q(`SELECT id_usuario FROM usuarios WHERE rol = 'coordinador' LIMIT 1`))[0].id_usuario;

  // Usuarios.
  const crearUsuario = async (p, rol) => {
    const [u] = await q(`INSERT INTO usuarios (identificacion, nombres, apellidos, email, password_hash, rol, telefono, debe_cambiar_password)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE) RETURNING id_usuario`, [p.identificacion, p.nombres, p.apellidos, p.email, hash, rol, p.telefono]);
    p.id = u.id_usuario;
  };
  for (const d of docentes) {
    await crearUsuario(d, 'docente');
    const [perfil] = await q(`INSERT INTO docentes_perfil (id_usuario, nombre_completo, formacion_profesional, campo_formacion, afiliacion, departamento,
                                universidad, vinculacion_tipo, linea_investigacion, grupo_investigacion, enlace_perfil)
                              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id_docente`,
    [d.id, d.nombre, d.formacion, d.campo, d.afiliacion, d.departamento, d.universidad, d.vinculacion, d.linea, d.grupo, d.enlace]);
    d.idDocente = perfil.id_docente;
  }

  // Promociones y estudiantes.
  const cursos = planCursos(catalogo.map((k) => ({ ...k, clases: k.clases })));
  for (const h of PROMOCIONES) {
    const [fila] = await q(`INSERT INTO cohortes (nombre, periodo_inicio, periodo_fin, inscritos, matriculados) VALUES ($1, $2, $3, $4, $5) RETURNING id_cohorte`,
      [h.nombre, h.inicio, h.fin, h.n, h.cursantes.length]);
    h.id = fila.id_cohorte;
    for (const e of h.estudiantes) await crearUsuario(e, 'estudiante');
    asignarBeneficios(h);
    h.productos = productosDe(h);
    h.pasantias = pasantiasDe(h);
    for (const e of h.estudiantes) {
      await c.query('INSERT INTO cohorte_estudiantes (id_cohorte, id_estudiante, estado, fecha_grado, beca) VALUES ($1, $2, $3, $4, $5)',
        [h.id, e.id, e.estado, e.fechaGrado ?? null, becaPrincipal(e.beneficios)]);
      for (const b of e.beneficios) {
        await c.query('INSERT INTO estudiante_beneficios (id_cohorte, id_estudiante, semestre, tipo, detalle) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
          [h.id, e.id, b.semestre, b.tipo, b.detalle]);
      }
    }
  }

  // Pregrado de periodos anteriores: estudiantes de otros programas en electivas y profundizaciones.
  const pregrado = Array.from({ length: 12 }, () => ({ ...persona('P'), cursos: [] }));
  for (const p of pregrado) await crearUsuario(p, 'estudiante');
  for (const cu of cursos) {
    if (idx(cu.periodo) >= actual || !['MaIE-CP2', 'MaIE-CP3', 'MaIE-CE1', 'MaIE-CE2'].includes(cu.k.codigo) || !azar.probabilidad(0.6)) continue;
    cu.pregrado = azar.barajar(pregrado).slice(0, azar.entero(1, 3)).map((p) => ({ p, estado: azar.probabilidad(0.08) ? 'retirado' : 'inscrito' }));
  }

  // Cursos, docentes, inscripciones y calificaciones de RA.
  let notas = 0;
  for (const cu of cursos) {
    const cl = claseId.get(cu.clase);
    const [fila] = await q('INSERT INTO cursos (id_clase, id_catalogo, id_cohorte, periodo) VALUES ($1, $2, $3, $4) RETURNING id_curso', [cl.id_clase, cl.id_catalogo, cu.h.id, cu.periodo]);
    cu.id = fila.id_curso;
    for (const d of cu.docentes) await c.query('INSERT INTO curso_docentes (id_curso, id_docente) VALUES ($1, $2)', [cu.id, d.idDocente]);
    for (const { p, estado } of cu.pregrado) await c.query('INSERT INTO curso_estudiantes_pregrado (id_curso, id_estudiante, estado) VALUES ($1, $2, $3)', [cu.id, p.id, estado]);
    for (const e of cu.estudiantes) {
      await c.query('INSERT INTO curso_estudiantes (id_curso, id_estudiante) VALUES ($1, $2)', [cu.id, e.id]);
      const filas = [];
      for (const ra of rasDe.get(cl.id_catalogo) ?? []) {
        if (!(ra in e.delta)) e.delta[ra] = azar.normal();
        for (const criterio of criteriosDe.get(ra)) {
          const nota = r2(limitar(3.7 + (ra === 4 ? -0.45 : 0) + 0.55 * e.theta + 0.3 * e.delta[ra] + 0.08 * cu.k.semestre + 0.3 * azar.normal(), 0, 5));
          filas.push([criterio, nota, nivelDeNota(nota)]);
        }
      }
      if (!filas.length) continue;
      await c.query(`INSERT INTO evaluaciones_ra_estudiante (id_curso, id_estudiante, id_criterio, id_docente, calificacion, nivel, fecha_evaluacion)
                     SELECT $1, $2, x.c, $3, x.n, x.v::tipo_nivel_logro, $7::timestamp FROM unnest($4::int[], $5::numeric[], $6::text[]) AS x(c, n, v)`,
      [cu.id, e.id, cu.docentes[0].id, filas.map((f) => f[0]), filas.map((f) => f[1]), filas.map((f) => f[2]), `${finPeriodo(cu.periodo)} 10:00`]);
      notas += filas.length;
    }
  }
  await c.query('INSERT INTO periodos_calificacion_ra (periodo, abierto, actualizado_por) VALUES ($1, TRUE, $2)', [ACTUAL, coordinador]);

  // Productos de investigación con sus estudiantes (las tesis dejan graduados a sus autores).
  let nProductos = 0;
  for (const h of PROMOCIONES) {
    for (const p of h.productos) {
      const [fila] = await q(`INSERT INTO productos_investigacion (id_cohorte, tipo, cita, anio, enlace, estudiantes) VALUES ($1, $2, $3, $4, $5, $6)
                             ON CONFLICT DO NOTHING RETURNING id_producto`,
      [h.id, p.tipo, p.cita, p.anio, p.enlace, p.estudiantes.length ? p.estudiantes.map(nombreEst).sort().join(', ') : null]);
      if (!fila) continue;
      nProductos += 1;
      for (const e of p.estudiantes) await c.query('INSERT INTO producto_estudiantes (id_producto, id_estudiante) VALUES ($1, $2)', [fila.id_producto, e.id]);
    }
    for (const x of h.pasantias) {
      await c.query(`INSERT INTO pasantias_detalle (id_cohorte, tipo, estudiante, institucion, fecha_inicio, fecha_fin, tiene_soporte, soporte_detalle)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
      [h.id, x.tipo, x.estudiante, x.institucion, x.fecha_inicio, x.fecha_fin, x.tiene_soporte, x.soporte_detalle]);
    }
  }

  // Matrícula financiera: posgrado por semestre cursado (en 2026-B algunos aún no pagan) y pregrado por curso.
  const valorSemestre = (p) => miles(5 * SMMLV[anioDe(p)]);
  for (const h of PROMOCIONES) {
    for (const e of h.cursantes) {
      for (let s = 1; s <= e.hasta; s += 1) {
        const periodo = per(idx(h.inicio) + s - 1);
        if (idx(periodo) > actual) break;
        const pendiente = idx(periodo) === actual && azar.probabilidad(0.3);
        await c.query(`INSERT INTO matriculas_financieras (id_estudiante, poblacion, id_cohorte, periodo, pagado, valor_pagado, fecha_pago, referencia, observaciones)
                       VALUES ($1, 'posgrado', $2, $3, $4, $5, $6, $7, $8)`,
        [e.id, h.id, periodo, !pendiente, pendiente ? 0 : valorSemestre(periodo), pendiente ? null : `${inicioPeriodo(periodo).slice(0, 8)}${String(azar.entero(5, 25)).padStart(2, '0')}`,
          pendiente ? null : `REC-${periodo.replace('-', '')}-${String(azar.entero(1, 999)).padStart(4, '0')}`,
          pendiente ? 'Acuerdo de pago en trámite con Tesorería' : (e.beneficios.some((b) => b.semestre === s && b.tipo === '100') ? 'Pago cubierto por la beca' : null)]);
      }
    }
  }
  const pagosPre = new Map();
  for (const cu of cursos) {
    for (const { p, estado } of cu.pregrado) {
      if (estado === 'retirado') continue;
      const k = `${p.id}|${cu.h.id}|${cu.periodo}`;
      if (pagosPre.has(k)) continue;
      pagosPre.set(k, true);
      await c.query(`INSERT INTO matriculas_financieras (id_estudiante, poblacion, id_cohorte, periodo, pagado, valor_pagado, fecha_pago, referencia)
                     VALUES ($1, 'pregrado', $2, $3, TRUE, $4, $5, $6)`,
      [p.id, cu.h.id, cu.periodo, miles(0.5 * SMMLV[anioDe(cu.periodo)]), `${inicioPeriodo(cu.periodo).slice(0, 8)}20`, `REC-P-${cu.periodo.replace('-', '')}-${String(pagosPre.size).padStart(3, '0')}`]);
    }
  }

  // Punto de equilibrio y cortes de presupuesto (la distribución se deja vacía en algunos cortes para que la calcule la plataforma).
  const pct = Object.fromEntries((await q('SELECT clave, valor::float8 AS valor FROM parametros_programa')).map((r) => [r.clave, r.valor]));
  for (const h of PROMOCIONES) {
    const proyectados = miles(h.cursantes.length * 4 * valorSemestre(h.inicio));
    await c.query('INSERT INTO cohorte_punto_equilibrio (id_cohorte, estudiantes_equilibrio, ingresos_proyectados) VALUES ($1, $2, $3)', [h.id, 8, proyectados]);
    const cerrados = Math.min(4, actual - idx(h.inicio) + 1);
    for (let s = 2; s <= cerrados; s += 2) {
      const periodo = per(idx(h.inicio) + s - 1);
      const [{ ingresos }] = await q(`SELECT COALESCE(SUM(valor_pagado), 0)::float8 AS ingresos FROM matriculas_financieras
                                      WHERE id_cohorte = $1 AND pagado AND periodo <= $2`, [h.id, periodo]);
      // La promoción II gasta más de lo que recauda en su último corte (alerta del panel).
      const gastos = miles(ingresos * (h.nombre === 'II' && s === 4 ? 1.08 : 0.55 + azar.siguiente() * 0.35));
      const saldo = ingresos - gastos;
      const distribuye = saldo > 0 && !(h.nombre === 'V');
      await c.query(`INSERT INTO presupuesto_cohorte (id_cohorte, fecha_corte, ingresos, gastos_comprometidos, saldo_certificado, transferencia_central,
                       transferencia_viis, fondo_investigaciones, unidad_academica, observaciones)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [h.id, finPeriodo(periodo), ingresos, gastos, saldo > 0 ? miles(saldo * 0.97) : 0,
        ...['pct_transferencia_central', 'pct_transferencia_viis', 'pct_fondo_investigaciones', 'pct_unidad_academica'].map((k) => (distribuye ? miles(saldo * pct[k] / 100) : null)),
        saldo < 0 ? 'Gastos de laboratorio y movilidad por encima del recaudo; se solicita adición presupuestal.' : `Corte del semestre ${s} de la promoción`]);
    }
  }

  // Transferencias a la Vicerrectoría Académica y contratos OPS de los docentes externos, por periodo.
  const periodos = [...new Set(cursos.map((cu) => cu.periodo))].sort((a, b) => idx(a) - idx(b));
  let nContrato = 0;
  for (const p of periodos) {
    const delPeriodo = cursos.filter((cu) => cu.periodo === p);
    const promociones = [...new Set(delPeriodo.map((cu) => cu.h.nombre))].join(', ');
    const udenar = new Set(delPeriodo.flatMap((cu) => cu.docentes.filter((d) => d.afiliacion === 'UDENAR').map((d) => d.n)));
    await c.query('INSERT INTO transferencias_periodo (periodo, promociones, n_docentes, valor) VALUES ($1, $2, $3, $4)',
      [p, promociones, udenar.size, udenar.size * miles(4.5 * SMMLV[anioDe(p)])]);
    const contratos = delPeriodo.flatMap((cu) => cu.docentes.filter((d) => d.afiliacion === 'EXTERNO').map((d) => ({ d, cu })));
    for (const { d, cu } of contratos) {
      nContrato += 1;
      await c.query(`INSERT INTO contratos_ops (periodo, id_cohorte, contratista, objeto, numero_contrato, fecha_inicio, fecha_fin, valor)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
      [p, cu.h.id, d.nombre, `Curso ${cu.clase} — promoción ${cu.h.nombre}`, `OPS-${anioDe(p)}-${String(100 + nContrato).padStart(4, '0')}`,
        inicioPeriodo(p), finPeriodo(p), miles(48 * 0.12 * SMMLV[anioDe(p)] * (cu.docentes.length > 1 ? 0.5 : 1))]);
    }
    if (p.endsWith('B')) {
      // Un contrato que no es de docencia (sin promoción ni número), cada año.
      await c.query(`INSERT INTO contratos_ops (periodo, contratista, objeto, valor) VALUES ($1, $2, $3, $4)`,
        [p, 'Apoyo administrativo de la coordinación (contratista sintético)', 'Apoyo a procesos de autoevaluación y registro calificado', miles(3 * SMMLV[anioDe(p)])]);
    }
  }

  // Hojas del libro histórico iguales a lo registrado (las calcula la plataforma; así no quedan filas «sin registro»).
  await c.query(`INSERT INTO contrataciones_periodo (periodo, promociones, n_ops, valor)
                 SELECT o.periodo, t.promociones, COUNT(*), SUM(o.valor) FROM contratos_ops o JOIN transferencias_periodo t USING (periodo) GROUP BY o.periodo, t.promociones`);
  await c.query(`INSERT INTO pregrado_periodo (id_cohorte, periodo, estudiantes, inscripciones, ingreso)
                 SELECT mf.id_cohorte, mf.periodo, COUNT(DISTINCT mf.id_estudiante), (SELECT COUNT(*) FROM curso_estudiantes_pregrado cp JOIN cursos cu USING (id_curso)
                   WHERE cu.id_cohorte = mf.id_cohorte AND cu.periodo = mf.periodo AND cp.estado <> 'retirado'), SUM(mf.valor_pagado)
                 FROM matriculas_financieras mf WHERE mf.poblacion = 'pregrado' GROUP BY mf.id_cohorte, mf.periodo`);
  await c.query(`INSERT INTO cohorte_beneficios (id_cohorte, becas_100, becas_hora_catedra, becas_sintraunicol, asistentes_investigacion, ayudantes_docencia)
                 SELECT h.id_cohorte, ${['100', 'hora_catedra', 'sintraunicol', 'asistente_investigacion', 'ayudante_docencia']
    .map((t) => `COUNT(DISTINCT b.id_estudiante) FILTER (WHERE b.tipo = '${t}')`).join(', ')}
                 FROM cohortes h LEFT JOIN estudiante_beneficios b USING (id_cohorte) GROUP BY h.id_cohorte`);
  await c.query(`INSERT INTO cohorte_produccion (id_cohorte, articulos, ponencias, software, prototipos, tesis)
                 SELECT h.id_cohorte, ${['Artículo', 'Ponencia', 'Software', 'Prototipo', 'Tesis'].map((t) => `COUNT(p.id_producto) FILTER (WHERE p.tipo = '${t}')`).join(', ')}
                 FROM cohortes h LEFT JOIN productos_investigacion p USING (id_cohorte) GROUP BY h.id_cohorte`);
  await c.query(`INSERT INTO cohorte_pasantias (id_cohorte, nacionales, internacionales)
                 SELECT h.id_cohorte, COUNT(p.*) FILTER (WHERE p.tipo = 'Nacional'), COUNT(p.*) FILTER (WHERE p.tipo = 'Internacional')
                 FROM cohortes h LEFT JOIN pasantias_detalle p USING (id_cohorte) GROUP BY h.id_cohorte`);
  // Avance por semestre de cada promoción (aprobados) y totales de la hoja «Promociones y Estudiantes».
  for (const h of PROMOCIONES) {
    const cerrado = (s) => idx(h.inicio) + s - 1 < actual;
    const aprob = (s) => (cerrado(s) ? h.cursantes.filter((e) => e.hasta >= s).length : null);
    const graduados = h.activos.filter((e) => e.estado === 'graduado').length;
    await c.query(`UPDATE cohortes SET aprobados_sem1 = $2, aprobados_sem2 = $3, aprobados_sem3 = $4, egresados = $5, graduados = $6 WHERE id_cohorte = $1`,
      [h.id, aprob(1), aprob(2), aprob(3), h.terminada ? h.activos.length : null, graduados]);
  }

  // Evaluación docente: periodos anteriores cerrados y publicados; 2026-B habilitada, sin respuestas.
  const preguntas = await q('SELECT id_pregunta, tipo_formulario::text AS tipo FROM evaluacion_preguntas WHERE activa ORDER BY id_pregunta');
  const preguntasDe = (t) => preguntas.filter((x) => x.tipo === t).map((x) => x.id_pregunta);
  const valorar = (qd) => {
    if (azar.probabilidad(0.03)) return 'NA';
    const x = 0.9 + 0.55 * qd + 0.45 * azar.normal();
    return x > 0.75 ? 'MA' : x > 0.05 ? 'A' : x > -0.6 ? 'I' : 'MI';
  };
  const COMENTARIOS = ['Buen curso, bien organizado.', 'Sería útil más práctica de laboratorio.', 'Excelente disposición del docente.',
    'Las evaluaciones fueron coherentes con lo visto.', 'Convendría entregar el plan del curso más temprano.', 'Faltó retroalimentación de las entregas.'];
  const porDocente = new Map(docentes.map((d) => [d.idDocente, d]));
  const responder = async (periodo, tipo, idDocente, idCohorte, poblacion, evaluador, calidad) => {
    const [r] = await q(`INSERT INTO evaluacion_respuestas (periodo, tipo_formulario, id_docente, id_cohorte, poblacion, id_evaluador, comentario, actualizado_en)
                         VALUES ($1, $2::tipo_formulario_eval, $3, $4, $5, $6, $7, $8) RETURNING id_respuesta`,
    [periodo, tipo, idDocente, idCohorte, tipo === 'EE' ? poblacion : null, evaluador,
      azar.probabilidad(tipo === 'EE' ? 0.3 : 0.15) ? azar.elegir(COMENTARIOS) : null, tipo === 'EE' ? null : `${finPeriodo(periodo)} 15:00`]);
    const ids = preguntasDe(tipo);
    await c.query(`INSERT INTO evaluacion_respuesta_items (id_respuesta, id_pregunta, valor)
                   SELECT $1, i, v::tipo_valoracion_058 FROM unnest($2::int[], $3::text[]) AS x(i, v)`, [r.id_respuesta, ids, ids.map(() => valorar(calidad))]);
  };
  const cuenta = { ee: 0, ec: 0, ae: 0 };
  for (const periodo of periodos) {
    const abierto = periodo === ACTUAL;
    const delPeriodo = cursos.filter((cu) => cu.periodo === periodo);
    const incluyePregrado = abierto || delPeriodo.some((cu) => cu.pregrado.length);
    const fin = finPeriodo(periodo);
    const apertura = abierto ? '2026-11-30' : `${fin.slice(0, 8)}01`;
    const cierre = abierto ? '2026-12-18' : `${fin.slice(0, 8)}${periodo.endsWith('A') ? '25' : '12'}`;
    await c.query(`INSERT INTO evaluacion_periodos (periodo, habilitada, incluye_pregrado, fecha_apertura, fecha_cierre, publicado, publicado_en, actualizado_por)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [periodo, abierto, incluyePregrado, apertura, cierre, !abierto, abierto ? null : `${fin} 18:00`, coordinador]);
    if (abierto) continue;
    const ofertas = delPeriodo.map((cu) => ({
      id_curso: cu.id, id_cohorte: cu.h.id, cohorte: cu.h.nombre, cohorte_inicio: cu.h.inicio, clase: cu.clase,
      docentes: cu.docentes.map((d) => ({ id_docente: d.idDocente, id_usuario: d.id, nombre: d.nombre, afiliacion: d.afiliacion })),
    }));
    const asignaciones = asignacionesEstudiantes({
      ofertas,
      posgrado: delPeriodo.flatMap((cu) => cu.estudiantes.map((e) => ({ id_curso: cu.id, id_estudiante: e.id, id_cohorte_estudiante: cu.h.id, estado_promocion: 'matriculado', activo: true }))),
      pregrado: delPeriodo.flatMap((cu) => cu.pregrado.map(({ p, estado }) => ({ id_curso: cu.id, id_estudiante: p.id, estado, activo: true }))),
      incluyePregrado,
    });
    for (const [estudiante, lista] of asignaciones) {
      for (const a of lista) {
        if (!azar.probabilidad(0.88)) continue; // algunos estudiantes no evalúan
        await c.query('INSERT INTO evaluacion_constancias (periodo, huella) VALUES ($1, $2)', [periodo, huella(env.evalSecreto, periodo, estudiante, a.id_docente)]);
        await responder(periodo, 'EE', a.id_docente, a.id_cohorte, a.poblacion, null, porDocente.get(a.id_docente).calidad);
        cuenta.ee += 1;
      }
    }
    for (const u of unidadesDelPeriodo(ofertas)) {
      const d = porDocente.get(u.id_docente);
      await responder(periodo, 'EC', u.id_docente, u.id_cohorte, null, coordinador, d.calidad + 0.3);
      cuenta.ec += 1;
      if (azar.probabilidad(0.85)) { await responder(periodo, 'AE', u.id_docente, u.id_cohorte, null, d.id, d.calidad + 0.8); cuenta.ae += 1; }
    }
  }

  await c.query('COMMIT');

  // Lista de pregrado para 2026-B (no se carga): formato de la plantilla de pregrado, cursos de la promoción V.
  const v = PROMOCIONES.find((h) => h.nombre === 'V');
  const ofertasV = cursos.filter((cu) => cu.h === v && cu.periodo === ACTUAL);
  const nuevos = Array.from({ length: 8 }, () => persona('P'));
  const repiten = pregrado.slice(0, 2); // ya tienen cuenta: la importación los reconoce por el correo
  const electivas = ofertasV.filter((cu) => cu.k.codigo === 'MaIE-CE2');
  const ci1 = ofertasV.find((cu) => cu.k.codigo === 'MaIE-CI1');
  const filasPre = [...nuevos, ...repiten].flatMap((p, i) => {
    const filas = [[ACTUAL, 'V', electivas[i % electivas.length].clase, p.identificacion, p.nombres, p.apellidos, p.email]];
    if (i % 3 === 0 && ci1) filas.push([ACTUAL, 'V', ci1.clase, p.identificacion, p.nombres, p.apellidos, p.email]);
    return filas;
  });
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Pregrado');
  hoja.columns = ['Semestre académico', 'Promoción', 'Curso (código o nombre de la clase)', 'Identificación', 'Nombres', 'Apellidos', 'Correo']
    .map((header, i) => ({ header, width: [18, 12, 42, 16, 22, 24, 44][i] }));
  hoja.getRow(1).font = { bold: true };
  filasPre.forEach((f) => hoja.addRow(f));
  const salida = argumento('salida') ?? path.join(__dirname, '..', '..', '..', 'Informacion_sintetica_2026-B');
  fs.mkdirSync(salida, { recursive: true });
  const archivo = path.join(salida, 'Pregrado_prueba_promocion_V_2026-B.xlsx');
  await libro.xlsx.writeFile(archivo);

  const resumen = await q(`SELECT (SELECT COUNT(*) FROM cohortes) AS promociones, (SELECT COUNT(*) FROM docentes_perfil) AS docentes,
      (SELECT COUNT(*) FROM cohorte_estudiantes) AS estudiantes_posgrado, (SELECT COUNT(*) FROM cursos) AS cursos,
      (SELECT COUNT(*) FROM evaluaciones_ra_estudiante) AS notas_ra, (SELECT COUNT(*) FROM productos_investigacion) AS productos,
      (SELECT COUNT(*) FROM estudiante_beneficios) AS beneficios, (SELECT COUNT(*) FROM pasantias_detalle) AS pasantias,
      (SELECT COUNT(*) FROM contratos_ops) AS contratos_ops, (SELECT COUNT(*) FROM matriculas_financieras) AS pagos`);
  console.log('Base sintética creada:', BD, resumen[0]);
  console.log('Evaluación docente (respuestas):', cuenta, '· productos cargados:', nProductos, '· notas:', notas);
  console.log('Promociones:', PROMOCIONES.map((h) => `${h.nombre} ${h.inicio}–${h.fin}`).join(' · '));
  console.log('Lista de pregrado 2026-B:', archivo, `(${filasPre.length} filas)`);
  console.log(`Contraseña de los usuarios sintéticos: ${PASSWORD}`);
  console.log('Ejemplos — docente:', docentes[0].email, '· estudiante V:', v.activos[0].email);
  await c.end();
};

main().catch((err) => { console.error(err); process.exitCode = 1; });
