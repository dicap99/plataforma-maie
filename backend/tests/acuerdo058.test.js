// Fórmulas del Acuerdo 058 de 2022 (RF-EVAL-02 a RF-EVAL-04) contrastadas con el libro de Coordinación
// «Estadísticas Evaluación Docente MaIE.xlsx» (fixture sin nombres: tests/fixtures/evaluacionDocenteExcel.json,
// extraído con los porcentajes por pregunta de Google Forms y los valores calculados del libro).
// El fixture tiene resultados REALES de la evaluación docente: no se versiona (el repositorio es público).
// Se genera en el equipo de Coordinación desde el libro; sin él, estas pruebas se omiten con aviso.
const fs = require('fs');
const path = require('path');

const RUTA_EXCEL = path.join(__dirname, 'fixtures', 'evaluacionDocenteExcel.json');
const excel = fs.existsSync(RUTA_EXCEL) ? JSON.parse(fs.readFileSync(RUTA_EXCEL, 'utf8')) : null;
const conExcel = excel ? describe : describe.skip;
if (!excel) console.warn(`Pruebas con el libro de Coordinación omitidas: falta ${RUTA_EXCEL} (no versionado).`);
const {
  categorizar, categoria, indicadores, contar, sumarConteos, idstD, resultadoFormulario,
  idsc, consolidadoCalificaciones, valoracionExtrema, filtrarExtremas,
} = require('../src/modules/evalDocente/acuerdo058');

const SIGLA = { 'Gran Fortaleza': 'GF', Fortaleza: 'F', 'Transición': 'T', Debilidad: 'D', 'Gran Debilidad': 'GD' };

// %IP del Acuerdo para una característica del libro (porcentajes por pregunta sumados ∝ repeticiones).
const metodoAcuerdo = (c) => indicadores(sumarConteos(c.preguntas)); // porcentajes sumados ∝ repeticiones

describe('Categorías del %IP (RF-EVAL-03; Acuerdo 058, Art. 2)', () => {
  it.each([
    [100, 'Gran Fortaleza'], [80, 'Gran Fortaleza'], [79.99, 'Fortaleza'], [79.9, 'Fortaleza'], [60, 'Fortaleza'],
    [59.99, 'Transición'], [40, 'Transición'], [39.99, 'Debilidad'], [20, 'Debilidad'], [19.99, 'Gran Debilidad'], [0, 'Gran Debilidad'],
  ])('%IP %p → %s (límite inferior inclusivo, sin redondeo previo)', (ip, nombre) => {
    expect(categorizar(ip)).toBe(nombre);
  });

  it('79,95 no cae en un hueco entre 79,9 y 80,0: es Fortaleza', () => {
    expect(categoria(79.95).sigla).toBe('F');
  });

  it('rechaza valores fuera de rango y deja sin categoría el %IP indefinido', () => {
    expect(() => categorizar(101)).toThrow(RangeError);
    expect(() => categorizar(-1)).toThrow(RangeError);
    expect(categoria(null)).toBeNull();
  });
});

describe('%IP y %IN (RF-EVAL-02; considerandos del Acuerdo 058)', () => {
  it('IP = 1,5·MA + A; IN = 1,5·MI + I; %IP = IP/(IP+IN); NA no cuenta', () => {
    const r = indicadores(contar(['MA', 'MA', 'A', 'I', 'MI', 'NA', 'NA']));
    expect(r.ip).toBe(4); // 1,5·2 + 1
    expect(r.in).toBe(2.5); // 1,5·1 + 1
    expect(r.pct_ip).toBeCloseTo(61.538, 3);
    expect(r.pct_in).toBeCloseTo(38.462, 3);
    expect(r.pct_ip + r.pct_in).toBeCloseTo(100, 10);
    expect(r.sigla).toBe('F');
  });

  it('sin valoraciones MA/A/I/MI el %IP queda indefinido', () => {
    expect(indicadores(contar(['NA', 'NA']))).toMatchObject({ pct_ip: null, categoria: null });
  });

  it('rechaza valoraciones desconocidas', () => {
    expect(() => contar(['MA', 'X'])).toThrow(RangeError);
  });
});

