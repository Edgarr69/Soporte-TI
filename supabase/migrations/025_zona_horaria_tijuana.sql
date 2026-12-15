-- ─────────────────────────────────────────────────────────────
-- 025 — Zona horaria de Tijuana, B.C. + dashboard de mantenimiento
--
-- La planta está en Tijuana (America/Tijuana, con horario de verano).
-- Hasta ahora todo se calculaba con America/Mexico_City (o UTC), así que
-- lo registrado entre las ~22:00 y la medianoche de Tijuana caía en el
-- día siguiente.
--
--   1. Dashboard de mantenimiento: las funciones de la 012 agrupaban por
--      created_at en UTC; ahora agrupan por fecha_solicitud (o la fecha
--      de Tijuana de created_at si falta).
--   2. Fechas por defecto de fecha_reporte → hoy en Tijuana.
--   3. Folio SEG-MES-NNNN y admin_delete_ticket → mes en Tijuana.
--   4. Corrección de datos: fechas que se guardaron como "hoy" con la
--      hora de Ciudad de México pero que en Tijuana todavía eran el día
--      anterior.
-- ─────────────────────────────────────────────────────────────

-- ── 1. Dashboard de mantenimiento ────────────────────────────

CREATE OR REPLACE FUNCTION mant_dashboard_day(p_fecha date, p_created timestamptz)
RETURNS date
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p_fecha, (p_created AT TIME ZONE 'America/Tijuana')::date);
$$;
CREATE OR REPLACE FUNCTION get_mant_daily_summary()
RETURNS TABLE (
  day text,
  total bigint,
  pendiente bigint, en_revision bigint, asignado bigint,
  en_proceso bigint, terminado bigint, cancelado bigint,
  general bigint, maquinaria bigint,
  assign_sum bigint, assign_count bigint,
  resol_sum bigint, resol_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    to_char(mant_dashboard_day(fecha_solicitud::date, created_at), 'YYYY-MM-DD'),
    count(*),
    count(*) FILTER (WHERE status = 'pendiente'),
    count(*) FILTER (WHERE status = 'en_revision'),
    count(*) FILTER (WHERE status = 'asignado'),
    count(*) FILTER (WHERE status = 'en_proceso'),
    count(*) FILTER (WHERE status = 'terminado'),
    count(*) FILTER (WHERE status = 'cancelado'),
    count(*) FILTER (WHERE type = 'general'),
    count(*) FILTER (WHERE type = 'maquinaria'),
    coalesce(sum(assignment_time_minutes), 0)::bigint,
    count(assignment_time_minutes),
    coalesce(sum(resolution_time_minutes), 0)::bigint,
    count(resolution_time_minutes)
  FROM maintenance_tickets
  WHERE mant_dashboard_day(fecha_solicitud::date, created_at)
        >= ((now() AT TIME ZONE 'America/Tijuana')::date - interval '12 months')
  GROUP BY 1 ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION get_mant_daily_by_area()
RETURNS TABLE (day text, name text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT to_char(mant_dashboard_day(fecha_solicitud::date, created_at), 'YYYY-MM-DD'),
         coalesce(area_name_snapshot, 'Sin área'),
         count(*)
  FROM maintenance_tickets
  WHERE mant_dashboard_day(fecha_solicitud::date, created_at)
        >= ((now() AT TIME ZONE 'America/Tijuana')::date - interval '12 months')
  GROUP BY 1, 2 ORDER BY 1;
$$;

CREATE OR REPLACE FUNCTION get_mant_daily_by_tecnico()
RETURNS TABLE (day text, name text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT to_char(mant_dashboard_day(fecha_solicitud::date, created_at), 'YYYY-MM-DD'),
         tecnico_nombre_snapshot,
         count(*)
  FROM maintenance_tickets
  WHERE mant_dashboard_day(fecha_solicitud::date, created_at)
        >= ((now() AT TIME ZONE 'America/Tijuana')::date - interval '12 months')
    AND tecnico_nombre_snapshot IS NOT NULL
  GROUP BY 1, 2 ORDER BY 1;
$$;

REVOKE EXECUTE ON FUNCTION get_mant_daily_summary()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION get_mant_daily_by_area()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION get_mant_daily_by_tecnico() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION get_mant_daily_summary()    TO service_role;
GRANT EXECUTE ON FUNCTION get_mant_daily_by_area()    TO service_role;
GRANT EXECUTE ON FUNCTION get_mant_daily_by_tecnico() TO service_role;

-- ── 2. Fechas por defecto ────────────────────────────────────

ALTER TABLE public.tickets
  ALTER COLUMN fecha_reporte SET DEFAULT ((now() AT TIME ZONE 'America/Tijuana')::date);
ALTER TABLE public.seguridad_tickets
  ALTER COLUMN fecha_reporte SET DEFAULT ((now() AT TIME ZONE 'America/Tijuana')::date);

-- ── 3a. Folio de Seguridad (mes en Tijuana) ──────────────────

CREATE OR REPLACE FUNCTION seguridad_assign_folio()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now    timestamp := now() AT TIME ZONE 'America/Tijuana';
  v_period text      := to_char(v_now, 'YYYY-MM');
  v_months text[]    := ARRAY['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
  v_next   integer;
BEGIN
  IF NEW.folio IS NOT NULL THEN RETURN NEW; END IF;

  INSERT INTO seguridad_folio_sequences (period, last_value)
  VALUES (v_period, 1)
  ON CONFLICT (period) DO UPDATE
    SET last_value = seguridad_folio_sequences.last_value + 1
  RETURNING last_value INTO v_next;

  NEW.folio := 'SEG-' || v_months[extract(month FROM v_now)::int] || '-' || lpad(v_next::text, 4, '0');
  RETURN NEW;
END;
$$;

-- ── 3b. Eliminar tickets: mes en curso en Tijuana ──────────

CREATE OR REPLACE FUNCTION public.admin_delete_ticket(p_module text, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_folio    text;
  v_type     text;
  v_created  timestamptz;
  v_num      int;
  v_prefix   text;
  v_max      int;
  v_period   text := to_char(now() AT TIME ZONE 'America/Tijuana', 'YYYY-MM');
  v_last     bigint;
  v_called   boolean;
  v_reset    boolean := false;
BEGIN
  IF current_user_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Solo el super administrador puede eliminar tickets';
  END IF;

  -- ── Sistemas ───────────────────────────────────────────────
  IF p_module = 'sistemas' THEN
    SELECT folio INTO v_folio FROM tickets WHERE id = p_id FOR UPDATE;
    IF v_folio IS NULL THEN RAISE EXCEPTION 'Ticket no encontrado'; END IF;

    DELETE FROM ticket_status_history WHERE ticket_id = p_id;
    DELETE FROM ticket_comments       WHERE ticket_id = p_id;
    DELETE FROM notifications         WHERE ticket_id = p_id;
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'ticket_attachments' AND column_name = 'ticket_id') THEN
      EXECUTE 'DELETE FROM ticket_attachments WHERE ticket_id = $1' USING p_id;
    END IF;
    DELETE FROM tickets WHERE id = p_id;

    -- Folio TKT-00005 → 5. Solo si era el último emitido
    IF v_folio ~ '^TKT-\d+$' THEN
      v_num := split_part(v_folio, '-', 2)::int;
      SELECT last_value, is_called INTO v_last, v_called FROM ticket_folio_seq;
      IF v_called AND v_last = v_num THEN
        SELECT max(split_part(folio, '-', 2)::int) INTO v_max FROM tickets WHERE folio ~ '^TKT-\d+$';
        IF v_max IS NULL THEN PERFORM setval('ticket_folio_seq', 1, false);
        ELSE                  PERFORM setval('ticket_folio_seq', v_max, true);
        END IF;
        v_reset := true;
      END IF;
    END IF;

  -- ── Mantenimiento ──────────────────────────────────────────
  ELSIF p_module = 'mantenimiento' THEN
    SELECT folio, type, created_at INTO v_folio, v_type, v_created FROM maintenance_tickets WHERE id = p_id FOR UPDATE;
    IF v_folio IS NULL THEN RAISE EXCEPTION 'Solicitud no encontrada'; END IF;

    DELETE FROM maintenance_status_history WHERE ticket_id = p_id;
    DELETE FROM maintenance_comments       WHERE ticket_id = p_id;
    DELETE FROM maintenance_evidencias     WHERE ticket_id = p_id;
    UPDATE seguridad_tickets SET maintenance_ticket_id = NULL WHERE maintenance_ticket_id = p_id;
    DELETE FROM maintenance_tickets WHERE id = p_id;

    -- Folio MTTO-NOV-0007 → prefijo "MTTO-NOV-", número 7
    IF v_folio ~ '^[A-Z]+-[A-Z]{3}-\d+$'
       AND to_char(v_created AT TIME ZONE 'America/Tijuana', 'YYYY-MM') = v_period THEN
      v_num    := split_part(v_folio, '-', 3)::int;
      v_prefix := split_part(v_folio, '-', 1) || '-' || split_part(v_folio, '-', 2) || '-';
      SELECT max(split_part(folio, '-', 3)::int) INTO v_max
      FROM maintenance_tickets
      WHERE type = v_type AND folio LIKE v_prefix || '%' AND folio ~ '^[A-Z]+-[A-Z]{3}-\d+$'
        AND created_at > now() - interval '45 days';
      UPDATE folio_sequences SET last_seq = coalesce(v_max, 0)
      WHERE module = v_type AND year_month = v_period AND last_seq = v_num;
      v_reset := FOUND;
    END IF;

  -- ── Seguridad e Higiene ────────────────────────────────────
  ELSIF p_module = 'seguridad' THEN
    SELECT folio, created_at INTO v_folio, v_created FROM seguridad_tickets WHERE id = p_id FOR UPDATE;
    IF v_folio IS NULL THEN RAISE EXCEPTION 'Reporte no encontrado'; END IF;

    DELETE FROM seguridad_status_history WHERE ticket_id = p_id;
    DELETE FROM seguridad_comments       WHERE ticket_id = p_id;
    DELETE FROM seguridad_evidencias     WHERE ticket_id = p_id;
    UPDATE maintenance_tickets SET seguridad_ticket_id = NULL WHERE seguridad_ticket_id = p_id;
    DELETE FROM seguridad_tickets WHERE id = p_id;

    IF v_folio ~ '^SEG-[A-Z]{3}-\d+$'
       AND to_char(v_created AT TIME ZONE 'America/Tijuana', 'YYYY-MM') = v_period THEN
      v_num    := split_part(v_folio, '-', 3)::int;
      v_prefix := 'SEG-' || split_part(v_folio, '-', 2) || '-';
      SELECT max(split_part(folio, '-', 3)::int) INTO v_max
      FROM seguridad_tickets
      WHERE folio LIKE v_prefix || '%' AND folio ~ '^SEG-[A-Z]{3}-\d+$'
        AND created_at > now() - interval '45 days';
      UPDATE seguridad_folio_sequences SET last_value = coalesce(v_max, 0)
      WHERE period = v_period AND last_value = v_num;
      v_reset := FOUND;
    END IF;

  ELSE
    RAISE EXCEPTION 'Módulo no válido: %', p_module;
  END IF;

  -- Notificaciones de admin que apuntaban a este ticket
  DELETE FROM admin_notification_reads
  WHERE notification_id IN (SELECT id FROM admin_notifications WHERE target_id = p_id::text);
  DELETE FROM admin_notifications WHERE target_id = p_id::text;

  RETURN jsonb_build_object('folio', v_folio, 'folio_reajustado', v_reset);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_ticket(text, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_delete_ticket(text, uuid) TO authenticated;

-- ── 4. Corrección de datos ───────────────────────────────────
-- Solo se tocan registros cuya fecha es exactamente "el día de created_at
-- en Ciudad de México" y que en Tijuana todavía era el día anterior: es
-- decir, los capturados como "hoy" entre la medianoche de CDMX y la de
-- Tijuana. Las fechas atrasadas que eligió el usuario no se modifican.

UPDATE public.tickets
   SET fecha_reporte = (created_at AT TIME ZONE 'America/Tijuana')::date
 WHERE fecha_reporte = (created_at AT TIME ZONE 'America/Mexico_City')::date
   AND fecha_reporte <> (created_at AT TIME ZONE 'America/Tijuana')::date;

UPDATE public.seguridad_tickets
   SET fecha_reporte = (created_at AT TIME ZONE 'America/Tijuana')::date
 WHERE fecha_reporte = (created_at AT TIME ZONE 'America/Mexico_City')::date
   AND fecha_reporte <> (created_at AT TIME ZONE 'America/Tijuana')::date;

UPDATE public.maintenance_tickets
   SET fecha_solicitud = (created_at AT TIME ZONE 'America/Tijuana')::date
 WHERE fecha_solicitud::date = (created_at AT TIME ZONE 'America/Mexico_City')::date
   AND fecha_solicitud::date <> (created_at AT TIME ZONE 'America/Tijuana')::date;
