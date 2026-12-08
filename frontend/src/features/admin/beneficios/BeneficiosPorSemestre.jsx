import { useState } from 'react'
import * as cursosApi from '../../../api/cursosApi'
import useApi from '../../../hooks/useApi'
import Icono from '../../../components/common/Icono.jsx'
import { AYUDAS, BECAS, ROMANOS, SEMESTRES } from './tipos'

// Beneficios de un estudiante en cada semestre de su promoción, una tarjeta por semestre: una beca (o ninguna)
// más asistencias y ayudantías. Al marcar una, la tarjeta despliega su detalle: el proyecto de investigación o
// la(s) materia(s) de la ayudantía, elegidas entre las de la maestría (Gestión académica › Materias) con buscador
// (decisión del usuario, 2026-12-08); se guardan en `detalle` con los nombres separados por «; ».
// `beneficios`: [{ semestre, tipo, detalle? }]. Diseño según el modelo del usuario (2026-12-08).
const SEPARADOR = '; '
const materiasDe = (detalle) => (detalle ?? '').split(';').map((m) => m.trim()).filter(Boolean)
const CONTROL = 'w-full rounded-lg border border-outline-variant bg-white px-3 py-2 text-body-lg text-on-surface focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/20'
const CASILLA = 'h-4 w-4 cursor-pointer accent-secondary'

