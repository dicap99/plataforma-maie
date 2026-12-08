import { useEffect, useMemo, useState } from 'react'
import * as evalApi from '../../api/evalDocenteApi'
import useApi from '../../hooks/useApi'
import { Cargando, ErrorApi } from '../../components/common/Estado.jsx'
import Icono from '../../components/common/Icono.jsx'
import Modal from '../../components/common/Modal.jsx'
import ChartCard from '../../components/charts/ChartCard.jsx'
import GraficoBarras from '../../components/charts/GraficoBarras.jsx'
import GraficoLineas from '../../components/charts/GraficoLineas.jsx'
import TarjetaKpi, { Insignia } from '../admin/panel/TarjetaKpi.jsx'
import DetalleUnidad from './DetalleUnidad.jsx'
import {
  CategoriaInsignia, COLOR_CATEGORIA, colorDePct, Encabezado, ETIQUETA_POBLACION, ip, LeyendaCategorias, proporcion, Seccion, ejePct,
} from './comun.jsx'

// Resultados de la evaluación docente (RF-EVAL-02 a 04): consolidado según el Acuerdo 058 de 2022, solo con
// sus indicadores (decisión del usuario, 2026-12-08): %IP por característica y variable, IDST-D por docente,
// IDSC-Prom / IDSC-Prog y resumen estadístico (promedio, desviación, mejor y peor) en cada nivel (Art. 12).
// EE, EC y AE se reportan por separado (el Acuerdo no define ponderación entre fuentes).
const pct100 = (v) => (v === null || v === undefined ? null : v * 100)
const extremo = (x) => (x ? `${x.etiqueta} (${ip(x.pct_ip)})` : '—')

