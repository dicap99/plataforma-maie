// Reglas de cálculo del Acuerdo 058 de 2022 (Comité Curricular y de Investigaciones MaIE) como funciones
// puras, sin BD ni Express, para verificarlas contra el texto del Acuerdo.
//
// Decisión del usuario (2026-12-08): la plataforma presenta SOLO lo que define el Acuerdo. Se retiraron el
// método del Excel de Coordinación (COUNTIF), el IDST-D/IDST-P «por característica», el IDST-P y la meta del
// 90 % (Indicador_Docentes_Evaluados_MaIE.docx) y el «%IP global» del docente: ninguno está en el Acuerdo.
//  - %IP por variable y por característica (considerandos y Art. 2).
//  - IDST-D por variable; IDSC-Prom e IDSC-Prog por característica (Art. 12, Parágrafo 1).
//  - Resumen estadístico (mejor, peor, promedio, desviación) por docente, promoción y programa (Art. 12).
//  - EE, EC y AE por separado: el Acuerdo NO define pesos para combinarlos (Art. 3).

// Art. 1: escala cualitativa. NA = No aplica / No responde (no entra en IP ni en IN).
const VALORES = ['MA', 'A', 'I', 'MI', 'NA'];
const ETIQUETAS_VALOR = { MA: 'Muy adecuada', A: 'Adecuada', I: 'Inadecuada', MI: 'Muy inadecuada', NA: 'No aplica / No responde' };

// Considerandos: IP = 1,5·MA + A; IN = 1,5·MI + I.
const PESOS = Object.freeze({ MA: 1.5, A: 1, I: 1, MI: 1.5 });

// Art. 2 y considerandos: categorías del %IP. Límites inferiores inclusivos y SIN redondeo previo
// (>=80 GF, >=60 F, >=40 T, >=20 D, si no GD): así no queda hueco entre 79,9 y 80,0
// (79,95 → Fortaleza; 80 → Gran Fortaleza). Criterio por ratificar con el Comité.
const CATEGORIAS = [
  { sigla: 'GF', nombre: 'Gran Fortaleza', min: 80, rango: '80,0 – 100,0 %' },
  { sigla: 'F', nombre: 'Fortaleza', min: 60, rango: '60,0 – 79,9 %' },
  { sigla: 'T', nombre: 'Transición', min: 40, rango: '40,0 – 59,9 %' },
  { sigla: 'D', nombre: 'Debilidad', min: 20, rango: '20,0 – 39,9 %' },
  { sigla: 'GD', nombre: 'Gran Debilidad', min: 0, rango: '0,0 – 19,9 %' },
];
// Parágrafo 1: «desempeño satisfactorio» = Gran Fortaleza o Fortaleza.
const SATISFACTORIAS = new Set(['GF', 'F']);

// Parágrafo 2 del Art. 12: la promoción debe tener MÁS de 10 estudiantes para considerar la exclusión.
const UMBRAL_EXTREMAS = 10;

// Característica 0 del EE («Autoevaluación del estudiante»): evalúa al estudiante, no al docente; se
// reporta aparte y no entra en IDST-D, IDSC ni en el Parágrafo 2. Criterio por ratificar con el Comité.
const cuentaParaDocente = (caracteristica) => caracteristica !== 0;

const categoria = (pctIp) => {
  if (pctIp === null || pctIp === undefined) return null;
  if (typeof pctIp !== 'number' || Number.isNaN(pctIp) || pctIp < 0 || pctIp > 100) {
    throw new RangeError('%IP debe ser un número entre 0 y 100');
  }
  return CATEGORIAS.find((c) => pctIp >= c.min);
};

// Nombre de la categoría (RF-EVAL-03).
const categorizar = (pctIp) => {
  if (pctIp === null || pctIp === undefined) throw new RangeError('%IP debe ser un número entre 0 y 100');
  return categoria(pctIp).nombre;
};

const conteoVacio = () => ({ MA: 0, A: 0, I: 0, MI: 0, NA: 0 });

// Repeticiones de cada valoración en una lista de valores ('MA', 'A'…).
const contar = (valores) => {
  const c = conteoVacio();
  for (const v of valores) {
    if (!(v in c)) throw new RangeError(`Valoración desconocida: ${v}`);
    c[v] += 1;
  }
  return c;
};

const sumarConteos = (lista) => lista.reduce((t, c) => {
  for (const v of VALORES) t[v] += c[v] ?? 0;
  return t;
}, conteoVacio());

