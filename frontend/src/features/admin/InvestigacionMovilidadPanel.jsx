import { useState } from 'react'
import * as adminApi from '../../api/adminApi'
import * as cursosApi from '../../api/cursosApi'
import useApi from '../../hooks/useApi'
import Modal from '../../components/common/Modal.jsx'
import { Cargando, ErrorApi } from '../../components/common/Estado.jsx'
import RecursoTabla from './RecursoTabla.jsx'

// «Investigación y movilidad» en Gestión académica › Datos del programa › Académicas (decisión del usuario,
// 2026-11-24): un apartado por tipo de producto de investigación (hoja «Productos de investigación», de la que
// se calculan los totales de «Producción científica» de cada promoción) y las pasantías (movilidad). Aquí se
// registra también qué estudiantes participaron en cada producto; su ficha de usuario solo lo consulta.
const APARTADOS = [
  { id: 'articulos', titulo: 'Artículos', tipo: 'Artículo' },
  { id: 'ponencias', titulo: 'Ponencias', tipo: 'Ponencia' },
  { id: 'software', titulo: 'Software', tipo: 'Software' },
  { id: 'prototipos', titulo: 'Prototipos', tipo: 'Prototipo' },
  { id: 'tesis', titulo: 'Tesis', tipo: 'Tesis' },
  { id: 'pasantias', titulo: 'Pasantías', recurso: 'pasantias-detalle', tipo: 'Pasantía' },
]

// Lista de estudiantes con casillas y buscador (producto nuevo y participantes de un producto).
function ListaEstudiantes({ lista, marcados, onAlternar, unico = false }) {
  const [busqueda, setBusqueda] = useState('')
  const q = busqueda.trim().toLowerCase()
  const visibles = lista.filter((e) => !q || `${e.nombres} ${e.apellidos} ${e.identificacion}`.toLowerCase().includes(q))
  return (
    <div className="flex flex-col gap-1">
      <input type="search" placeholder="Buscar por nombre o identificación" aria-label="Buscar estudiante" value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)} />
      <div className="flex max-h-[40vh] flex-col gap-1 overflow-y-auto">
        {visibles.map((e) => (
          <label key={e.id} className="flex items-center gap-2 text-body-sm">
            <input type={unico ? 'radio' : 'checkbox'} name={unico ? 'estudiante-unico' : undefined} checked={marcados.has(e.id)} onChange={() => onAlternar(e.id)} />
            <span>{e.apellidos} {e.nombres} <span className="texto-suave">· {e.identificacion}</span></span>
          </label>
        ))}
        {visibles.length === 0 && <span className="texto-suave">Ningún estudiante coincide con la búsqueda.</span>}
      </div>
    </div>
  )
}

// Lo propio de cada tipo de producto. Todos llevan los mismos datos (cita, año, enlace y estudiantes: asesoría del
// 25-nov-2026, «técnicamente lo mismo»); cambian las indicaciones. La tesis exige su(s) estudiante(s), que al
// guardarla cuentan como graduados de su promoción (decisión del usuario, 2026-12-08).
const TIPOS = {
  Artículo: { cita: 'Autores, «Título del artículo», Revista, vol., n.°, págs., año.', enlace: 'Enlace (DOI o URL)', placeholderEnlace: 'https://doi.org/…' },
  Ponencia: { cita: 'Autores, «Título de la ponencia», Nombre del evento, ciudad, fecha.', enlace: 'Enlace (memorias o URL del evento)', placeholderEnlace: 'https://…' },
  Software: { cita: 'Autores, Nombre del software, versión, registro (DNDA) si lo tiene, año.', enlace: 'Enlace (repositorio o URL)', placeholderEnlace: 'https://github.com/…' },
  Prototipo: { cita: 'Autores, Nombre y descripción breve del prototipo, año.', enlace: 'Enlace (documentación, video o URL)', placeholderEnlace: 'https://…' },
  Tesis: { cita: 'Autor(es), «Título de la tesis», Maestría en Ingeniería Electrónica, Universidad de Nariño, año.', enlace: 'Enlace (repositorio o URL)', placeholderEnlace: 'https://sired.udenar.edu.co/…' },
}