function Selector({ etiqueta, valor, onChange, opciones }) {
  return (
    <label className="flex min-w-44 flex-1 flex-col gap-1 text-label-sm font-semibold uppercase text-on-surface-variant">
      {etiqueta}
      <select className="rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md normal-case text-on-surface"
        value={valor} onChange={(e) => onChange(e.target.value)}>
        {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
      </select>
    </label>
  )
}

// Art. 12: calificaciones de cada variable consolidadas en la promoción o el programa (plegable).
function TablaVariables({ variables }) {
  const [ver, setVer] = useState(false)
  if (!variables?.length) return null
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="self-start text-body-sm font-semibold text-secondary" onClick={() => setVer((v) => !v)} aria-expanded={ver}>
        {ver ? 'Ocultar' : 'Ver'} calificaciones por variable
      </button>
      {ver && (
        <div className="tabla-scroll">
          <table className="text-body-sm">
            <thead><tr><th>Variable</th><th className="num">Docentes</th><th className="num">Promedio %IP</th><th className="num">Desviación</th><th>Mejor</th><th>Peor</th></tr></thead>
            <tbody>
              {variables.map((v) => (
                <tr key={v.codigo}>
                  <td><strong>{v.codigo}</strong> {v.texto}</td>
                  <td className="num">{v.n}</td>
                  <td className="num">{ip(v.promedio)}</td>
                  <td className="num">{ip(v.desviacion)}</td>
                  <td>{extremo(v.mejor)}</td>
                  <td>{extremo(v.peor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function GraficoPromocion({ cohorte, unidades, caracteristicas }) {
  const [metrica, setMetrica] = useState('idst')
  const conEE = unidades.filter((u) => u.ee)
  if (!conEE.length) return null
  const esIdst = metrica === 'idst'
  const filas = conEE.map((u) => {
    if (esIdst) return { docente: u.docente, valor: pct100(u.ee.idst_d.valor), sigla: null }
    const c = u.ee.caracteristicas.find((x) => String(x.caracteristica) === metrica)
    return { docente: u.docente, valor: c?.pct_ip ?? null, sigla: c?.sigla }
  })
  const tituloMetrica = esIdst
    ? 'IDST-D (variables con GF o F)'
    : `%IP C${metrica}. ${caracteristicas.find((x) => String(x.caracteristica) === metrica)?.nombre ?? ''}`
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-sm font-semibold text-on-surface-variant">Gráfica de desempeño por docente</span>
        <select aria-label={`Métrica por docente Promoción ${cohorte}`}
          className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-body-sm text-on-surface"
          value={metrica} onChange={(e) => setMetrica(e.target.value)}>
          <option value="idst">IDST-D por docente</option>
          {caracteristicas.map((c) => <option key={c.caracteristica} value={String(c.caracteristica)}>%IP C{c.caracteristica}. {c.nombre}</option>)}
        </select>
      </div>
      <ChartCard titulo={`${esIdst ? 'IDST-D' : '%IP'} por docente · Promoción ${cohorte}`} subtitulo={esIdst ? tituloMetrica : `${tituloMetrica} · color fijo por categoría de desempeño`} altura="h-72"
        tabla={{ columnas: [{ clave: 'docente', titulo: 'Docente' }, { clave: 'valor', titulo: esIdst ? 'IDST-D' : '%IP', formato: ip }, ...(esIdst ? [] : [{ clave: 'sigla', titulo: 'Categoría' }])], filas }}>
        <GraficoBarras datos={filas} ejeX="docente" dominio={[0, 100]} formato={ip} formatoEje={ejePct}
          series={[{ clave: 'valor', nombre: tituloMetrica, ...(esIdst ? { color: '#040039' } : { colorPorDato: (f) => COLOR_CATEGORIA[f.sigla] ?? colorDePct(f.valor) }) }]} />
      </ChartCard>
    </div>
  )
}

// Celda de EC o AE: IDST-D de la fuente (el Acuerdo no define un %IP global).
const celdaFuente = (r) => (r ? <span title={r.caracteristicas.filter((c) => c.cuenta_docente).map((c) => `C${c.caracteristica} ${c.sigla ?? '—'}`).join(' · ')}>{proporcion(r.idst_d.valor)}</span> : 'Pendiente')

export default function ResultadosEvaluacionPage() {
  const periodos = useApi(evalApi.listarPeriodos)
  const conDatos = (periodos.data ?? []).filter((p) => p.avance.ee.posgrado.recibidas + p.avance.ee.pregrado.recibidas > 0 || p.publicado)
  const [periodo, setPeriodo] = useState('')
  const [poblacion, setPoblacion] = useState('todas')
  const [cohorte, setCohorte] = useState('')
  const [detalle, setDetalle] = useState(null)

  useEffect(() => {
    if (!periodo && conDatos.length) setPeriodo(conDatos[0].periodo)
  }, [periodo, conDatos])

  const res = useApi(() => (periodo ? evalApi.resultados({ periodo, poblacion }) : Promise.resolve({ data: null })), [periodo, poblacion])
  const d = res.data
  const promociones = d?.promociones ?? []
  const visibles = cohorte ? promociones.filter((p) => String(p.id_cohorte) === cohorte) : promociones
  const caracteristicas = d?.programa.idsc ?? []

  // Programa: IDSC-Prog y resumen estadístico por característica (Art. 12).
  const programa = useMemo(() => caracteristicas.map((c) => {
    const r = d.programa.caracteristicas.find((x) => x.caracteristica === c.caracteristica)
    return {
      caracteristica: `C${c.caracteristica}`, nombre: c.nombre, idsc: pct100(c.valor), docentes: `${c.satisfactorios}/${c.docentes}`,
      promedio: r?.promedio ?? null, desviacion: r?.desviacion ?? null, mejor: extremo(r?.mejor), peor: extremo(r?.peor),
    }
  }), [caracteristicas, d])

  // Variación histórica del programa: IDSC-Prog y promedio del %IP de cada característica por semestre.
  const historico = (d?.historico ?? []).map((h) => ({
    periodo: h.periodo,
    ...Object.fromEntries(h.idsc.map((c) => [`i${c.caracteristica}`, pct100(c.valor)])),
    ...Object.fromEntries(h.caracteristicas.map((c) => [`p${c.caracteristica}`, c.promedio])),
  }))
  const seriesHistorico = (prefijo) => caracteristicas.map((c) => ({ clave: `${prefijo}${c.caracteristica}`, nombre: `C${c.caracteristica}. ${c.nombre}` }))
  const columnasHistorico = (prefijo) => [{ clave: 'periodo', titulo: 'Semestre' }, ...caracteristicas.map((c) => ({ clave: `${prefijo}${c.caracteristica}`, titulo: `C${c.caracteristica}`, formato: ip }))]

  return (
    <div className="flex min-w-0 flex-col gap-space-lg">
      <Encabezado icono="insights" titulo="Resultados de desempeño docente">
        Consolidado del semestre por docente, promoción y programa con los indicadores del Acuerdo 058 de 2022 (Art. 12): %IP por
        característica y variable, IDST-D, IDSC-Prom, IDSC-Prog y su resumen estadístico. Las fuentes EE, EC y AE se presentan por separado.
      </Encabezado>

      <Seccion>
        <div className="flex flex-wrap items-end gap-space-sm">
          <Selector etiqueta="Semestre académico" valor={periodo} onChange={(v) => { setPeriodo(v); setCohorte('') }}
            opciones={conDatos.length ? conDatos.map((p) => ({ valor: p.periodo, etiqueta: `${p.periodo}${p.publicado ? ' · publicado' : ''}` })) : [{ valor: '', etiqueta: 'Sin resultados' }]} />
          <Selector etiqueta="Estudiantes" valor={poblacion} onChange={setPoblacion}
            opciones={Object.entries(ETIQUETA_POBLACION).map(([valor, etiqueta]) => ({ valor, etiqueta }))} />
          <Selector etiqueta="Promoción" valor={cohorte} onChange={setCohorte}
            opciones={[{ valor: '', etiqueta: 'Todas' }, ...promociones.map((p) => ({ valor: String(p.id_cohorte), etiqueta: `Promoción ${p.cohorte}` }))]} />
          <div className="flex gap-2">
            <button type="button" className="btn btn-secundario" disabled={!d} onClick={() => evalApi.exportarResultados({ periodo, poblacion })}>
              <Icono nombre="table_view" className="text-[18px]" /> Excel
            </button>
            <button type="button" className="btn btn-primario" disabled={!d} onClick={() => evalApi.informePdf({ periodo, poblacion })}>
              <Icono nombre="picture_as_pdf" className="text-[18px]" /> Informe PDF
            </button>
          </div>
        </div>
        <ErrorApi error={periodos.error ?? res.error} />
        {!periodos.cargando && !conDatos.length && <p className="texto-suave">Aún no hay respuestas de evaluación docente.</p>}
      </Seccion>

      {res.cargando && periodo ? <Cargando /> : d && (
        <>
          <div className="grid gap-space-md sm:grid-cols-2 xl:grid-cols-3">
            <TarjetaKpi etiqueta="Docentes evaluados (EE)" valor={d.programa.docentes} icono="groups" destacado />
            <TarjetaKpi etiqueta="Respuestas de estudiantes" valor={d.programa.respuestas_ee} icono="how_to_reg">
              {d.configuracion.excluir_extremas && <Insignia>{d.programa.excluidas} extremas excluidas (Parágrafo 2)</Insignia>}
            </TarjetaKpi>
            <TarjetaKpi etiqueta="Promociones evaluadas" valor={promociones.length} icono="school" />
          </div>

          <Seccion>
            <LeyendaCategorias />
          </Seccion>

          <ChartCard titulo="Resultados consolidados del programa por característica"
            subtitulo="IDSC-Prog = docentes con GF o F / docentes evaluados (Art. 12, Parágrafo 1); promedio del %IP de los docentes coloreado según su categoría"
            tabla={{ columnas: [{ clave: 'caracteristica', titulo: 'Característica' }, { clave: 'nombre', titulo: 'Nombre' }, { clave: 'idsc', titulo: 'IDSC-Prog', formato: ip }, { clave: 'docentes', titulo: 'Con GF o F' }, { clave: 'promedio', titulo: 'Promedio %IP', formato: ip }, { clave: 'desviacion', titulo: 'Desviación', formato: ip }, { clave: 'mejor', titulo: 'Mejor' }, { clave: 'peor', titulo: 'Peor' }], filas: programa }}>
            <GraficoBarras datos={programa} ejeX="caracteristica" dominio={[0, 100]} formato={ip} formatoEje={ejePct}
              series={[
                { clave: 'idsc', nombre: 'IDSC-Prog', color: '#040039' },
                { clave: 'promedio', nombre: 'Promedio %IP (por categoría)', colorPorDato: (f) => colorDePct(f.promedio) },
              ]} />
          </ChartCard>
          <Seccion>
            <TablaVariables variables={d.programa.variables} />
          </Seccion>

          <div className="grid gap-space-md xl:grid-cols-2 [&>*]:min-w-0">
            <ChartCard titulo="Variación histórica del IDSC-Prog" subtitulo="Docentes con GF o F en cada característica, por semestre"
              tabla={{ columnas: columnasHistorico('i'), filas: historico }}>
              <GraficoLineas datos={historico} ejeX="periodo" dominio={[0, 100]} formato={ip} formatoEje={ejePct} series={seriesHistorico('i')} />
            </ChartCard>
            <ChartCard titulo="Variación histórica del promedio del %IP" subtitulo="Promedio del %IP de los docentes en cada característica, por semestre"
              tabla={{ columnas: columnasHistorico('p'), filas: historico }}>
              <GraficoLineas datos={historico} ejeX="periodo" dominio={[0, 100]} formato={ip} formatoEje={ejePct} series={seriesHistorico('p')} />
            </ChartCard>
          </div>

          {visibles.map((p) => {
            const unidades = d.unidades.filter((u) => u.id_cohorte === p.id_cohorte && (u.ee || u.ec || u.ae))
            const ks = p.idsc.map((c) => c.caracteristica)
            const resumen = (k) => p.caracteristicas.find((c) => c.caracteristica === k)
            const filaResumen = (titulo, fn) => (
              <tr className="texto-suave">
                <td>{titulo}</td><td />
                {ks.map((k) => <td key={k}>{resumen(k) ? fn(resumen(k)) : '—'}</td>)}
                <td colSpan={4} />
              </tr>
            )
            return (
              <Seccion key={p.id_cohorte}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 font-display text-headline-sm text-primary">Promoción {p.cohorte}</h2>
                  <span className="text-body-sm text-on-surface-variant">{p.docentes} docente(s) evaluados</span>
                </div>
                <LeyendaCategorias />
                <div className="tabla-scroll">
                  <table className="text-body-sm">
                    <thead>
                      <tr>
                        <th>Docente</th><th className="num">EE</th>
                        {ks.map((k) => <th key={k}>C{k}</th>)}
                        <th className="num">IDST-D</th><th className="num">EC (IDST-D)</th><th className="num">AE (IDST-D)</th><th><span className="sr-only">Detalle</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {unidades.map((u) => (
                        <tr key={u.id_docente}>
                          <td><span className="font-semibold">{u.docente}</span>{u.afiliacion && <span className="block text-on-surface-variant">{u.afiliacion === 'UDENAR' ? 'UDENAR' : 'Externo'}</span>}</td>
                          <td className="num" title={`Posgrado ${u.poblaciones.posgrado} · pregrado ${u.poblaciones.pregrado}`}>{u.ee?.respuestas ?? 0}</td>
                          {ks.map((k) => {
                            const c = u.ee?.caracteristicas.find((x) => x.caracteristica === k)
                            return <td key={k}>{c ? <CategoriaInsignia sigla={c.sigla} valor={c.pct_ip} compacta /> : '—'}</td>
                          })}
                          <td className="num">{u.ee ? <span title={`${u.ee.idst_d.satisfactorias} de ${u.ee.idst_d.total} variables con GF o F`}>{proporcion(u.ee.idst_d.valor)}</span> : '—'}</td>
                          <td className="num">{celdaFuente(u.ec)}</td>
                          <td className="num">{celdaFuente(u.ae)}</td>
                          <td className="acciones"><button type="button" className="btn btn-secundario" onClick={() => setDetalle({ ...u, periodo })}>Detalle</button></td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td>IDSC-Prom (Acuerdo)</td><td />
                        {ks.map((k) => <td key={k}>{proporcion(p.idsc.find((c) => c.caracteristica === k)?.valor)}</td>)}
                        <td colSpan={4} />
                      </tr>
                      {filaResumen('Promedio %IP', (r) => ip(r.promedio))}
                      {filaResumen('Desviación', (r) => ip(r.desviacion))}
                      {filaResumen('Mejor %IP', (r) => ip(r.mejor?.pct_ip))}
                      {filaResumen('Peor %IP', (r) => ip(r.peor?.pct_ip))}
                    </tbody>
                  </table>
                </div>
                <TablaVariables variables={p.variables} />
                <GraficoPromocion cohorte={p.cohorte} unidades={unidades} caracteristicas={p.idsc} />
              </Seccion>
            )
          })}
        </>
      )}


      {detalle && (
        <Modal titulo={`${detalle.docente} · Promoción ${detalle.cohorte} · ${detalle.periodo}`} onClose={() => setDetalle(null)} ancho={980}>
          <div className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto">
            <button type="button" className="btn btn-secundario self-start" onClick={() => evalApi.informeDocentePdf(detalle.id_docente)}>
              <Icono nombre="picture_as_pdf" className="text-[18px]" /> Informe PDF del docente (con histórico)
            </button>
            <DetalleUnidad unidad={detalle} />
          </div>
        </Modal>
      )}
    </div>
  )
}
