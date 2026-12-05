-- =========================================================================
-- Migration 004 : LUDO LIVE CLASS — Roster Selection, Media Controls & Actionable Notifications
-- Compatible PostgreSQL / Supabase (RLS enabled, ZERO redundant tables created)
-- =========================================================================

-- 1. Actionable internal link columns on existing notifications table
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS action_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS action_label TEXT DEFAULT '';

-- 2. Media defaults and optional restricted invited_user_ids subset on existing live_sessions table
-- When invited_user_ids IS NULL, all users with an active paid enrollment for course_id may join.
-- When invited_user_ids IS a JSON array of integer profile IDs, only those users (who MUST ALSO
-- hold an active paid enrollment, verified at creation & join time) may enter or see the session.
ALTER TABLE live_sessions
  ADD COLUMN IF NOT EXISTS allow_mic BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_camera BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_learner_screen_share BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS invited_user_ids JSONB DEFAULT NULL;

-- 3. Helpful index for fast validated enrollment lookups per course
CREATE INDEX IF NOT EXISTS idx_enrollments_course_valid_live
  ON enrollments (course_id, enrollment_status, payment_status);

-- 4. RLS Helper: verify whether a profile can view a specific live session roster
CREATE OR REPLACE FUNCTION ludo_can_manage_course_roster(p_user_id INTEGER, p_course_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM profiles WHERE id = p_user_id AND account_status = 'active';
  IF v_role = 'admin' THEN
    RETURN TRUE;
  END IF;
  IF v_role = 'instructor' THEN
    RETURN EXISTS (
      SELECT 1 FROM teacher_assignments ta
      WHERE ta.teacher_id = p_user_id
        AND ta.course_id = p_course_id
        AND ta.is_active = TRUE
    );
  END IF;
  RETURN FALSE;
END;
$$;

-- 5. RLS Helper: strict session-level access check including optional invited_user_ids restriction
CREATE OR REPLACE FUNCTION ludo_can_join_live_session(p_user_id INTEGER, p_session_id INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
AS $$
DECLARE
  v_course_id INTEGER;
  v_invited JSONB;
  v_role TEXT;
BEGIN
  SELECT course_id, invited_user_ids INTO v_course_id, v_invited
  FROM live_sessions
  WHERE id = p_session_id;

  IF v_course_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = p_user_id AND account_status = 'active';
  IF v_role = 'admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role = 'instructor' AND EXISTS (
    SELECT 1 FROM teacher_assignments
    WHERE teacher_id = p_user_id AND course_id = v_course_id AND is_active = TRUE
  ) THEN
    RETURN TRUE;
  END IF;

  -- Active exceptional invitation
  IF EXISTS (
    SELECT 1 FROM live_invitations li
    JOIN profiles p ON p.id = p_user_id
    WHERE li.course_id = v_course_id
      AND li.is_revoked = FALSE
      AND li.expires_at > NOW()
      AND (li.session_id IS NULL OR li.session_id = p_session_id)
      AND (li.user_id = p_user_id OR lower(li.invited_email) = lower(p.email))
  ) THEN
    RETURN TRUE;
  END IF;

  -- Must hold an active/completed PAID enrollment on the exact course
  IF NOT EXISTS (
    SELECT 1 FROM enrollments e
    WHERE e.user_id = p_user_id
      AND e.course_id = v_course_id
      AND e.payment_status = 'paid'
      AND e.enrollment_status IN ('active', 'completed')
  ) THEN
    RETURN FALSE;
  END IF;

  -- If teacher restricted session to a subset of enrolled learners, enforce membership
  IF v_invited IS NOT NULL AND jsonb_typeof(v_invited) = 'array' AND jsonb_array_length(v_invited) > 0 THEN
    RETURN v_invited @> to_jsonb(p_user_id);
  END IF;

  RETURN TRUE;
END;
$$;
