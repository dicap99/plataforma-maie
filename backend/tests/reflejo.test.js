const { combinarCohortes, combinarBeneficios, combinarSemestres } = require('../src/modules/admin/reportes/reflejo');

const hojaCohortes = [
  { id_cohorte: 1, nombre: 'I', inscritos: 12, matriculados: 11, aprobados_sem1: 9, egresados: 9, graduados: 9 },
  { id_cohorte: 2, nombre: 'II', inscritos: 8, matriculados: 8, aprobados_sem1: 8, egresados: null, graduados: 0 },
];

describe('Reflejo de Gestión académica en Información académica', () => {
  it('las promociones con estudiantes registrados toman sus cifras de Gestión; las demás conservan la hoja', () => {
    const [i, ii] = combinarCohortes(hojaCohortes, [
      { id_cohorte: 2, inscritos: 9, matriculados: 7, egresados: 0, graduados: 0 },
    ]);
    expect(i).toMatchObject({ inscritos: 12, matriculados: 11, egresados: 9, origen: 'registro' });
    // 7 matriculados registrados de 8 en la hoja: registro incompleto; se muestra la hoja y se avisa.
    expect(ii).toMatchObject({ inscritos: 9, matriculados: 8, egresados: null, graduados: 0, aprobados_sem1: 8, origen: 'gestion' });
    expect(ii.registro_parcial).toEqual({ registrados: 7, en_hoja: 8 });
    expect(ii.incompletas).toEqual([{ columna: 'matriculados', registrados: 7, en_hoja: 8 }]);
    expect(i.registro_parcial).toBeUndefined();
  });

  it('con todos los matriculados registrados no hay aviso de registro incompleto', () => {
    const [, ii] = combinarCohortes(hojaCohortes, [{ id_cohorte: 2, inscritos: 8, matriculados: 8, egresados: 0, graduados: 0 }]);
    expect(ii.registro_parcial).toBeUndefined();
    expect(ii.incompletas).toBeUndefined();
  });

  it('graduados sin tesis registradas: se conserva la hoja y se avisa', () => {
    const [i] = combinarCohortes(hojaCohortes, [{ id_cohorte: 1, inscritos: 12, matriculados: 11, egresados: 9, graduados: 0 }]);
    expect(i).toMatchObject({ egresados: 9, graduados: 9, origen: 'gestion' });
    expect(i.incompletas).toEqual([{ columna: 'graduados', registrados: 0, en_hoja: 9 }]);
  });

  it('las becas por tipo salen de los estudiantes y el resto de beneficios de la hoja', () => {
    const filas = combinarBeneficios(
      [{ id_cohorte: 1, cohorte: 'I', becas_100: 3, becas_hora_catedra: 0, becas_sintraunicol: 0, asistentes_investigacion: 4, ayudantes_docencia: 1 }],
      [
        { id_cohorte: 1, becas_100: 1, becas_hora_catedra: 2, becas_sintraunicol: 0 },
        { id_cohorte: 2, becas_100: 0, becas_hora_catedra: 0, becas_sintraunicol: 1 },
      ],
      hojaCohortes,
    );
    // becas_100: 1 registrada de 3 en la hoja → se conserva la hoja; hora cátedra: 2 > 0 → la del registro.
    expect(filas[0]).toMatchObject({ becas_100: 3, becas_hora_catedra: 2, asistentes_investigacion: 4, origen: 'gestion' });
    expect(filas[0].incompletas).toEqual([{ columna: 'becas_100', registrados: 1, en_hoja: 3 }]);
    expect(filas[1]).toMatchObject({ id_cohorte: 2, cohorte: 'II', becas_sintraunicol: 1, asistentes_investigacion: 0, origen: 'gestion' });
    // Sin fila en la hoja: al editarla desde Información académica se crea en lugar de actualizarse.
    expect(filas[0].sin_registro).toBeUndefined();
    expect(filas[1].sin_registro).toBe(true);
  });

  it('cada semestre con clases ofertadas sale de las ofertas; los demás conservan la hoja', () => {
    const filas = combinarSemestres(
      [
        { id_cohorte: 1, semestre: 1, n_cursos: 3, docentes_udenar: 2, docentes_externos: 1 },
        { id_cohorte: 2, semestre: 1, n_cursos: 5, docentes_udenar: 5, docentes_externos: 0 },
        { id_cohorte: 2, semestre: 2, n_cursos: 4, docentes_udenar: 2, docentes_externos: 2 },
      ],
      [{ id_cohorte: 2, semestre: 1, n_cursos: 3, docentes_udenar: 1, docentes_externos: 2 }],
      hojaCohortes,
    );
    expect(filas).toEqual([
      expect.objectContaining({ id_cohorte: 1, n_cursos: 3, origen: 'registro' }),
      expect.objectContaining({ id_cohorte: 2, n_cursos: 3, docentes_externos: 2, cohorte: 'II', origen: 'gestion' }),
      expect.objectContaining({ id_cohorte: 2, semestre: 2, n_cursos: 4, origen: 'registro' }),
    ]);
  });
});

