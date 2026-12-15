import { NextResponse, type NextRequest } from 'next/server'
import { searchMaintenanceTickets } from '@/lib/maintenance-search'

export const dynamic = 'force-dynamic'

/** GET /api/mantenimiento/solicitudes?from&to&status&type&q&offset — ver lib/maintenance-search.ts */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const res = await searchMaintenanceTickets({
    from:   sp.get('from') ?? '',
    to:     sp.get('to') ?? '',
    status: sp.get('status') ?? '',
    type:   sp.get('type') ?? '',
    q:      sp.get('q') ?? '',
    offset: Number(sp.get('offset') ?? 0),
  })
  if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } })
}
