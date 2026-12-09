import client, { descargar, descargarPost } from './client'

// Módulo 2: Resultados de Aprendizaje (RF-RA-01 a RF-RA-04)
export const listarResultados = () => client.get('/ra/resultados')
export const listarEstrategias = () => client.get('/ra/estrategias')

// Rúbricas: { niveles, ras: [{ id_ra, codigo, descripcion, suma_pesos, criterios }] }
export const listarRubricas = (ra) => client.get('/ra/rubricas', { params: { ra } })
export const guardarRubrica = (idRa, criterios) => client.put(`/ra/rubricas/${idRa}`, { criterios })

// Planilla de calificación de una oferta y registro por lotes (calificacion: null borra la nota)
export const planilla = (curso) => client.get('/ra/evaluaciones', { params: { curso } })
export const registrarCalificaciones = (idCurso, calificaciones) =>
  client.post('/ra/evaluaciones', { id_curso: idCurso, calificaciones })

// Apertura de la calificación por semestre académico (la controla Coordinación)
export const listarPeriodos = () => client.get('/ra/periodos')
export const cambiarPeriodo = (periodo, abierto) => client.put(`/ra/periodos/${periodo}`, { abierto })

// Reportes: agrupar = ra | curso | catalogo | modulo | cohorte | estudiante, más filtros combinables
export const reporteRA = (params) => client.get('/ra/reportes', { params })
// Análisis y conclusiones del programa (mismos filtros que el consolidado)
export const analisisRA = (params) => client.get('/ra/reportes/analisis', { params })
export const exportarRA = (params) => descargar('/ra/reportes/exportar', params)
// Informe PDF con las gráficas, filtros e indicadores que se ven en pantalla (utils/informePantalla.js).
export const informePdfRA = (contenido) => descargarPost('/ra/reportes/informe.pdf', contenido)
