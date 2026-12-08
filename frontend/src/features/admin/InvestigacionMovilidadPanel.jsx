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
  { id: 'pasantias', titulo: 'Pasantías', recurso: 'pasantias-detalle' },
]

// Lista de estudiantes con casillas y buscador (tesis nueva y participantes de un producto).
function ListaEstudiantes({ lista, marcados, onAlternar }) {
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
            <input type="checkbox" checked={marcados.has(e.id)} onChange={() => onAlternar(e.id)} />
            <span>{e.apellidos} {e.nombres} <span className="texto-suave">· {e.identificacion}</span></span>
          </label>
        ))}
        {visibles.length === 0 && <span className="texto-suave">Ningún estudiante coincide con la búsqueda.</span>}
      </div>
    </div>
  )
}

// Tesis nueva (decisión del usuario, 2026-12-08): se registra con su(s) estudiante(s), obligatorio; al guardarla,
// esos estudiantes cuentan como graduados de su promoción.
function NuevaTesis({ cohortes, onClose, onGuardado }) {
  const promociones = [...cohortes].sort((a, b) => (a.periodo_inicio < b.periodo_inicio ? 1 : -1))
  const [datos, setDatos] = useState({ id_cohorte: promociones[0] ? String(promociones[0].id_cohorte) : '', cita: '', anio: '', enlace: '' })
  const [marcados, setMarcados] = useState(new Set())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)
  const estudiantes = useApi(
    () => (datos.id_cohorte ? cursosApi.estudiantesCohorte(datos.id_cohorte) : Promise.resolve({ data: [] })), [datos.id_cohorte])
  const lista = (estudiantes.data ?? []).filter((e) => e.estado !== 'retirado').map((e) => ({ ...e, id: e.id_estudiante }))
  const cambiar = (campo) => (e) => {
    setDatos((d) => ({ ...d, [campo]: e.target.value }))
    if (campo === 'id_cohorte') setMarcados(new Set())
  }
  const alternar = (id) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const guardar = async (e) => {
    e.preventDefault()
    setGuardando(true)
    setError(null)
    try {
      await adminApi.crearTesis({
        id_cohorte: Number(datos.id_cohorte), cita: datos.cita.trim(), anio: datos.anio ? Number(datos.anio) : null,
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
    <Modal titulo="Agregar tesis" onClose={onClose} ancho={760}>
      <form onSubmit={guardar} className="flex flex-col gap-space-sm">
        <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-[1fr_8rem]">
          <div className="campo">
            <label htmlFor="t-promocion">Promoción *</label>
            <select id="t-promocion" required value={datos.id_cohorte} onChange={cambiar('id_cohorte')}>
              {promociones.map((c) => <option key={c.id_cohorte} value={c.id_cohorte}>Promoción {c.nombre} ({c.periodo_inicio})</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="t-anio">Año</label>
            <input id="t-anio" type="number" min={1990} max={2100} value={datos.anio} onChange={cambiar('anio')} />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="t-cita">Cita bibliográfica *</label>
          <textarea id="t-cita" required rows={3} value={datos.cita} onChange={cambiar('cita')} />
        </div>
        <div className="campo">
          <label htmlFor="t-enlace">Enlace (repositorio o URL)</label>
          <input id="t-enlace" type="text" maxLength={255} value={datos.enlace} onChange={cambiar('enlace')} />
        </div>
        <fieldset className="flex flex-col gap-1 rounded-lg border border-outline-variant p-space-sm">
          <legend className="px-1 text-label-md font-semibold">Estudiante(s) de la tesis * <span className="texto-suave">({marcados.size} elegido(s))</span></legend>
          <p className="m-0 texto-suave">Al guardar, los estudiantes elegidos cuentan como graduados de la promoción.</p>
          <ErrorApi error={estudiantes.error} onReintentar={estudiantes.recargar} />
          {estudiantes.cargando && !estudiantes.data ? <Cargando /> : lista.length
            ? <ListaEstudiantes lista={lista} marcados={marcados} onAlternar={alternar} />
            : <p className="m-0 texto-suave">La promoción no tiene estudiantes registrados: regístrelos primero en Usuarios.</p>}
        </fieldset>
        <ErrorApi error={error} />
        <div className="modal-acciones">
          <button type="button" className="btn btn-secundario" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando || !marcados.size || !datos.cita.trim()}>{guardando ? 'Guardando…' : 'Guardar tesis'}</button>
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
  const [nuevaTesis, setNuevaTesis] = useState(false)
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
      {apartado.tipo ? (
        <p className="m-0 text-body-sm text-on-surface-variant">
          {apartado.titulo} de los estudiantes, con su cita bibliográfica. Con «Estudiantes» se marcan los estudiantes registrados
          que participaron (aparecen en su ficha). Los totales de «Producción científica» de cada promoción se calculan de estos
          registros; las promociones sin registros conservan el histórico del libro.
          {apartado.tipo === 'Tesis' && ' Cada tesis se registra con su(s) estudiante(s): con ella el estudiante cuenta como graduado y se actualiza la cifra de graduados de su promoción.'}
        </p>
      ) : (
        <p className="m-0 text-body-sm text-on-surface-variant">
          Registro detallado de cada pasantía (nacional o internacional), con estudiante, institución, fechas y control de soporte
          documental (sin subir archivos). Las promociones con registros detallados calculan automáticamente los totales de «Pasantías».
        </p>
      )}
      {recurso ? (
        <RecursoTabla
          key={`${apartado.id}-${version}`}
          recurso={recurso}
          cohortes={cohortes}
          apartado={apartado.tipo ? { filtrar: (f) => f.tipo === apartado.tipo, valores: { tipo: apartado.tipo } } : undefined}
          accionExtra={apartado.tipo ? { etiqueta: 'Estudiantes', onClick: setParticipantesDe } : undefined}
          agregar={apartado.tipo === 'Tesis' ? { etiqueta: 'Agregar tesis', onClick: () => setNuevaTesis(true) } : undefined}
        />
      ) : <p className="texto-suave">No hay datos disponibles para su rol.</p>}
      {participantesDe && <EstudiantesDelProducto producto={participantesDe} onClose={() => setParticipantesDe(null)} onGuardado={recargar} />}
      {nuevaTesis && <NuevaTesis cohortes={cohortes ?? []} onClose={() => setNuevaTesis(false)} onGuardado={recargar} />}
    </div>
  )
}
