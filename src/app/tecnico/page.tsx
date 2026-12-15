export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { TecnicoView } from '@/components/tecnico/tecnico-view'
import { getAuthedProfile } from '@/lib/auth'

export default async function TecnicoPage({
  searchParams,
}: {
  searchParams: Promise<{ grupo?: string; q?: string }>
}) {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')

  if (!profile || profile.role !== 'tecnico_mantenimiento') redirect('/dashboard')
  if (!profile.first_login_completed) redirect('/completar-perfil')

  // Solo el total de activas (para el saludo); la lista la pide el panel por páginas
  const { count } = await supabase
    .from('maintenance_tickets')
    .select('id', { count: 'exact', head: true })
    .eq('tecnico_id', user.id)
    .not('status', 'in', '("terminado","cancelado")')

  const sp = await searchParams
  return (
    <TecnicoView
      activeCount={count ?? 0}
      technicianName={profile.full_name ?? ''}
      initial={{ grupo: sp.grupo ?? 'activas', q: sp.q ?? '' }}
    />
  )
}
