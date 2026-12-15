import { NextResponse, type NextRequest } from 'next/server'
import { searchUsers } from '@/lib/users-search'

export const dynamic = 'force-dynamic'

/** GET /api/usuarios?q&offset — ver lib/users-search.ts */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const res = await searchUsers({
    q:      sp.get('q') ?? '',
    offset: Number(sp.get('offset') ?? 0),
  })
  if ('error' in res) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } })
}
