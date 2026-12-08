process.env.NODE_ENV = 'test';

jest.mock('../src/config/db', () => ({ pool: {}, query: jest.fn(), withTransaction: jest.fn() }));

const request = require('supertest');
const SwaggerParser = require('@apidevtools/swagger-parser');
const app = require('../src/app');
const openapi = require('../src/docs/openapi');
const { RECURSOS } = require('../src/modules/admin/recursos/recursos.definicion');

describe('Documentación OpenAPI', () => {
  it('es una especificación OpenAPI 3 válida', async () => {
    await expect(SwaggerParser.validate(structuredClone(openapi))).resolves.toBeDefined();
  });

  it('documenta el CRUD de cada hoja del Módulo 1', () => {
    for (const r of RECURSOS) {
      expect(openapi.paths[`/admin/${r.id}`]).toBeDefined();
      const conLlave = `/admin/${r.id}/${r.llave.map((k) => `{${k}}`).join('/')}`;
      expect(Object.keys(openapi.paths[conLlave])).toEqual(expect.arrayContaining(['get', 'put', 'delete']));
    }
  });

  it('marca obligatorios según la definición del recurso', () => {
    const esquema = openapi.components.schemas.CohortesEntrada;
    expect(esquema.required).toEqual(expect.arrayContaining(['nombre', 'periodo_inicio', 'matriculados']));
    expect(esquema.properties).not.toHaveProperty('graduados'); // se calcula de las tesis (no editable)
    expect(esquema.properties.periodo_inicio.pattern).toBe('^\\d{4}-[AB]$');
  });

  it('documenta el Módulo 2 implementado (ya no como pendiente)', () => {
    for (const ruta of ['/ra/rubricas', '/ra/rubricas/{idRa}', '/ra/evaluaciones', '/ra/reportes', '/ra/reportes/analisis', '/ra/reportes/exportar', '/ra/reportes/informe.pdf', '/admin/cursos', '/admin/cursos/{id}/estudiantes', '/ra/periodos', '/ra/periodos/{periodo}', '/admin/clases', '/admin/clases/{id}']) {
      expect(openapi.paths[ruta]).toBeDefined();
    }
    const tags = Object.values(openapi.paths).flatMap((r) => Object.values(r).flatMap((op) => op.tags ?? []));
    expect(tags.some((t) => t.includes('Resultados de Aprendizaje (pendiente)'))).toBe(false);
    expect(openapi.paths['/ra/evaluaciones'].post.responses[501]).toBeUndefined();
  });

  it('documenta el Módulo 3 implementado (ya no como pendiente)', () => {
    for (const ruta of ['/eval-docente/periodos', '/eval-docente/periodos/{periodo}', '/eval-docente/periodos/{periodo}/publicacion',
      '/eval-docente/formularios/{tipo}', '/eval-docente/categorizacion', '/eval-docente/pendientes', '/eval-docente/respuestas',
      '/eval-docente/resultados', '/eval-docente/resultados/me', '/eval-docente/resultados/exportar', '/eval-docente/resultados/informe.pdf',
      '/eval-docente/resultados/docentes/{idDocente}/informe.pdf', '/eval-docente/pregrado', '/eval-docente/pregrado/importar']) {
      expect(openapi.paths[ruta]).toBeDefined();
    }
    const tags = Object.values(openapi.paths).flatMap((r) => Object.values(r).flatMap((op) => op.tags ?? []));
    expect(tags.some((t) => t.includes('(pendiente)'))).toBe(false);
    expect(openapi.paths['/eval-docente/respuestas'].post.responses[501]).toBeUndefined();
  });

  it('sirve Swagger UI y el JSON', async () => {
    expect((await request(app).get('/api/docs/openapi.json')).body.openapi).toBe('3.0.3');
    const ui = await request(app).get('/api/docs/');
    expect(ui.status).toBe(200);
    expect(ui.text).toMatch(/swagger-ui/);
  });
});
