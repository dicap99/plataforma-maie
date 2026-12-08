import { useEffect, useId } from 'react'
import Icono from './Icono.jsx'

// Diálogo modal accesible: cierra con Escape o clic en el fondo. `alto`: altura mínima (p. ej. '85vh');
// `className`: clases adicionales del diálogo.
// `variante="panel"`: encabezado fijo (título, `insignia`, `subtitulo` y botón de cerrar) y el contenido debajo,
// que debe traer su propio cuerpo desplazable y pie (ver `PanelCuerpo` y `PanelPie`).
export default function Modal({ titulo, onClose, children, ancho = 520, alto, className = '', variante, subtitulo, insignia }) {
  const idTitulo = useId()

  useEffect(() => {
    const alPresionar = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', alPresionar)
    return () => window.removeEventListener('keydown', alPresionar)
  }, [onClose])

  const estilo = { maxWidth: ancho, ...(alto ? { minHeight: `min(${alto}, calc(100vh - 2rem))` } : {}) }

  if (variante === 'panel') {
    return (
      <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-labelledby={idTitulo} style={estilo}
          className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-outline-variant bg-white shadow-2xl ${className}`}>
          <header className="flex items-start justify-between gap-4 border-b border-outline-variant px-6 py-5">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 id={idTitulo} className="m-0 font-display text-headline-md font-bold text-primary">{titulo}</h2>
                {insignia && (
                  <span className="inline-flex items-center rounded-full border border-secondary/30 bg-secondary/10 px-2.5 py-0.5 text-label-md text-secondary">
                    {insignia}
                  </span>
                )}
              </div>
              {subtitulo && <p className="m-0 mt-1 text-body-md text-on-surface-variant">{subtitulo}</p>}
            </div>
            <button type="button" aria-label="Cerrar ventana" onClick={onClose}
              className="rounded-lg p-2 text-outline hover:bg-surface-container-low hover:text-primary">
              <Icono nombre="close" className="text-[20px]" />
            </button>
          </header>
          {children}
        </div>
      </div>
    )
  }

  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`card modal ${className}`} role="dialog" aria-modal="true" aria-labelledby={idTitulo} style={estilo}>
        <h2 id={idTitulo}>{titulo}</h2>
        {children}
      </div>
    </div>
  )
}

// Cuerpo desplazable y pie fijo de un modal `variante="panel"`.
export function PanelCuerpo({ children, className = '' }) {
  return <div className={`min-h-0 flex-1 overflow-y-auto p-6 ${className}`}>{children}</div>
}

export function PanelPie({ children }) {
  return <footer className="flex items-center justify-end gap-3 border-t border-outline-variant bg-surface-container-low px-6 py-4">{children}</footer>
}
