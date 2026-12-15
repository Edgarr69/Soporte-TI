-- ─────────────────────────────────────────────────────────────
-- 027 — Calendario laboral de Mantenimiento (días extra y festivos)
--
-- Base: lunes a viernes 06:00–16:00 (America/Tijuana). Sábados y domingos
-- NO cuentan, salvo que el admin los marque como "día extra" con su
-- horario. Los días marcados como "inhábil" (festivos, paros) no cuentan
-- aunque sean entre semana. Un "día extra" entre semana sirve como
-- horario especial de ese día.
--
--   1. Tabla mant_calendario + RLS (solo admin_mantenimiento / super_admin).
--   2. mant_minutos_laborales() consulta el calendario.
--   3. trg_maintenance_updated_at no corre durante un recálculo
--      (app.recalculo_tiempos = 'on') para no mover updated_at.
--   4. Al agregar / cambiar / borrar un día se recalculan las solicitudes
--      cuyo intervalo cruza ese día (trigger en mant_calendario).
--   5. Recalcula todo lo existente con la nueva base (sin fines de semana).
-- ─────────────────────────────────────────────────────────────

-- ── 1. Calendario ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mant_calendario (
  fecha       date PRIMARY KEY,
  tipo        text NOT NULL CHECK (tipo IN ('extra', 'inhabil')),
  hora_inicio time,
  hora_fin    time,
  nota        text CHECK (nota IS NULL OR char_length(nota) <= 200),
  created_by  uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mant_calendario_horas CHECK (
    (tipo = 'extra'   AND hora_inicio IS NOT NULL AND hora_fin IS NOT NULL AND hora_fin > hora_inicio)
 OR (tipo = 'inhabil' AND hora_inicio IS NULL     AND hora_fin IS NULL)
  )
);

ALTER TABLE public.mant_calendario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mant_calendario_select ON public.mant_calendario;
DROP POLICY IF EXISTS mant_calendario_insert ON public.mant_calendario;
DROP POLICY IF EXISTS mant_calendario_update ON public.mant_calendario;
DROP POLICY IF EXISTS mant_calendario_delete ON public.mant_calendario;

CREATE POLICY mant_calendario_select ON public.mant_calendario FOR SELECT TO authenticated
  USING (current_user_role() IN ('admin_mantenimiento', 'super_admin'));
CREATE POLICY mant_calendario_insert ON public.mant_calendario FOR INSERT TO authenticated
  WITH CHECK (current_user_role() IN ('admin_mantenimiento', 'super_admin'));
CREATE POLICY mant_calendario_update ON public.mant_calendario FOR UPDATE TO authenticated
  USING (current_user_role() IN ('admin_mantenimiento', 'super_admin'))
  WITH CHECK (current_user_role() IN ('admin_mantenimiento', 'super_admin'));
CREATE POLICY mant_calendario_delete ON public.mant_calendario FOR DELETE TO authenticated
  USING (current_user_role() IN ('admin_mantenimiento', 'super_admin'));

-- ── 2. Minutos laborales con calendario ──────────────────────
-- SECURITY DEFINER: el trigger de tiempos corre con el rol de quien
-- actualiza la solicitud y debe leer el calendario aunque la RLS no se lo
-- permita (p. ej. un usuario que crea su solicitud)

CREATE OR REPLACE FUNCTION public.mant_minutos_laborales(p_desde timestamptz, p_hasta timestamptz)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN p_desde IS NULL OR p_hasta IS NULL THEN NULL
              WHEN p_hasta <= p_desde THEN 0
         ELSE round(coalesce(sum(greatest(0, extract(epoch FROM
                least(p_hasta,    (dd.d + v.fin) AT TIME ZONE 'America/Tijuana')
              - greatest(p_desde, (dd.d + v.ini) AT TIME ZONE 'America/Tijuana')))), 0) / 60)::int
         END
  FROM (SELECT (p_desde AT TIME ZONE 'America/Tijuana')::date AS d0,
               (p_hasta AT TIME ZONE 'America/Tijuana')::date AS d1) s
  CROSS JOIN LATERAL generate_series(0, greatest(coalesce(s.d1 - s.d0, 0), 0)) AS i
  CROSS JOIN LATERAL (SELECT s.d0 + i AS d) dd
  LEFT JOIN mant_calendario c ON c.fecha = dd.d
  CROSS JOIN LATERAL (SELECT
      CASE WHEN c.tipo = 'inhabil' THEN NULL
           WHEN c.tipo = 'extra'   THEN c.hora_inicio
           WHEN extract(isodow FROM dd.d) <= 5 THEN time '06:00' END AS ini,
      CASE WHEN c.tipo = 'inhabil' THEN NULL
           WHEN c.tipo = 'extra'   THEN c.hora_fin
           WHEN extract(isodow FROM dd.d) <= 5 THEN time '16:00' END AS fin) v
  WHERE v.ini IS NOT NULL
$$;

-- ── 3. updated_at no se mueve durante un recálculo ───────────

DROP TRIGGER IF EXISTS trg_maintenance_updated_at ON public.maintenance_tickets;
CREATE TRIGGER trg_maintenance_updated_at
  BEFORE UPDATE ON public.maintenance_tickets
  FOR EACH ROW
  WHEN (current_setting('app.recalculo_tiempos', true) IS DISTINCT FROM 'on')
  EXECUTE FUNCTION update_updated_at();

-- ── 4. Recálculo por día del calendario ──────────────────────
-- SET status = status: dispara trg_maintenance_tiempos y no notifica
-- (notify_maintenance_status_change solo actúa si cambia el estado)

CREATE OR REPLACE FUNCTION public.mant_recalcular_tiempos_fecha(p_fecha date)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  PERFORM set_config('app.recalculo_tiempos', 'on', true);
  UPDATE maintenance_tickets
     SET status = status
   WHERE (assigned_at IS NOT NULL OR finished_at IS NOT NULL)
     AND (created_at AT TIME ZONE 'America/Tijuana')::date <= p_fecha
     AND (greatest(assigned_at, finished_at) AT TIME ZONE 'America/Tijuana')::date >= p_fecha;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('app.recalculo_tiempos', 'off', true);
  RETURN v_n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mant_recalcular_tiempos_fecha(date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mant_calendario_recalcular()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN PERFORM mant_recalcular_tiempos_fecha(OLD.fecha); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.fecha IS DISTINCT FROM OLD.fecha) THEN
    PERFORM mant_recalcular_tiempos_fecha(NEW.fecha);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_mant_calendario_recalcular ON public.mant_calendario;
CREATE TRIGGER trg_mant_calendario_recalcular
  AFTER INSERT OR UPDATE OR DELETE ON public.mant_calendario
  FOR EACH ROW EXECUTE FUNCTION public.mant_calendario_recalcular();

-- ── 5. Recalcular lo existente (base lunes–viernes) ──────────

SELECT set_config('app.recalculo_tiempos', 'on', true);
ALTER TABLE public.maintenance_tickets DISABLE TRIGGER trg_notify_maintenance_status;
UPDATE public.maintenance_tickets SET status = status;
ALTER TABLE public.maintenance_tickets ENABLE TRIGGER trg_notify_maintenance_status;
SELECT set_config('app.recalculo_tiempos', 'off', true);