function SelectorMaterias({ valor, onChange, materias, deshabilitado, etiqueta, id }) {
  const [busqueda, setBusqueda] = useState('')
  const elegidas = materiasDe(valor)
  const q = busqueda.trim().toLowerCase()
  const visibles = materias.filter((m) => !q || `${m.nombre} ${m.codigo ?? ''}`.toLowerCase().includes(q))
  const alternar = (nombre) =>
    onChange((elegidas.includes(nombre) ? elegidas.filter((x) => x !== nombre) : [...elegidas, nombre]).join(SEPARADOR))
  return (
    <div className="rounded-xl border border-outline-variant bg-white p-3.5">
      <label htmlFor={id} className="mb-2 block text-body-md font-semibold text-primary">{etiqueta}</label>
      {elegidas.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {elegidas.map((m) => (
            <span key={m} className="inline-flex items-center gap-1 rounded-full border border-secondary/30 bg-secondary/10 px-2.5 py-0.5 text-body-md font-semibold text-secondary">
              {m}
              {!deshabilitado && (
                <button type="button" aria-label={`Quitar ${m}`} onClick={() => alternar(m)} className="leading-none text-secondary hover:text-primary">
                  <Icono nombre="close" className="text-[16px]" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <div className="relative mb-2.5 sm:max-w-md">
        <Icono nombre="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-outline" />
        <input id={id} type="search" className={`${CONTROL} pl-10`} placeholder="Buscar materia por nombre o código" value={busqueda}
          disabled={deshabilitado} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      <div className="max-h-56 divide-y divide-outline-variant/50 overflow-y-auto rounded-lg border border-outline-variant">
        {visibles.map((m) => (
          <label key={m.id_clase} className="flex cursor-pointer items-start gap-3 p-2.5 hover:bg-surface-container-low">
            <input type="checkbox" className={`${CASILLA} mt-1`} disabled={deshabilitado} checked={elegidas.includes(m.nombre)} onChange={() => alternar(m.nombre)} />
            <span className="text-body-lg">
              <span className="font-medium text-primary">{m.nombre}</span>
              <span className="text-outline"> · {m.codigo}{m.modulo ? ` · ${m.modulo}` : ''}</span>
            </span>
          </label>
        ))}
        {visibles.length === 0 && (
          <p className="m-0 p-2.5 text-body-md text-on-surface-variant">
            {materias.length ? 'Ninguna materia coincide.' : 'No hay materias registradas (Gestión académica › Materias).'}
          </p>
        )}
      </div>
    </div>
  )
}

export default function BeneficiosPorSemestre({ beneficios, onChange, deshabilitado = false }) {
  const clases = useApi(() => cursosApi.listarClases())
  const materias = (clases.data ?? []).filter((c) => c.activa !== false)
  const buscar = (s, tipo) => beneficios.find((b) => b.semestre === s && b.tipo === tipo)
  const tiene = (s, tipo) => Boolean(buscar(s, tipo))
  const sinSemestre = (s, tipos) => beneficios.filter((b) => b.semestre !== s || !tipos.includes(b.tipo))
  const cambiarBeca = (s, tipo) => onChange([...sinSemestre(s, BECAS.map((b) => b.valor)), ...(tipo ? [{ semestre: s, tipo }] : [])])
  const alternar = (s, tipo) => onChange(tiene(s, tipo) ? sinSemestre(s, [tipo]) : [...beneficios, { semestre: s, tipo, detalle: '' }])
  const cambiarDetalle = (s, tipo, detalle) =>
    onChange(beneficios.map((b) => (b.semestre === s && b.tipo === tipo ? { ...b, detalle } : b)))

  return (
    <div className="flex flex-col gap-3">
      <div className="hidden grid-cols-12 gap-4 rounded-xl border border-outline-variant bg-surface-container-low px-4 py-2.5 text-label-md uppercase tracking-wider text-on-surface-variant md:grid">
        <div className="col-span-2">Semestre</div>
        <div className="col-span-4">Beca</div>
        {AYUDAS.map((a) => <div key={a.valor} className="col-span-3 text-center">{a.etiqueta}</div>)}
      </div>

      {SEMESTRES.map((s) => {
        const activas = AYUDAS.filter((a) => tiene(s, a.valor))
        const romano = ROMANOS[s - 1]
        return (
          <article key={s} className={`rounded-xl border transition-colors ${
            activas.length ? 'border-secondary/30 bg-secondary/[0.03] shadow-sm' : 'border-outline-variant bg-white hover:border-outline'}`}>
            <div className="grid grid-cols-1 items-center gap-4 p-4 md:grid-cols-12">
              <div className="text-body-lg font-semibold text-primary md:col-span-2">Semestre {romano}</div>
              <div className="md:col-span-4">
                <label htmlFor={`beca-${s}`} className="mb-1 block text-body-md text-on-surface-variant md:hidden">Beca</label>
                <select id={`beca-${s}`} aria-label={`Beca del semestre ${romano}`} disabled={deshabilitado} className={CONTROL}
                  value={BECAS.find((b) => tiene(s, b.valor))?.valor ?? ''} onChange={(e) => cambiarBeca(s, e.target.value)}>
                  <option value="">Sin beca</option>
                  {BECAS.map((b) => <option key={b.valor} value={b.valor}>{b.etiqueta}</option>)}
                </select>
              </div>
              {AYUDAS.map((a) => (
                <label key={a.valor} className="flex items-center justify-between md:col-span-3 md:justify-center">
                  <span className="text-body-lg text-on-surface-variant md:hidden">{a.etiqueta}</span>
                  <input type="checkbox" className={CASILLA} aria-label={`${a.etiqueta}, semestre ${romano}`} disabled={deshabilitado}
                    checked={tiene(s, a.valor)} onChange={() => alternar(s, a.valor)} />
                </label>
              ))}
            </div>

            {activas.length > 0 && (
              <div className="flex flex-col gap-4 border-t border-secondary/20 px-4 pb-4 pt-3">
                {activas.map((a) => (a.valor === 'ayudante_docencia' ? (
                  <SelectorMaterias key={a.valor} id={`materias-${s}`} etiqueta={`Materia(s) de la ayudantía (sem. ${romano})`}
                    materias={materias} deshabilitado={deshabilitado}
                    valor={buscar(s, a.valor)?.detalle} onChange={(v) => cambiarDetalle(s, a.valor, v)} />
                ) : (
                  <div key={a.valor} className="rounded-xl border border-outline-variant bg-white p-3.5">
                    <label htmlFor={`proyecto-${s}`} className="mb-1.5 block text-body-md font-semibold text-primary">
                      Proyecto de investigación (sem. {romano})
                    </label>
                    <input id={`proyecto-${s}`} type="text" className={`${CONTROL} sm:max-w-md`} disabled={deshabilitado} maxLength={500}
                      placeholder="Nombre o código del proyecto" value={buscar(s, a.valor)?.detalle ?? ''}
                      onChange={(e) => cambiarDetalle(s, a.valor, e.target.value)} />
                  </div>
                )))}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
