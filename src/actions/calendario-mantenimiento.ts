'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { festivosOficiales } from '@/lib/festivos-mx'

/**
 * Calendario laboral de Mantenimiento (migración 027). Al guardar o borrar
 * un día, el trigger de la tabla recalcula los tiempos de las solicitudes
 * que cruzan esa fecha — aquí solo se invalida la caché del dashboard.
 */

type Res = { error?: string; success?: boolean; agregados?: number }

const ALLOWED_ROLES = ['admin_mantenimiento', 'super_admin']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const HHMM     = /^([01]\d|2[0-3]):[0-5]\d$/

async function authAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { supabase, error: 'No autenticado' }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || !ALLOWED_ROLES.includes(profile.role)) return { supabase, error: 'Sin permiso' }
  return { supabase, error: null }
}

function revalidar() {
  revalidatePath('/admin/mantenimiento/catalogos')
  revalidatePath('/admin/mantenimiento')
  revalidateTag('admin-mantenimiento-tickets', {})
}

export async function guardarDiaCalendario(input: {
  fecha: string
  tipo: 'extra' | 'inhabil'
  hora_inicio?: string
  hora_fin?: string
  nota?: string
}): Promise<Res> {
  const { supabase, error: authErr } = await authAdmin()
  if (authErr) return { error: authErr }

  if (!ISO_DATE.test(input.fecha)) return { error: 'Fecha inválida' }
  if (input.tipo !== 'extra' && input.tipo !== 'inhabil') return { error: 'Tipo inválido' }
  const nota = (input.nota ?? '').trim().slice(0, 200) || null

  let hora_inicio: string | null = null
  let hora_fin:    string | null = null
  if (input.tipo === 'extra') {
    if (!input.hora_inicio || !HHMM.test(input.hora_inicio) || !input.hora_fin || !HHMM.test(input.hora_fin))
      return { error: 'Indica el horario del día extra' }
    if (input.hora_fin <= input.hora_inicio) return { error: 'La hora de salida debe ser después de la de entrada' }
    hora_inicio = input.hora_inicio
    hora_fin    = input.hora_fin
  }

  const { error } = await supabase
    .from('mant_calendario')
    .upsert({ fecha: input.fecha, tipo: input.tipo, hora_inicio, hora_fin, nota }, { onConflict: 'fecha' })
  if (error) return { error: error.message }

  revalidar()
  return { success: true }
}

export async function eliminarDiaCalendario(fecha: string): Promise<Res> {
  const { supabase, error: authErr } = await authAdmin()
  if (authErr) return { error: authErr }
  if (!ISO_DATE.test(fecha)) return { error: 'Fecha inválida' }

  const { error } = await supabase.from('mant_calendario').delete().eq('fecha', fecha)
  if (error) return { error: error.message }

  revalidar()
  return { success: true }
}

/** Agrega los festivos oficiales del año como inhábiles sin tocar los días ya capturados */
export async function cargarFestivosOficiales(year: number): Promise<Res> {
  const { supabase, error: authErr } = await authAdmin()
  if (authErr) return { error: authErr }
  if (!Number.isInteger(year) || year < 2024 || year > 2100) return { error: 'Año inválido' }

  const festivos = festivosOficiales(year)
  const { data: existentes } = await supabase
    .from('mant_calendario').select('fecha').in('fecha', festivos.map((f) => f.fecha))
  const ya = new Set((existentes ?? []).map((e) => e.fecha as string))
  const nuevos = festivos.filter((f) => !ya.has(f.fecha)).map((f) => ({ ...f, tipo: 'inhabil' }))

  if (nuevos.length) {
    const { error } = await supabase.from('mant_calendario').insert(nuevos)
    if (error) return { error: error.message }
    revalidar()
  }
  return { success: true, agregados: nuevos.length }
}
