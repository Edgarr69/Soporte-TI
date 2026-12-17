-- El técnico asignado puede leer el historial de estados de sus solicitudes
-- (antes solo admins y el dueño; en /mantenimiento/[id] le salía vacío).
-- Solo lectura: no cambia datos ni dispara triggers.
create policy "tecnico ve historial de sus asignaciones mant"
  on public.maintenance_status_history
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.maintenance_tickets t
      where t.id = maintenance_status_history.ticket_id
        and t.tecnico_id = (select auth.uid())
    )
  );
