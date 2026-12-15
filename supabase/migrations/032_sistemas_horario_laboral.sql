-- ─────────────────────────────────────────────────────────────
-- 032 — Tiempos de Sistemas en horario laboral
--
-- Antes changeTicketStatus calculaba first_response_time_minutes y
-- resolution_time_minutes con reloj corrido. Ahora los calcula un trigger:
--   · base lunes a viernes 08:00–17:00 America/Tijuana
--   · mismo calendario que Mantenimiento (mant_calendario)
--   · first_response = created_at → first_response_at
--   · resolution     = created_at → resolved_at (NULL si no está resuelto)
-- Al cambiar el calendario se recalculan los tickets que cruzan esa fecha
-- sin mover updated_at. notify_status_change solo notifica si cambia el
-- estado, así que el recálculo (SET status = status) no notifica.
-- Al aplicarla no había tickets (tabla vacía).
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.sis_minutos_laborales(p_desde timestamptz, p_hasta timestamptz)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT minutos_laborales_calendario(p_desde, p_hasta, time '08:00', time '17:00')
$$;

CREATE OR REPLACE FUNCTION public.sis_calcular_tiempos()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.first_response_time_minutes := CASE WHEN NEW.first_response_at IS NOT NULL
    THEN sis_minutos_laborales(NEW.created_at, NEW.first_response_at) END;
  NEW.resolution_time_minutes := CASE WHEN NEW.resolved_at IS NOT NULL
    THEN sis_minutos_laborales(NEW.created_at, NEW.resolved_at) END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tickets_tiempos ON public.tickets;
CREATE TRIGGER trg_tickets_tiempos
  BEFORE INSERT OR UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.sis_calcular_tiempos();

DROP TRIGGER IF EXISTS trg_tickets_updated_at ON public.tickets;
CREATE TRIGGER trg_tickets_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW
  WHEN (current_setting('app.recalculo_tiempos', true) IS DISTINCT FROM 'on')
  EXECUTE FUNCTION public.update_updated_at();

CREATE OR REPLACE FUNCTION public.sis_recalcular_tiempos_fecha(p_fecha date)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.recalculo_tiempos', 'on', true);
  UPDATE tickets
     SET status = status
   WHERE (first_response_at IS NOT NULL OR resolved_at IS NOT NULL)
     AND (created_at AT TIME ZONE 'America/Tijuana')::date <= p_fecha
     AND (greatest(first_response_at, resolved_at) AT TIME ZONE 'America/Tijuana')::date >= p_fecha;
  PERFORM set_config('app.recalculo_tiempos', 'off', true);
END;
$$;

-- El calendario recalcula Mantenimiento, Seguridad y Sistemas
CREATE OR REPLACE FUNCTION public.mant_calendario_recalcular()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM mant_recalcular_tiempos_fecha(OLD.fecha);
    PERFORM seg_recalcular_tiempos_fecha(OLD.fecha);
    PERFORM sis_recalcular_tiempos_fecha(OLD.fecha);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.fecha IS DISTINCT FROM OLD.fecha) THEN
    PERFORM mant_recalcular_tiempos_fecha(NEW.fecha);
    PERFORM seg_recalcular_tiempos_fecha(NEW.fecha);
    PERFORM sis_recalcular_tiempos_fecha(NEW.fecha);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sis_minutos_laborales(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sis_calcular_tiempos()                         FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sis_recalcular_tiempos_fecha(date)             FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mant_calendario_recalcular()                   FROM PUBLIC, anon, authenticated;
