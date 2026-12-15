export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { MisTicketsTabs } from '@/components/tickets/mis-tickets-tabs'
import { LinkButton } from '@/components/ui/link-button'
import { ChevronLeft } from 'lucide-react'
import { getAuthedProfile } from '@/lib/auth'
import { MIS_TICKETS_TABS, type MisTicketsTab } from '@/lib/mis-listas-search'

export default async function MisTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>
}) {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')
  if (!profile?.first_login_completed) redirect('/completar-perfil')

  const sp  = await searchParams
  const tab = (MIS_TICKETS_TABS.includes(sp.tab as MisTicketsTab) ? sp.tab : 'sistemas') as MisTicketsTab

  // Solo los totales por módulo (los chips); las filas las pide el panel por páginas
  const count = { count: 'exact' as const, head: true }
  const [sis, gen, maq, seg] = await Promise.all([
    supabase.from('tickets').select('id', count).eq('user_id', user.id),
    supabase.from('maintenance_tickets').select('id', count).eq('user_id', user.id).eq('type', 'general'),
    supabase.from('maintenance_tickets').select('id', count).eq('user_id', user.id).eq('type', 'maquinaria'),
    supabase.from('seguridad_tickets').select('id', count).eq('user_id', user.id),
  ])

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 py-6">
      <LinkButton href="/dashboard" variant="ghost" size="sm" className="-ml-2 mb-3">
        <ChevronLeft className="h-4 w-4 mr-1" />
        Inicio
      </LinkButton>
      <MisTicketsTabs
        initial={{ tab, q: sp.q ?? '' }}
        counts={{
          sistemas:   sis.count ?? 0,
          general:    gen.count ?? 0,
          maquinaria: maq.count ?? 0,
          seguridad:  seg.count ?? 0,
        }}
        canMaquinaria={(profile?.department?.allowed_ticket_types ?? ['general', 'maquinaria']).includes('maquinaria')}
      />
    </main>
  )
}
