export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { CatalogsView } from '@/components/mantenimiento/catalogs-view'
import { sortDepartments } from '@/lib/utils'
import { getAuthedProfile } from '@/lib/auth'
import { mxDateISO } from '@/lib/fecha-reporte'
import type { DiaCalendario } from '@/components/mantenimiento/calendario-panel'

export default async function CatalogosPage() {
  const { supabase, user, profile } = await getAuthedProfile()
  if (!user) redirect('/login')

  if (!profile || !['admin_mantenimiento', 'super_admin'].includes(profile.role))
    redirect('/dashboard')

  const [
    { data: areas },
    { data: generalCats },
    { data: maqCats },
    { data: departments },
    { data: managers },
    { data: subcategories },
    { data: calendario },
  ] = await Promise.all([
    supabase.from('areas').select('id, name, is_active, sort_order').order('sort_order'),
    supabase.from('maintenance_categories').select('id, name, type, is_active').eq('type', 'general').order('sort_order'),
    supabase.from('maintenance_categories').select('id, name, type, is_active').eq('type', 'maquinaria').order('sort_order'),
    supabase.from('departments').select('id, name, allowed_ticket_types').order('name'),
    supabase.from('department_managers').select('id, department_id, manager_name, is_default').eq('is_default', true),
    supabase.from('machine_subcategories').select('id, category_id, name, is_active, sort_order').order('sort_order'),
    supabase.from('mant_calendario').select('fecha, tipo, hora_inicio, hora_fin, nota').order('fecha'),
  ])

  return (
    <CatalogsView
      areas={areas ?? []}
      generalCats={generalCats ?? []}
      maqCats={maqCats ?? []}
      departments={sortDepartments(departments ?? [])}
      managers={managers ?? []}
      subcategories={subcategories ?? []}
      calendario={(calendario ?? []) as DiaCalendario[]}
      today={mxDateISO()}
    />
  )
}