// La pasantía también se elige en el menú (decisión del usuario, 2026-12-08), con sus propios datos (hoja «Pasantías
// detalladas»): un estudiante, ámbito, institución, fechas y soporte.
const PASANTIA = 'Pasantía'

// Registro nuevo de cualquier tipo: el tipo arranca en el del apartado abierto y se puede cambiar. Los estudiantes
// se eligen (con buscador) entre los registrados en la promoción.
function NuevoProducto({ tipoInicial, cohortes, onClose, onGuardado }) {
  const promociones = [...cohortes].sort((a, b) => (a.periodo_inicio < b.periodo_inicio ? 1 : -1))
  const [datos, setDatos] = useState({
    tipo: tipoInicial, id_cohorte: promociones[0] ? String(promociones[0].id_cohorte) : '', cita: '', anio: '', enlace: '',
    ambito: 'Nacional', institucion: '', fecha_inicio: '', fecha_fin: '', tiene_soporte: false, soporte_detalle: '',
  })
  const [marcados, setMarcados] = useState(new Set())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const estudiantes = useApi(
    () => (datos.id_cohorte ? cursosApi.estudiantesCohorte(datos.id_cohorte) : Promise.resolve({ data: [] })), [datos.id_cohorte])
  const lista = (estudiantes.data ?? []).filter((e) => e.estado !== 'retirado').map((e) => ({ ...e, id: e.id_estudiante }))
  const esTesis = datos.tipo === 'Tesis'
  const esPasantia = datos.tipo === PASANTIA
  const ayuda = TIPOS[datos.tipo] ?? {}
  const cambiar = (campo) => (e) => {
    setDatos((d) => ({ ...d, [campo]: e.target.value }))
    if (campo === 'id_cohorte') setMarcados(new Set())
  }
  const cambiarTipo = (e) => {
    const tipo = e.target.value
    setDatos((d) => ({ ...d, tipo }))
    if (tipo === PASANTIA) setMarcados((m) => new Set([...m].slice(0, 1)))
  }
  // La pasantía es de un solo estudiante.
  const alternar = (id) => setMarcados((m) => {
    if (esPasantia) return new Set([id])
    const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n
  })
  const guardar = async (e) => {
    e.preventDefault()
    setGuardando(true)
    setError(null)
    try {
      if (esPasantia) {
        const est = lista.find((x) => marcados.has(x.id))
        await adminApi.crear({ id: 'pasantias-detalle' }, {
          id_cohorte: Number(datos.id_cohorte), tipo: datos.ambito, estudiante: `${est.apellidos} ${est.nombres}`,
          institucion: datos.institucion.trim(), fecha_inicio: datos.fecha_inicio, fecha_fin: datos.fecha_fin || null,
          tiene_soporte: datos.tiene_soporte, soporte_detalle: datos.soporte_detalle.trim() || null,
        })
      } else await adminApi.crearProducto({
        tipo: datos.tipo, id_cohorte: Number(datos.id_cohorte), cita: datos.cita.trim(), anio: datos.anio ? Number(datos.anio) : null,
        enlace: datos.enlace.trim() || null, id_estudiantes: [...marcados],
      })
      onGuardado()
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setGuardando(false)
    }
  }
  return (
    <Modal titulo="Agregar registro de investigación y movilidad" onClose={onClose} ancho={760}>
      <form onSubmit={guardar} className="flex flex-col gap-space-sm">
        <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-[12rem_1fr_8rem]">
          <div className="campo">
            <label htmlFor="p-tipo">Tipo *</label>
            <select id="p-tipo" required value={datos.tipo} onChange={cambiarTipo}>
              {[...Object.keys(TIPOS), PASANTIA].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="p-promocion">Promoción *</label>
            <select id="p-promocion" required value={datos.id_cohorte} onChange={cambiar('id_cohorte')}>
              {promociones.map((c) => <option key={c.id_cohorte} value={c.id_cohorte}>Promoción {c.nombre} ({c.periodo_inicio})</option>)}
            </select>
          </div>
          {esPasantia ? (
            <div className="campo">
              <label htmlFor="p-ambito">Ámbito *</label>
              <select id="p-ambito" required value={datos.ambito} onChange={cambiar('ambito')}>
                <option>Nacional</option><option>Internacional</option>
              </select>
            </div>
          ) : (
            <div className="campo">
              <label htmlFor="p-anio">Año</label>
              <input id="p-anio" type="number" min={1990} max={2100} value={datos.anio} onChange={cambiar('anio')} />
            </div>
          )}
        </div>
        {esPasantia ? (
          <>
            <div className="campo">
              <label htmlFor="p-institucion">Institución o entidad *</label>
              <input id="p-institucion" type="text" required maxLength={200} value={datos.institucion} onChange={cambiar('institucion')} />
            </div>
            <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-2">
              <div className="campo">
                <label htmlFor="p-fecha_inicio">Fecha de inicio *</label>
                <input id="p-fecha_inicio" type="date" required value={datos.fecha_inicio} onChange={cambiar('fecha_inicio')} />
              </div>
              <div className="campo">
                <label htmlFor="p-fecha_fin">Fecha de finalización</label>
                <input id="p-fecha_fin" type="date" min={datos.fecha_inicio || undefined} value={datos.fecha_fin} onChange={cambiar('fecha_fin')} />
              </div>
            </div>
            <div className="grid grid-cols-1 items-end gap-space-sm sm:grid-cols-[12rem_1fr]">
              <label className="campo-check sm:pb-3">
                <input type="checkbox" checked={datos.tiene_soporte} onChange={(e) => setDatos((d) => ({ ...d, tiene_soporte: e.target.checked }))} />
                Tiene soporte
              </label>
              <div className="campo">
                <label htmlFor="p-soporte">Detalle del soporte</label>
                <input id="p-soporte" type="text" maxLength={255} value={datos.soporte_detalle} onChange={cambiar('soporte_detalle')} />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="campo">
              <label htmlFor="p-cita">Cita bibliográfica *</label>
              <textarea id="p-cita" required rows={3} placeholder={ayuda.cita} value={datos.cita} onChange={cambiar('cita')} />
            </div>
            <div className="campo">
              <label htmlFor="p-enlace">{ayuda.enlace}</label>
              <input id="p-enlace" type="text" maxLength={255} placeholder={ayuda.placeholderEnlace} value={datos.enlace} onChange={cambiar('enlace')} />
            </div>
          </>
        )}
        <fieldset className="flex flex-col gap-1 rounded-lg border border-outline-variant p-space-sm">
          <legend className="px-1 text-label-md font-semibold">
            {esPasantia ? 'Estudiante *' : esTesis ? 'Estudiante(s) de la tesis *' : 'Estudiantes participantes'}
            {!esPasantia && <span className="texto-suave"> ({marcados.size} elegido(s))</span>}
          </legend>
          <p className="m-0 texto-suave">
            {esPasantia ? 'Estudiante de la promoción que realizó la pasantía.'
              : esTesis ? 'Al guardar, los estudiantes elegidos cuentan como graduados de la promoción.' : 'Estudiantes registrados en la promoción; aparecen en su ficha.'}
          </p>
          <ErrorApi error={estudiantes.error} onReintentar={estudiantes.recargar} />
          {estudiantes.cargando && !estudiantes.data ? <Cargando /> : lista.length
            ? <ListaEstudiantes key={datos.id_cohorte} lista={lista} marcados={marcados} onAlternar={alternar} unico={esPasantia} />
            : <p className="m-0 texto-suave">La promoción no tiene estudiantes registrados: regístrelos primero en Usuarios.</p>}
        </fieldset>
        <ErrorApi error={error} />
        <div className="modal-acciones">
          <button type="button" className="btn btn-secundario" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando || ((esTesis || esPasantia) && !marcados.size) || (!esPasantia && !datos.cita.trim())}>
            {guardando ? 'Guardando…' : `Guardar ${datos.tipo.toLowerCase()}`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// Estudiantes registrados de la promoción del producto: se marcan los que participaron. En una tesis son
// obligatorios (al menos uno) y cuentan como graduados.
function EstudiantesDelProducto({ producto, onClose, onGuardado }) {
  const datos = useApi(() => adminApi.estudiantesDeProducto(producto.id_producto), [producto.id_producto])
  const [marcados, setMarcados] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const lista = datos.data?.estudiantes ?? []
  const esTesis = producto.tipo === 'Tesis'
  const actuales = marcados ?? new Set(lista.filter((e) => e.vinculado).map((e) => e.id_usuario))
  const alternar = (id) => setMarcados(() => { const n = new Set(actuales); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const guardar = async () => {
    setGuardando(true)
    setError(null)
    try {
      await adminApi.vincularEstudiantes(producto.id_producto, [...actuales])
      onGuardado?.()
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setGuardando(false)
    }
  }
  return (
    <Modal titulo={`Estudiantes · ${producto.tipo}`} onClose={onClose} ancho={640}>
      <div className="flex flex-col gap-space-sm">
        <p className="m-0 text-body-sm text-on-surface-variant">{producto.cita}</p>
        {producto.estudiantes && <p className="m-0 texto-suave">Participantes según el registro: {producto.estudiantes}</p>}
        <ErrorApi error={datos.error ?? error} onReintentar={datos.recargar} />
        {datos.cargando && !datos.data ? <Cargando /> : (
          lista.length ? (
            <ListaEstudiantes lista={lista.map((e) => ({ ...e, id: e.id_usuario }))} marcados={actuales} onAlternar={alternar} />
          ) : <p className="m-0 texto-suave">La promoción {datos.data?.producto.cohorte} no tiene estudiantes registrados (Usuarios).</p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secundario" onClick={onClose}>Cancelar</button>
          {esTesis && <p className="m-0 mr-auto self-center texto-suave">La tesis requiere al menos un estudiante; los marcados cuentan como graduados.</p>}
          <button type="button" className="btn btn-primario" disabled={guardando || !lista.length || (esTesis && !actuales.size)} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </Modal>
  )
}

export default function InvestigacionMovilidadPanel({ recursos, cohortes, apartadoInicial }) {
  const [activo, setActivo] = useState(APARTADOS.some((a) => a.id === apartadoInicial) ? apartadoInicial : APARTADOS[0].id)
  const [participantesDe, setParticipantesDe] = useState(null)
  const [nuevo, setNuevo] = useState(false)
  const [version, setVersion] = useState(0)
  const recargar = () => setVersion((v) => v + 1)
  const apartado = APARTADOS.find((a) => a.id === activo)
  const recurso = recursos.find((r) => r.id === (apartado.recurso ?? 'productos'))

  return (
    <div className="flex flex-col gap-space-md">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Apartados de investigación y movilidad">
        {APARTADOS.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={a.id === activo} onClick={() => setActivo(a.id)}
            className={`rounded-lg border px-3 py-1 text-label-md transition-colors ${
              a.id === activo ? 'border-secondary bg-secondary/10 font-semibold text-secondary' : 'border-outline-variant text-on-surface-variant hover:bg-surface-container'}`}>
            {a.titulo}
          </button>
        ))}
      </div>
      {recurso ? (
        <RecursoTabla
          key={`${apartado.id}-${version}`}
          recurso={recurso}
          cohortes={cohortes}
          apartado={apartado.recurso ? undefined : { filtrar: (f) => f.tipo === apartado.tipo, valores: { tipo: apartado.tipo } }}
          accionExtra={apartado.recurso ? undefined : { etiqueta: 'Estudiantes', onClick: setParticipantesDe }}
          agregar={apartado.tipo ? { etiqueta: 'Agregar registro', onClick: () => setNuevo(true) } : undefined}
        />
      ) : <p className="texto-suave">No hay datos disponibles para su rol.</p>}
      {participantesDe && <EstudiantesDelProducto producto={participantesDe} onClose={() => setParticipantesDe(null)} onGuardado={recargar} />}
      {nuevo && <NuevoProducto tipoInicial={apartado.tipo} cohortes={cohortes ?? []} onClose={() => setNuevo(false)} onGuardado={recargar} />}
    </div>
  )
}
