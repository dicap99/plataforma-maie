const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const env = require('./config/env');
const db = require('./config/db');
const swaggerUi = require('swagger-ui-express');
const apiV1 = require('./routes');
const openapi = require('./docs/openapi');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const app = express();

app.use(helmet());
app.use(cors({ origin: env.corsOrigin }));
// El informe PDF «de pantalla» trae las gráficas como imágenes PNG: admite un cuerpo más grande solo en esa ruta.
app.use('/api/v1/ra/reportes/informe.pdf', express.json({ limit: '25mb' }));
app.use(express.json());
if (env.nodeEnv !== 'test') app.use(morgan('dev'));

app.get('/api/health', async (req, res) => {
  try {
    const result = await db.query('SELECT NOW()');
    res.json({ status: 'success', timestamp: result.rows[0].now });
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', error: 'Database connection failed' });
  }
});

// Documentación interactiva (Swagger UI) y especificación OpenAPI
app.get('/api/docs/openapi.json', (req, res) => res.json(openapi));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, {
  customSiteTitle: 'API Plataforma MaIE',
  // Sin ordenar: los grupos siguen el orden de la especificación (hojas en el orden del Excel).
  swaggerOptions: { persistAuthorization: true, docExpansion: 'none' },
}));

app.use('/api/v1', apiV1);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
