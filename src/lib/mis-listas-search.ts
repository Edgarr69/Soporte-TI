import { getAuthedProfile } from '@/lib/auth'
import type { Notification } from '@/lib/types'

/**
 * Listas propias (no admin) con scroll infinito y buscador, servidas vía GET:
 *  - /api/mis-tickets           → tickets/solicitudes/reportes del usuario (por módulo)
 *  - /api/tecnico/asignaciones  → solicitudes asignadas al técnico
 *  - /api/notificaciones        → avisos del usuario
 * Siempre se filtra por el usuario de la sesión (además de las RLS): los
 * admins que levantan tickets como usuario solo ven los suyos aquí.
 */

export const MIS_LISTAS_PAGE_SIZE = 20

export type ListResult<T> =
  | { rows: T[]; total: number; hasMore: boolean }
  | { error: string; status: number }

/** Quita comodines y sintaxis de PostgREST (, ( ) ") del texto buscado */
function cleanSearch(q: string | undefined) {
  return (q ?? '').replace(/[%_,()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
}

function orLike(fields: string[], q: string) {
  const like = `"%${q}%"`
  return fields.map((f) => `${f}.ilike.${like}`).join(',')
}

function pageOffset(offset: number) {
  return Math.max(0, Math.floor(Number(offset) || 0))
}

// ─── Mis tickets ──────────────────────────────────────────

export const MIS_TICKETS_TABS = ['sistemas', 'general', 'maquinaria', 'seguridad'] as const
export type MisTicketsTab = (typeof MIS_TICKETS_TABS)[number]

export interface MisSysRow {
  id: string; folio: string; status: string; priority: string
  description: string; is_reopened: boolean; created_at: string
  ticket_categories: { name: string } | null
  ticket_subcategories: { name: string } | null
}
export interface MisMaintRow {
  id: string; folio: string; type: string; status: string
  servicio: string; descripcion: string; created_at: string; encargado_nombre: string | null
}
export interface MisSegRow {
  id: string; folio: string; status: string; nivel_riesgo: string
  category_name_snapshot: string | null; area_name_snapshot: string | null
  ubicacion: string | null; descripcion: string; created_at: string
}
export type MisTicketRow = MisSysRow | MisMaintRow | MisSegRow

export async function searchMisTickets(p: { tab: string; q?: string; offset: number }): Promise<ListResult<MisTicketRow>> {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user || !profile) return { error: 'No autenticado', status: 401 }
  if (!MIS_TICKETS_TABS.includes(p.tab as MisTicketsTab)) return { error: 'Módulo inválido', status: 400 }

  const offset = pageOffset(p.offset)
  const q = cleanSearch(p.q)
  const to = offset + MIS_LISTAS_PAGE_SIZE - 1

  let res
  if (p.tab === 'sistemas') {
    let query = supabase
      .from('tickets')
      .select('id, folio, status, priority, description, is_reopened, created_at, ticket_categories(name), ticket_subcategories(name)', { count: 'exact' })
      .eq('user_id', user.id)
    if (q) query = query.or(orLike(['folio', 'description'], q))
    res = await query.order('created_at', { ascending: false }).range(offset, to)
  } else if (p.tab === 'seguridad') {
    let query = supabase
      .from('seguridad_tickets')
      .select('id, folio, status, nivel_riesgo, category_name_snapshot, area_name_snapshot, ubicacion, descripcion, created_at', { count: 'exact' })
      .eq('user_id', user.id)
    if (q) query = query.or(orLike(['folio', 'descripcion', 'ubicacion', 'category_name_snapshot', 'area_name_snapshot'], q))
    res = await query.order('created_at', { ascending: false }).range(offset, to)
  } else {
    let query = supabase
      .from('maintenance_tickets')
      .select('id, folio, type, status, servicio, descripcion, created_at, encargado_nombre', { count: 'exact' })
      .eq('user_id', user.id)
      .eq('type', p.tab)
    if (q) query = query.or(orLike(['folio', 'servicio', 'descripcion'], q))
    res = await query.order('created_at', { ascending: false }).range(offset, to)
  }

  if (res.error) {
    console.error('[searchMisTickets]', res.error.message)
    return { error: 'No se pudieron cargar tus tickets', status: 500 }
  }
  const rows  = (res.data ?? []) as unknown as MisTicketRow[]
  const total = res.count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}

// ─── Asignaciones del técnico ─────────────────────────────

export const TECNICO_GRUPOS = ['activas', 'terminado', 'cancelado', 'todas'] as const

export interface TecnicoRow {
  id: string; folio: string; type: string; status: string
  servicio: string; descripcion: string | null
  department_name_snapshot: string | null; area_name_snapshot: string | null
  fecha_solicitud: string; fecha_termino_estimada: string | null
  created_at: string; updated_at: string
}

export async function searchTecnicoAsignaciones(p: { grupo: string; q?: string; offset: number }): Promise<ListResult<TecnicoRow>> {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user || !profile) return { error: 'No autenticado', status: 401 }
  if (profile.role !== 'tecnico_mantenimiento') return { error: 'Sin permiso', status: 403 }

  const grupo  = TECNICO_GRUPOS.includes(p.grupo as (typeof TECNICO_GRUPOS)[number]) ? p.grupo : 'activas'
  const offset = pageOffset(p.offset)
  const q      = cleanSearch(p.q)

  let query = supabase
    .from('maintenance_tickets')
    .select(`
      id, folio, type, status, servicio, descripcion,
      department_name_snapshot, area_name_snapshot,
      fecha_solicitud, fecha_termino_estimada, created_at, updated_at
    `, { count: 'exact' })
    .eq('tecnico_id', user.id)

  if (grupo === 'activas') query = query.not('status', 'in', '("terminado","cancelado")')
  else if (grupo !== 'todas') query = query.eq('status', grupo)
  if (q) query = query.or(orLike(['folio', 'servicio', 'descripcion', 'department_name_snapshot', 'area_name_snapshot'], q))

  // Activas: las más recientes primero; cerradas: por última actualización
  const orderCol = grupo === 'terminado' || grupo === 'cancelado' ? 'updated_at' : 'created_at'
  const { data, count, error } = await query
    .order(orderCol, { ascending: false })
    .range(offset, offset + MIS_LISTAS_PAGE_SIZE - 1)

  if (error) {
    console.error('[searchTecnicoAsignaciones]', error.message)
    return { error: 'No se pudieron cargar tus asignaciones', status: 500 }
  }
  const rows  = (data ?? []) as TecnicoRow[]
  const total = count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}

// ─── Notificaciones ───────────────────────────────────────

export async function searchNotificaciones(p: { q?: string; offset: number }): Promise<ListResult<Notification>> {
  const { supabase, user } = await getAuthedProfile()
  if (!user) return { error: 'No autenticado', status: 401 }

  const offset = pageOffset(p.offset)
  const q      = cleanSearch(p.q)

  let query = supabase
    .from('notifications')
    .select('id, user_id, ticket_id, type, module, title, body, is_read, created_at', { count: 'exact' })
    .eq('user_id', user.id)
  if (q) query = query.or(orLike(['title', 'body'], q))

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + MIS_LISTAS_PAGE_SIZE - 1)

  if (error) {
    console.error('[searchNotificaciones]', error.message)
    return { error: 'No se pudieron cargar las notificaciones', status: 500 }
  }
  const rows  = (data ?? []) as Notification[]
  const total = count ?? 0
  return { rows, total, hasMore: offset + rows.length < total }
}