// RF-EVAL-02: IP, IN, %IP y %IN a partir de las repeticiones (o de cualquier magnitud proporcional a
// ellas: el %IP no cambia de escala). Sin valoraciones MA/A/I/MI (todo NA) el %IP no está definido:
// null y sin categoría.
const indicadores = (conteos) => {
  const ma = conteos.MA ?? 0;
  const a = conteos.A ?? 0;
  const i = conteos.I ?? 0;
  const mi = conteos.MI ?? 0;
  for (const x of [ma, a, i, mi]) {
    if (typeof x !== 'number' || Number.isNaN(x) || x < 0) throw new RangeError('Las frecuencias deben ser números no negativos');
  }
  const ip = PESOS.MA * ma + PESOS.A * a;
  const inn = PESOS.MI * mi + PESOS.I * i;
  const total = ip + inn;
  const pctIp = total > 0 ? (ip / total) * 100 : null;
  const cat = categoria(pctIp);
  return {
    ip,
    in: inn,
    pct_ip: pctIp,
    pct_in: total > 0 ? (inn / total) * 100 : null,
    categoria: cat?.nombre ?? null,
    sigla: cat?.sigla ?? null,
  };
};

// Parágrafo 2: una respuesta es extrema si TODAS las variables del docente valen MA (o todas MI).
const valoracionExtrema = (items, idsPreguntasDocente) => {
  if (!idsPreguntasDocente.length) return null;
  const valores = idsPreguntasDocente.map((id) => items[id]);
  if (valores.every((v) => v === 'MA')) return 'MA';
  if (valores.every((v) => v === 'MI')) return 'MI';
  return null;
};

// Aplica la opción del Parágrafo 2 («se considerará eliminar»): solo si Coordinación la activa y la
// PROMOCIÓN tiene más de 10 estudiantes. Si no se conoce el tamaño de la promoción, las respuestas de
// posgrado sirven de cota inferior (cada estudiante responde una vez por docente). Devuelve las incluidas
// y cuántas se excluyeron.
const filtrarExtremas = (respuestas, idsPreguntasDocente, { activa, estudiantesPromocion = null, umbral = UMBRAL_EXTREMAS }) => {
  const estudiantes = estudiantesPromocion ?? respuestas.filter((r) => r.poblacion !== 'pregrado').length;
  if (!activa || estudiantes <= umbral) return { incluidas: respuestas, excluidas: 0 };
  const incluidas = respuestas.filter((r) => !valoracionExtrema(r.items, idsPreguntasDocente));
  return { incluidas, excluidas: respuestas.length - incluidas.length };
};

// IDST-D (Parágrafo 1): proporción (0–1) de calificaciones GF o F «obtenidas en cada variable» sobre el
// total de calificaciones del docente. Solo cuentan las variables del docente (sin la característica 0)
// con %IP definido.
const idstD = (variables) => {
  const base = variables.filter((x) => x.cuenta_docente && x.sigla);
  const satisfactorias = base.filter((x) => SATISFACTORIAS.has(x.sigla)).length;
  return { satisfactorias, total: base.length, valor: base.length ? satisfactorias / base.length : null };
};

// Resumen estadístico del Art. 12 («mejores calificaciones, peores calificaciones, valores promedio,
// desviaciones») sobre los %IP de un conjunto [{ etiqueta, pct_ip }]. Desviación estándar poblacional.
const resumenEstadistico = (items) => {
  const v = items.filter((x) => x.pct_ip !== null && x.pct_ip !== undefined);
  if (!v.length) return { n: 0, promedio: null, desviacion: null, mejor: null, peor: null };
  const media = v.reduce((s, x) => s + x.pct_ip, 0) / v.length;
  const desviacion = Math.sqrt(v.reduce((s, x) => s + (x.pct_ip - media) ** 2, 0) / v.length);
  const mejor = v.reduce((a, b) => (b.pct_ip > a.pct_ip ? b : a));
  const peor = v.reduce((a, b) => (b.pct_ip < a.pct_ip ? b : a));
  return {
    n: v.length, promedio: media, desviacion,
    mejor: { etiqueta: mejor.etiqueta, pct_ip: mejor.pct_ip }, peor: { etiqueta: peor.etiqueta, pct_ip: peor.pct_ip },
  };
};

