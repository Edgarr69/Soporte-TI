export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { MantSolicitudesPanel } from '@/components/mantenimiento/mant-solicitudes-panel'
import { getAuthedProfile } from '@/lib/auth'
import { mxDateISO } from '@/lib/fecha-reporte'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const STATUSES = ['pendiente', 'en_revision', 'asignado', 'en_proceso', 'terminado', 'cancelado']
const TYPES    = ['general', 'maquinaria']

export default async function AdminMaintenanceTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; status?: string; type?: string; q?: string }>
}) {
  const params = await searchParams
  const { user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')

  if (!profile || !['admin_mantenimiento', 'super_admin'].includes(profile.role))
    redirect('/dashboard')

  // Por defecto todo el año en curso (1 de enero → hoy, hora de Tijuana)
  const today     = mxDateISO()
  const yearStart = today.slice(0, 4) + '-01-01'
  let from = params.from && ISO_DATE.test(params.from) ? params.from : yearStart
  let to   = params.to   && ISO_DATE.test(params.to)   ? params.to   : today
  if (to > today) to = today
  if (from > to)  from = to

  return (
    <MantSolicitudesPanel
      today={today}
      initial={{
        from,
        to,
        status: params.status && STATUSES.includes(params.status) ? params.status : '',
        type:   params.type   && TYPES.includes(params.type)       ? params.type   : '',
        q:      (params.q ?? '').slice(0, 100),
      }}
    />
  )
}
