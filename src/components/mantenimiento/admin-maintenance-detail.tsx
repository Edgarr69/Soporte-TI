'use client'

import { useRef, useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { LinkButton } from '@/components/ui/link-button'
import { HistorialTimeline } from '@/components/shared/historial-timeline'
import { ChatThread } from '@/components/shared/chat-thread'
import {
  MAINTENANCE_STATUS_LABELS, MAINTENANCE_STATUS_COLORS, MAINTENANCE_TRANSITIONS,
  MAINTENANCE_TYPE_LABELS,
  type MaintenanceStatus, type MaintenanceType,
} from '@/lib/types'
import { cn, formatDate } from '@/lib/utils'
import { ChevronLeft, FileText, CheckCircle2, UserCheck, Play, Check, X, Upload, Download, RefreshCw, RotateCcw, Trash2, Loader2, CalendarDays } from 'lucide-react'
import { changeMaintenanceStatus, addMaintenanceComment, uploadEvidencia, regeneratePdf, reassignTecnico, deleteEvidencia, updateFechaTermino } from '@/actions/maintenance'
import { createClient } from '@/lib/supabase/client'
import { onBroadcast } from '@/lib/realtime'
import { toast } from 'sonner'

interface HistoryEntry {
  id: string
  from_status: string | null
  to_status: string
  comment: string | null
  created_at: string
  changer: { full_name: string; email: string } | null
}

interface Comment {
  id: string
  body: string
  is_internal: boolean
  created_at: string
  author_id: string | null
  author: { full_name: string; email: string } | null
}

interface Evidencia {
  id: string
  file_name: string
  file_path: string
  type: 'pdf_sistema' | 'evidencia'
  created_at: string
  // Signed URL generada server-side (bucket privado); null si falló la firma
  url: string | null
}

interface Technician {
  id: string
  full_name: string | null
  email: string
}

interface TicketData {
  id: string
  folio: string
  type: MaintenanceType
  status: MaintenanceStatus
  prioridad?: 'baja' | 'normal' | 'alta'
  servicio: string
  descripcion: string
  encargado_nombre: string
  department_name_snapshot: string | null
  area_name_snapshot: string | null
  tecnico_id: string | null
  tecnico_nombre_snapshot: string | null
  fecha_solicitud: string
  fecha_termino_estimada: string | null
  cancel_reason: string | null
  created_at: string
  updated_at: string
  tecnico_reassigned_at?: string | null
  category: { name: string } | null
  user: { full_name: string | null; email: string } | null
}

interface Props {
  ticket: TicketData
  statusHistory: HistoryEntry[]
  comments: Comment[]
  evidencias: Evidencia[]
  technicians: Technician[]
  currentUserId: string
  currentUserName: string
  isReopened?: boolean
  origenSeguridad?: { folio: string; status: string } | null
}

export function AdminMaintenanceDetail({
  ticket, statusHistory, comments, evidencias, technicians,
  currentUserId, currentUserName, isReopened = false, origenSeguridad = null,
}: Props) {
  const router = useRouter()

  const [comment, setComment]           = useState('')
  const [isInternal, setIsInternal]     = useState(false)
  const [submitting, setSubmitting]     = useState(false)
  const [transitioning, setTrans]       = useState(false)
  const [localComments, setLocalComments] = useState(comments)

  useEffect(() => { setLocalComments(comments) }, [comments])

  useEffect(() => {
    const supabase = createClient()
    // Aviso por Broadcast (migración 020): solo trae id/author_id/is_internal;
    // el comentario completo se vuelve a leer abajo con la sesión (RLS)
    return onBroadcast(supabase, `maintenance_comments:${ticket.id}`, async (payload) => {
      const row = payload as { id: string; author_id: string | null }
      if (row.author_id === currentUserId) return
      const { data } = await supabase
        .from('maintenance_comments')
        .select('id, body, is_internal, created_at, author_id, author:profiles(full_name, email)')
        .eq('id', row.id)
        .single()
      if (!data) return
      const author = Array.isArray(data.author) ? data.author[0] : data.author
      setLocalComments((prev) => {
        if (prev.some((c) => c.id === data.id)) return prev
        return [...prev, { ...data, author }]
      })
    })
  }, [ticket.id, currentUserId])

  // Assign panel state
  const [showAssign, setShowAssign]           = useState(false)
  const [assignTecnicoId,  setAssignTecnicoId] = useState('')
  const [fechaTermino, setFechaTermino]        = useState(ticket.fecha_termino_estimada ?? '')
  const [assignComment, setAssignComment]      = useState('')

  // Cancel panel
  const [showCancel,    setShowCancel]    = useState(false)
  const [cancelReason,  setCancelReason]  = useState('')

  // Reassign panel
  const [showReassign,       setShowReassign]       = useState(false)
  const [reassignTecnicoId,  setReassignTecnicoId]  = useState(ticket.tecnico_id ?? '')
  const [reassignComment,    setReassignComment]    = useState('')
  const [reassigning,        setReassigning]        = useState(false)

  // Cambiar fecha de término
  const [showFecha,   setShowFecha]   = useState(false)
  const [nuevaFecha,  setNuevaFecha]  = useState(ticket.fecha_termino_estimada ?? '')
  const [savingFecha, setSavingFecha] = useState(false)

  // Upload / delete evidencia
  const [uploading,        setUploading]        = useState(false)
  const [generatingPdf,    setGeneratingPdf]    = useState(false)
  const [deletingEvid,     setDeletingEvid]     = useState<string | null>(null)
  const [unlockEvidEdit,   setUnlockEvidEdit]   = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const nextStatuses = MAINTENANCE_TRANSITIONS[ticket.status] ?? []
  const canAssign = nextStatuses.includes('asignado')

  async function transition(to: MaintenanceStatus, opts?: Parameters<typeof changeMaintenanceStatus>[2]) {
    setTrans(true)
    const r = await changeMaintenanceStatus(ticket.id, to, opts)
    setTrans(false)
    if (r.error) { toast.error(r.error); return }
    toast.success(`Estado → ${MAINTENANCE_STATUS_LABELS[to]}`)
    setShowAssign(false)
    setShowCancel(false)
    router.refresh()
  }

  async function submitComment() {
    const body = comment.trim()
    if (!body) return
    setSubmitting(true)
    setComment('')

    const tempId = `temp-${Date.now()}`
    const optimistic: Comment = {
      id:          tempId,
      body,
      is_internal: isInternal,
      created_at:  new Date().toISOString(),
      author_id:   currentUserId,
      author:      { full_name: currentUserName, email: '' },
    }
    setLocalComments((prev) => [...prev, optimistic])

    const r = await addMaintenanceComment(ticket.id, body, isInternal)
    setSubmitting(false)
    if (r.error) {
      toast.error(r.error)
      setLocalComments((prev) => prev.filter((c) => c.id !== tempId))
      setComment(body)
    }
  }

  const [pdfCacheBust, setPdfCacheBust] = useState(() => Date.now())

  async function handleGeneratePdf() {
    setGeneratingPdf(true)
    const r = await regeneratePdf(ticket.id)
    setGeneratingPdf(false)
    if (r.error) { toast.error('No se pudo generar el PDF. Inténtalo de nuevo.'); return }
    setPdfCacheBust(Date.now())
    toast.success('PDF generado correctamente')
    router.refresh()
  }

  async function handleReassign() {
    if (!reassignTecnicoId) { toast.error('Selecciona un técnico'); return }
    setReassigning(true)
    const tech = technicians.find((t) => t.id === reassignTecnicoId)
    const nombre = tech ? (tech.full_name ?? tech.email) : reassignTecnicoId
    const r = await reassignTecnico(ticket.id, reassignTecnicoId, nombre, reassignComment || undefined)
    setReassigning(false)
    if (r.error) { toast.error(r.error); return }
    setShowReassign(false)
    setReassignComment('')
    toast.success('Técnico reasignado — regenera el PDF para actualizarlo')
    router.refresh()
  }

  async function handleFechaTermino() {
    if (!nuevaFecha) { toast.error('Selecciona una fecha'); return }
    if (nuevaFecha < ticket.fecha_solicitud) {
      toast.error('La fecha de término no puede ser anterior a la fecha de solicitud.')
      return
    }
    setSavingFecha(true)
    const r = await updateFechaTermino(ticket.id, nuevaFecha)
    setSavingFecha(false)
    if (r.error) { toast.error(r.error); return }
    setShowFecha(false)
    toast.success(r.pdfRegenerated ? 'Fecha actualizada y PDF regenerado' : 'Fecha de término actualizada')
    if (r.pdfRegenerated) setPdfCacheBust(Date.now())
    router.refresh()
  }

  async function handleUpload(files: FileList | null) {
    if (!files?.length) return
    setUploading(true)
    const fd = new FormData()
    for (const f of Array.from(files)) fd.append('files', f)
    const r = await uploadEvidencia(ticket.id, fd)
    setUploading(false)
    if ('error' in r && r.error) { toast.error(r.error); return }
    toast.success(`${r.uploaded} archivo(s) subido(s)`)
    if (fileInputRef.current) fileInputRef.current.value = ''
    router.refresh()
  }

  async function handleDeleteEvidencia(evidenciaId: string) {
    setDeletingEvid(evidenciaId)
    const r = await deleteEvidencia(evidenciaId, ticket.id)
    setDeletingEvid(null)
    if (r.error) { toast.error(r.error); return }
    toast.success('Archivo eliminado')
    router.refresh()
  }

  const pdfSistema     = evidencias.find((e) => e.type === 'pdf_sistema') ?? null
  const otherEvid      = evidencias.filter((e) => e.type === 'evidencia')
  const canGeneratePdf = !!ticket.tecnico_id && !pdfSistema && ticket.status !== 'terminado'
  const needsPdfRegen  = !!(
    ticket.tecnico_reassigned_at && pdfSistema &&
    ticket.tecnico_reassigned_at > pdfSistema.created_at
  )
  // Bloquear PDF cuando: reabierto (pendiente/en_revision) o ticket ya terminado
  const pdfBlockedByReopen = ['pendiente', 'en_revision', 'terminado'].includes(ticket.status) && !!pdfSistema

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <LinkButton href="/admin/mantenimiento/tickets" variant="ghost" size="sm" className="-ml-2 mb-2">
          <ChevronLeft className="h-4 w-4 mr-1" />
          Solicitudes
        </LinkButton>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono text-zinc-400">{ticket.folio}</span>
              {isReopened ? (
                <Badge className="text-xs bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300">
                  Reabierto
                </Badge>
              ) : (
                <Badge className={cn('text-xs', MAINTENANCE_STATUS_COLORS[ticket.status])}>
                  {MAINTENANCE_STATUS_LABELS[ticket.status]}
                </Badge>
              )}
              <Badge variant="outline" className="text-xs">
                {MAINTENANCE_TYPE_LABELS[ticket.type]}
              </Badge>
              {origenSeguridad && (
                <Badge className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Para Seguridad e Higiene · {origenSeguridad.folio}
                </Badge>
              )}
              {ticket.prioridad === 'alta' && (
                <Badge className="text-xs bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
                  Alta prioridad
                </Badge>
              )}
            </div>
            <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-1">{ticket.servicio}</h1>
            <p className="text-sm text-zinc-500">
              {ticket.user?.full_name ?? ticket.user?.email ?? '—'}
              {ticket.category ? ` · ${ticket.category.name}` : ''}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            {nextStatuses.includes('en_revision') && (
              <Button size="default" className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm px-5"
                onClick={() => transition('en_revision')} disabled={transitioning}>
                {transitioning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                Poner en revisión
              </Button>
            )}
            {canAssign && (
              <Button size="default" className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-md px-5"
                onClick={() => setShowAssign(true)} disabled={transitioning}>
                <UserCheck className="h-4 w-4 mr-2" />
                Aprobar y asignar
              </Button>
            )}
            {nextStatuses.includes('en_proceso') && (
              <Button size="default" className="w-full sm:w-auto font-semibold shadow-sm px-5 bg-green-600 hover:bg-green-700 text-white dark:bg-green-700 dark:hover:bg-green-600 disabled:bg-green-300 dark:disabled:bg-green-900 disabled:text-white/60 transition-colors"
                onClick={() => transition('en_proceso')} disabled={transitioning}>
                {transitioning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                Iniciar trabajo
              </Button>
            )}
            {nextStatuses.includes('terminado') && (
              <Button
                size="default"
                className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white font-semibold shadow-sm px-5 disabled:opacity-50"
                onClick={() => transition('terminado')}
                disabled={transitioning || otherEvid.length === 0}
                title={otherEvid.length === 0 ? 'Debes subir al menos una evidencia antes de marcar como terminado' : undefined}
              >
                {transitioning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                Marcar terminado
              </Button>
            )}
            {nextStatuses.includes('cancelado') && (
              <Button size="default" variant="outline" className="w-full sm:w-auto border-red-400 text-red-600 hover:bg-red-600 hover:text-white font-semibold shadow-sm px-5 transition-colors"
                onClick={() => setShowCancel(true)} disabled={transitioning}>
                <X className="h-4 w-4 mr-2" />
                Cancelar
              </Button>
            )}
            {nextStatuses.includes('pendiente') && (
              <Button size="default" variant="outline" className="w-full sm:w-auto border-blue-400 text-blue-600 hover:bg-blue-600 hover:text-white font-semibold shadow-sm px-5 transition-colors"
                onClick={() => transition('pendiente')} disabled={transitioning}>
                {transitioning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RotateCcw className="h-4 w-4 mr-2" />}
                Reabrir
              </Button>
            )}
            {(ticket.status === 'asignado' || ticket.status === 'en_proceso') && (
              <Button size="default" variant="outline" className="w-full sm:w-auto border-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-semibold px-5"
                onClick={() => setShowReassign(true)} disabled={transitioning}>
                <UserCheck className="h-4 w-4 mr-2" />
                Reasignar técnico
              </Button>
            )}
            {(ticket.status === 'asignado' || ticket.status === 'en_proceso') && (
              <Button size="default" variant="outline" className="w-full sm:w-auto border-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-semibold px-5"
                onClick={() => { setNuevaFecha(ticket.fecha_termino_estimada ?? ''); setShowFecha(true) }} disabled={transitioning}>
                <CalendarDays className="h-4 w-4 mr-2" />
                Cambiar fecha de término
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Assign panel */}
      {showAssign && (
        <Card className="border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/30 dark:bg-indigo-950/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-indigo-700 dark:text-indigo-400">Aprobar y asignar técnico</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="assign-tecnico">Técnico</Label>
                {technicians.length === 0 ? (
                  <p className="text-xs text-zinc-400">No hay técnicos disponibles registrados.</p>
                ) : (
                  <Select value={assignTecnicoId} onValueChange={(v) => v && setAssignTecnicoId(v)}>
                    <SelectTrigger id="assign-tecnico"><SelectValue placeholder="Selecciona técnico">
                      {assignTecnicoId ? (technicians.find((t) => t.id === assignTecnicoId)?.full_name ?? technicians.find((t) => t.id === assignTecnicoId)?.email) : undefined}
                    </SelectValue></SelectTrigger>
                    <SelectContent>
                      {technicians.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.full_name ?? t.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assign-fecha">Fecha término estimada</Label>
                <Input
                  id="assign-fecha"
                  type="date"
                  value={fechaTermino}
                  min={ticket.fecha_solicitud}
                  onChange={(e) => setFechaTermino(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-comment">Comentario (opcional)</Label>
              <Textarea
                id="assign-comment"
                value={assignComment}
                onChange={(e) => setAssignComment(e.target.value)}
                rows={2}
                placeholder="Instrucciones para el técnico…"
              />
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => {
                  if (fechaTermino && fechaTermino < ticket.fecha_solicitud) {
                    toast.error('La fecha de término no puede ser anterior a la fecha de solicitud.')
                    return
                  }
                  const tech = technicians.find((t) => t.id === assignTecnicoId)
                  transition('asignado', {
                    tecnico_id:              assignTecnicoId || undefined,
                    tecnico_nombre_snapshot: tech ? (tech.full_name ?? tech.email) : undefined,
                    fecha_termino_estimada:  fechaTermino || undefined,
                    comment:                 assignComment || undefined,
                  })
                }}
                disabled={transitioning}
              >
                {transitioning ? 'Guardando…' : 'Confirmar asignación'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setShowAssign(false); setAssignTecnicoId('') }}>Cancelar</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Cancel panel */}
      {showCancel && (
        <Card className="border-red-300 dark:border-red-900/50 bg-red-50/30 dark:bg-red-950/10">
          <CardContent className="pt-4 space-y-3">
            <p className="text-sm font-medium text-red-700 dark:text-red-400">Motivo de cancelación</p>
            <Textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              rows={2}
              placeholder="Describe el motivo…"
            />
            <div className="flex gap-2">
              <Button size="sm" variant="destructive"
                onClick={() => transition('cancelado', { cancel_reason: cancelReason || undefined })}
                disabled={transitioning}>
                {transitioning ? 'Cancelando…' : 'Confirmar cancelación'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowCancel(false)}>Volver</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Reassign panel */}
      {showReassign && (
        <Card className="border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/30 dark:bg-indigo-950/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-indigo-700 dark:text-indigo-400">Reasignar técnico</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="reassign-tecnico">Técnico</Label>
              <Select value={reassignTecnicoId} onValueChange={(v) => v && setReassignTecnicoId(v)}>
                <SelectTrigger id="reassign-tecnico"><SelectValue placeholder="Selecciona técnico">
                  {reassignTecnicoId ? (technicians.find((t) => t.id === reassignTecnicoId)?.full_name ?? technicians.find((t) => t.id === reassignTecnicoId)?.email) : undefined}
                </SelectValue></SelectTrigger>
                <SelectContent>
                  {technicians.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.full_name ?? t.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reassign-comment">Comentario (opcional)</Label>
              <Textarea
                id="reassign-comment"
                value={reassignComment}
                onChange={(e) => setReassignComment(e.target.value)}
                rows={2}
                placeholder="Motivo de reasignación…"
              />
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={handleReassign} disabled={reassigning}>
                {reassigning ? 'Guardando…' : 'Confirmar reasignación'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setShowReassign(false); setReassignTecnicoId(ticket.tecnico_id ?? '') }}>Cancelar</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Fecha de término panel */}
      {showFecha && (
        <Card className="border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/30 dark:bg-indigo-950/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-indigo-700 dark:text-indigo-400">Cambiar fecha de término</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor="nueva-fecha">Fecha de término</Label>
              <Input
                id="nueva-fecha"
                type="date"
                value={nuevaFecha}
                min={ticket.fecha_solicitud}
                onChange={(e) => setNuevaFecha(e.target.value)}
              />
            </div>
            {pdfSistema && (
              <p className="text-xs text-zinc-500">El PDF se regenerará automáticamente con la nueva fecha.</p>
            )}
            <div className="flex gap-2">
              <Button size="sm" onClick={handleFechaTermino} disabled={savingFecha}>
                {savingFecha ? 'Guardando…' : 'Guardar fecha'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowFecha(false)}>Cancelar</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {/* Datos */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Datos de la solicitud</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-2">
              <Row label="Solicitante"    value={ticket.user?.full_name ?? ticket.user?.email ?? '—'} />
              {origenSeguridad && (
                <Row label="Origen" value={`Reporte de Seguridad e Higiene ${origenSeguridad.folio} — al terminar esta solicitud se cierra el reporte`} />
              )}
              <Row label="Departamento"   value={ticket.department_name_snapshot ?? '—'} />
              <Row label="Área"           value={ticket.area_name_snapshot ?? '—'} />
              <Row label="Encargado"      value={ticket.encargado_nombre} />
              <Row label="Fecha solicitud" value={formatDate(ticket.fecha_solicitud)} />
              <Row label="Término estimado" value={ticket.fecha_termino_estimada ? formatDate(ticket.fecha_termino_estimada) : '—'} />
              {ticket.tecnico_nombre_snapshot && (
                <Row label="Técnico asignado" value={ticket.tecnico_nombre_snapshot} />
              )}
              {ticket.cancel_reason && (
                <Row label="Motivo cancelación" value={ticket.cancel_reason} />
              )}
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <p className="text-xs text-zinc-500 font-medium mb-1">Descripción</p>
                <p className="text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">{ticket.descripcion}</p>
              </div>
            </CardContent>
          </Card>

          {/* Documentos */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Documentos y evidencias</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {/* Botón generar PDF: solo si hay técnico y aún no se generó */}
              {canGeneratePdf && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={generatingPdf}
                  onClick={handleGeneratePdf}
                >
                  <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${generatingPdf ? 'animate-spin' : ''}`} />
                  {generatingPdf ? 'Generando PDF…' : 'Generar PDF'}
                </Button>
              )}

              {/* PDF generado (plantilla) */}
              {pdfSistema && (
                <div className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50">
                  <FileText className="h-4 w-4 text-red-500 flex-shrink-0" />
                  <span className="text-sm flex-1 truncate text-zinc-700 dark:text-zinc-300">{pdfSistema.file_name}</span>
                  <span className="text-xs text-zinc-400 mr-1">PDF</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    disabled={generatingPdf || pdfBlockedByReopen}
                    title={pdfBlockedByReopen ? 'Asigna un técnico y fecha antes de regenerar' : undefined}
                    onClick={handleGeneratePdf}
                  >
                    <RefreshCw className={`h-3 w-3 mr-1 ${generatingPdf ? 'animate-spin' : ''}`} />
                    Regenerar
                  </Button>
                  {(needsPdfRegen || pdfBlockedByReopen || !pdfSistema.url) ? (
                    <span className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-300 dark:bg-zinc-700 text-zinc-500 dark:text-zinc-400 text-xs font-medium cursor-not-allowed"
                      title={pdfBlockedByReopen ? 'Asigna un técnico y fecha antes de descargar' : 'Regenera el PDF antes de descargar'}>
                      <Download className="h-3 w-3" />
                      Descargar
                    </span>
                  ) : (
                    <a
                      href={`${pdfSistema.url}&t=${pdfCacheBust}`}
                      download={pdfSistema.file_name}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:opacity-80 transition-opacity"
                    >
                      <Download className="h-3 w-3" />
                      Descargar
                    </a>
                  )}
                </div>
              )}

              {/* Evidencias (PDFs llenados / fotos) */}
              {otherEvid.map((ev) => (
                <div key={ev.id} className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50">
                  <FileText className="h-4 w-4 text-blue-500 flex-shrink-0" />
                  {ev.url ? (
                    <a href={ev.url} target="_blank" rel="noopener noreferrer"
                      className="text-sm flex-1 truncate hover:underline">
                      {ev.file_name}
                    </a>
                  ) : (
                    <span className="text-sm flex-1 truncate text-zinc-500">{ev.file_name}</span>
                  )}
                  <span className="text-xs text-zinc-400 mr-1">{formatDate(ev.created_at)}</span>
                  {(ticket.status !== 'terminado' || unlockEvidEdit) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                      disabled={deletingEvid === ev.id}
                      onClick={() => handleDeleteEvidencia(ev.id)}
                      aria-label="Eliminar archivo"
                      title="Eliminar archivo"
                    >
                      <Trash2 className={`h-3 w-3 ${deletingEvid === ev.id ? 'animate-pulse' : ''}`} />
                    </Button>
                  )}
                </div>
              ))}

              {/* Corrección post-terminado */}
              {ticket.status === 'terminado' && otherEvid.length > 0 && !unlockEvidEdit && (
                <button
                  className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 underline text-left"
                  onClick={() => setUnlockEvidEdit(true)}
                >
                  ¿No subiste el documento correcto?
                </button>
              )}
              {ticket.status === 'terminado' && unlockEvidEdit && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Modo corrección activo — puedes eliminar el archivo y subir uno nuevo.
                </p>
              )}

              {!canGeneratePdf && !pdfSistema && !otherEvid.length && (
                <p className="text-xs text-zinc-400">Sin documentos.</p>
              )}

              {/* Subir evidencia: solo disponible después de que exista el PDF */}
              {pdfSistema && (ticket.status !== 'terminado' || unlockEvidEdit) && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => handleUpload(e.target.files)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    disabled={uploading || (pdfBlockedByReopen && !unlockEvidEdit)}
                    title={pdfBlockedByReopen && !unlockEvidEdit ? 'Asigna un técnico y fecha antes de subir' : undefined}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                    {uploading ? 'Subiendo…' : 'Subir PDF llenado'}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Comentarios */}
          <ChatThread
            messages={localComments}
            currentUserId={currentUserId}
            value={comment}
            onChange={setComment}
            onSubmit={submitComment}
            submitting={submitting}
            showInternalToggle
            isInternal={isInternal}
            onInternalChange={setIsInternal}
            className="h-[28rem]"
          />
        </div>

        {/* Timeline */}
        <div>
          <HistorialTimeline
            entries={statusHistory.map((h) => ({
              id:          h.id,
              from_status: h.from_status,
              to_status:   h.to_status,
              comment:     h.comment,
              created_at:  h.created_at,
              changer:     h.changer,
            }))}
            statusLabels={MAINTENANCE_STATUS_LABELS}
            statusColors={MAINTENANCE_STATUS_COLORS}
          />
        </div>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col sm:flex-row gap-0.5 sm:gap-2">
      <span className="text-zinc-400 sm:w-36 sm:flex-shrink-0">{label}</span>
      <span className="text-zinc-700 dark:text-zinc-300 flex-1">{value}</span>
    </div>
  )
}
