export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { MantenimientoSistemaAviso } from '@/components/shared/mantenimiento-sistema-aviso'

export const metadata: Metadata = { title: 'Página en mantenimiento — Soporte TI' }

/**
 * Aviso de "Página en mantenimiento". El proxy reescribe aquí cualquier
 * página (con o sin sesión) mientras el super_admin tiene activo el modo
 * mantenimiento; la URL del navegador no cambia. Si ya no está activo,
 * regresa al inicio.
 */
export default async function MantenimientoSistemaPage() {
  const supabase = await createClient()
  const [{ data: estado }, { data: { user } }] = await Promise.all([
    supabase.from('sistema_estado').select('mantenimiento').maybeSingle(),
    supabase.auth.getUser(),
  ])
  if (!estado?.mantenimiento) redirect('/')

  let sesion: 'ninguna' | 'bloqueada' | 'super' = 'ninguna'
  if (user) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
    sesion = profile?.role === 'super_admin' ? 'super' : 'bloqueada'
  }

  return <MantenimientoSistemaAviso sesion={sesion} />
}
