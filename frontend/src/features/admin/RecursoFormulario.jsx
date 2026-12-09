import { useState } from 'react'
import Modal from '../../components/common/Modal.jsx'

// Formulario de alta/edición generado a partir de los campos del recurso (metadatos del API).
// En edición la llave no se modifica (identifica el registro en la URL).
// Las columnas calculadas (p. ej. cursos del docente) y las `noEditable` (p. ej. graduados, que salen de las tesis)
// se muestran en la tabla pero no se editan.
// `bloqueados`: columnas que en esta fila se calculan desde Gestión académica (se muestran sin editar).
// `valoresIniciales`: valores con que arranca un registro nuevo (p. ej. el tipo de producto del apartado).
export default function RecursoFormulario({ recurso, fila, cohortes, bloqueados = [], valoresIniciales, onGuardar, onClose }) {
  const editando = Boolean(fila)
  const campos = recurso.campos.filter((c) => !c.calculado && !c.noEditable)
  const [valores, setValores] = useState(() =>
    Object.fromEntries(campos.map((c) => {
      const crudo = fila?.[c.name] ?? valoresIniciales?.[c.name]
      if (c.type === 'booleano') return [c.name, Boolean(crudo)]
      if (c.type === 'fecha' && crudo) return [c.name, String(crudo).slice(0, 10)]
      return [c.name, crudo ?? '']
    })),
  )
  const [errores, setErrores] = useState([])
  const [guardando, setGuardando] = useState(false)

  const cambiar = (nombre, valor) => setValores((v) => ({ ...v, [nombre]: valor }))

  const enviar = async (e) => {
    e.preventDefault()
    setGuardando(true)
    setErrores([])
    // Vacíos → null; el backend valida y convierte tipos. Las columnas bloqueadas (calculadas desde
    // Gestión académica) no se envían: el backend conserva el histórico guardado de esas columnas.
    const datos = Object.fromEntries(
      Object.entries(valores)
        // Una fila sin registro en la hoja (`sin_registro`) se crea, así que lleva todas sus columnas.
        .filter(([k]) => !(editando && !fila.sin_registro && bloqueados.includes(k)))
        .map(([k, v]) => [k, v === '' ? null : v]),
    )
    try {
      await onGuardar(datos)
      onClose()
    } catch (err) {
      setErrores(err.details?.map?.((d) => d.msg) ?? [err.message])
    } finally {
      setGuardando(false)
    }
  }

  const control = (campo) => {
    const comun = {
      id: `campo-${campo.name}`,
      value: valores[campo.name] ?? '',
      required: campo.required,
      // `deCuenta`: dato de la cuenta del usuario vinculado (p. ej. el nombre del docente); se edita en Usuarios.
      disabled: (editando && recurso.llave.includes(campo.name)) || bloqueados.includes(campo.name) || (campo.deCuenta && Boolean(fila?.id_usuario)),
      onChange: (e) => cambiar(campo.name, e.target.value),
    }
    if (campo.type === 'cohorte') {
      return (
        <select {...comun}>
          <option value="">Seleccione…</option>
          {cohortes.map((c) => <option key={c.id_cohorte} value={c.id_cohorte}>{c.nombre} ({c.periodo_inicio})</option>)}
        </select>
      )
    }
    if (campo.type === 'enum') {
      return (
        <select {...comun}>
          <option value="">Seleccione…</option>
          {campo.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )
    }
    if (campo.type === 'booleano') {
      return (
        <label className="campo-check" htmlFor={`campo-${campo.name}`}>
          <input
            id={`campo-${campo.name}`}
            type="checkbox"
            checked={Boolean(valores[campo.name])}
            disabled={comun.disabled}
            onChange={(e) => cambiar(campo.name, e.target.checked)}
          />
          <span>Sí</span>
        </label>
      )
    }
    if (campo.multilinea) return <textarea rows={3} {...comun} />
    const tipos = {
      entero: { type: 'number', min: 0, step: 1 },
      semestre: { type: 'number', min: 1, max: 4, step: 1 },
      numero: { type: 'number', step: 'any' },
      dinero: { type: 'number', step: 'any' },
      fecha: { type: 'date' },
      periodo: { type: 'text', pattern: '\\d{4}-[ABab]', placeholder: 'AAAA-A' },
    }
    return <input {...(tipos[campo.type] ?? { type: 'text' })} {...comun} />
  }

  return (
    <Modal titulo={`${editando ? 'Editar' : 'Agregar'} · ${recurso.titulo}`} onClose={onClose} ancho={560}>
      <form onSubmit={enviar}>
        <div className="form-grid">
          {campos.map((campo) => (
            <div key={campo.name} className={`campo${campo.multilinea ? ' campo-ancho' : ''}`}>
              <label htmlFor={`campo-${campo.name}`}>
                {campo.label}{campo.required && ' *'}
              </label>
              {control(campo)}
            </div>
          ))}
        </div>
        {fila?.id_usuario && campos.some((c) => c.deCuenta) && (
          <p className="texto-suave">El nombre sale de la cuenta del usuario vinculado; se cambia en Gestión académica → Usuarios.</p>
        )}
        {bloqueados.length > 0 && (
          <p className="texto-suave">
            Los campos deshabilitados se calculan desde Gestión académica (o desde «Contratos OPS» y «Productos de
            investigación»); al guardar se conserva su valor histórico del libro.
          </p>
        )}
        {errores.length > 0 && (
          <ul className="alerta-error" role="alert">{errores.map((m) => <li key={m}>{m}</li>)}</ul>
        )}
        <div className="modal-acciones">
          <button type="button" className="btn btn-secundario" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}
