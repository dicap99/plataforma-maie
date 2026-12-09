import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as usuariosApi from '../../api/usuariosApi'
import * as adminApi from '../../api/adminApi'
import useApi from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext.jsx'
import Modal from '../../components/common/Modal.jsx'
import { Cargando, ErrorApi } from '../../components/common/Estado.jsx'
import Icono from '../../components/common/Icono.jsx'
import CursosDocente from './CursosDocente.jsx'
import FichaUsuario from './FichaUsuario.jsx'
import PregradoEvaluacionPage from '../evalDocente/PregradoEvaluacionPage.jsx'

// Tipos de usuario del formulario. Técnicamente hay un solo rol «estudiante»: el de posgrado tiene promoción
// de la maestría y el de pregrado no (asesoría 2026-11-25: se presentan como dos tipos de usuario).
const TIPOS = [
  ['coordinador', 'Coordinador'],
  ['docente', 'Docente'],
  ['estudiante-posgrado', 'Estudiante de posgrado'],
  ['estudiante-pregrado', 'Estudiante de pregrado'],
]
const tipoDe = (u) => (u.rol !== 'estudiante' ? u.rol : u.poblacion === 'pregrado' ? 'estudiante-pregrado' : 'estudiante-posgrado')
// Usuario nuevo según la vista abierta: en «Estudiantes de pregrado» el formulario ya viene con ese tipo.
const nuevoSegunVista = (vista) => (vista === 'posgrado' ? { rol: 'estudiante', poblacion: 'posgrado' }
  : vista === 'pregrado' ? { rol: 'estudiante', poblacion: 'pregrado' }
    : { rol: vista === 'coordinacion' ? 'coordinador' : 'docente' })
