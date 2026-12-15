-- ─────────────────────────────────────────────────────────────
-- 029 — Tipo de notificación admin 'user_profile_updated'
--
-- Los admins pueden corregir el perfil de un usuario (nombre,
-- departamento, encargado) desde /admin/usuarios (updateUserProfile en
-- src/actions/users.ts); queda registrado en el historial admin.
-- Solo se amplía el CHECK de admin_notifications.type; se conserva
-- NOT VALID igual que el original (no revalida filas existentes).
-- get_admin_notifications_for_user / get_admin_unread_count filtran por
-- módulo, no por tipo, así que no cambia quién ve qué.
-- ─────────────────────────────────────────────────────────────

ALTER TABLE public.admin_notifications DROP CONSTRAINT admin_notifications_type_check;

ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_type_check CHECK (
  type IS NULL OR type = ANY (ARRAY[
    'user_created', 'user_role_changed', 'user_profile_updated',
    'ticket_created', 'ticket_status_changed', 'ticket_closed', 'ticket_reopened',
    'maintenance_created', 'maintenance_status_changed', 'maintenance_assigned',
    'maintenance_closed', 'maintenance_cancelled',
    'seguridad_created', 'seguridad_status_changed', 'seguridad_closed',
    'seguridad_cancelled', 'seguridad_reopened',
    'seguridad_mant_requested', 'seguridad_mant_accepted', 'seguridad_mant_rejected'
  ])
) NOT VALID;
