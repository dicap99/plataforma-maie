// RF-EVAL-02 a RF-EVAL-04 — Consolidado de un semestre (función pura): resultados por unidad evaluada
// (docente en una promoción), por promoción y del programa, como el informe del Art. 12 del Acuerdo 058.
// Solo indicadores del Acuerdo (decisión del usuario, 2026-12-08): %IP por variable y característica,
// IDST-D por docente, IDSC-Prom e IDSC-Prog, y el resumen estadístico de las calificaciones en cada nivel.
// EE, EC y AE por separado (sin pesos ni resultado combinado).
const {
  resultadoFormulario, idsc, consolidadoCalificaciones, filtrarExtremas, cuentaParaDocente,
} = require('../acuerdo058');

const POBLACION_FILTRO = ['todas', 'posgrado', 'pregrado'];
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const clave = (idDocente, idCohorte) => `${idDocente}|${idCohorte}`;

// Resultado EE de cada docente de un grupo, con su nombre (para mejores y peores del resumen).
const conNombre = (us) => us.map((u) => ({ docente: u.docente, caracteristicas: u.ee.caracteristicas, variables: u.ee.variables }));

// preguntas: todas las activas (los tres formularios); unidades: unidadesDelPeriodo + las que solo
// aparecen en respuestas; respuestas: [{ tipo_formulario, id_docente, id_cohorte, poblacion, comentario, items }]
// config: { excluir_extremas }; poblacion: 'todas' | 'posgrado' | 'pregrado' (solo afecta al EE);
// estudiantesPromocion: { [id_cohorte]: número de estudiantes de la promoción } (Parágrafo 2).
const consolidar = ({ preguntas, unidades, respuestas, config = {}, poblacion = 'todas', estudiantesPromocion = {} }) => {
  const excluirExtremas = Boolean(config.excluir_extremas);
  const deTipo = (tipo) => preguntas.filter((p) => p.tipo_formulario === tipo);
  const formularios = { EE: deTipo('EE'), EC: deTipo('EC'), AE: deTipo('AE') };
  const idsDocenteEE = formularios.EE.filter((p) => cuentaParaDocente(p.caracteristica)).map((p) => p.id_pregunta);

  const mapa = new Map(unidades.map((u) => [clave(u.id_docente, u.id_cohorte), { ...u, EE: [], EC: [], AE: [] }]));
  for (const r of respuestas) {
    if (r.tipo_formulario === 'EE' && poblacion !== 'todas' && r.poblacion !== poblacion) continue;
    const u = mapa.get(clave(r.id_docente, r.id_cohorte));
    if (u) u[r.tipo_formulario].push(r);
  }

  // Parágrafo 2: se aplica por unidad (docente en una promoción) con el tamaño de SU promoción. Las
  // respuestas que quedan son las que entran en todos los niveles (docente, promoción y programa).
  for (const u of mapa.values()) {
    const { incluidas, excluidas } = filtrarExtremas(u.EE, idsDocenteEE, {
      activa: excluirExtremas, estudiantesPromocion: estudiantesPromocion[u.id_cohorte] ?? null,
    });
    u.EE = incluidas;
    u.excluidasEE = excluidas;
  }
  const excluidasTotal = [...mapa.values()].reduce((s, u) => s + u.excluidasEE, 0);

  const resultadoUnidades = [...mapa.values()]
    .sort((a, b) => comparar(a.cohorte_inicio, b.cohorte_inicio) || comparar(a.docente, b.docente))
    .map(({ EE, EC, AE, excluidasEE, ...u }) => ({
      ...u,
      estudiantes_promocion: estudiantesPromocion[u.id_cohorte] ?? null,
      poblaciones: { posgrado: EE.filter((r) => r.poblacion === 'posgrado').length, pregrado: EE.filter((r) => r.poblacion === 'pregrado').length },
      ee: EE.length ? resultadoFormulario(formularios.EE, EE, { excluidas: excluidasEE }) : null,
      // EC y AE son de una sola persona: el Parágrafo 2 (extremas) no aplica.
      ec: EC.length ? resultadoFormulario(formularios.EC, EC) : null,
      ae: AE.length ? resultadoFormulario(formularios.AE, AE) : null,
    }));

  const conEE = resultadoUnidades.filter((u) => u.ee && u.ee.respuestas > 0);

  // Por promoción: IDSC-Prom y consolidado de calificaciones (Art. 12).
  const grupos = [];
  for (const u of conEE) {
    let p = grupos.find((x) => x.id_cohorte === u.id_cohorte);
    if (!p) {
      p = { id_cohorte: u.id_cohorte, cohorte: u.cohorte, cohorte_inicio: u.cohorte_inicio, unidades: [] };
      grupos.push(p);
    }
    p.unidades.push(u);
  }
  const promociones = grupos
    .sort((a, b) => comparar(a.cohorte_inicio, b.cohorte_inicio))
    .map(({ unidades: us, ...p }) => ({
      ...p,
      docentes: us.length,
      idsc: idsc(us.map((u) => ({ caracteristicas: u.ee.caracteristicas }))),
      ...consolidadoCalificaciones(conNombre(us)),
    }));

  // Programa (IDSC-Prog): un docente con varias promociones en el semestre cuenta una vez, con todas sus
  // respuestas EE del semestre juntas (ya filtradas por el Parágrafo 2 en cada promoción).
  const porDocente = new Map();
  for (const u of mapa.values()) {
    if (!u.EE.length) continue;
    if (!porDocente.has(u.id_docente)) porDocente.set(u.id_docente, { docente: u.docente, respuestas: [] });
    porDocente.get(u.id_docente).respuestas.push(...u.EE);
  }
  const docentesPrograma = [...porDocente.values()].map((d) => ({ docente: d.docente, ...resultadoFormulario(formularios.EE, d.respuestas) }));

  return {
    configuracion: { excluir_extremas: excluirExtremas, poblacion },
    unidades: resultadoUnidades,
    promociones,
    programa: {
      docentes: docentesPrograma.length,
      idsc: idsc(docentesPrograma),
      ...consolidadoCalificaciones(docentesPrograma),
      respuestas_ee: conEE.reduce((s, u) => s + u.ee.respuestas, 0),
      excluidas: excluidasTotal,
    },
  };
};

module.exports = { consolidar, POBLACION_FILTRO };
