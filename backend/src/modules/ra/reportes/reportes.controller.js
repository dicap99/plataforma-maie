const asyncHandler = require('../../../utils/asyncHandler');
const { generar: generarInformePantalla } = require('../../../utils/informePantallaPdf');
const requestContext = require('../../../utils/requestContext');
const { success } = require('../../../utils/apiResponse');
const service = require('./reportes.service');

// GET /api/v1/ra/reportes?agrupar=…&filtros
const consolidado = asyncHandler(async (req, res) => {
  success(res, await service.consolidado(requestContext(req)));
});

// GET /api/v1/ra/reportes/analisis — estadísticas agregadas del programa
const analisis = asyncHandler(async (req, res) => {
  success(res, await service.analisis(requestContext(req)));
});

// GET /api/v1/ra/reportes/exportar — descarga binaria (no usa el DTO JSON)
const exportar = asyncHandler(async (req, res) => {
  const { nombreArchivo, buffer } = await service.exportar(requestContext(req));
  res
    .status(200)
    .set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      'Access-Control-Expose-Headers': 'Content-Disposition',
    })
    .send(Buffer.from(buffer));
});

// GET /api/v1/ra/reportes/informe.pdf — informe PDF con gráficas y tablas
const informePdf = asyncHandler(async (req, res) => {
  const { nombreArchivo, tipo, buffer } = await service.informePdf(requestContext(req));
  res
    .status(200)
    .set({
      'Content-Type': tipo,
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      'Access-Control-Expose-Headers': 'Content-Disposition',
    })
    .send(Buffer.from(buffer));
});

// POST /api/v1/ra/reportes/informe.pdf — informe con las gráficas que el usuario tiene en pantalla
const informePantalla = asyncHandler(async (req, res) => {
  const { titulo, ...contenido } = req.body;
  const { nombreArchivo, tipo, buffer } = await generarInformePantalla(
    { ...contenido, titulo: `Resultados de aprendizaje · ${titulo}`, subtitulo: 'Maestría en Ingeniería Electrónica · Universidad de Nariño' },
    'Informe_RA_MaIE',
  );
  res
    .status(200)
    .set({
      'Content-Type': tipo,
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      'Access-Control-Expose-Headers': 'Content-Disposition',
    })
    .send(Buffer.from(buffer));
});

module.exports = { consolidado, analisis, exportar, informePdf, informePantalla };
