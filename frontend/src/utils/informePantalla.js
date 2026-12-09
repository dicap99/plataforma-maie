// Contenido de un informe PDF tomado de lo que se ve en pantalla (decisión del usuario, 2026-12-09): el PDF lleva
// exactamente las gráficas visibles con los filtros, la vista (pestaña o «Agrupar por») y las series de la leyenda
// elegidas, más los indicadores y las tablas de las secciones. El backend solo compone el documento.
//
// Se reconocen por atributos que ponen los componentes:
//   [data-informe="grafica"] (ChartCard): data-titulo, data-subtitulo, data-tabla (JSON ya formateado), su SVG y su
//      leyenda ([data-serie-nombre] con aria-pressed="true" = serie visible).
//   [data-informe="seccion"]: título (h2/h3), subtítulo (p) y sus <table>.
//   [data-kpi-etiqueta] / [data-kpi-valor] (TarjetaKpi).
//   Filtros: <label> con <select> dentro de [aria-label="Filtros"] (solo los que tienen un valor elegido).

const ESCALA = 2; // resolución de las imágenes (2× para que se vean nítidas impresas)
const texto = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

// SVG de Recharts → PNG (data URL) con fondo blanco.
const svgAPng = (svg) => new Promise((resolve) => {
  const { width, height } = svg.getBoundingClientRect()
  if (!width || !height) { resolve(null); return }
  const copia = svg.cloneNode(true)
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copia.setAttribute('width', width)
  copia.setAttribute('height', height)
  copia.style.fontFamily = getComputedStyle(svg).fontFamily || 'Arial, sans-serif'
  const fondo = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  Object.entries({ x: 0, y: 0, width, height, fill: '#ffffff' }).forEach(([k, v]) => fondo.setAttribute(k, v))
  copia.insertBefore(fondo, copia.firstChild)
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copia)], { type: 'image/svg+xml;charset=utf-8' }))
  const img = new Image()
  img.onload = () => {
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.round(width * ESCALA)
    lienzo.height = Math.round(height * ESCALA)
    const ctx = lienzo.getContext('2d')
    ctx.scale(ESCALA, ESCALA)
    ctx.drawImage(img, 0, 0, width, height)
    URL.revokeObjectURL(url)
    resolve({ imagen: lienzo.toDataURL('image/png'), ancho: width, alto: height })
  }
  img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
  img.src = url
})

const tablaDom = (tabla) => {
  const columnas = [...tabla.querySelectorAll('thead th')].map(texto)
  const filas = [...tabla.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td, th')].map(texto))
  return { columnas, filas: filas.filter((f) => f.some(Boolean)) }
}

const grafica = async (el) => {
  const svg = el.querySelector('svg.recharts-surface')
  const imagen = svg ? await svgAPng(svg) : null
  let tabla = null
  try { tabla = el.dataset.tabla ? JSON.parse(el.dataset.tabla) : null } catch { tabla = null }
  // Sin gráfica visible (p. ej. «No hay rúbricas completas…» o la vista de tabla): se informa el mensaje o la tabla.
  const lienzo = el.querySelector('[data-lienzo]')
  const mensaje = !imagen && lienzo && !lienzo.querySelector('table') ? texto(lienzo) || null : null
  const leyenda = [...el.querySelectorAll('[data-serie-nombre]')]
    .filter((b) => b.getAttribute('aria-pressed') !== 'false')
    .map((b) => ({ nombre: b.dataset.serieNombre, color: b.dataset.serieColor }))
  return { tipo: 'grafica', titulo: el.dataset.titulo, subtitulo: el.dataset.subtitulo || null, ...(imagen ?? {}), leyenda, tabla, mensaje }
}

const seccion = (el) => ({
  tipo: 'seccion',
  titulo: texto(el.querySelector('h2, h3')),
  subtitulo: texto(el.querySelector('h2 + p, h3 + p')) || null,
  // Las tablas de una gráfica de la sección van con esa gráfica.
  tablas: [...el.querySelectorAll('table')].filter((t) => !t.closest('[data-informe="grafica"]')).map(tablaDom).filter((t) => t.columnas.length),
})

export async function capturarPantalla(raiz, titulo) {
  const filtros = [...raiz.querySelectorAll('[aria-label="Filtros"] label')].flatMap((label) => {
    const select = label.querySelector('select')
    if (!select || select.value === '') return []
    return [{ etiqueta: texto(label.childNodes[0]), valor: texto(select.selectedOptions[0]) }]
  })
  const vista = [
    ...[...raiz.querySelectorAll('[role="tab"][aria-selected="true"]')].map(texto),
    ...[...raiz.querySelectorAll('[role="radio"][aria-checked="true"]')].map((b) => texto(b.querySelector('.font-display') ?? b)),
  ].filter(Boolean).join(' · ') || null
  const kpis = [...raiz.querySelectorAll('[data-kpi-etiqueta]')].map((e) => ({
    etiqueta: texto(e), valor: texto(e.parentElement.querySelector('[data-kpi-valor]')),
  }))
  const bloques = []
  for (const el of raiz.querySelectorAll('[data-informe]')) {
    bloques.push(el.dataset.informe === 'grafica' ? await grafica(el) : seccion(el))
  }
  return { titulo, filtros, vista, kpis, bloques }
}
