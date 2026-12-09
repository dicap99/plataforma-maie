// Informe PDF armado con lo que el usuario ve en pantalla (decisión del usuario, 2026-12-09): título, filtros y vista
// elegidos, indicadores y, en el mismo orden de la pantalla, cada gráfica (imagen PNG que envía el navegador, con su
// leyenda de series visibles y su tabla de datos) o sección con tablas. El contenido lo arma el frontend
// (frontend/src/utils/informePantalla.js); aquí solo se valida y se compone el documento.
const PDFDocument = require('pdfkit');
const { body } = require('express-validator');

const MARGEN = 50;
const ANCHO_UTIL = 612 - 2 * MARGEN; // carta: 612 × 792 pt
const LIMITE_Y = 742;
const AZUL = '#040039';
const GRIS = '#474650';
const LINEA = '#dce9ff';
const PNG = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGEN = 4 * 1024 * 1024; // caracteres base64 por imagen

// Reglas del cuerpo (express-validator). Textos acotados; las imágenes, solo PNG en base64.
const reglas = [
  body('titulo').isString().trim().notEmpty().isLength({ max: 200 }).withMessage('Título del informe inválido'),
  body('filtros').optional().isArray({ max: 20 }),
  body(['filtros.*.etiqueta', 'filtros.*.valor', 'kpis.*.etiqueta', 'kpis.*.valor']).optional().isString().isLength({ max: 300 }),
  body('vista').optional({ values: 'null' }).isString().isLength({ max: 300 }),
  body('kpis').optional().isArray({ max: 12 }),
  body('bloques').isArray({ max: 80 }).withMessage('bloques debe ser una lista (máximo 80)'),
  body('bloques.*.tipo').isIn(['grafica', 'seccion']).withMessage('Tipo de bloque inválido'),
  body(['bloques.*.titulo', 'bloques.*.subtitulo', 'bloques.*.mensaje']).optional({ values: 'null' }).isString().isLength({ max: 500 }),
  body('bloques.*.imagen').optional({ values: 'null' }).isString().isLength({ max: MAX_IMAGEN }).matches(PNG).withMessage('La imagen debe ser PNG en base64'),
  body(['bloques.*.ancho', 'bloques.*.alto']).optional({ values: 'null' }).isFloat({ min: 1, max: 10000 }),
  body('bloques.*.leyenda').optional({ values: 'null' }).isArray({ max: 30 }),
  body(['bloques.*.tabla.columnas', 'bloques.*.tablas.*.columnas']).optional().isArray({ max: 30 }),
  body(['bloques.*.tabla.filas', 'bloques.*.tablas.*.filas']).optional().isArray({ max: 2000 }),
  body('bloques.*.tablas').optional().isArray({ max: 10 }),
];

const fecha = () => new Date().toISOString().slice(0, 10);
const txt = (v) => (v === null || v === undefined ? '' : String(v));
const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c ?? '') || /^rgba?\([\d\s.,%]+\)$/i.test(c ?? '') ? c : GRIS);

const generarPdf = (titulo, dibujar) => new Promise((resolve, reject) => {
  const doc = new PDFDocument({ size: 'LETTER', margin: MARGEN, bufferPages: true, info: { Title: titulo, Author: 'Plataforma MaIE' } });
  const partes = [];
  doc.on('data', (b) => partes.push(b));
  doc.on('end', () => resolve(Buffer.concat(partes)));
  doc.on('error', reject);
  dibujar(doc);
  doc.end();
});

const asegurar = (doc, alto) => { if (doc.y + alto > LIMITE_Y) doc.addPage(); };

const encabezado = (doc, texto, sub) => {
  asegurar(doc, 60);
  doc.moveDown(0.5).fillColor(AZUL).font('Helvetica-Bold').fontSize(12).text(texto, MARGEN, doc.y, { width: ANCHO_UTIL });
  if (sub) doc.fillColor(GRIS).font('Helvetica').fontSize(8.5).text(sub, { width: ANCHO_UTIL });
  doc.moveDown(0.3).fillColor('black').font('Helvetica');
};

// Tabla con anchos según el contenido; repite el encabezado al cambiar de página.
const tabla = (doc, columnas, filas) => {
  if (!columnas?.length) return;
  const largos = columnas.map((c, i) => Math.min(40, Math.max(txt(c).length, ...filas.slice(0, 200).map((f) => txt(f[i]).length), 3)));
  const total = largos.reduce((s, x) => s + x, 0);
  const anchos = largos.map((l) => (l / total) * ANCHO_UTIL);
  const fila = (valores, negrita) => {
    doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
    const alto = Math.max(10, ...valores.map((v, i) => doc.heightOfString(txt(v), { width: anchos[i] - 4 })));
    if (doc.y + alto + 6 > LIMITE_Y) {
      doc.addPage();
      if (!negrita) fila(columnas, true);
      doc.font('Helvetica').fontSize(7.5);
    }
    const y = doc.y;
    let x = MARGEN;
    valores.forEach((v, i) => {
      doc.fillColor(negrita ? AZUL : 'black').text(txt(v), x + 2, y + 2, { width: anchos[i] - 4 });
      x += anchos[i];
    });
    doc.strokeColor(LINEA).lineWidth(0.5).moveTo(MARGEN, y + alto + 4).lineTo(MARGEN + ANCHO_UTIL, y + alto + 4).stroke();
    doc.x = MARGEN;
    doc.y = y + alto + 6;
  };
  fila(columnas, true);
  filas.forEach((f) => fila(columnas.map((_, i) => f[i]), false));
  doc.fillColor('black').font('Helvetica').moveDown(0.4);
};