conExcel('Libro de Coordinación: el %IP del Acuerdo sobre los datos reales', () => {
  const bloques = excel.hojas.flatMap((h) => h.docentes.map((d) => ({ ...d, periodo: h.periodo })));

  it('el fixture tiene los 5 semestres y 51 bloques docente–promoción', () => {
    expect(excel.hojas.map((h) => h.periodo)).toEqual(['2022-A', '2022-B', '2023-A', '2023-B', '2024-A']);
    expect(bloques).toHaveLength(51);
  });

  it('caso 2024-A, D2, C3: el Acuerdo da ≈ 93,65 % (cuenta repeticiones; el libro, con COUNTIF, daba 87,5 %)', () => {
    const c3 = excel.hojas[4].docentes.find((d) => d.codigo === 'D2').caracteristicas['3'];
    expect(c3.ip_excel).toBe(87.5);
    // Porcentajes sumados: MA 375, A 175, I 50 → IP = 737,5; IN = 50.
    expect(metodoAcuerdo(c3).pct_ip).toBeCloseTo((737.5 / 787.5) * 100, 9);
    expect(metodoAcuerdo(c3).pct_ip).toBeCloseTo(93.65, 2);
  });

  it('el %IP del Acuerdo no cambia de escala: porcentajes por pregunta = repeticiones (4 estudiantes)', () => {
    const c3 = excel.hojas[4].docentes.find((d) => d.codigo === 'D2').caracteristicas['3'];
    const repeticiones = sumarConteos(c3.preguntas.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, (v * 4) / 100]))));
    expect(repeticiones).toEqual({ MA: 15, A: 7, I: 2, MI: 0, NA: 0 });
    expect(indicadores(repeticiones).pct_ip).toBeCloseTo(metodoAcuerdo(c3).pct_ip, 9);
  });

  it('el bloque sin valoraciones (2024-A, D10) deja el %IP sin definir, donde el libro daba #DIV/0!', () => {
    const vacias = bloques.flatMap((b) => Object.values(b.caracteristicas)).filter((c) => c.ip_excel === '#DIV/0!');
    expect(vacias.length).toBeGreaterThan(0);
    for (const c of vacias) expect(metodoAcuerdo(c)).toMatchObject({ pct_ip: null, categoria: null });
  });
});

describe('Resultado de un formulario (EE) para una unidad evaluada', () => {
  // EE simplificado: característica 0 (del estudiante) y dos del docente.
  const preguntas = [
    { id_pregunta: 1, caracteristica: 0, nombre_caracteristica: 'Autoevaluación del estudiante', codigo: '0.1', orden: 1 },
    { id_pregunta: 2, caracteristica: 1, nombre_caracteristica: 'Cumplimiento del docente', codigo: '1.1', orden: 2 },
    { id_pregunta: 3, caracteristica: 1, nombre_caracteristica: 'Cumplimiento del docente', codigo: '1.2', orden: 3 },
    { id_pregunta: 4, caracteristica: 2, nombre_caracteristica: 'Conocimientos del docente', codigo: '2.1', orden: 4 },
  ];
  const resp = (v1, v2, v3, v4, comentario) => ({ items: { 1: v1, 2: v2, 3: v3, 4: v4 }, comentario });

  const respuestas = [
    resp('MI', 'MA', 'I', 'MA', 'Muy buen curso'),
    resp('MI', 'MA', 'I', 'A', '  '),
    resp('MI', 'A', 'MI', 'NA'),
  ];

  it('agrega por variable y por característica; la característica 0 no cuenta para el docente', () => {
    const r = resultadoFormulario(preguntas, respuestas);
    expect(r.respuestas).toBe(3);
    expect(r.variables.map((v) => v.codigo)).toEqual(['0.1', '1.1', '1.2', '2.1']);
    const c1 = r.caracteristicas.find((c) => c.caracteristica === 1);
    expect(c1.conteos).toEqual({ MA: 2, A: 1, I: 2, MI: 1, NA: 0 });
    expect(c1.pct_ip).toBeCloseTo((4 / (4 + 3.5)) * 100, 9);
    expect(r.caracteristicas.find((c) => c.caracteristica === 0)).toMatchObject({ cuenta_docente: false, sigla: 'GD' });
    expect(r.comentarios).toEqual(['Muy buen curso']);
  });

  it('solo indicadores del Acuerdo: sin %IP global, sin método del Excel ni IDST-D por característica', () => {
    const r = resultadoFormulario(preguntas, respuestas);
    expect(r).not.toHaveProperty('global');
    expect(r.caracteristicas[1]).not.toHaveProperty('excel');
    expect(Object.keys(r.idst_d)).toEqual(['satisfactorias', 'total', 'valor']);
  });

  it('IDST-D = calificaciones GF o F en cada variable / total, sin la característica 0', () => {
    const r = resultadoFormulario(preguntas, respuestas);
    // Variables: 1.1 = 100 % (GF), 1.2 = 0 % (GD), 2.1 = 100 % (GF) → 2/3.
    expect(r.idst_d).toEqual({ satisfactorias: 2, total: 3, valor: 2 / 3 });
    expect(idstD(r.variables)).toEqual(r.idst_d);
  });

  it('resumen estadístico de las variables del docente: promedio, desviación, mejor y peor', () => {
    const r = resultadoFormulario(preguntas, respuestas);
    expect(r.estadistica).toMatchObject({ n: 3, mejor: { etiqueta: '1.1', pct_ip: 100 }, peor: { etiqueta: '1.2', pct_ip: 0 } });
    expect(r.estadistica.promedio).toBeCloseTo(200 / 3, 9);
  });

  it('Parágrafo 2: valoración extrema = todas las variables del docente MA (o MI)', () => {
    expect(valoracionExtrema({ 1: 'MI', 2: 'MA', 3: 'MA', 4: 'MA' }, [2, 3, 4])).toBe('MA');
    expect(valoracionExtrema({ 2: 'MI', 3: 'MI', 4: 'MI' }, [2, 3, 4])).toBe('MI');
    expect(valoracionExtrema({ 2: 'MA', 3: 'NA', 4: 'MA' }, [2, 3, 4])).toBeNull();
  });

  it('Parágrafo 2: solo excluye si Coordinación lo activa y la PROMOCIÓN tiene más de 10 estudiantes', () => {
    const extrema = resp('A', 'MA', 'MA', 'MA');
    const normal = resp('A', 'A', 'MA', 'I');
    const ocho = [...Array(3).fill(extrema), ...Array(5).fill(normal)];
    // 8 respuestas de una promoción de 12 estudiantes: se excluye (lo que cuenta es la promoción).
    expect(filtrarExtremas(ocho, [2, 3, 4], { activa: true, estudiantesPromocion: 12 })).toMatchObject({ excluidas: 3 });
    expect(filtrarExtremas(ocho, [2, 3, 4], { activa: false, estudiantesPromocion: 12 }).excluidas).toBe(0);
    // Promoción de 10 estudiantes: no supera el umbral.
    expect(filtrarExtremas(ocho, [2, 3, 4], { activa: true, estudiantesPromocion: 10 }).excluidas).toBe(0);
    // Sin el tamaño de la promoción, las respuestas de posgrado son la cota inferior (11 > 10).
    const once = [...ocho, normal, normal, normal];
    expect(filtrarExtremas(once, [2, 3, 4], { activa: true })).toMatchObject({ excluidas: 3 });
    expect(filtrarExtremas(once.map((r) => ({ ...r, poblacion: 'pregrado' })), [2, 3, 4], { activa: true }).excluidas).toBe(0);
  });
});

