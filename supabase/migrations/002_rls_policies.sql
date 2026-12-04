-- ============================================================================
-- Ludo_Consulting_Technolova — Migration 002 : Règles RLS (Row Level Security)
-- Compatible Supabase Auth (`auth.uid()::text` mappé sur `profiles.uid`)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS INTEGER AS $$
  SELECT id FROM public.profiles WHERE uid = auth.uid()::text LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE uid = auth.uid()::text AND role = 'admin'
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE uid = auth.uid()::text AND role IN ('admin', 'instructor')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Activer RLS sur toutes les tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

-- PROFILES : lecture/modification de son propre profil uniquement (rôle protégé)
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (uid = auth.uid()::text OR public.is_admin());

CREATE POLICY "profiles_update_own_safe" ON public.profiles
  FOR UPDATE USING (uid = auth.uid()::text)
  WITH CHECK (
    uid = auth.uid()::text
    AND role = (SELECT p.role FROM public.profiles p WHERE p.uid = auth.uid()::text)
  );

CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL USING (public.is_admin());

-- CATALOGUES PUBLICS (lecture seule publique, gestion admin)
CREATE POLICY "courses_public_read" ON public.courses
  FOR SELECT USING (status IN ('published', 'coming_soon') OR public.is_staff());
CREATE POLICY "courses_admin_write" ON public.courses
  FOR ALL USING (public.is_admin());

CREATE POLICY "sessions_public_read" ON public.course_sessions
  FOR SELECT USING (TRUE);
CREATE POLICY "sessions_admin_write" ON public.course_sessions
  FOR ALL USING (public.is_admin());

CREATE POLICY "services_public_read" ON public.services
  FOR SELECT USING (is_active = TRUE OR public.is_admin());
CREATE POLICY "services_admin_write" ON public.services
  FOR ALL USING (public.is_admin());

CREATE POLICY "products_public_read" ON public.products
  FOR SELECT USING (status = 'published' OR public.is_admin());
CREATE POLICY "products_admin_write" ON public.products
  FOR ALL USING (public.is_admin());

CREATE POLICY "testimonials_public_read" ON public.testimonials
  FOR SELECT USING (is_visible = TRUE OR public.is_admin());
CREATE POLICY "testimonials_admin_write" ON public.testimonials
  FOR ALL USING (public.is_admin());

CREATE POLICY "site_settings_public_read" ON public.site_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "site_settings_admin_write" ON public.site_settings
  FOR ALL USING (public.is_admin());

-- LESSONS & RESOURCES : aperçus publics ou apprenants avec inscription PAYÉE & ACTIVE
CREATE POLICY "lessons_access" ON public.lessons
  FOR SELECT USING (
    is_preview = TRUE
    OR public.is_staff()
    OR EXISTS (
      SELECT 1 FROM public.enrollments e
      WHERE e.user_id = public.current_profile_id()
        AND e.course_id = lessons.course_id
        AND e.payment_status = 'paid'
        AND e.enrollment_status IN ('active', 'completed')
    )
  );
CREATE POLICY "lessons_staff_write" ON public.lessons
  FOR ALL USING (public.is_staff());

CREATE POLICY "resources_access" ON public.resources
  FOR SELECT USING (
    visibility = 'public'
    OR public.is_staff()
    OR (
      visibility = 'enrolled'
      AND EXISTS (
        SELECT 1 FROM public.enrollments e
        WHERE e.user_id = public.current_profile_id()
          AND e.course_id = resources.course_id
          AND e.payment_status = 'paid'
          AND e.enrollment_status IN ('active', 'completed')
      )
    )
  );
CREATE POLICY "resources_staff_write" ON public.resources
  FOR ALL USING (public.is_staff());

-- ENROLLMENTS : isolement strict par utilisateur
CREATE POLICY "enrollments_select_own" ON public.enrollments
  FOR SELECT USING (user_id = public.current_profile_id() OR public.is_admin());
CREATE POLICY "enrollments_admin_all" ON public.enrollments
  FOR ALL USING (public.is_admin());

-- ORDERS & ORDER_ITEMS : isolement strict par utilisateur (jamais visible par un autre client)
CREATE POLICY "orders_select_own" ON public.orders
  FOR SELECT USING (user_id = public.current_profile_id() OR public.is_admin());
CREATE POLICY "orders_admin_all" ON public.orders
  FOR ALL USING (public.is_admin());

CREATE POLICY "order_items_select_own" ON public.order_items
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND o.user_id = public.current_profile_id()
    )
  );
CREATE POLICY "order_items_admin_all" ON public.order_items
  FOR ALL USING (public.is_admin());

-- PAYMENTS : lecture propre uniquement, validation réservée à l'admin (ou service role webhook)
CREATE POLICY "payments_select_own" ON public.payments
  FOR SELECT USING (user_id = public.current_profile_id() OR public.is_admin());
CREATE POLICY "payments_admin_all" ON public.payments
  FOR ALL USING (public.is_admin());

-- SERVICE REQUESTS (devis) : dépôt ouvert, lecture limitée au demandeur connecté ou admin
CREATE POLICY "service_requests_insert_any" ON public.service_requests
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "service_requests_select_own" ON public.service_requests
  FOR SELECT USING (
    (user_id IS NOT NULL AND user_id = public.current_profile_id())
    OR public.is_admin()
  );
CREATE POLICY "service_requests_admin_all" ON public.service_requests
  FOR ALL USING (public.is_admin());

-- CONTACT MESSAGES : dépôt ouvert, lecture/gestion admin uniquement
CREATE POLICY "contact_messages_insert_any" ON public.contact_messages
  FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "contact_messages_admin_all" ON public.contact_messages
  FOR ALL USING (public.is_admin());

-- NOTIFICATIONS : strictement privées
CREATE POLICY "notifications_own" ON public.notifications
  FOR SELECT USING (user_id = public.current_profile_id() OR public.is_admin());
CREATE POLICY "notifications_mark_read_own" ON public.notifications
  FOR UPDATE USING (user_id = public.current_profile_id());

-- ============================================================================
-- SUPABASE STORAGE — Bucket privé recommandé : `private-products`
-- Créer le bucket en mode PUBLIC = FALSE dans Supabase Storage, puis utiliser
-- `supabase.storage.from('private-products').createSignedUrl(path, 120)` côté serveur
-- uniquement après vérification `orders.order_status = 'paid'`.
-- ============================================================================