// Leyenda: muestra de color y nombre de cada serie visible, en renglones.
const leyenda = (doc, items) => {
  if (!items?.length) return;
  doc.font('Helvetica').fontSize(8);
  let x = MARGEN;
  let y = doc.y + 2;
  for (const it of items) {
    const nombre = txt(it.nombre);
    const ancho = 14 + doc.widthOfString(nombre) + 12;
    if (x + ancho > MARGEN + ANCHO_UTIL) { x = MARGEN; y += 13; }
    doc.save().rect(x, y + 1, 8, 8).fill(color(it.color)).restore();
    doc.fillColor(GRIS).text(nombre, x + 12, y, { lineBreak: false });
    x += ancho;
  }
  doc.x = MARGEN;
  doc.y = y + 16;
};

const grafica = (doc, b) => {
  const imagen = PNG.exec(b.imagen ?? '');
  let alto = 0;
  let ancho = 0;
  if (imagen) {
    ancho = ANCHO_UTIL;
    alto = b.ancho && b.alto ? (ANCHO_UTIL * b.alto) / b.ancho : 220;
    if (alto > 330) { ancho = (ancho * 330) / alto; alto = 330; }
  }
  asegurar(doc, 40 + alto);
  encabezado(doc, txt(b.titulo) || 'Gráfica', b.subtitulo);
  if (imagen) {
    const y = doc.y;
    doc.image(Buffer.from(imagen[1], 'base64'), MARGEN + (ANCHO_UTIL - ancho) / 2, y, { width: ancho, height: alto });
    doc.x = MARGEN;
    doc.y = y + alto + 4;
    leyenda(doc, b.leyenda);
  } else if (b.mensaje) {
    doc.fillColor(GRIS).fontSize(9).text(b.mensaje, MARGEN, doc.y, { width: ANCHO_UTIL }).moveDown(0.4);
  }
  if (b.tabla?.columnas?.length && b.tabla.filas?.length) {
    asegurar(doc, 40);
    doc.fillColor(GRIS).font('Helvetica-Oblique').fontSize(8).text('Datos de la gráfica', MARGEN, doc.y).moveDown(0.2).font('Helvetica');
    tabla(doc, b.tabla.columnas, b.tabla.filas);
  }
};

const generar = async ({ titulo, subtitulo, filtros = [], vista = null, kpis = [], bloques = [] }, nombreBase) => {
  const buffer = await generarPdf(titulo, (doc) => {
    doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(16).text(titulo, { width: ANCHO_UTIL });
    doc.moveDown(0.2).fillColor(GRIS).font('Helvetica').fontSize(9)
      .text(`${subtitulo} · Generado el ${fecha()}`, { width: ANCHO_UTIL });
    if (vista) doc.text(`Vista: ${vista}`, { width: ANCHO_UTIL });
    doc.text(filtros.length ? `Filtros aplicados: ${filtros.map((f) => `${txt(f.etiqueta)}: ${txt(f.valor)}`).join(' · ')}` : 'Filtros: ninguno (todo el programa)',
      { width: ANCHO_UTIL });
    doc.moveDown(0.6).fillColor('black');
    if (kpis.length) {
      encabezado(doc, 'Indicadores');
      tabla(doc, ['Indicador', 'Valor'], kpis.map((k) => [k.etiqueta, k.valor]));
    }
    if (!bloques.length) doc.fillColor(GRIS).fontSize(10).text('No hay gráficas en pantalla con los filtros elegidos.');
    for (const b of bloques) {
      if (b.tipo === 'grafica') grafica(doc, b);
      else {
        encabezado(doc, txt(b.titulo) || 'Sección', b.subtitulo);
        for (const t of b.tablas ?? []) tabla(doc, t.columnas, t.filas ?? []);
      }
    }
    // Numeración de páginas.
    const rango = doc.bufferedPageRange();
    for (let i = 0; i < rango.count; i += 1) {
      doc.switchToPage(rango.start + i);
      doc.page.margins.bottom = 0; // escribir en el margen inferior sin abrir otra página
      doc.fillColor(GRIS).fontSize(7.5).text(`${titulo} · página ${i + 1} de ${rango.count}`, MARGEN, 792 - 35,
        { width: ANCHO_UTIL, align: 'center', lineBreak: false });
    }
  });
  return { nombreArchivo: `${nombreBase}_${fecha()}.pdf`, tipo: 'application/pdf', buffer };
};

module.exports = { reglas, generar };
