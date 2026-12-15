export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { SisTicketsPanel } from '@/components/admin/sis-tickets-panel'
import { getAuthedProfile } from '@/lib/auth'
import { mxDateISO } from '@/lib/fecha-reporte'
import { SIS_PRIORITIES, SIS_STATUSES } from '@/lib/sistemas-search'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export default async function AdminTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; status?: string; priority?: string; q?: string }>
}) {
  const params = await searchParams
  const { user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')
  if (!profile || !['admin_sistemas', 'super_admin'].includes(profile.role)) redirect('/dashboard')

  // Por defecto todo el año en curso (1 de enero → hoy, hora de Tijuana)
  const today     = mxDateISO()
  const yearStart = today.slice(0, 4) + '-01-01'
  let from = params.from && ISO_DATE.test(params.from) ? params.from : yearStart
  let to   = params.to   && ISO_DATE.test(params.to)   ? params.to   : today
  if (to > today) to = today
  if (from > to)  from = to

  // La lista la carga el panel por páginas (GET /api/sistemas/tickets)
  return (
    <SisTicketsPanel
      today={today}
      initial={{
        from,
        to,
        status:   params.status   && SIS_STATUSES.includes(params.status)     ? params.status   : '',
        priority: params.priority && SIS_PRIORITIES.includes(params.priority) ? params.priority : '',
        q:        (params.q ?? '').slice(0, 100),
      }}
    />
  )
}