// Resultado de un formulario (EE, EC o AE) para una unidad evaluada (docente en una promoción y semestre).
// preguntas: [{ id_pregunta, caracteristica, nombre_caracteristica, codigo, orden, texto }] del formulario.
// respuestas: [{ items: { [id_pregunta]: 'MA'|'A'|'I'|'MI'|'NA' }, comentario? }], ya filtradas por el
// Parágrafo 2 si aplica (`excluidas` informa cuántas se quitaron).
const resultadoFormulario = (preguntas, respuestas, { excluidas = 0 } = {}) => {
  const ordenadas = [...preguntas].sort((a, b) => a.orden - b.orden);

  const variables = ordenadas.map((p) => {
    const conteos = contar(respuestas.map((r) => r.items[p.id_pregunta]).filter(Boolean));
    return {
      id_pregunta: p.id_pregunta, codigo: p.codigo, texto: p.texto, caracteristica: p.caracteristica,
      cuenta_docente: cuentaParaDocente(p.caracteristica), conteos, ...indicadores(conteos),
    };
  });

  // %IP de la característica: repeticiones de todas sus variables sumadas (fórmula del Acuerdo).
  const caracteristicas = [];
  for (const v of variables) {
    let c = caracteristicas.find((x) => x.caracteristica === v.caracteristica);
    if (!c) {
      const p = ordenadas.find((x) => x.caracteristica === v.caracteristica);
      c = { caracteristica: v.caracteristica, nombre: p.nombre_caracteristica, cuenta_docente: v.cuenta_docente, variables: 0, partes: [] };
      caracteristicas.push(c);
    }
    c.variables += 1;
    c.partes.push(v.conteos);
  }
  const porCaracteristica = caracteristicas.map(({ partes, ...c }) => {
    const conteos = sumarConteos(partes);
    return { ...c, conteos, ...indicadores(conteos) };
  });

  const delDocente = variables.filter((v) => v.cuenta_docente);
  return {
    respuestas: respuestas.length,
    excluidas,
    caracteristicas: porCaracteristica,
    variables,
    estadistica: resumenEstadistico(delDocente.map((v) => ({ etiqueta: v.codigo, pct_ip: v.pct_ip }))),
    idst_d: idstD(variables),
    comentarios: respuestas.map((r) => r.comentario?.trim()).filter(Boolean),
  };
};

// IDSC (Parágrafo 1): por característica, docentes con GF o F sobre el total de docentes con calificación
// en esa característica. `docentes`: [{ caracteristicas: [{ caracteristica, nombre, sigla, cuenta_docente }] }].
const idsc = (docentes) => {
  const mapa = new Map();
  for (const d of docentes) {
    for (const c of d.caracteristicas) {
      if (!c.cuenta_docente || !c.sigla) continue;
      if (!mapa.has(c.caracteristica)) mapa.set(c.caracteristica, { caracteristica: c.caracteristica, nombre: c.nombre, docentes: 0, satisfactorios: 0 });
      const x = mapa.get(c.caracteristica);
      x.docentes += 1;
      if (SATISFACTORIAS.has(c.sigla)) x.satisfactorios += 1;
    }
  }
  return [...mapa.values()]
    .sort((a, b) => a.caracteristica - b.caracteristica)
    .map((x) => ({ ...x, valor: x.satisfactorios / x.docentes }));
};

// Consolidado de las calificaciones de un grupo de docentes (promoción o programa; Art. 12): por cada
// característica y cada variable del docente, el resumen estadístico de los %IP de los docentes (cada
// docente pesa igual). `docentes`: [{ docente, caracteristicas, variables }] (resultados del EE).
const consolidadoCalificaciones = (docentes) => {
  const agrupar = (lista, clave, describir) => {
    const mapa = new Map();
    for (const d of docentes) {
      for (const x of d[lista]) {
        if (!x.cuenta_docente) continue;
        const k = x[clave];
        if (!mapa.has(k)) mapa.set(k, { ...describir(x), items: [] });
        mapa.get(k).items.push({ etiqueta: d.docente, pct_ip: x.pct_ip });
      }
    }
    return [...mapa.values()].map(({ items, ...x }) => ({ ...x, ...resumenEstadistico(items) }));
  };
  return {
    caracteristicas: agrupar('caracteristicas', 'caracteristica', (c) => ({ caracteristica: c.caracteristica, nombre: c.nombre }))
      .sort((a, b) => a.caracteristica - b.caracteristica),
    variables: agrupar('variables', 'codigo', (v) => ({ codigo: v.codigo, texto: v.texto, caracteristica: v.caracteristica })),
  };
};

module.exports = {
  VALORES,
  ETIQUETAS_VALOR,
  PESOS,
  CATEGORIAS,
  SATISFACTORIAS,
  UMBRAL_EXTREMAS,
  cuentaParaDocente,
  categoria,
  categorizar,
  contar,
  sumarConteos,
  indicadores,
  valoracionExtrema,
  filtrarExtremas,
  idstD,
  resumenEstadistico,
  resultadoFormulario,
  idsc,
  consolidadoCalificaciones,
};
