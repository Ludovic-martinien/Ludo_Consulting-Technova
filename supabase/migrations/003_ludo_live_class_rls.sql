-- ============================================================================
-- LUDO LIVE CLASS — Companion PostgreSQL / Supabase RLS Security Policies
-- Note: In AI Studio / Cloud SQL runtime, tables are managed via Drizzle ORM
-- (`src/db/schema.ts`) and server-side RBAC in `src/lib/liveClass/accessGuard.ts`.
-- Apply this file when deploying with Supabase Auth + PostgREST RLS.
-- ============================================================================

ALTER TABLE IF EXISTS public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.live_access_logs ENABLE ROW LEVEL SECURITY;

-- Helper: check whether current authenticated user is enrolled (active + paid) in course
CREATE OR REPLACE FUNCTION public.ludo_can_access_course_live(p_course_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.uid = auth.uid()::text AND p.account_status = 'active' AND p.role = 'admin'
  )
  OR EXISTS (
    SELECT 1 FROM public.teacher_assignments ta
    JOIN public.profiles p ON p.id = ta.teacher_id
    WHERE p.uid = auth.uid()::text AND p.account_status = 'active'
      AND ta.course_id = p_course_id AND ta.is_active = true
  )
  OR EXISTS (
    SELECT 1 FROM public.enrollments e
    JOIN public.profiles p ON p.id = e.user_id
    WHERE p.uid = auth.uid()::text AND p.account_status = 'active'
      AND e.course_id = p_course_id
      AND e.enrollment_status IN ('active', 'completed')
      AND e.payment_status = 'paid'
  )
  OR EXISTS (
    SELECT 1 FROM public.live_invitations inv
    JOIN public.profiles p ON p.uid = auth.uid()::text
    WHERE p.account_status = 'active'
      AND inv.course_id = p_course_id
      AND inv.is_revoked = false
      AND inv.expires_at > now()
      AND (inv.user_id = p.id OR lower(inv.invited_email) = lower(p.email))
  );
$$;

-- Strict isolation policies: users only view rooms/sessions/messages/docs/recordings of authorized courses
DROP POLICY IF EXISTS live_rooms_select_authorized ON public.live_rooms;
CREATE POLICY live_rooms_select_authorized ON public.live_rooms
  FOR SELECT USING (public.ludo_can_access_course_live(course_id));

DROP POLICY IF EXISTS live_sessions_select_authorized ON public.live_sessions;
CREATE POLICY live_sessions_select_authorized ON public.live_sessions
  FOR SELECT USING (public.ludo_can_access_course_live(course_id));

DROP POLICY IF EXISTS live_messages_select_authorized ON public.live_messages;
CREATE POLICY live_messages_select_authorized ON public.live_messages
  FOR SELECT USING (public.ludo_can_access_course_live(course_id));

DROP POLICY IF EXISTS live_documents_select_authorized ON public.live_documents;
CREATE POLICY live_documents_select_authorized ON public.live_documents
  FOR SELECT USING (public.ludo_can_access_course_live(course_id));

DROP POLICY IF EXISTS live_recordings_select_authorized ON public.live_recordings;
CREATE POLICY live_recordings_select_authorized ON public.live_recordings
  FOR SELECT USING (public.ludo_can_access_course_live(course_id) AND status = 'ready');

DROP POLICY IF EXISTS live_access_logs_admin_only ON public.live_access_logs;
CREATE POLICY live_access_logs_admin_only ON public.live_access_logs
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.uid = auth.uid()::text AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS live_incidents_admin_or_teacher ON public.live_incidents;
CREATE POLICY live_incidents_admin_or_teacher ON public.live_incidents
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.uid = auth.uid()::text AND p.role = 'admin'
    )
    OR (
      course_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.teacher_assignments ta
        JOIN public.profiles p ON p.id = ta.teacher_id
        WHERE p.uid = auth.uid()::text AND ta.course_id = live_incidents.course_id AND ta.is_active = true
      )
    )
  );
