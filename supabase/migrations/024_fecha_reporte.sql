-- ─────────────────────────────────────────────────────────────
-- 024 — Fecha del reporte en Sistemas y Seguridad e Higiene
--
-- Permite registrar tickets/reportes con fecha de hasta 15 días atrás
-- (igual que fecha_solicitud en mantenimiento). El límite de 15 días se
-- valida en las Server Actions; aquí solo se guarda la fecha.
-- Los registros existentes toman la fecha (hora de México) de created_at.
-- ─────────────────────────────────────────────────────────────

ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS fecha_reporte date;

UPDATE public.tickets
   SET fecha_reporte = (created_at AT TIME ZONE 'America/Mexico_City')::date
 WHERE fecha_reporte IS NULL;

ALTER TABLE public.tickets
  ALTER COLUMN fecha_reporte SET DEFAULT ((now() AT TIME ZONE 'America/Mexico_City')::date),
  ALTER COLUMN fecha_reporte SET NOT NULL;

ALTER TABLE public.seguridad_tickets
  ADD COLUMN IF NOT EXISTS fecha_reporte date;

UPDATE public.seguridad_tickets
   SET fecha_reporte = (created_at AT TIME ZONE 'America/Mexico_City')::date
 WHERE fecha_reporte IS NULL;

ALTER TABLE public.seguridad_tickets
  ALTER COLUMN fecha_reporte SET DEFAULT ((now() AT TIME ZONE 'America/Mexico_City')::date),
  ALTER COLUMN fecha_reporte SET NOT NULL;
