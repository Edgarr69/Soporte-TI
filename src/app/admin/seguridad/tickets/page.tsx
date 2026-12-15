export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { SegReportesPanel } from '@/components/seguridad/seg-reportes-panel'
import { getAuthedProfile } from '@/lib/auth'
import { mxDateISO } from '@/lib/fecha-reporte'
import { SEG_STATUSES } from '@/lib/seguridad-search'
import { NIVELES_RIESGO, type NivelRiesgo } from '@/lib/types'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export default async function AdminSeguridadTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; status?: string; riesgo?: string; q?: string }>
}) {
  const params = await searchParams
  const { user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')
  if (!profile || !['admin_seguridad', 'super_admin'].includes(profile.role)) redirect('/dashboard')

  // Por defecto todo el año en curso (1 de enero → hoy, hora de Tijuana)
  const today     = mxDateISO()
  const yearStart = today.slice(0, 4) + '-01-01'
  let from = params.from && ISO_DATE.test(params.from) ? params.from : yearStart
  let to   = params.to   && ISO_DATE.test(params.to)   ? params.to   : today
  if (to > today) to = today
  if (from > to)  from = to

  const status = params.status === 'abiertos' || (params.status && SEG_STATUSES.includes(params.status))
    ? params.status : ''

  // La lista la carga el panel por páginas (GET /api/seguridad/reportes)
  return (
    <SegReportesPanel
      today={today}
      initial={{
        from,
        to,
        status,
        riesgo: params.riesgo && NIVELES_RIESGO.includes(params.riesgo as NivelRiesgo) ? params.riesgo : '',
        q:      (params.q ?? '').slice(0, 100),
      }}
    />
  )
}
