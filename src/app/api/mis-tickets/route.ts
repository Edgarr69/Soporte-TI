import { NextResponse, type NextRequest } from 'next/server'
import { searchMisTickets } from '@/lib/mis-listas-search'

export const dynamic = 'force-dynamic'

/** GET /api/mis-tickets?tab&q&offset — ver lib/mis-listas-search.ts */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const res = await searchMisTickets({
    tab:    sp.get('tab') ?? 'sistemas',
    q:      sp.get('q') ?? '',
    offset: Number(sp.get('offset') ?? 0),
  })
  if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } })
}
