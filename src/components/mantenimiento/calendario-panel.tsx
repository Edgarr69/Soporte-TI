'use client'

import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { toast } from 'sonner'
import { CalendarDays, CalendarPlus, Loader2, Trash2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  guardarDiaCalendario, eliminarDiaCalendario, cargarFestivosOficiales,
} from '@/actions/calendario-mantenimiento'

export interface DiaCalendario {
  fecha: string                    // YYYY-MM-DD
  tipo: 'extra' | 'inhabil'
  hora_inicio: string | null       // HH:MM:SS
  hora_fin: string | null
  nota: string | null
}

const FIELD =
  'rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 text-sm px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500'

function parseISO(fecha: string) {
  const [y, m, d] = fecha.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function esFinDeSemana(fecha: string) {
  const dow = parseISO(fecha).getDay()
  return dow === 0 || dow === 6
}

/**
 * Calendario laboral de Mantenimiento: base lunes a viernes 06:00–16:00.
 * Aquí se marcan los sábados/domingos trabajados (días extra, con su
 * horario) y los festivos o paros entre semana (días inhábiles).
 */
export function CalendarioPanel({ dias, today, onSaved }: {
  dias: DiaCalendario[]
  today: string
  onSaved: () => void
}) {
  const currentYear = Number(today.slice(0, 4))
  const years = useMemo(() => {
    const set = new Set<number>([currentYear, currentYear + 1])
    dias.forEach((d) => set.add(Number(d.fecha.slice(0, 4))))
    return [...set].sort((a, b) => b - a)
  }, [dias, currentYear])

  const [year,   setYear]   = useState(currentYear)
  const [fecha,  setFecha]  = useState('')
  const [tipo,   setTipo]   = useState<'extra' | 'inhabil'>('extra')
  const [inicio, setInicio] = useState('06:00')
  const [fin,    setFin]    = useState('16:00')
  const [nota,   setNota]   = useState('')
  const [saving, setSaving] = useState(false)
  const [loadingFestivos, setLoadingFestivos] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const delAnio = dias.filter((d) => d.fecha.startsWith(String(year)))
  const existente = dias.find((d) => d.fecha === fecha)

  // Avisos para evitar capturas sin efecto
  const aviso =
    fecha && tipo === 'inhabil' && esFinDeSemana(fecha)
      ? 'Sábados y domingos ya no cuentan por defecto; marcarlo inhábil no cambia nada.'
      : fecha && tipo === 'extra' && !esFinDeSemana(fecha)
        ? 'Es entre semana: se usará este horario en lugar de 06:00–16:00 solo ese día.'
        : null

  async function guardar() {
    if (!fecha) { toast.error('Elige una fecha'); return }
    setSaving(true)
    const r = await guardarDiaCalendario({
      fecha, tipo, nota,
      hora_inicio: tipo === 'extra' ? inicio : undefined,
      hora_fin:    tipo === 'extra' ? fin    : undefined,
    })
    setSaving(false)
    if (r.error) { toast.error(r.error); return }
    toast.success(existente ? 'Día actualizado; tiempos recalculados' : 'Día guardado; tiempos recalculados')
    setYear(Number(fecha.slice(0, 4)))
    setFecha('')
    setNota('')
    onSaved()
  }

  async function eliminar(f: string) {
    setDeleting(f)
    const r = await eliminarDiaCalendario(f)
    setDeleting(null)
    setConfirmDelete(null)
    if (r.error) { toast.error(r.error); return }
    toast.success('Día eliminado; tiempos recalculados')
    onSaved()
  }

  async function festivos() {
    setLoadingFestivos(true)
    const r = await cargarFestivosOficiales(year)
    setLoadingFestivos(false)
    if (r.error) { toast.error(r.error); return }
    toast.success(r.agregados ? `${r.agregados} festivos oficiales agregados` : 'Los festivos oficiales ya estaban capturados')
    onSaved()
  }

  function editar(d: DiaCalendario) {
    setFecha(d.fecha)
    setTipo(d.tipo)
    setInicio(d.hora_inicio?.slice(0, 5) ?? '06:00')
    setFin(d.hora_fin?.slice(0, 5) ?? '16:00')
    setNota(d.nota ?? '')
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <CalendarPlus className="h-4 w-4" /> Marcar día
          </CardTitle>
          <p className="text-xs text-zinc-500">
            Horario base: lunes a viernes de 06:00 a 16:00. Sábados y domingos solo cuentan si se marcan como día extra.
            Los tiempos de asignación y resolución se recalculan al guardar.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block text-xs text-zinc-500">Fecha</span>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={FIELD} />
            </label>
            <div className="space-y-1">
              <span className="block text-xs text-zinc-500">Tipo</span>
              <div className="flex gap-1.5">
                {([['extra', 'Día extra (se trabajó)'], ['inhabil', 'Inhábil (festivo / paro)']] as const).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setTipo(v)}
                    className={cn(
                      'text-xs px-3 py-1.5 rounded-full border transition-colors',
                      tipo === v
                        ? v === 'extra' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-red-600 text-white border-red-600'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400',
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {tipo === 'extra' && (
              <>
                <label className="space-y-1">
                  <span className="block text-xs text-zinc-500">Entrada</span>
                  <input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} className={FIELD} />
                </label>
                <label className="space-y-1">
                  <span className="block text-xs text-zinc-500">Salida</span>
                  <input type="time" value={fin} onChange={(e) => setFin(e.target.value)} className={FIELD} />
                </label>
              </>
            )}
            <label className="space-y-1 flex-1 min-w-[12rem]">
              <span className="block text-xs text-zinc-500">Nota (opcional)</span>
              <Input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder="Ej. guardia, paro de línea…" />
            </label>
            <Button onClick={guardar} disabled={saving || !fecha}>
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              {existente ? 'Actualizar' : 'Guardar'}
            </Button>
          </div>
          {aviso && <p className="text-xs text-amber-600 dark:text-amber-400">{aviso}</p>}
          {existente && (
            <p className="text-xs text-zinc-500">Ese día ya está capturado; al guardar se reemplaza.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-sm flex items-center gap-2">
            <CalendarDays className="h-4 w-4" /> Días marcados ({delAnio.length})
          </CardTitle>
          <div className="flex items-center gap-2">
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={FIELD} aria-label="Año">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <Button size="sm" variant="outline" onClick={festivos} disabled={loadingFestivos}>
              {loadingFestivos && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Cargar festivos oficiales {year}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {delAnio.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">Sin días marcados en {year}.</p>
          ) : (
            <div className="space-y-1.5">
              {delAnio.map((d) => (
                <div key={d.fecha} className="flex items-center gap-2 p-2 rounded-lg border border-zinc-100 dark:border-zinc-800">
                  <span className="w-44 text-sm capitalize">{format(parseISO(d.fecha), 'EEE dd MMM yyyy', { locale: es })}</span>
                  <Badge className={cn('text-xs', d.tipo === 'extra'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300')}>
                    {d.tipo === 'extra' ? `Extra ${d.hora_inicio?.slice(0, 5)}–${d.hora_fin?.slice(0, 5)}` : 'Inhábil'}
                  </Badge>
                  <span className="flex-1 truncate text-xs text-zinc-500">{d.nota}</span>
                  {confirmDelete === d.fecha ? (
                    <>
                      <Button size="sm" variant="destructive" className="h-7 px-2 text-xs" disabled={deleting === d.fecha} onClick={() => eliminar(d.fecha)}>
                        {deleting === d.fecha ? 'Eliminando…' : 'Sí, eliminar'}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setConfirmDelete(null)}>Cancelar</Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => editar(d)}>Editar</Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500 hover:text-red-700" aria-label="Eliminar día" title="Eliminar día" onClick={() => setConfirmDelete(d.fecha)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
