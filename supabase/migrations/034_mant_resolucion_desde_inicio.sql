-- 034: Tiempo de resolución de mantenimiento desde "Iniciar trabajo".
-- Antes: created_at → finished_at. Ahora: started_at → finished_at (en horario
-- laboral con mant_minutos_laborales). Respaldo: si no hay started_at se usa
-- assigned_at. El tiempo de asignación (created_at → assigned_at) no cambia.
CREATE OR REPLACE FUNCTION public.mant_calcular_tiempos()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.assignment_time_minutes := CASE
    WHEN NEW.assigned_at IS NULL THEN NULL
    ELSE mant_minutos_laborales(NEW.created_at, NEW.assigned_at) END;

  NEW.resolution_time_minutes := CASE
    WHEN NEW.status = 'terminado' AND NEW.finished_at IS NOT NULL
         AND coalesce(NEW.started_at, NEW.assigned_at) IS NOT NULL
      THEN mant_minutos_laborales(coalesce(NEW.started_at, NEW.assigned_at), NEW.finished_at)
    ELSE NULL END;

  RETURN NEW;
END;
$function$;

-- Recalcular las terminadas sin notificar ni mover updated_at
SELECT set_config('app.recalculo_tiempos', 'on', true);
UPDATE maintenance_tickets SET status = status WHERE status = 'terminado';
SELECT set_config('app.recalculo_tiempos', 'off', true);