describe('Producción científica por producto', () => {
  const { combinarProduccion } = require('../src/modules/admin/reportes/reflejo');

  it('las promociones con productos cuentan por tipo y listan las citas; las demás conservan la hoja', () => {
    const filas = combinarProduccion(
      [
        { id_cohorte: 1, cohorte: 'I', articulos: 5, ponencias: 2, software: 0, prototipos: 0, tesis: 9, detalles: 'histórico' },
        { id_cohorte: 2, cohorte: 'II', articulos: 1, ponencias: 0, software: 0, prototipos: 0, tesis: 0, detalles: null },
      ],
      [
        { id_cohorte: 2, tipo: 'Artículo', cita: 'Pérez, A. «Control MPC». Rev. X, 2024.', anio: 2024 },
        { id_cohorte: 2, tipo: 'Artículo', cita: 'Gómez, B. «Redes 5G». Rev. Y.', anio: null },
        { id_cohorte: 2, tipo: 'Tesis', cita: 'Ruiz, C. «Robótica móvil».', anio: 2025 },
        { id_cohorte: 3, tipo: 'Software', cita: 'MaIE-Sim v1', anio: 2026 },
      ],
      hojaCohortes.concat({ id_cohorte: 3, nombre: 'III' }),
    );
    expect(filas[0]).toMatchObject({ articulos: 5, detalles: 'histórico', origen: 'registro' });
    expect(filas[1]).toMatchObject({ articulos: 2, ponencias: 0, tesis: 1, origen: 'gestion' });
    expect(filas[1].detalles.split('\n')).toEqual([
      '• Artículo: Pérez, A. «Control MPC». Rev. X, 2024. (2024)',
      '• Artículo: Gómez, B. «Redes 5G». Rev. Y.',
      '• Tesis: Ruiz, C. «Robótica móvil». (2025)',
    ]);
    expect(filas[2]).toMatchObject({ id_cohorte: 3, cohorte: 'III', software: 1, articulos: 0, sin_registro: true });
  });
});

describe('Reflejo de «Contratos OPS» en «Contrataciones»', () => {
  const { combinarContrataciones } = require('../src/modules/admin/reportes/reflejo');

  it('los periodos con contratos cuentan y suman (sin promoción); los demás conservan la hoja', () => {
    const filas = combinarContrataciones(
      [
        { periodo: '2023-A', promociones: 'II y III', n_ops: 3, valor: 9000000 },
        { periodo: '2024-A', promociones: null, n_ops: 1, valor: 1000000 },
      ],
      [
        { periodo: '2024-A', valor: 2500000 },
        { periodo: '2024-A', valor: 1500000 },
        { periodo: '2024-A', valor: 500000 },
        { periodo: '2025-B', valor: 800000 },
      ],
    );
    expect(filas.map((f) => f.periodo)).toEqual(['2023-A', '2024-A', '2025-B']);
    expect(filas[0]).toMatchObject({ n_ops: 3, valor: 9000000, origen: 'registro' });
    expect(filas[1]).toMatchObject({ n_ops: 3, valor: 4500000, promociones: null, origen: 'gestion' }); // la de la hoja
    expect(filas[2]).toMatchObject({ n_ops: 1, valor: 800000, origen: 'gestion', sin_registro: true });
    expect(filas[2]).not.toHaveProperty('promociones');
  });

  it('con menos contratos registrados que los reportados, conserva el total reportado e informa el avance', () => {
    const [f] = combinarContrataciones(
      [{ periodo: '2022-B', promociones: 'III', n_ops: 5, valor: 68500000 }],
      [{ periodo: '2022-B', valor: 12000000 }, { periodo: '2022-B', valor: 10000000 }],
    );
    expect(f).toMatchObject({ n_ops: 5, valor: 68500000, origen: 'registro', registro_parcial: { registrados: 2, reportados: 5 } });
  });
});

describe('Reflejo de «Pasantías detalladas» y «Matrícula financiera» de pregrado', () => {
  const { combinarPasantias, combinarPregrado } = require('../src/modules/admin/reportes/reflejo');

  it('las promociones con pasantías detalladas calculan nacionales e internacionales; las demás conservan la hoja', () => {
    const filas = combinarPasantias(
      [
        { id_cohorte: 1, cohorte: 'I', nacionales: 2, internacionales: 1 },
        { id_cohorte: 2, cohorte: 'II', nacionales: 0, internacionales: 0 },
      ],
      [
        { id_cohorte: 2, tipo: 'Nacional' },
        { id_cohorte: 2, tipo: 'Internacional' },
        { id_cohorte: 2, tipo: 'Internacional' },
        { id_cohorte: 3, tipo: 'Nacional' },
      ],
      hojaCohortes.concat({ id_cohorte: 3, nombre: 'III' }),
    );
    expect(filas[0]).toMatchObject({ nacionales: 2, internacionales: 1, origen: 'registro' });
    expect(filas[1]).toMatchObject({ nacionales: 1, internacionales: 2, origen: 'gestion' });
    expect(filas[2]).toMatchObject({ id_cohorte: 3, cohorte: 'III', nacionales: 1, internacionales: 0, sin_registro: true });
  });

  it('los pagos de pregrado actualizan el ingreso del periodo en «Estudiantes de pregrado»', () => {
    const filas = combinarPregrado(
      [{ id_cohorte: 1, cohorte: 'I', periodo: '2021-A', estudiantes: 10, inscripciones: 12, ingreso: 5000000 }],
      [
        { id_cohorte: 1, periodo: '2021-A', estudiantes: 8, ingreso: 6400000 },
        { id_cohorte: 2, periodo: '2026-B', estudiantes: 3, ingreso: 2400000 },
      ],
      [
        { id_cohorte: 1, periodo: '2021-A', inscripciones: 11 },
        { id_cohorte: 2, periodo: '2026-B', inscripciones: 4 },
      ],
      hojaCohortes,
    );
    expect(filas[0]).toMatchObject({ estudiantes: 8, inscripciones: 11, ingreso: 6400000, origen: 'gestion' });
    expect(filas[1]).toMatchObject({ id_cohorte: 2, cohorte: 'II', periodo: '2026-B', estudiantes: 3, inscripciones: 4, ingreso: 2400000, sin_registro: true });
  });
});