const VACIO = {
  identificacion: '', nombres: '', apellidos: '', email: '', telefono: '', rol: 'docente', activo: true,
  id_docente: '', id_cohorte: '', estado_promocion: 'matriculado',
}
// Estado del estudiante en su promoción (2026-12-09). «Graduado» no se elige: sale de su tesis registrada.
const ESTADOS_PROMOCION = [
  ['inscrito', 'Inscrito (no se matriculó)'], ['matriculado', 'Matriculado'], ['egresado', 'Egresado'], ['retirado', 'Retirado'],
]
const ETIQUETA_ESTADO = { ...Object.fromEntries(ESTADOS_PROMOCION.map(([v, e]) => [v, e.replace(/ \(.*/, '')])), graduado: 'Graduado' }
const separarCampos = (texto) => String(texto ?? '').split(/\n|,|\s-\s|\+/).map((c) => c.replace(/^[-•\s]+/, '').trim()).filter(Boolean)

// Coordinación registra los cursos en los que participa un docente (el docente solo los consulta en «Mi perfil»).
function CursosDeDocente({ usuario, onClose }) {
  const perfil = useApi(() => adminApi.perfilDocente(usuario.id_docente), [usuario.id_docente])
  const [cursos, setCursos] = useState(null)
  return (
    <Modal titulo={`Cursos de ${usuario.nombres} ${usuario.apellidos}`} onClose={onClose} ancho={900}>
      <ErrorApi error={perfil.error} onReintentar={perfil.recargar} />
      {perfil.data ? (
        <CursosDocente idDocente={usuario.id_docente} cursos={cursos ?? perfil.data.cursos} onCambio={(p) => setCursos(p.cursos)} />
      ) : !perfil.error && <Cargando />}
      <div className="modal-acciones">
        <button type="button" className="btn btn-secundario" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  )
}

// Usuarios y roles (RNF-SEG-01), pestaña de Gestión académica. Coordinación registra los datos de contacto
// (correo y teléfono) y lo propio de cada rol: el estudiante con su promoción, y el docente con el perfil del
// directorio al que se vincula (su afiliación, formación, etc. se editan en Datos del programa → Docentes,
// decisión del usuario, 2026-12-08). Los beneficios del estudiante por
// semestre se editan en la pestaña «Beneficios». Información académica refleja estos datos.
// Usuarios por rol (decisión del usuario, 2026-11-24), con el mismo tratamiento que las OPS: por cada promoción
// se muestran los estudiantes registrados y, hasta completar los matriculados que reporta el libro, renglones
// «por registrar»; cada usuario tiene su ficha de detalle (materias, beneficios, producción o perfil docente).
const VISTAS = [
  { id: 'posgrado', titulo: 'Estudiantes de posgrado' },
  { id: 'pregrado', titulo: 'Estudiantes de pregrado' },
  { id: 'docentes', titulo: 'Docentes' },
  { id: 'coordinacion', titulo: 'Coordinación' },
]
const ordenNombre = (a, b) => `${a.apellidos} ${a.nombres}`.localeCompare(`${b.apellidos} ${b.nombres}`)

export default function UsuariosPage({ embebido = false }) {
  const { usuario: sesion } = useAuth()
  const usuarios = useApi(usuariosApi.listarUsuarios)
  const docentes = useApi(() => adminApi.listar('docentes'))
  const cohortes = useApi(() => adminApi.listar('cohortes'))
  const [editando, setEditando] = useState(null) // null | VACIO | usuario
  const [cursosDe, setCursosDe] = useState(null) // usuario docente cuyos cursos se editan
  const [nuevaPromocion, setNuevaPromocion] = useState(false)
  const [fichaDe, setFichaDe] = useState(null)
  const [temporal, setTemporal] = useState(null) // { usuario, password } que se muestra una sola vez
  const [parametros] = useSearchParams()
  const [vista, setVista] = useState(() => (VISTAS.some((v) => v.id === parametros.get('vista')) ? parametros.get('vista') : 'posgrado'))
  const [busqueda, setBusqueda] = useState('')
  const [errorAccion, setErrorAccion] = useState(null)

  const eliminar = async (u) => {
    if (!window.confirm(`¿Eliminar el usuario ${u.email}?`)) return
    try {
      await usuariosApi.eliminarUsuario(u.id_usuario)
      usuarios.recargar()
    } catch (err) {
      setErrorAccion(err)
    }
  }
  const restablecer = async (u) => {
    if (!window.confirm(`¿Restablecer la contraseña de ${u.nombres} ${u.apellidos}? Su contraseña actual dejará de funcionar y deberá cambiar la temporal al ingresar.`)) return
    setErrorAccion(null)
    try {
      const { data } = await usuariosApi.restablecerPassword(u.id_usuario)
      setTemporal({ usuario: u, password: data.password_temporal })
      usuarios.recargar()
    } catch (err) {
      setErrorAccion(err)
    }
  }
  const editar = (u) => setEditando({
    ...u, telefono: u.telefono ?? '', id_docente: u.id_docente ?? '', id_cohorte: u.id_cohorte ? String(u.id_cohorte) : '',
    estado_promocion: u.estado_promocion ?? 'matriculado',
  })

  const q = busqueda.trim().toLowerCase()
  const coincide = (u) => !q || `${u.nombres} ${u.apellidos} ${u.email} ${u.identificacion}`.toLowerCase().includes(q)
  const todos = usuarios.data ?? []
  const estudiantes = todos.filter((u) => u.rol === 'estudiante')
  const promociones = [...(cohortes.data ?? [])].sort((a, b) => (a.periodo_inicio < b.periodo_inicio ? -1 : 1))

  const acciones = (u) => (
    <td className="acciones whitespace-nowrap">
      <button type="button" className="btn-enlace" onClick={() => setFichaDe(u)}>Ficha</button>
      <button type="button" className="btn-enlace" onClick={() => editar(u)}>Editar</button>
      {u.id_usuario !== sesion.id && <button type="button" className="btn-enlace" onClick={() => restablecer(u)}>Restablecer contraseña</button>}
      {u.rol === 'docente' && u.id_docente && <button type="button" className="btn-enlace" onClick={() => setCursosDe(u)}>Cursos</button>}
      {u.id_usuario !== sesion.id && <button type="button" className="btn-enlace peligro" onClick={() => eliminar(u)}>Eliminar</button>}
    </td>
  )
  const estado = (u) => `${u.activo ? 'Activo' : 'Inactivo'}${u.debe_cambiar_password ? ' · credenciales temporales' : ''}`
  const pendiente = (clave, texto, onRegistrar, columnas) => (
    <tr key={clave} className="text-slate-400">
      <td colSpan={columnas - 1} className="italic">{texto}</td>
      <td className="acciones"><button type="button" className="btn-enlace" onClick={onRegistrar}>Registrar</button></td>
    </tr>
  )

  // ---- Estudiantes de posgrado por promoción ----
  const tablaPosgrado = () => {
    let reportados = 0
    let registradosTotal = 0
    return (
      <table>
        <thead>
          <tr><th>Estudiante</th><th>Identificación</th><th>Correo</th><th>Teléfono</th><th>En la promoción</th><th>Cuenta</th><th><span className="sr-only">Acciones</span></th></tr>
        </thead>
        <tbody>
          {promociones.map((c) => {
            const registrados = estudiantes.filter((u) => u.id_cohorte === c.id_cohorte).sort(ordenNombre)
            const n = Number(c.matriculados ?? c.inscritos ?? 0)
            reportados += n
            registradosTotal += registrados.length
            const faltan = q ? 0 : Math.max(0, n - registrados.length)
            const visibles = registrados.filter(coincide)
            if (q && !visibles.length) return null
            return [
              <tr key={`t-${c.id_cohorte}`} className="bg-slate-50 font-semibold">
                <td colSpan={6}>Promoción {c.nombre} ({c.periodo_inicio} a {c.periodo_fin ?? 'en curso'}) · {n} matriculado(s) reportado(s) · {registrados.length} registrado(s)</td>
                <td className="acciones">
                  <button type="button" className="btn-enlace" onClick={() => setEditando({ ...VACIO, rol: 'estudiante', id_cohorte: String(c.id_cohorte) })}>
                    Agregar estudiante
                  </button>
                </td>
              </tr>,
              ...visibles.map((u) => (
                <tr key={u.id_usuario}>
                  <td>{u.apellidos} {u.nombres}</td><td>{u.identificacion}</td><td>{u.email}</td>
                  <td className="nowrap">{u.telefono ?? <span className="texto-suave">—</span>}</td>
                  <td>{ETIQUETA_ESTADO[u.estado_promocion] ?? '—'}</td><td>{estado(u)}</td>{acciones(u)}
                </tr>
              )),
              ...Array.from({ length: faltan }, (_, i) => pendiente(`p-${c.id_cohorte}-${i}`,
                `Promoción ${c.nombre} · estudiante ${registrados.length + i + 1} de ${n} · por registrar`,
                () => setEditando({ ...VACIO, rol: 'estudiante', id_cohorte: String(c.id_cohorte) }), 7)),
            ]
          })}
        </tbody>
        <tfoot>
          <tr className="font-bold"><td colSpan={7}>Total: {reportados} matriculados reportados · {registradosTotal} registrados en la plataforma</td></tr>
          <tr>
            <td colSpan={7}>
              <button type="button" className="btn btn-secundario" aria-label="Agregar promoción" onClick={() => setNuevaPromocion(true)}>
                <Icono nombre="add" className="text-[18px]" /> Agregar promoción
              </button>
            </td>
          </tr>
        </tfoot>
      </table>
    )
  }

  // ---- Estudiantes de pregrado (sin promoción de la maestría) ----
  const tablaPregrado = () => {
    const lista = estudiantes.filter((u) => !u.id_cohorte && coincide(u)).sort(ordenNombre)
    return (
      <table>
        <thead><tr><th>Estudiante</th><th>Identificación</th><th>Correo</th><th>Estado</th><th><span className="sr-only">Acciones</span></th></tr></thead>
        <tbody>
          {lista.map((u) => <tr key={u.id_usuario}><td>{u.apellidos} {u.nombres}</td><td>{u.identificacion}</td><td>{u.email}</td><td>{estado(u)}</td>{acciones(u)}</tr>)}
          {lista.length === 0 && (
            <tr><td colSpan={5} className="texto-suave">
              No hay cuentas de estudiantes de pregrado. Créelas con «Nuevo usuario».
            </td></tr>
          )}
        </tbody>
      </table>
    )
  }

  // ---- Docentes: con cuenta y perfiles del directorio aún sin cuenta ----
  // Docentes: un solo rol, presentados en dos grupos (decisión del usuario, 2026-11-24).
  const GRUPOS_DOCENTES = [
    { id: 'externos', titulo: 'Docentes externos', de: (a) => a === 'EXTERNO' },
    { id: 'udenar', titulo: 'Docentes UDENAR', de: (a) => a === 'UDENAR' },
    { id: 'sin', titulo: 'Sin afiliación registrada', de: (a) => !a },
  ]
  const tablaDocentes = () => {
    const conCuenta = todos.filter((u) => u.rol === 'docente' && coincide(u)).sort(ordenNombre)
    const sinCuenta = q ? [] : (docentes.data ?? []).filter((d) => !d.id_usuario)
    const afiliacion = (u) => (u.afiliacion === 'EXTERNO' ? ['Externo', u.universidad].filter(Boolean).join(', ') : u.afiliacion ? 'UDENAR' : '—')
    return (
      <table>
        <thead><tr><th>Docente</th><th>Correo</th><th>Afiliación</th><th>Campos de formación</th><th>Estado</th><th><span className="sr-only">Acciones</span></th></tr></thead>
        <tbody>
          {/* Un solo rol: solo se presentan agrupados, primero los externos y debajo los de UDENAR. */}
          {GRUPOS_DOCENTES.map((g) => {
            const usuariosGrupo = conCuenta.filter((u) => g.de(u.afiliacion))
            const perfilesGrupo = sinCuenta.filter((d) => g.de(d.afiliacion))
            if (!usuariosGrupo.length && !perfilesGrupo.length) return null
            return [
              <tr key={`g-${g.id}`} className="bg-slate-50 font-semibold">
                <td colSpan={6}>{g.titulo} · {usuariosGrupo.length + perfilesGrupo.length}</td>
              </tr>,
              ...usuariosGrupo.map((u) => (
                <tr key={u.id_usuario}>
                  <td>{u.apellidos} {u.nombres}</td><td>{u.email}</td><td>{afiliacion(u)}</td>
                  <td>{separarCampos(u.campo_formacion).join(', ') || <span className="texto-suave">—</span>}</td><td>{estado(u)}</td>{acciones(u)}
                </tr>
              )),
              ...perfilesGrupo.map((d) => pendiente(`d-${d.id_docente}`, `${d.nombre_completo} · perfil del directorio sin cuenta · por registrar`,
                () => setEditando({ ...VACIO, rol: 'docente', id_docente: d.id_docente }), 6)),
            ]
          })}
        </tbody>
        <tfoot>
          <tr className="font-bold"><td colSpan={6}>Total: {conCuenta.length} con cuenta · {sinCuenta.length} perfil(es) sin cuenta</td></tr>
        </tfoot>
      </table>
    )
  }

  const tablaCoordinacion = () => {
    const lista = todos.filter((u) => u.rol === 'coordinador' && coincide(u))
    return (
      <table>
        <thead><tr><th>Nombre</th><th>Correo</th><th>Teléfono</th><th>Estado</th><th><span className="sr-only">Acciones</span></th></tr></thead>
        <tbody>{lista.map((u) => <tr key={u.id_usuario}><td>{u.nombres} {u.apellidos}</td><td>{u.email}</td><td>{u.telefono ?? '—'}</td><td>{estado(u)}</td>{acciones(u)}</tr>)}</tbody>
      </table>
    )
  }
  const TABLAS = { posgrado: tablaPosgrado, pregrado: tablaPregrado, docentes: tablaDocentes, coordinacion: tablaCoordinacion }

  return (
    <div className="flex flex-col gap-space-lg">
      {!embebido && (
        <header>
          <h1 className="m-0 font-display text-headline-lg text-primary">Usuarios</h1>
        </header>
      )}
      <div className="flex flex-wrap items-end justify-between gap-space-sm">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Usuarios por rol">
          {VISTAS.map((v) => (
            <button key={v.id} type="button" role="tab" aria-selected={v.id === vista} onClick={() => setVista(v.id)}
              className={`rounded-lg border px-3 py-1 text-label-md transition-colors ${
                v.id === vista ? 'border-secondary bg-secondary/10 font-semibold text-secondary' : 'border-outline-variant text-on-surface-variant hover:bg-surface-container'}`}>
              {v.titulo}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-space-sm">
          <div className="campo">
            <label htmlFor="u-buscar">Buscar</label>
            <input id="u-buscar" type="search" placeholder="Nombre, correo o identificación" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          <button type="button" className="btn btn-primario" onClick={() => setEditando({ ...VACIO, ...nuevoSegunVista(vista) })}>
            <Icono nombre="person_add" className="text-[18px]" /> Nuevo usuario
          </button>
        </div>
      </div>
      <ErrorApi error={usuarios.error} onReintentar={usuarios.recargar} />
      <ErrorApi error={errorAccion} />
      {vista === 'pregrado' && <PregradoEvaluacionPage embebido />}
      {vista === 'pregrado' && <h2 className="m-0 font-display text-headline-sm text-primary">Cuentas de estudiantes de pregrado</h2>}
      {usuarios.cargando && !usuarios.data ? <Cargando /> : usuarios.data && <div className="card tabla-scroll">{TABLAS[vista]()}</div>}
      {fichaDe && <FichaUsuario usuario={fichaDe} onClose={() => setFichaDe(null)} />}
      {temporal && <ContrasenaTemporal {...temporal} onClose={() => setTemporal(null)} />}
      {cursosDe && <CursosDeDocente usuario={cursosDe} onClose={() => { setCursosDe(null); docentes.recargar() }} />}
      {nuevaPromocion && (
        <FormularioPromocion promociones={promociones} onClose={() => setNuevaPromocion(false)} onGuardado={cohortes.recargar} />
      )}
      {editando && (
        <FormularioUsuario
          inicial={editando}
          cohortes={[...(cohortes.data ?? [])].sort((a, b) => (a.periodo_inicio < b.periodo_inicio ? 1 : -1))}
          onClose={() => setEditando(null)}
          onGuardado={(creado) => {
            if (creado?.password_temporal) setTemporal({ usuario: creado, password: creado.password_temporal })
            usuarios.recargar()
            docentes.recargar()
          }}
        />
      )}
    </div>
  )
}

// Contraseña temporal recién generada: se muestra una sola vez para entregarla al usuario.
function ContrasenaTemporal({ usuario, password, onClose }) {
  const [copiada, setCopiada] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(password)
      setCopiada(true)
    } catch { /* sin portapapeles: se copia a mano */ }
  }
  return (
    <Modal titulo="Contraseña temporal" onClose={onClose} ancho={520}>
      <div className="flex flex-col gap-space-sm">
        <p className="m-0">
          Entregue a <strong>{usuario.nombres} {usuario.apellidos}</strong> (identificación <strong>{usuario.identificacion}</strong>) esta
          contraseña temporal. Al ingresar deberá cambiarla.
        </p>
        <div className="flex items-center gap-2">
          <code className="flex-1 select-all rounded-lg bg-surface-container-high px-3 py-2 text-center font-mono text-headline-sm tracking-wider">{password}</code>
          <button type="button" className="btn btn-secundario" onClick={copiar}>{copiada ? 'Copiada' : 'Copiar'}</button>
        </div>
        <p className="m-0 text-body-sm text-error">Se muestra una sola vez: al cerrar este aviso no se podrá volver a ver. Si se pierde, restablézcala de nuevo.</p>
        <div className="flex justify-end"><button type="button" className="btn btn-primario" onClick={onClose}>Entendido</button></div>
      </div>
    </Modal>
  )
}

// Promoción nueva desde «Estudiantes de posgrado»: solo nombre, periodos y cifras del I semestre; el resto de la
// hoja «Promociones y estudiantes» se completa en Datos del programa (decisión del usuario, 2026-12-08).
const ROMANOS = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
const aRomano = (n) => ROMANOS.reduce((r, [v, l]) => { while (n >= v) { r += l; n -= v } return r }, '')
const deRomano = (t) => {
  const v = { I: 1, V: 5, X: 10 }
  const l = String(t).toUpperCase().split('').map((c) => v[c])
  if (!l.length || l.some((x) => !x)) return 0
  return l.reduce((s, x, i) => s + (x < (l[i + 1] ?? 0) ? -x : x), 0)
}
// Suma semestres a un periodo AAAA-A/B.
const sumarSemestres = (periodo, n) => {
  const m = /^(\d{4})-([AB])$/i.exec(periodo ?? '')
  if (!m) return ''
  const i = Number(m[1]) * 2 + (m[2].toUpperCase() === 'B' ? 1 : 0) + n
  return `${Math.floor(i / 2)}-${i % 2 ? 'B' : 'A'}`
}

function FormularioPromocion({ promociones, onClose, onGuardado }) {
  const ultima = promociones[promociones.length - 1]
  const inicio = ultima ? sumarSemestres(ultima.periodo_inicio, 1) : ''
  const [v, setV] = useState({
    nombre: aRomano(Math.max(0, ...promociones.map((c) => deRomano(c.nombre))) + 1),
    periodo_inicio: inicio, periodo_fin: sumarSemestres(inicio, 3), inscritos: '', matriculados: '',
  })
  const [errores, setErrores] = useState([])
  const [guardando, setGuardando] = useState(false)
  const campo = (nombre) => ({ id: `p-${nombre}`, value: v[nombre], onChange: (e) => setV({ ...v, [nombre]: e.target.value }) })
  const periodo = { pattern: '\\d{4}-[ABab]', placeholder: 'AAAA-A', required: true }

  const enviar = async (e) => {
    e.preventDefault()
    setGuardando(true)
    setErrores([])
    try {
      await adminApi.crear({ id: 'cohortes' }, {
        nombre: v.nombre.trim(), periodo_inicio: v.periodo_inicio.toUpperCase(), periodo_fin: v.periodo_fin.toUpperCase(),
        inscritos: Number(v.inscritos), matriculados: Number(v.matriculados),
      })
      onGuardado()
      onClose()
    } catch (err) {
      setErrores(Array.isArray(err.details) ? err.details.map((d) => d.msg) : [err.message])
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Agregar promoción" onClose={onClose} ancho={520}>
      <form onSubmit={enviar}>
        <p className="m-0 mb-space-sm text-title-md font-semibold text-primary">
          Promoción {v.nombre || '…'} ({v.periodo_inicio || '…'} a {v.periodo_fin || '…'})
        </p>
        <div className="form-grid">
          <div className="campo"><label htmlFor="p-nombre">Promoción *</label><input required maxLength={20} {...campo('nombre')} /></div>
          <div className="campo" />
          <div className="campo"><label htmlFor="p-periodo_inicio">Inicio *</label><input {...periodo} {...campo('periodo_inicio')}
            onChange={(e) => setV({ ...v, periodo_inicio: e.target.value, periodo_fin: sumarSemestres(e.target.value, 3) || v.periodo_fin })} /></div>
          <div className="campo"><label htmlFor="p-periodo_fin">Fin *</label><input {...periodo} {...campo('periodo_fin')} /></div>
          <div className="campo"><label htmlFor="p-inscritos">Inscritos al I semestre *</label><input type="number" min={0} step={1} required {...campo('inscritos')} /></div>
          <div className="campo"><label htmlFor="p-matriculados">Matriculados al I semestre *</label><input type="number" min={0} step={1} required {...campo('matriculados')} /></div>
        </div>
        <p className="texto-suave">Las demás cifras de la promoción se completan en Datos del programa → Promociones y estudiantes.</p>
        {errores.length > 0 && <ul className="alerta-error" role="alert">{errores.map((m) => <li key={m}>{m}</li>)}</ul>}
        <div className="modal-acciones">
          <button type="button" className="btn btn-secundario" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando}>{guardando ? 'Guardando…' : 'Agregar promoción'}</button>
        </div>
      </form>
    </Modal>
  )
}

function FormularioUsuario({ inicial, cohortes, onClose, onGuardado }) {
  const nuevo = !inicial.id_usuario
  // Un estudiante existente sin promoción es de pregrado.
  const [v, setV] = useState(() => ({
    ...inicial,
    poblacion: inicial.poblacion ?? (inicial.rol === 'estudiante' && inicial.id_usuario && !inicial.id_cohorte ? 'pregrado' : 'posgrado'),
  }))
  const esPregrado = v.rol === 'estudiante' && v.poblacion === 'pregrado'
  // El graduado lo es por su tesis en esa promoción: su estado no se edita aquí.
  const graduado = inicial.estado_promocion === 'graduado' && v.id_cohorte === inicial.id_cohorte
  // Cambiar de promoción borra la beca y los beneficios registrados en la anterior.
  const pierdeBeneficios = Boolean(inicial.id_cohorte && v.id_cohorte !== inicial.id_cohorte && (inicial.beca || inicial.beneficios?.length))
  const [errores, setErrores] = useState([])
  const [guardando, setGuardando] = useState(false)
  const campo = (nombre) => ({ id: `u-${nombre}`, value: v[nombre] ?? '', onChange: (e) => setV({ ...v, [nombre]: e.target.value }) })

  const enviar = async (e) => {
    e.preventDefault()
    setGuardando(true)
    const esDocente = v.rol === 'docente'
    const esEstudiante = v.rol === 'estudiante'
    const datos = {
      identificacion: v.identificacion, nombres: v.nombres, apellidos: v.apellidos, email: v.email, telefono: v.telefono.trim() || null,
      rol: v.rol, activo: v.activo,
      id_docente: esDocente ? v.id_docente || null : null,
      ...(esEstudiante ? { id_cohorte: !esPregrado && v.id_cohorte ? Number(v.id_cohorte) : null } : {}),
      ...(esEstudiante && !esPregrado && v.id_cohorte && !graduado ? { estado_promocion: v.estado_promocion || 'matriculado' } : {}),
    }
    try {
      const { data } = await (nuevo ? usuariosApi.crearUsuario(datos) : usuariosApi.actualizarUsuario(inicial.id_usuario, datos))
      onGuardado(data)
      onClose()
    } catch (err) {
      setErrores(Array.isArray(err.details) ? err.details.map((d) => d.msg) : [err.message])
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={nuevo ? 'Nuevo usuario' : 'Editar usuario'} onClose={onClose} ancho={640}>
      <form onSubmit={enviar}>
        <div className="form-grid">
          <div className="campo"><label htmlFor="u-identificacion">Identificación *</label><input required {...campo('identificacion')} /></div>
          <div className="campo"><label htmlFor="u-email">Correo *</label><input type="email" required {...campo('email')} /></div>
          <div className="campo"><label htmlFor="u-nombres">Nombres *</label><input required {...campo('nombres')} /></div>
          <div className="campo"><label htmlFor="u-apellidos">Apellidos *</label><input required {...campo('apellidos')} /></div>
          <div className="campo">
            <label htmlFor="u-telefono">Teléfono</label>
            <input type="tel" maxLength={30} placeholder="+57 300 000 0000" autoComplete="off" {...campo('telefono')} />
          </div>
          <div className="campo">
            <label htmlFor="u-rol">Tipo de usuario *</label>
            <select id="u-rol" value={tipoDe(v)} onChange={(e) => {
              const [rol, poblacion] = e.target.value.split('-')
              setV({ ...v, rol, ...(poblacion ? { poblacion } : {}) })
            }}>
              {TIPOS.map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
            </select>
          </div>
          <p className="campo-ancho m-0 texto-suave">
            {nuevo
              ? 'La plataforma genera una contraseña temporal y la muestra una sola vez para entregarla al usuario; deberá cambiarla al ingresar.'
              : 'Coordinación no ve las contraseñas. Si el usuario la olvidó, use «Restablecer contraseña» en la lista.'}
          </p>

          {esPregrado && (
            <p className="campo-ancho m-0 texto-suave">
              El estudiante de pregrado no pertenece a una promoción de la maestría. Sus materias se registran en
              «Oferta académica» (Matrícula académica) y su pago en Matrícula financiera.
            </p>
          )}

          {v.rol === 'estudiante' && !esPregrado && (
            <fieldset className="campo-ancho flex flex-col gap-space-sm rounded-xl border border-outline-variant p-space-sm">
              <legend className="px-1 text-label-md font-semibold text-primary">Datos del estudiante</legend>
              <div className="campo">
                <label htmlFor="u-id_cohorte">Promoción *</label>
                <select required {...campo('id_cohorte')}>
                  <option value="">Seleccione…</option>
                  {cohortes.map((c) => <option key={c.id_cohorte} value={c.id_cohorte}>Promoción {c.nombre} ({c.periodo_inicio})</option>)}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="u-estado_promocion">Estado en la promoción *</label>
                {graduado ? (
                  <>
                    <input id="u-estado_promocion" value="Graduado" disabled />
                    <p className="m-0 texto-suave">Graduado por su tesis registrada en Investigación y movilidad; para cambiarlo, quítelo de la tesis.</p>
                  </>
                ) : (
                  <>
                    <select required {...campo('estado_promocion')}>
                      {ESTADOS_PROMOCION.map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
                    </select>
                    <p className="m-0 texto-suave">
                      {v.estado_promocion === 'retirado'
                        ? 'El retirado conserva su historial, pero ya no evalúa docentes, no se matricula con toda la promoción y no cuenta como pendiente en la calificación de RA si no tiene notas.'
                        : 'Queda graduado al registrar su tesis en Investigación y movilidad.'}
                    </p>
                  </>
                )}
              </div>
              {pierdeBeneficios ? (
                <p className="m-0 texto-suave" role="alert">
                  Al cambiar de promoción se borran la beca y los beneficios registrados en la promoción {inicial.cohorte}.
                </p>
              ) : (
                <p className="m-0 texto-suave">La beca y los beneficios de cada semestre se registran en la pestaña «Beneficios».</p>
              )}
            </fieldset>
          )}

          {/* Sin opciones de perfil (decisión del usuario, 2026-12-08): la cuenta se vincula al perfil del renglón
              «por registrar» desde el que se abrió, o al perfil de Datos del programa → Docentes con el mismo nombre.
              Sin texto de ayuda (2026-12-09): los perfiles sin cuenta o incompletos se avisan en el Panel general. */}

          <label className="campo-check campo-ancho">
            <input type="checkbox" checked={v.activo} onChange={(e) => setV({ ...v, activo: e.target.checked })} /> Usuario activo
          </label>
        </div>
        {errores.length > 0 && <ul className="alerta-error" role="alert">{errores.map((m) => <li key={m}>{m}</li>)}</ul>}
        <div className="modal-acciones">
          <button type="button" className="btn btn-secundario" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}
