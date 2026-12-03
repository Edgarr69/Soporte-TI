'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createTicket } from '@/actions/tickets'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Loader2, Info } from 'lucide-react'
import { toast } from 'sonner'
import { type Profile } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { MAX_DIAS_ATRAS, todayISO, minFechaISO } from '@/lib/fecha-reporte'

interface Category { id: string; name: string }
interface Subcategory { id: string; category_id: string; name: string }

interface Props {
  categories: Category[]
  subcategories: Subcategory[]
  profile: Profile & { department?: { name: string } }
}

const BLOCKING_OPTIONS = [
  { value: 'total',   label: 'Sí, totalmente — no puedo trabajar' },
  { value: 'partial', label: 'Sí, parcialmente — puedo trabajar con dificultad' },
  { value: 'none',    label: 'No me impide trabajar' },
]

const SCOPE_OPTIONS = [
  { value: 'single',   label: 'Solo a mí' },
  { value: 'multiple', label: 'A varias personas' },
]

export function NewTicketForm({ categories, subcategories, profile }: Props) {
  const router = useRouter()

  const [categoryId,    setCategoryId]    = useState('')
  const [subcategoryId, setSubcategoryId] = useState('')
  const [description,   setDescription]   = useState('')
  const [triedSubmit,   setTriedSubmit]   = useState(false)
  const [blocking,      setBlocking]      = useState<'total' | 'partial' | 'none' | ''>('')
  const [scope,         setScope]         = useState<'single' | 'multiple' | ''>('')
  const [workaround,    setWorkaround]    = useState<'yes' | 'no' | ''>('')
  const [loading,       setLoading]       = useState(false)
  const [fechaReporte,  setFechaReporte]  = useState(todayISO())

  // Subcategorías filtradas según categoría
  const filteredSubs = useMemo(
    () => subcategories.filter((s) => s.category_id === categoryId),
    [categoryId, subcategories]
  )
  const hasSubcategories = filteredSubs.length > 0


  // Lo que falta, en el orden del formulario. El botón ya no se desactiva:
  // en el celular no se veía qué faltaba (la descripción y las preguntas de
  // impacto quedan fuera de pantalla) y parecía que "no dejaba enviar".
  const descLen = description.trim().length
  const missing: { field: string; label: string }[] = [
    !categoryId                              && { field: 'select-categoria',    label: 'la categoría' },
    categoryId && hasSubcategories && !subcategoryId && { field: 'select-subcategoria', label: 'la subcategoría' },
    descLen < 30                             && { field: 'descripcion',         label: `la descripción (${descLen}/30 caracteres)` },
    !blocking                                && { field: 'select-bloqueo',      label: 'si te impide trabajar' },
    !scope                                   && { field: 'select-alcance',      label: 'a quién afecta' },
    !workaround                              && { field: 'select-alternativa',  label: 'si tienes alternativa' },
    (!fechaReporte || fechaReporte < minFechaISO() || fechaReporte > todayISO())
                                             && { field: 'fecha-reporte',       label: `la fecha (hasta ${MAX_DIAS_ATRAS} días atrás)` },
  ].filter(Boolean) as { field: string; label: string }[]

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setTriedSubmit(true)
    if (missing.length) {
      toast.error(`Falta completar: ${missing.map((m) => m.label).join(', ')}.`)
      const el = document.getElementById(missing[0].field)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.focus({ preventScroll: true })
      return
    }
    setLoading(true)

    const result = await createTicket({
      category_id:    categoryId,
      subcategory_id: subcategoryId,
      description:    description.trim(),
      blocking_level: blocking as 'total' | 'partial' | 'none',
      affected_scope: scope as 'single' | 'multiple',
      has_workaround: workaround === 'yes',
      fecha_reporte:  fechaReporte,
    })

    if (result.error) {
      console.error('[createTicket]', result.error)
      toast.error(`No se pudo crear el ticket: ${result.error}`)
      setLoading(false)
      return
    }

    toast.success(`Ticket ${result.ticket?.folio} creado correctamente.`)
    router.push('/dashboard')
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Datos del usuario (solo lectura) */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-zinc-500">Tu información</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0">
          <div>
            <p className="text-xs text-zinc-400">Nombre</p>
            <p className="text-sm font-medium">{profile.full_name}</p>
          </div>
          <div>
            <p className="text-xs text-zinc-400">Departamento</p>
            <p className="text-sm font-medium">{profile.department?.name ?? '—'}</p>
          </div>
        </CardContent>
      </Card>

      {/* Categoría y subcategoría */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Tipo de problema</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          <div className="space-y-1.5">
            <Label htmlFor="fecha-reporte">Fecha del problema *</Label>
            <Input
              id="fecha-reporte"
              type="date"
              value={fechaReporte}
              min={minFechaISO()}
              max={todayISO()}
              onChange={(e) => setFechaReporte(e.target.value)}
              disabled={loading}
              className="w-full sm:w-56"
            />
            <p className="text-xs text-zinc-400">Puedes registrar problemas de hasta {MAX_DIAS_ATRAS} días atrás.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="select-categoria">Categoría *</Label>
            <Select
              value={categoryId}
              onValueChange={(v) => { if (v !== null) { setCategoryId(v); setSubcategoryId('') } }}
              disabled={loading}
            >
              <SelectTrigger id="select-categoria">
                <SelectValue placeholder="Selecciona una categoría">
                  {categoryId ? categories.find((c) => c.id === categoryId)?.name : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {categoryId && hasSubcategories && (
            <div className="space-y-1.5">
              <Label htmlFor="select-subcategoria">Subcategoría *</Label>
              <Select
                value={subcategoryId}
                onValueChange={(v) => v !== null && setSubcategoryId(v)}
                disabled={loading}
              >
                <SelectTrigger id="select-subcategoria">
                  <SelectValue placeholder="Selecciona una subcategoría">
                    {subcategoryId ? filteredSubs.find((s) => s.id === subcategoryId)?.name : undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {filteredSubs.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Descripción */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Descripción del problema</CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          <Textarea
            id="descripcion"
            name="descripcion"
            aria-describedby="descripcion-hint descripcion-contador"
            placeholder="Describe detalladamente qué sucede, desde cuándo ocurre, qué mensajes de error aparecen, qué acciones tomaste y cualquier otro detalle relevante..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            disabled={loading}
            className="resize-none"
          />
          <div className="flex items-center justify-between">
            <div id="descripcion-hint" className="flex items-center gap-1 text-xs text-zinc-400">
              <Info aria-hidden="true" className="h-3 w-3" />
              <span>Mínimo 30 caracteres. Sé lo más específico posible.</span>
            </div>
            <span
              id="descripcion-contador"
              aria-live="polite"
              className={cn('text-xs', description.length < 30 ? 'text-red-500' : 'text-zinc-400')}
            >
              {description.length} / 30 mín.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Preguntas de impacto */}
      <Card className="border-zinc-200 dark:border-zinc-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Impacto del problema</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 pt-0">
          <div className="space-y-1.5">
            <Label htmlFor="select-bloqueo">¿El problema te impide trabajar? *</Label>
            <Select
              value={blocking}
              onValueChange={(v) => v !== null && setBlocking(v as typeof blocking)}
              disabled={loading}
            >
              <SelectTrigger id="select-bloqueo">
                <SelectValue placeholder="Selecciona una opción">
                  {blocking ? BLOCKING_OPTIONS.find((o) => o.value === blocking)?.label : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {BLOCKING_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="select-alcance">¿A quién afecta el problema? *</Label>
            <Select
              value={scope}
              onValueChange={(v) => v !== null && setScope(v as typeof scope)}
              disabled={loading}
            >
              <SelectTrigger id="select-alcance">
                <SelectValue placeholder="Selecciona una opción">
                  {scope ? SCOPE_OPTIONS.find((o) => o.value === scope)?.label : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {SCOPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="select-alternativa">¿Tienes alguna alternativa temporal para seguir trabajando? *</Label>
            <Select
              value={workaround}
              onValueChange={(v) => v !== null && setWorkaround(v as typeof workaround)}
              disabled={loading}
            >
              <SelectTrigger id="select-alternativa">
                <SelectValue placeholder="Selecciona una opción">
                  {workaround === 'yes' ? 'Sí, tengo una alternativa' : workaround === 'no' ? 'No, no tengo alternativa' : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="yes">Sí, tengo una alternativa</SelectItem>
                <SelectItem value="no">No, no tengo alternativa</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Qué falta (visible junto al botón, sobre todo en celular) */}
      {triedSubmit && missing.length > 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400" aria-live="polite">
          Falta: {missing.map((m) => m.label).join(', ')}.
        </p>
      )}

      {/* Botones */}
      <div className="flex gap-3">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={() => router.back()}
          disabled={loading}
        >
          Cancelar
        </Button>
        <Button type="submit" className="flex-1" disabled={loading}>
          {loading && <Loader2 aria-hidden="true" className="h-4 w-4 mr-2 animate-spin" />}
          {loading ? 'Enviando...' : 'Enviar ticket'}
        </Button>
      </div>
    </form>
  )
}
