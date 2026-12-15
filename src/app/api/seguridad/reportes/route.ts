import { NextResponse, type NextRequest } from 'next/server'
import { searchSeguridadReports } from '@/lib/seguridad-search'

export const dynamic = 'force-dynamic'

/** GET /api/seguridad/reportes?from&to&status&riesgo&q&offset — ver lib/seguridad-search.ts */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const res = await searchSeguridadReports({
    from:   sp.get('from') ?? '',
    to:     sp.get('to') ?? '',
    status: sp.get('status') ?? '',
    riesgo: sp.get('riesgo') ?? '',
    q:      sp.get('q') ?? '',
    offset: Number(sp.get('offset') ?? 0),
  })
  if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } })
}