describe('Indicadores de promoción y programa (Art. 12, Parágrafo 1)', () => {
  const docente = (nombre, ...siglas) => ({
    docente: nombre,
    caracteristicas: siglas.map((s, i) => ({ caracteristica: i + 1, nombre: `C${i + 1}`, cuenta_docente: true, sigla: s, pct_ip: { GF: 90, F: 70, T: 50 }[s] ?? null })),
    variables: siglas.map((s, i) => ({ codigo: `${i + 1}.1`, texto: `V${i + 1}`, caracteristica: i + 1, cuenta_docente: true, pct_ip: { GF: 90, F: 70, T: 50 }[s] ?? null })),
  });

  it('IDSC = docentes con GF o F en la característica / total de docentes', () => {
    const r = idsc([docente('a', 'GF', 'T'), docente('b', 'F', 'GF'), docente('c', 'T', 'GF'), docente('d', 'GF', null)]);
    expect(r).toEqual([
      { caracteristica: 1, nombre: 'C1', docentes: 4, satisfactorios: 3, valor: 0.75 },
      { caracteristica: 2, nombre: 'C2', docentes: 3, satisfactorios: 2, valor: 2 / 3 },
    ]);
  });

  it('consolidado de calificaciones: promedio, desviación, mejor y peor docente por característica y por variable', () => {
    const r = consolidadoCalificaciones([docente('Ana', 'GF', 'T'), docente('Beto', 'F', 'GF')]);
    expect(r.caracteristicas[0]).toMatchObject({ caracteristica: 1, n: 2, promedio: 80, desviacion: 10, mejor: { etiqueta: 'Ana', pct_ip: 90 }, peor: { etiqueta: 'Beto', pct_ip: 70 } });
    expect(r.caracteristicas[1]).toMatchObject({ promedio: 70, mejor: { etiqueta: 'Beto' }, peor: { etiqueta: 'Ana' } });
    expect(r.variables.map((v) => [v.codigo, v.promedio])).toEqual([['1.1', 80], ['2.1', 70]]);
  });

  it('las siglas coinciden con las categorías del Acuerdo', () => {
    expect(Object.values(SIGLA)).toEqual(['GF', 'F', 'T', 'D', 'GD']);
  });
});
