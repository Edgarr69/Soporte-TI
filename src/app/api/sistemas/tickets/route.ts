import { NextResponse, type NextRequest } from 'next/server'
import { searchSistemasTickets } from '@/lib/sistemas-search'

export const dynamic = 'force-dynamic'

/** GET /api/sistemas/tickets?from&to&status&priority&q&offset — ver lib/sistemas-search.ts */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const res = await searchSistemasTickets({
    from:     sp.get('from') ?? '',
    to:       sp.get('to') ?? '',
    status:   sp.get('status') ?? '',
    priority: sp.get('priority') ?? '',
    q:        sp.get('q') ?? '',
    offset:   Number(sp.get('offset') ?? 0),
  })
  if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } })
}
