'use server'

import { revalidatePath } from 'next/cache'
import { getAuthedProfile } from '@/lib/auth'

/**
 * Activa/desactiva el modo mantenimiento del sistema (migración 030).
 * Solo super_admin: lo valida aquí y además la RLS de sistema_estado.
 * El proxy lo detecta en ≤5 s (caché en memoria).
 */
export async function setModoMantenimiento(activo: boolean) {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) return { error: 'No autenticado' }
  if (profile?.role !== 'super_admin') return { error: 'Solo el super admin puede cambiar el modo mantenimiento' }

  const { data, error } = await supabase
    .from('sistema_estado')
    .update({ mantenimiento: !!activo, actualizado_por: user.id, actualizado_at: new Date().toISOString() })
    .eq('id', true)
    .select('mantenimiento')
  if (error || !data?.length) return { error: 'No se pudo cambiar el modo mantenimiento' }

  revalidatePath('/admin', 'layout')
  return { success: true, activo: data[0].mantenimiento as boolean }
}
