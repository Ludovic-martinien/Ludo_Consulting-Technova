-- =============================================================================
-- LUDO_CONSULTING-TECHNOVA — Schéma PostgreSQL autonome pour Neon (DDL uniquement)
-- =============================================================================
-- Source de vérité   : src/db/schema.ts (Drizzle ORM) vérifié 100 % identique
--                      au catalogue PostgreSQL source (PostgreSQL 18.6)
-- Contenu            : STRUCTURE UNIQUEMENT (0 enregistrement, 0 secret,
--                      0 donnée personnelle, 0 commande DROP/TRUNCATE)
-- Compatibilité      : Neon PostgreSQL (PostgreSQL 14 / 15 / 16 / 17 / 18)
--                      Exécutable directement dans le Neon SQL Editor.
-- Objets générés     :
--   - Séquences            : 68
--   - Tables               : 69 (ordre topologique des clés étrangères)
--   - Colonnes             : 1090 (dont 738 NOT NULL)
--   - Clés primaires (PK)  : 69
--   - Contraintes UNIQUE   : 36
--   - Contraintes CHECK    : 0
--   - Clés étrangères (FK) : 176 (dont 1 auto-référence : customers.merged_into_customer_id)
--   - Index explicites     : 163 (+ 105 index PK/UNIQUE = 268 index btree au total)
--   - Types / Enums custom : 0
--   - Fonctions / Triggers : 0
--   - Extensions requises  : plpgsql uniquement (incluse nativement dans Neon)
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. Paramètres de session compatibles éditeur SQL Neon (sans privilège admin)
-- -----------------------------------------------------------------------------
SET LOCAL statement_timeout = 0;
SET LOCAL lock_timeout = 0;
SET LOCAL client_min_messages = warning;
SET LOCAL check_function_bodies = false;
SET LOCAL standard_conforming_strings = on;
SET LOCAL search_path = public;

-- -----------------------------------------------------------------------------
-- 1. Séquences PostgreSQL (68)
-- -----------------------------------------------------------------------------
CREATE SEQUENCE public."ai_agent_permissions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_agents_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_approvals_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_audit_logs_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_conversations_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_memory_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_messages_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_mission_logs_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_missions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_notifications_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_schedules_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_system_settings_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."ai_usage_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."audit_logs_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."beneficiary_history_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."bundle_items_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."bundles_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."contact_messages_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."coupon_redemptions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."coupons_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."course_sessions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."courses_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."customer_interactions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."customer_merge_logs_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."customers_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."enrollments_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."fee_history_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."fee_rules_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."form_drafts_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."fraud_alerts_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."invoices_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."lessons_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_access_logs_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_attendance_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_documents_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_incidents_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_invitations_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_messages_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_participants_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_polls_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_questions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_recordings_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_rooms_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."live_sessions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."loyalty_accounts_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."loyalty_settings_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."loyalty_transactions_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."notification_dispatches_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."notifications_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."order_items_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."orders_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."payment_beneficiaries_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."payment_reconciliations_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."payment_webhook_events_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."payments_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."price_history_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."products_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."profiles_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."referrals_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."refund_requests_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."resources_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."reviews_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."service_requests_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."services_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."site_settings_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."stored_files_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."teacher_assignments_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;
CREATE SEQUENCE public."testimonials_id_seq" AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1 NO CYCLE;

-- -----------------------------------------------------------------------------
-- 2. Tables (69) — ordre topologique des dépendances FK (parents -> enfants)
-- -----------------------------------------------------------------------------
-- Table 01/69 : public.ai_agents
CREATE TABLE public."ai_agents" (
  "id" integer DEFAULT nextval('public."ai_agents_id_seq"'::regclass) NOT NULL,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "role_title" text NOT NULL,
  "description" text NOT NULL,
  "mission_statement" text NOT NULL,
  "responsibilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "avatar_icon" text DEFAULT 'bot'::text NOT NULL,
  "accent_color" text DEFAULT '#2563EB'::text NOT NULL,
  "status" text DEFAULT 'active'::text NOT NULL,
  "autonomy_level" integer DEFAULT 1 NOT NULL,
  "provider" text DEFAULT 'gemini'::text NOT NULL,
  "model" text DEFAULT 'gemini-4-hydrogen'::text NOT NULL,
  "thinking_level" text DEFAULT 'LOW'::text NOT NULL,
  "max_daily_missions" integer DEFAULT 40 NOT NULL,
  "max_daily_tokens" integer DEFAULT 150000 NOT NULL,
  "max_steps_per_mission" integer DEFAULT 4 NOT NULL,
  "system_prompt_extra" text DEFAULT ''::text NOT NULL,
  "config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "last_run_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_agents_pkey" PRIMARY KEY (id),
  CONSTRAINT "ai_agents_code_unique" UNIQUE (code)
);

-- Table 02/69 : public.courses
CREATE TABLE public."courses" (
  "id" integer DEFAULT nextval('public."courses_id_seq"'::regclass) NOT NULL,
  "title" text NOT NULL,
  "title_en" text DEFAULT ''::text NOT NULL,
  "slug" text NOT NULL,
  "category" text DEFAULT 'Intelligence Artificielle'::text NOT NULL,
  "description" text NOT NULL,
  "description_en" text DEFAULT ''::text NOT NULL,
  "objectives" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "program" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "level" text DEFAULT 'Débutant à intermédiaire'::text NOT NULL,
  "duration" text DEFAULT 'Durée configurable'::text NOT NULL,
  "price" integer,
  "cover_image" text DEFAULT ''::text,
  "featured" boolean DEFAULT false NOT NULL,
  "is_demo" boolean DEFAULT true NOT NULL,
  "status" text DEFAULT 'published'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "compare_at_price" integer,
  "promo_price" integer,
  "promo_starts_at" timestamp without time zone,
  "promo_ends_at" timestamp without time zone,
  CONSTRAINT "courses_pkey" PRIMARY KEY (id),
  CONSTRAINT "courses_slug_unique" UNIQUE (slug)
);

-- Table 03/69 : public.products
CREATE TABLE public."products" (
  "id" integer DEFAULT nextval('public."products_id_seq"'::regclass) NOT NULL,
  "title" text NOT NULL,
  "title_en" text DEFAULT ''::text NOT NULL,
  "slug" text NOT NULL,
  "description" text NOT NULL,
  "description_en" text DEFAULT ''::text NOT NULL,
  "category" text NOT NULL,
  "price" integer DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'XAF'::text NOT NULL,
  "image_url" text DEFAULT ''::text,
  "preview_summary" text DEFAULT ''::text,
  "file_format" text DEFAULT 'PDF / DOCX'::text NOT NULL,
  "storage_path" text NOT NULL,
  "featured" boolean DEFAULT false NOT NULL,
  "is_demo" boolean DEFAULT true NOT NULL,
  "status" text DEFAULT 'published'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "compare_at_price" integer,
  "promo_price" integer,
  "promo_starts_at" timestamp without time zone,
  "promo_ends_at" timestamp without time zone,
  CONSTRAINT "products_pkey" PRIMARY KEY (id),
  CONSTRAINT "products_slug_unique" UNIQUE (slug)
);

-- Table 04/69 : public.profiles
CREATE TABLE public."profiles" (
  "id" integer DEFAULT nextval('public."profiles_id_seq"'::regclass) NOT NULL,
  "uid" text NOT NULL,
  "full_name" text DEFAULT ''::text NOT NULL,
  "email" text NOT NULL,
  "phone" text DEFAULT ''::text,
  "avatar_url" text DEFAULT ''::text,
  "role" text DEFAULT 'customer'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "account_status" text DEFAULT 'active'::text NOT NULL,
  "last_login_at" timestamp without time zone,
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id),
  CONSTRAINT "profiles_uid_unique" UNIQUE (uid)
);

-- Table 05/69 : public.services
CREATE TABLE public."services" (
  "id" integer DEFAULT nextval('public."services_id_seq"'::regclass) NOT NULL,
  "title" text NOT NULL,
  "title_en" text DEFAULT ''::text NOT NULL,
  "slug" text NOT NULL,
  "category" text NOT NULL,
  "short_presentation" text NOT NULL,
  "short_presentation_en" text DEFAULT ''::text NOT NULL,
  "description" text NOT NULL,
  "description_en" text DEFAULT ''::text NOT NULL,
  "benefits" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "portfolio_examples" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "image_url" text DEFAULT ''::text,
  "position" integer DEFAULT 1 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "is_demo" boolean DEFAULT true NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "base_price" integer,
  "compare_at_price" integer,
  "promo_price" integer,
  "promo_starts_at" timestamp without time zone,
  "promo_ends_at" timestamp without time zone,
  CONSTRAINT "services_pkey" PRIMARY KEY (id),
  CONSTRAINT "services_slug_unique" UNIQUE (slug)
);

-- Table 06/69 : public.site_settings
CREATE TABLE public."site_settings" (
  "id" integer DEFAULT nextval('public."site_settings_id_seq"'::regclass) NOT NULL,
  "key" text NOT NULL,
  "brand_name" text DEFAULT 'Ludo_Consulting_Technolova'::text NOT NULL,
  "slogan_fr" text DEFAULT 'Innover - Développer - Réussir'::text NOT NULL,
  "slogan_en" text DEFAULT 'Innovate - Develop - Succeed'::text NOT NULL,
  "logo_url" text DEFAULT ''::text,
  "hero_title_fr" text DEFAULT 'Maîtrisez le numérique et bâtissez vos solutions avec l’IA'::text NOT NULL,
  "hero_title_en" text DEFAULT 'Master digital skills and build real solutions with AI'::text NOT NULL,
  "hero_subtitle_fr" text DEFAULT 'Formation pratique en Vibe Coding et intelligence artificielle, ingénierie logicielle sur mesure et ressources numériques professionnelles pour le Gabon, l’Afrique francophone et sa diaspora.'::text NOT NULL,
  "hero_subtitle_en" text DEFAULT 'Hands-on Vibe Coding and AI training, custom web and mobile software engineering, and downloadable digital business kits tailored for Gabon, Francophone Africa, and the diaspora.'::text NOT NULL,
  "contact_email" text DEFAULT 'ludo.consulting3@gmail.com'::text,
  "contact_phone" text DEFAULT '+241 06 65 42 35'::text,
  "whatsapp_number" text DEFAULT '24106654235'::text,
  "address" text DEFAULT 'Libreville, Gabon'::text,
  "city_country" text DEFAULT 'Libreville, Gabon'::text,
  "linkedin_url" text DEFAULT ''::text,
  "facebook_url" text DEFAULT ''::text,
  "instagram_url" text DEFAULT ''::text,
  "x_url" text DEFAULT ''::text,
  "youtube_url" text DEFAULT ''::text,
  "airtel_money_instructions" text DEFAULT 'Mode paiement manuel : les coordonnées marchand Airtel Money seront renseignées depuis les paramètres administrateur. Indiquez votre référence unique lors du transfert.'::text,
  "moov_money_instructions" text DEFAULT 'Mode paiement manuel : les coordonnées marchand Moov Money seront renseignées depuis les paramètres administrateur. Indiquez votre référence unique lors du transfert.'::text,
  "bank_transfer_instructions" text DEFAULT 'Virement bancaire / carte via agrégateur en attente de contractualisation. Utilisez le paiement manuel et transmettez votre référence de transaction pour validation.'::text,
  "manual_payment_notice_fr" text DEFAULT 'Mode paiement manuel actif : aucune commande ni inscription n’est validée automatiquement. Après votre transfert, saisissez la référence de transaction dans votre espace client pour vérification par notre équipe.'::text,
  "manual_payment_notice_en" text DEFAULT 'Manual payment mode active: no order or enrollment is confirmed automatically. After completing your transfer, submit your transaction reference in your client area for administrator verification.'::text,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "whatsapp_notifications_enabled" boolean DEFAULT false NOT NULL,
  "email_notifications_enabled" boolean DEFAULT false NOT NULL,
  "admin_alert_whatsapp" text DEFAULT ''::text,
  "admin_alert_email" text DEFAULT ''::text,
  "invoice_prefix" text DEFAULT 'LUDO-FAC'::text NOT NULL,
  "receipt_prefix" text DEFAULT 'LUDO-REC'::text NOT NULL,
  "tax_rate_bps" integer DEFAULT 0 NOT NULL,
  "saspay_display_enabled" boolean DEFAULT false NOT NULL,
  CONSTRAINT "site_settings_pkey" PRIMARY KEY (id),
  CONSTRAINT "site_settings_key_unique" UNIQUE (key)
);

-- Table 07/69 : public.testimonials
CREATE TABLE public."testimonials" (
  "id" integer DEFAULT nextval('public."testimonials_id_seq"'::regclass) NOT NULL,
  "author_name" text NOT NULL,
  "author_role" text NOT NULL,
  "organization" text DEFAULT ''::text NOT NULL,
  "quote_fr" text NOT NULL,
  "quote_en" text DEFAULT ''::text NOT NULL,
  "context" text DEFAULT 'Ludo Academy'::text NOT NULL,
  "is_visible" boolean DEFAULT true NOT NULL,
  "is_demo" boolean DEFAULT true NOT NULL,
  "position" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "testimonials_pkey" PRIMARY KEY (id)
);

-- Table 08/69 : public.ai_schedules
CREATE TABLE public."ai_schedules" (
  "id" integer DEFAULT nextval('public."ai_schedules_id_seq"'::regclass) NOT NULL,
  "code" text NOT NULL,
  "agent_id" integer NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT ''::text NOT NULL,
  "schedule_type" text DEFAULT 'cron'::text NOT NULL,
  "cron_frequency" text DEFAULT 'daily'::text,
  "run_hour_utc" integer DEFAULT 7,
  "run_day_of_week" integer DEFAULT 1,
  "run_day_of_month" integer DEFAULT 1,
  "event_trigger" text DEFAULT ''::text,
  "mission_prompt_template" text NOT NULL,
  "priority" text DEFAULT 'normal'::text NOT NULL,
  "is_enabled" boolean DEFAULT true NOT NULL,
  "last_run_at" timestamp without time zone,
  "next_run_at" timestamp without time zone,
  "last_status" text DEFAULT 'never'::text,
  "last_error" text DEFAULT ''::text,
  "run_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_schedules_pkey" PRIMARY KEY (id),
  CONSTRAINT "ai_schedules_code_unique" UNIQUE (code)
);

-- Table 09/69 : public.course_sessions
CREATE TABLE public."course_sessions" (
  "id" integer DEFAULT nextval('public."course_sessions_id_seq"'::regclass) NOT NULL,
  "course_id" integer NOT NULL,
  "title" text NOT NULL,
  "start_date" text,
  "end_date" text,
  "schedule_note" text DEFAULT 'Horaires à confirmer par l’administration'::text,
  "capacity" integer DEFAULT 20 NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "course_sessions_pkey" PRIMARY KEY (id)
);

-- Table 10/69 : public.lessons
CREATE TABLE public."lessons" (
  "id" integer DEFAULT nextval('public."lessons_id_seq"'::regclass) NOT NULL,
  "course_id" integer NOT NULL,
  "title" text NOT NULL,
  "content" text DEFAULT ''::text NOT NULL,
  "video_url" text DEFAULT ''::text,
  "duration_minutes" integer DEFAULT 30,
  "position" integer DEFAULT 1 NOT NULL,
  "is_preview" boolean DEFAULT false NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "lessons_pkey" PRIMARY KEY (id)
);

-- Table 11/69 : public.resources
CREATE TABLE public."resources" (
  "id" integer DEFAULT nextval('public."resources_id_seq"'::regclass) NOT NULL,
  "course_id" integer NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT ''::text,
  "file_path" text NOT NULL,
  "file_type" text DEFAULT 'TXT'::text NOT NULL,
  "visibility" text DEFAULT 'enrolled'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resources_pkey" PRIMARY KEY (id)
);

-- Table 12/69 : public.ai_agent_permissions
CREATE TABLE public."ai_agent_permissions" (
  "id" integer DEFAULT nextval('public."ai_agent_permissions_id_seq"'::regclass) NOT NULL,
  "agent_id" integer NOT NULL,
  "permission_key" text NOT NULL,
  "label" text NOT NULL,
  "description" text DEFAULT ''::text NOT NULL,
  "category" text DEFAULT 'read'::text NOT NULL,
  "is_allowed" boolean DEFAULT true NOT NULL,
  "requires_approval" boolean DEFAULT false NOT NULL,
  "min_autonomy_level" integer DEFAULT 1 NOT NULL,
  "is_hard_locked" boolean DEFAULT false NOT NULL,
  "updated_by" integer,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_agent_permissions_pkey" PRIMARY KEY (id)
);

-- Table 13/69 : public.ai_conversations
CREATE TABLE public."ai_conversations" (
  "id" integer DEFAULT nextval('public."ai_conversations_id_seq"'::regclass) NOT NULL,
  "reference_code" text NOT NULL,
  "agent_id" integer NOT NULL,
  "user_id" integer,
  "session_key" text DEFAULT ''::text,
  "channel" text DEFAULT 'admin'::text NOT NULL,
  "title" text DEFAULT 'Nouvelle conversation'::text NOT NULL,
  "context_entity_type" text DEFAULT ''::text,
  "context_entity_id" text DEFAULT ''::text,
  "status" text DEFAULT 'active'::text NOT NULL,
  "last_message_at" timestamp without time zone DEFAULT now() NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_conversations_pkey" PRIMARY KEY (id),
  CONSTRAINT "ai_conversations_reference_code_unique" UNIQUE (reference_code)
);

-- Table 14/69 : public.ai_memory
CREATE TABLE public."ai_memory" (
  "id" integer DEFAULT nextval('public."ai_memory_id_seq"'::regclass) NOT NULL,
  "agent_id" integer,
  "category" text DEFAULT 'official_info'::text NOT NULL,
  "trust_level" text DEFAULT 'official'::text NOT NULL,
  "title" text NOT NULL,
  "content" text NOT NULL,
  "tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "expires_at" timestamp without time zone,
  "created_by" integer,
  "validated_by" integer,
  "validated_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_memory_pkey" PRIMARY KEY (id)
);

-- Table 15/69 : public.ai_missions
CREATE TABLE public."ai_missions" (
  "id" integer DEFAULT nextval('public."ai_missions_id_seq"'::regclass) NOT NULL,
  "reference_code" text NOT NULL,
  "idempotency_key" text,
  "agent_id" integer NOT NULL,
  "requested_by" integer,
  "trigger_type" text DEFAULT 'manual'::text NOT NULL,
  "trigger_event" text DEFAULT ''::text,
  "title" text NOT NULL,
  "description" text NOT NULL,
  "priority" text DEFAULT 'normal'::text NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "autonomy_snapshot" integer DEFAULT 1 NOT NULL,
  "input_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "result_summary" text DEFAULT ''::text,
  "result_markdown" text DEFAULT ''::text,
  "result_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "proposed_action" jsonb DEFAULT 'null'::jsonb,
  "error_message" text DEFAULT ''::text,
  "attempts" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 2 NOT NULL,
  "duration_ms" integer,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "total_tokens" integer DEFAULT 0 NOT NULL,
  "estimated_cost_usd_micros" integer DEFAULT 0 NOT NULL,
  "started_at" timestamp without time zone,
  "completed_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_missions_pkey" PRIMARY KEY (id),
  CONSTRAINT "ai_missions_idempotency_key_unique" UNIQUE (idempotency_key),
  CONSTRAINT "ai_missions_reference_code_unique" UNIQUE (reference_code)
);

-- Table 16/69 : public.ai_system_settings
CREATE TABLE public."ai_system_settings" (
  "id" integer DEFAULT nextval('public."ai_system_settings_id_seq"'::regclass) NOT NULL,
  "key" text DEFAULT 'main'::text NOT NULL,
  "global_enabled" boolean DEFAULT true NOT NULL,
  "background_worker_enabled" boolean DEFAULT true NOT NULL,
  "worker_interval_seconds" integer DEFAULT 60 NOT NULL,
  "default_provider" text DEFAULT 'gemini'::text NOT NULL,
  "default_model" text DEFAULT 'gemini-4-hydrogen'::text NOT NULL,
  "default_thinking_level" text DEFAULT 'LOW'::text NOT NULL,
  "global_daily_token_limit" integer DEFAULT 500000 NOT NULL,
  "global_daily_mission_limit" integer DEFAULT 120 NOT NULL,
  "max_requests_per_minute" integer DEFAULT 20 NOT NULL,
  "usd_to_xaf_rate" integer DEFAULT 610 NOT NULL,
  "input_token_price_per_million_usd" text DEFAULT '0.15'::text NOT NULL,
  "output_token_price_per_million_usd" text DEFAULT '0.60'::text NOT NULL,
  "notify_on_approval" boolean DEFAULT true NOT NULL,
  "notify_on_critical_anomaly" boolean DEFAULT true NOT NULL,
  "notify_on_agent_error" boolean DEFAULT true NOT NULL,
  "notify_on_report" boolean DEFAULT true NOT NULL,
  "dedupe_window_minutes" integer DEFAULT 120 NOT NULL,
  "updated_by" integer,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_system_settings_pkey" PRIMARY KEY (id),
  CONSTRAINT "ai_system_settings_key_unique" UNIQUE (key)
);

-- Table 17/69 : public.audit_logs
CREATE TABLE public."audit_logs" (
  "id" integer DEFAULT nextval('public."audit_logs_id_seq"'::regclass) NOT NULL,
  "actor_id" integer,
  "actor_email" text DEFAULT 'system'::text NOT NULL,
  "actor_role" text DEFAULT 'system'::text NOT NULL,
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text DEFAULT ''::text,
  "summary" text NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "ip_address" text DEFAULT ''::text,
  "user_agent" text DEFAULT ''::text,
  "severity" text DEFAULT 'info'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY (id)
);

-- Table 18/69 : public.bundles
CREATE TABLE public."bundles" (
  "id" integer DEFAULT nextval('public."bundles_id_seq"'::regclass) NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "title_en" text DEFAULT ''::text,
  "description" text DEFAULT ''::text NOT NULL,
  "regular_total_amount" integer DEFAULT 0 NOT NULL,
  "bundle_price" integer DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'XAF'::text NOT NULL,
  "image_url" text DEFAULT ''::text,
  "is_limited" boolean DEFAULT false NOT NULL,
  "starts_at" timestamp without time zone,
  "ends_at" timestamp without time zone,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "bundles_pkey" PRIMARY KEY (id),
  CONSTRAINT "bundles_slug_unique" UNIQUE (slug)
);

-- Table 19/69 : public.coupons
CREATE TABLE public."coupons" (
  "id" integer DEFAULT nextval('public."coupons_id_seq"'::regclass) NOT NULL,
  "code" text NOT NULL,
  "description" text DEFAULT ''::text,
  "discount_type" text DEFAULT 'percent'::text NOT NULL,
  "discount_value" integer NOT NULL,
  "starts_at" timestamp without time zone,
  "ends_at" timestamp without time zone,
  "max_uses" integer,
  "used_count" integer DEFAULT 0 NOT NULL,
  "max_uses_per_customer" integer DEFAULT 1 NOT NULL,
  "min_order_amount" integer DEFAULT 0 NOT NULL,
  "scope_type" text DEFAULT 'all'::text NOT NULL,
  "applicable_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "coupons_pkey" PRIMARY KEY (id),
  CONSTRAINT "coupons_code_unique" UNIQUE (code)
);

-- Table 20/69 : public.customers
CREATE TABLE public."customers" (
  "id" integer DEFAULT nextval('public."customers_id_seq"'::regclass) NOT NULL,
  "customer_code" text NOT NULL,
  "profile_id" integer,
  "first_name" text DEFAULT ''::text NOT NULL,
  "last_name" text DEFAULT ''::text NOT NULL,
  "full_name" text DEFAULT ''::text NOT NULL,
  "phone_raw" text DEFAULT ''::text,
  "phone_normalized" text DEFAULT ''::text,
  "whatsapp_raw" text DEFAULT ''::text,
  "whatsapp_normalized" text DEFAULT ''::text,
  "email" text DEFAULT ''::text,
  "company" text DEFAULT ''::text,
  "address" text DEFAULT ''::text,
  "city" text DEFAULT 'Libreville'::text,
  "country" text DEFAULT 'Gabon'::text,
  "acquisition_channel" text DEFAULT 'web'::text NOT NULL,
  "status" text DEFAULT 'active'::text NOT NULL,
  "merged_into_customer_id" integer,
  "marketing_consent_whatsapp" boolean DEFAULT false NOT NULL,
  "marketing_consent_email" boolean DEFAULT false NOT NULL,
  "consent_updated_at" timestamp without time zone,
  "notes" text DEFAULT ''::text,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "customers_pkey" PRIMARY KEY (id),
  CONSTRAINT "customers_customer_code_unique" UNIQUE (customer_code),
  CONSTRAINT "customers_profile_id_unique" UNIQUE (profile_id)
);

-- Table 21/69 : public.fee_rules
CREATE TABLE public."fee_rules" (
  "id" integer DEFAULT nextval('public."fee_rules_id_seq"'::regclass) NOT NULL,
  "scope_type" text NOT NULL,
  "scope_target_id" integer,
  "scope_target_key" text,
  "label" text NOT NULL,
  "rate_bps" integer DEFAULT 500 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "updated_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fee_rules_pkey" PRIMARY KEY (id)
);

-- Table 22/69 : public.live_rooms
CREATE TABLE public."live_rooms" (
  "id" integer DEFAULT nextval('public."live_rooms_id_seq"'::regclass) NOT NULL,
  "course_id" integer NOT NULL,
  "room_code" text NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT ''::text,
  "provider" text DEFAULT 'webrtc_mesh'::text NOT NULL,
  "external_room_name" text DEFAULT ''::text,
  "max_participants" integer DEFAULT 50 NOT NULL,
  "is_private" boolean DEFAULT true NOT NULL,
  "is_recording_allowed" boolean DEFAULT true NOT NULL,
  "allow_learner_whiteboard" boolean DEFAULT false NOT NULL,
  "allow_learner_screen_share" boolean DEFAULT false NOT NULL,
  "early_join_minutes" integer DEFAULT 15 NOT NULL,
  "status" text DEFAULT 'active'::text NOT NULL,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_rooms_pkey" PRIMARY KEY (id),
  CONSTRAINT "live_rooms_room_code_unique" UNIQUE (room_code)
);

-- Table 23/69 : public.loyalty_settings
CREATE TABLE public."loyalty_settings" (
  "id" integer DEFAULT nextval('public."loyalty_settings_id_seq"'::regclass) NOT NULL,
  "key" text DEFAULT 'main'::text NOT NULL,
  "points_per_1000_xaf" integer DEFAULT 10 NOT NULL,
  "xaf_per_point" integer DEFAULT 10 NOT NULL,
  "min_redeem_points" integer DEFAULT 100 NOT NULL,
  "referral_bonus_referrer" integer DEFAULT 100 NOT NULL,
  "referral_bonus_referee" integer DEFAULT 50 NOT NULL,
  "is_active" boolean DEFAULT false NOT NULL,
  "updated_by" integer,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "loyalty_settings_pkey" PRIMARY KEY (id),
  CONSTRAINT "loyalty_settings_key_unique" UNIQUE (key)
);

-- Table 24/69 : public.notifications
CREATE TABLE public."notifications" (
  "id" integer DEFAULT nextval('public."notifications_id_seq"'::regclass) NOT NULL,
  "user_id" integer NOT NULL,
  "title" text NOT NULL,
  "message" text NOT NULL,
  "kind" text DEFAULT 'system'::text NOT NULL,
  "is_read" boolean DEFAULT false NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "action_url" text DEFAULT ''::text,
  "action_label" text DEFAULT ''::text,
  CONSTRAINT "notifications_pkey" PRIMARY KEY (id)
);

-- Table 25/69 : public.payment_beneficiaries
CREATE TABLE public."payment_beneficiaries" (
  "id" integer DEFAULT nextval('public."payment_beneficiaries_id_seq"'::regclass) NOT NULL,
  "code" text NOT NULL,
  "method_type" text DEFAULT 'mobile_money'::text NOT NULL,
  "operator_name" text DEFAULT 'Opérateur à vérifier'::text NOT NULL,
  "operator_verified" boolean DEFAULT false NOT NULL,
  "account_kind" text DEFAULT 'personal_provisional'::text NOT NULL,
  "beneficiary_name" text DEFAULT 'LUDO_CONSULTING (Titulaire à confirmer)'::text NOT NULL,
  "reception_number" text DEFAULT ''::text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "instructions" text DEFAULT ''::text NOT NULL,
  "api_provider_slug" text DEFAULT ''::text,
  "api_integration_status" text DEFAULT 'manual'::text NOT NULL,
  "last_verified_at" timestamp without time zone,
  "last_verified_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "bank_name" text DEFAULT ''::text,
  "account_number" text DEFAULT ''::text,
  "iban" text DEFAULT ''::text,
  "swift_bic" text DEFAULT ''::text,
  "branch_name" text DEFAULT ''::text,
  CONSTRAINT "payment_beneficiaries_pkey" PRIMARY KEY (id),
  CONSTRAINT "payment_beneficiaries_code_unique" UNIQUE (code)
);

-- Table 26/69 : public.payment_reconciliations
CREATE TABLE public."payment_reconciliations" (
  "id" integer DEFAULT nextval('public."payment_reconciliations_id_seq"'::regclass) NOT NULL,
  "run_reference" text NOT NULL,
  "provider" text DEFAULT 'saspay'::text NOT NULL,
  "period_start" timestamp without time zone,
  "period_end" timestamp without time zone,
  "checked_count" integer DEFAULT 0 NOT NULL,
  "matched_count" integer DEFAULT 0 NOT NULL,
  "discrepancy_count" integer DEFAULT 0 NOT NULL,
  "discrepancies" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "run_by" integer,
  "resolution_note" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payment_reconciliations_pkey" PRIMARY KEY (id),
  CONSTRAINT "payment_reconciliations_run_reference_unique" UNIQUE (run_reference)
);

-- Table 27/69 : public.price_history
CREATE TABLE public."price_history" (
  "id" integer DEFAULT nextval('public."price_history_id_seq"'::regclass) NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" integer NOT NULL,
  "previous_price" integer,
  "new_price" integer,
  "previous_promo_price" integer,
  "new_promo_price" integer,
  "promo_starts_at" timestamp without time zone,
  "promo_ends_at" timestamp without time zone,
  "changed_by" integer,
  "reason" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "price_history_pkey" PRIMARY KEY (id)
);

-- Table 28/69 : public.teacher_assignments
CREATE TABLE public."teacher_assignments" (
  "id" integer DEFAULT nextval('public."teacher_assignments_id_seq"'::regclass) NOT NULL,
  "teacher_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "role_label" text DEFAULT 'Formateur principal'::text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "assigned_by" integer,
  "notes" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "teacher_assignments_pkey" PRIMARY KEY (id)
);

-- Table 29/69 : public.ai_messages
CREATE TABLE public."ai_messages" (
  "id" integer DEFAULT nextval('public."ai_messages_id_seq"'::regclass) NOT NULL,
  "conversation_id" integer NOT NULL,
  "role" text NOT NULL,
  "content" text NOT NULL,
  "tool_calls" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "total_tokens" integer DEFAULT 0 NOT NULL,
  "estimated_cost_usd_micros" integer DEFAULT 0 NOT NULL,
  "model_used" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_messages_pkey" PRIMARY KEY (id)
);

-- Table 30/69 : public.ai_approvals
CREATE TABLE public."ai_approvals" (
  "id" integer DEFAULT nextval('public."ai_approvals_id_seq"'::regclass) NOT NULL,
  "reference_code" text NOT NULL,
  "mission_id" integer NOT NULL,
  "agent_id" integer NOT NULL,
  "action_type" text NOT NULL,
  "title" text NOT NULL,
  "context_summary" text NOT NULL,
  "proposed_action_summary" text NOT NULL,
  "affected_entity_type" text DEFAULT ''::text,
  "affected_entity_id" text DEFAULT ''::text,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "edited_payload" jsonb DEFAULT 'null'::jsonb,
  "possible_consequences" text DEFAULT ''::text NOT NULL,
  "expected_outcome" text DEFAULT ''::text NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "admin_note" text DEFAULT ''::text,
  "clarification_question" text DEFAULT ''::text,
  "reviewed_by" integer,
  "reviewed_at" timestamp without time zone,
  "executed_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_approvals_pkey" PRIMARY KEY (id),
  CONSTRAINT "ai_approvals_reference_code_unique" UNIQUE (reference_code)
);

-- Table 31/69 : public.ai_mission_logs
CREATE TABLE public."ai_mission_logs" (
  "id" integer DEFAULT nextval('public."ai_mission_logs_id_seq"'::regclass) NOT NULL,
  "mission_id" integer NOT NULL,
  "agent_id" integer NOT NULL,
  "level" text DEFAULT 'info'::text NOT NULL,
  "step_number" integer DEFAULT 1 NOT NULL,
  "tool_name" text DEFAULT ''::text,
  "message" text NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_mission_logs_pkey" PRIMARY KEY (id)
);

-- Table 32/69 : public.ai_usage
CREATE TABLE public."ai_usage" (
  "id" integer DEFAULT nextval('public."ai_usage_id_seq"'::regclass) NOT NULL,
  "agent_id" integer,
  "mission_id" integer,
  "conversation_id" integer,
  "provider" text DEFAULT 'gemini'::text NOT NULL,
  "model" text DEFAULT 'gemini-4-hydrogen'::text NOT NULL,
  "operation_type" text DEFAULT 'mission'::text NOT NULL,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "thoughts_tokens" integer DEFAULT 0 NOT NULL,
  "total_tokens" integer DEFAULT 0 NOT NULL,
  "estimated_cost_usd_micros" integer DEFAULT 0 NOT NULL,
  "estimated_cost_xaf" integer DEFAULT 0 NOT NULL,
  "latency_ms" integer DEFAULT 0 NOT NULL,
  "success" boolean DEFAULT true NOT NULL,
  "error_code" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_usage_pkey" PRIMARY KEY (id)
);

-- Table 33/69 : public.bundle_items
CREATE TABLE public."bundle_items" (
  "id" integer DEFAULT nextval('public."bundle_items_id_seq"'::regclass) NOT NULL,
  "bundle_id" integer NOT NULL,
  "item_type" text NOT NULL,
  "item_id" integer NOT NULL,
  "quantity" integer DEFAULT 1 NOT NULL,
  "unit_price_snapshot" integer DEFAULT 0 NOT NULL,
  "title_snapshot" text DEFAULT ''::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "bundle_items_pkey" PRIMARY KEY (id)
);

-- Table 34/69 : public.contact_messages
CREATE TABLE public."contact_messages" (
  "id" integer DEFAULT nextval('public."contact_messages_id_seq"'::regclass) NOT NULL,
  "full_name" text NOT NULL,
  "email" text NOT NULL,
  "phone" text DEFAULT ''::text,
  "subject" text NOT NULL,
  "message" text NOT NULL,
  "status" text DEFAULT 'unread'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "customer_id" integer,
  "channel" text DEFAULT 'web'::text NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  CONSTRAINT "contact_messages_pkey" PRIMARY KEY (id)
);

-- Table 35/69 : public.customer_interactions
CREATE TABLE public."customer_interactions" (
  "id" integer DEFAULT nextval('public."customer_interactions_id_seq"'::regclass) NOT NULL,
  "customer_id" integer NOT NULL,
  "channel" text DEFAULT 'web'::text NOT NULL,
  "direction" text DEFAULT 'internal'::text NOT NULL,
  "kind" text DEFAULT 'note'::text NOT NULL,
  "subject" text DEFAULT ''::text,
  "summary" text NOT NULL,
  "related_entity_type" text DEFAULT ''::text,
  "related_entity_id" text DEFAULT ''::text,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "customer_interactions_pkey" PRIMARY KEY (id)
);

-- Table 36/69 : public.customer_merge_logs
CREATE TABLE public."customer_merge_logs" (
  "id" integer DEFAULT nextval('public."customer_merge_logs_id_seq"'::regclass) NOT NULL,
  "source_customer_id" integer NOT NULL,
  "target_customer_id" integer NOT NULL,
  "merged_by" integer,
  "merged_by_email" text DEFAULT 'system'::text NOT NULL,
  "reason" text DEFAULT ''::text NOT NULL,
  "source_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "reassigned_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "customer_merge_logs_pkey" PRIMARY KEY (id)
);

-- Table 37/69 : public.enrollments
CREATE TABLE public."enrollments" (
  "id" integer DEFAULT nextval('public."enrollments_id_seq"'::regclass) NOT NULL,
  "enrollment_number" text NOT NULL,
  "user_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "session_id" integer,
  "payment_status" text DEFAULT 'pending'::text NOT NULL,
  "enrollment_status" text DEFAULT 'pending'::text NOT NULL,
  "progress" integer DEFAULT 0 NOT NULL,
  "completed_lesson_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "amount_due" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "base_amount" integer DEFAULT 0 NOT NULL,
  "service_fee_amount" integer DEFAULT 0 NOT NULL,
  "fee_rate_bps" integer DEFAULT 0 NOT NULL,
  "customer_id" integer,
  "channel" text DEFAULT 'web'::text NOT NULL,
  "discount_amount" integer DEFAULT 0 NOT NULL,
  "coupon_code" text DEFAULT ''::text,
  "paid_amount" integer DEFAULT 0 NOT NULL,
  "balance_due" integer DEFAULT 0 NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "assigned_agent_id" integer,
  CONSTRAINT "enrollments_pkey" PRIMARY KEY (id),
  CONSTRAINT "enrollments_enrollment_number_unique" UNIQUE (enrollment_number)
);

-- Table 38/69 : public.form_drafts
CREATE TABLE public."form_drafts" (
  "id" integer DEFAULT nextval('public."form_drafts_id_seq"'::regclass) NOT NULL,
  "draft_token" text NOT NULL,
  "form_key" text NOT NULL,
  "user_id" integer,
  "customer_id" integer,
  "current_step" integer DEFAULT 1 NOT NULL,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "expires_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "form_drafts_pkey" PRIMARY KEY (id),
  CONSTRAINT "form_drafts_draft_token_unique" UNIQUE (draft_token)
);

-- Table 39/69 : public.loyalty_accounts
CREATE TABLE public."loyalty_accounts" (
  "id" integer DEFAULT nextval('public."loyalty_accounts_id_seq"'::regclass) NOT NULL,
  "customer_id" integer NOT NULL,
  "referral_code" text NOT NULL,
  "points_balance" integer DEFAULT 0 NOT NULL,
  "lifetime_earned" integer DEFAULT 0 NOT NULL,
  "lifetime_redeemed" integer DEFAULT 0 NOT NULL,
  "tier" text DEFAULT 'standard'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY (id),
  CONSTRAINT "loyalty_accounts_customer_id_unique" UNIQUE (customer_id),
  CONSTRAINT "loyalty_accounts_referral_code_unique" UNIQUE (referral_code)
);

-- Table 40/69 : public.orders
CREATE TABLE public."orders" (
  "id" integer DEFAULT nextval('public."orders_id_seq"'::regclass) NOT NULL,
  "user_id" integer,
  "order_number" text NOT NULL,
  "total_amount" integer NOT NULL,
  "currency" text DEFAULT 'XAF'::text NOT NULL,
  "order_status" text DEFAULT 'pending'::text NOT NULL,
  "notes" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "base_amount" integer DEFAULT 0 NOT NULL,
  "service_fee_amount" integer DEFAULT 0 NOT NULL,
  "fee_rate_bps" integer DEFAULT 0 NOT NULL,
  "customer_id" integer,
  "channel" text DEFAULT 'web'::text NOT NULL,
  "fulfillment_status" text DEFAULT 'new'::text NOT NULL,
  "discount_amount" integer DEFAULT 0 NOT NULL,
  "tax_amount" integer DEFAULT 0 NOT NULL,
  "paid_amount" integer DEFAULT 0 NOT NULL,
  "balance_due" integer DEFAULT 0 NOT NULL,
  "coupon_id" integer,
  "coupon_code" text DEFAULT ''::text,
  "loyalty_points_used" integer DEFAULT 0 NOT NULL,
  "loyalty_discount_amount" integer DEFAULT 0 NOT NULL,
  "assigned_agent_id" integer,
  "is_pos_sale" boolean DEFAULT false NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "closed_at" timestamp without time zone,
  CONSTRAINT "orders_pkey" PRIMARY KEY (id),
  CONSTRAINT "orders_order_number_unique" UNIQUE (order_number)
);

-- Table 41/69 : public.stored_files
CREATE TABLE public."stored_files" (
  "id" integer DEFAULT nextval('public."stored_files_id_seq"'::regclass) NOT NULL,
  "storage_key" text NOT NULL,
  "storage_backend" text DEFAULT 'postgres_blob'::text NOT NULL,
  "original_name" text NOT NULL,
  "mime_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "sha256" text NOT NULL,
  "category" text DEFAULT 'attachment'::text NOT NULL,
  "entity_type" text DEFAULT ''::text,
  "entity_id" text DEFAULT ''::text,
  "owner_profile_id" integer,
  "owner_customer_id" integer,
  "uploaded_by" integer,
  "is_private" boolean DEFAULT true NOT NULL,
  "external_bucket" text DEFAULT ''::text,
  "external_object_path" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "stored_files_pkey" PRIMARY KEY (id),
  CONSTRAINT "stored_files_storage_key_unique" UNIQUE (storage_key)
);

-- Table 42/69 : public.fee_history
CREATE TABLE public."fee_history" (
  "id" integer DEFAULT nextval('public."fee_history_id_seq"'::regclass) NOT NULL,
  "fee_rule_id" integer,
  "scope_label" text NOT NULL,
  "previous_rate_bps" integer,
  "new_rate_bps" integer NOT NULL,
  "previous_active" boolean,
  "new_active" boolean NOT NULL,
  "changed_by" integer,
  "changed_by_email" text DEFAULT 'system'::text NOT NULL,
  "reason" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fee_history_pkey" PRIMARY KEY (id)
);

-- Table 43/69 : public.live_sessions
CREATE TABLE public."live_sessions" (
  "id" integer DEFAULT nextval('public."live_sessions_id_seq"'::regclass) NOT NULL,
  "session_code" text NOT NULL,
  "room_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "teacher_id" integer NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT ''::text,
  "scheduled_start_at" timestamp without time zone NOT NULL,
  "duration_minutes" integer DEFAULT 90 NOT NULL,
  "scheduled_end_at" timestamp without time zone NOT NULL,
  "actual_started_at" timestamp without time zone,
  "actual_ended_at" timestamp without time zone,
  "status" text DEFAULT 'scheduled'::text NOT NULL,
  "is_recording" boolean DEFAULT false NOT NULL,
  "recording_consent_notice" text DEFAULT 'Cette session peut être enregistrée à des fins pédagogiques uniquement avec le consentement des participants.'::text NOT NULL,
  "mute_on_entry" boolean DEFAULT true NOT NULL,
  "chat_enabled" boolean DEFAULT true NOT NULL,
  "qa_enabled" boolean DEFAULT true NOT NULL,
  "whiteboard_enabled" boolean DEFAULT true NOT NULL,
  "allow_learner_whiteboard" boolean DEFAULT false NOT NULL,
  "active_document_id" integer,
  "early_join_minutes" integer DEFAULT 15 NOT NULL,
  "max_participants" integer DEFAULT 50 NOT NULL,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "allow_mic" boolean DEFAULT true NOT NULL,
  "allow_camera" boolean DEFAULT true NOT NULL,
  "allow_learner_screen_share" boolean DEFAULT false NOT NULL,
  "invited_user_ids" jsonb DEFAULT 'null'::jsonb,
  CONSTRAINT "live_sessions_pkey" PRIMARY KEY (id),
  CONSTRAINT "live_sessions_session_code_unique" UNIQUE (session_code)
);

-- Table 44/69 : public.beneficiary_history
CREATE TABLE public."beneficiary_history" (
  "id" integer DEFAULT nextval('public."beneficiary_history_id_seq"'::regclass) NOT NULL,
  "beneficiary_id" integer NOT NULL,
  "changed_by" integer,
  "changed_by_email" text DEFAULT 'system'::text NOT NULL,
  "action" text NOT NULL,
  "previous_snapshot" jsonb,
  "new_snapshot" jsonb,
  "note" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "beneficiary_history_pkey" PRIMARY KEY (id)
);

-- Table 45/69 : public.ai_audit_logs
CREATE TABLE public."ai_audit_logs" (
  "id" integer DEFAULT nextval('public."ai_audit_logs_id_seq"'::regclass) NOT NULL,
  "actor_type" text DEFAULT 'system'::text NOT NULL,
  "actor_id" integer,
  "actor_label" text DEFAULT 'system'::text NOT NULL,
  "agent_id" integer,
  "mission_id" integer,
  "approval_id" integer,
  "action" text NOT NULL,
  "severity" text DEFAULT 'info'::text NOT NULL,
  "summary" text NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "ip_address" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_audit_logs_pkey" PRIMARY KEY (id)
);

-- Table 46/69 : public.ai_notifications
CREATE TABLE public."ai_notifications" (
  "id" integer DEFAULT nextval('public."ai_notifications_id_seq"'::regclass) NOT NULL,
  "dedupe_key" text DEFAULT ''::text,
  "agent_id" integer,
  "mission_id" integer,
  "approval_id" integer,
  "severity" text DEFAULT 'info'::text NOT NULL,
  "category" text DEFAULT 'system'::text NOT NULL,
  "title" text NOT NULL,
  "message" text NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "is_read" boolean DEFAULT false NOT NULL,
  "read_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_notifications_pkey" PRIMARY KEY (id)
);

-- Table 47/69 : public.coupon_redemptions
CREATE TABLE public."coupon_redemptions" (
  "id" integer DEFAULT nextval('public."coupon_redemptions_id_seq"'::regclass) NOT NULL,
  "coupon_id" integer NOT NULL,
  "order_id" integer,
  "enrollment_id" integer,
  "customer_id" integer,
  "user_id" integer,
  "discount_applied" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'reserved'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY (id)
);

-- Table 48/69 : public.order_items
CREATE TABLE public."order_items" (
  "id" integer DEFAULT nextval('public."order_items_id_seq"'::regclass) NOT NULL,
  "order_id" integer NOT NULL,
  "product_id" integer,
  "quantity" integer DEFAULT 1 NOT NULL,
  "unit_price" integer NOT NULL,
  "subtotal" integer NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "item_type" text DEFAULT 'product'::text NOT NULL,
  "course_id" integer,
  "service_id" integer,
  "bundle_id" integer,
  "item_title" text DEFAULT ''::text,
  CONSTRAINT "order_items_pkey" PRIMARY KEY (id)
);

-- Table 49/69 : public.referrals
CREATE TABLE public."referrals" (
  "id" integer DEFAULT nextval('public."referrals_id_seq"'::regclass) NOT NULL,
  "referrer_customer_id" integer NOT NULL,
  "referee_customer_id" integer NOT NULL,
  "referral_code_used" text NOT NULL,
  "qualifying_order_id" integer,
  "status" text DEFAULT 'registered'::text NOT NULL,
  "reward_points_referrer" integer DEFAULT 0 NOT NULL,
  "reward_points_referee" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "rewarded_at" timestamp without time zone,
  CONSTRAINT "referrals_pkey" PRIMARY KEY (id),
  CONSTRAINT "referrals_referee_customer_id_unique" UNIQUE (referee_customer_id)
);

-- Table 50/69 : public.reviews
CREATE TABLE public."reviews" (
  "id" integer DEFAULT nextval('public."reviews_id_seq"'::regclass) NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" integer NOT NULL,
  "customer_id" integer,
  "user_id" integer,
  "order_id" integer,
  "enrollment_id" integer,
  "rating" integer NOT NULL,
  "comment" text NOT NULL,
  "photo_file_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "is_verified_purchase" boolean DEFAULT false NOT NULL,
  "moderation_status" text DEFAULT 'pending'::text NOT NULL,
  "admin_reply" text DEFAULT ''::text,
  "replied_by" integer,
  "replied_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "reviews_pkey" PRIMARY KEY (id)
);

-- Table 51/69 : public.service_requests
CREATE TABLE public."service_requests" (
  "id" integer DEFAULT nextval('public."service_requests_id_seq"'::regclass) NOT NULL,
  "reference_code" text NOT NULL,
  "user_id" integer,
  "full_name" text NOT NULL,
  "email" text NOT NULL,
  "phone" text NOT NULL,
  "company" text DEFAULT ''::text,
  "service_type" text NOT NULL,
  "description" text NOT NULL,
  "estimated_budget" text DEFAULT ''::text,
  "requested_deadline" text NOT NULL,
  "request_status" text DEFAULT 'new'::text NOT NULL,
  "admin_notes" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "customer_id" integer,
  "channel" text DEFAULT 'web'::text NOT NULL,
  "assigned_agent_id" integer,
  "converted_order_id" integer,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  CONSTRAINT "service_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "service_requests_reference_code_unique" UNIQUE (reference_code)
);

-- Table 52/69 : public.payments
CREATE TABLE public."payments" (
  "id" integer DEFAULT nextval('public."payments_id_seq"'::regclass) NOT NULL,
  "user_id" integer,
  "order_id" integer,
  "enrollment_id" integer,
  "provider" text DEFAULT 'manual'::text NOT NULL,
  "transaction_reference" text NOT NULL,
  "client_proof_reference" text DEFAULT ''::text,
  "client_proof_note" text DEFAULT ''::text,
  "amount" integer NOT NULL,
  "currency" text DEFAULT 'XAF'::text NOT NULL,
  "payment_method" text DEFAULT 'airtel_money'::text NOT NULL,
  "payment_status" text DEFAULT 'pending'::text NOT NULL,
  "reviewed_by" integer,
  "admin_note" text DEFAULT ''::text,
  "paid_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "beneficiary_id" integer,
  "beneficiary_label" text DEFAULT ''::text,
  "proof_file_url" text DEFAULT ''::text,
  "proof_hash" text DEFAULT ''::text,
  "base_amount" integer DEFAULT 0 NOT NULL,
  "fee_rate_bps" integer DEFAULT 0 NOT NULL,
  "service_fee_amount" integer DEFAULT 0 NOT NULL,
  "verified_by_bank_check" boolean DEFAULT false NOT NULL,
  "refund_requested" boolean DEFAULT false NOT NULL,
  "proof_original_name" text DEFAULT ''::text,
  "proof_mime_type" text DEFAULT ''::text,
  "proof_size_bytes" integer,
  "proof_submitted_at" timestamp without time zone,
  "initiated_at" timestamp without time zone,
  "expires_at" timestamp without time zone,
  "customer_id" integer,
  "provider_environment" text DEFAULT 'manual'::text NOT NULL,
  "provider_reference" text DEFAULT ''::text,
  "provider_checkout_id" text DEFAULT ''::text,
  "provider_checkout_url" text DEFAULT ''::text,
  "provider_status_raw" text DEFAULT ''::text,
  "idempotency_key" text,
  "proof_file_id" integer,
  "payment_kind" text DEFAULT 'full'::text NOT NULL,
  "normalized_status" text DEFAULT 'PENDING'::text NOT NULL,
  "reconciliation_status" text DEFAULT 'unreconciled'::text NOT NULL,
  "recorded_by_agent_id" integer,
  "verified_at" timestamp without time zone,
  CONSTRAINT "payments_pkey" PRIMARY KEY (id),
  CONSTRAINT "payments_transaction_reference_unique" UNIQUE (transaction_reference)
);

-- Table 53/69 : public.stored_file_blobs
CREATE TABLE public."stored_file_blobs" (
  "file_id" integer NOT NULL,
  "content_base64" text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "stored_file_blobs_pkey" PRIMARY KEY (file_id)
);

-- Table 54/69 : public.live_access_logs
CREATE TABLE public."live_access_logs" (
  "id" integer DEFAULT nextval('public."live_access_logs_id_seq"'::regclass) NOT NULL,
  "session_id" integer,
  "room_id" integer,
  "course_id" integer,
  "requested_code" text DEFAULT ''::text,
  "user_id" integer,
  "user_email" text DEFAULT 'anonymous'::text,
  "role_at_attempt" text DEFAULT 'visitor'::text,
  "decision" text NOT NULL,
  "reason_code" text NOT NULL,
  "is_admin_supervision" boolean DEFAULT false NOT NULL,
  "ai_guidance_shown" text DEFAULT ''::text,
  "ip_address" text DEFAULT ''::text,
  "user_agent" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_access_logs_pkey" PRIMARY KEY (id)
);

-- Table 55/69 : public.live_attendance
CREATE TABLE public."live_attendance" (
  "id" integer DEFAULT nextval('public."live_attendance_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "user_id" integer NOT NULL,
  "room_role" text DEFAULT 'student'::text NOT NULL,
  "joined_at" timestamp without time zone DEFAULT now() NOT NULL,
  "left_at" timestamp without time zone,
  "duration_seconds" integer DEFAULT 0 NOT NULL,
  "disconnect_reason" text DEFAULT ''::text,
  "ip_address" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_attendance_pkey" PRIMARY KEY (id)
);

-- Table 56/69 : public.live_documents
CREATE TABLE public."live_documents" (
  "id" integer DEFAULT nextval('public."live_documents_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "uploaded_by" integer,
  "title" text NOT NULL,
  "original_file_name" text NOT NULL,
  "storage_file_name" text NOT NULL,
  "mime_type" text NOT NULL,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "sha256_hash" text DEFAULT ''::text,
  "is_presented" boolean DEFAULT false NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_documents_pkey" PRIMARY KEY (id)
);

-- Table 57/69 : public.live_incidents
CREATE TABLE public."live_incidents" (
  "id" integer DEFAULT nextval('public."live_incidents_id_seq"'::regclass) NOT NULL,
  "session_id" integer,
  "course_id" integer,
  "target_user_id" integer,
  "target_user_email" text DEFAULT ''::text,
  "actor_user_id" integer,
  "actor_user_email" text DEFAULT 'system'::text,
  "incident_type" text NOT NULL,
  "severity" text DEFAULT 'medium'::text NOT NULL,
  "reason" text NOT NULL,
  "details" text DEFAULT ''::text,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "resolved_by" integer,
  "resolved_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_incidents_pkey" PRIMARY KEY (id)
);

-- Table 58/69 : public.live_invitations
CREATE TABLE public."live_invitations" (
  "id" integer DEFAULT nextval('public."live_invitations_id_seq"'::regclass) NOT NULL,
  "invite_code" text NOT NULL,
  "course_id" integer NOT NULL,
  "session_id" integer,
  "user_id" integer,
  "invited_email" text NOT NULL,
  "role_granted" text DEFAULT 'guest'::text NOT NULL,
  "reason" text DEFAULT 'Invitation exceptionnelle administrateur'::text NOT NULL,
  "expires_at" timestamp without time zone NOT NULL,
  "is_revoked" boolean DEFAULT false NOT NULL,
  "created_by" integer,
  "revoked_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_invitations_pkey" PRIMARY KEY (id),
  CONSTRAINT "live_invitations_invite_code_unique" UNIQUE (invite_code)
);

-- Table 59/69 : public.live_messages
CREATE TABLE public."live_messages" (
  "id" integer DEFAULT nextval('public."live_messages_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "user_id" integer,
  "sender_name" text NOT NULL,
  "sender_role" text DEFAULT 'student'::text NOT NULL,
  "message_type" text DEFAULT 'chat'::text NOT NULL,
  "content" text NOT NULL,
  "is_pinned" boolean DEFAULT false NOT NULL,
  "is_deleted" boolean DEFAULT false NOT NULL,
  "deleted_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_messages_pkey" PRIMARY KEY (id)
);

-- Table 60/69 : public.live_participants
CREATE TABLE public."live_participants" (
  "id" integer DEFAULT nextval('public."live_participants_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "user_id" integer NOT NULL,
  "room_role" text DEFAULT 'student'::text NOT NULL,
  "connection_status" text DEFAULT 'disconnected'::text NOT NULL,
  "mic_enabled" boolean DEFAULT false NOT NULL,
  "camera_enabled" boolean DEFAULT false NOT NULL,
  "screen_sharing" boolean DEFAULT false NOT NULL,
  "hand_raised" boolean DEFAULT false NOT NULL,
  "hand_raised_at" timestamp without time zone,
  "force_muted" boolean DEFAULT false NOT NULL,
  "is_kicked" boolean DEFAULT false NOT NULL,
  "kicked_until" timestamp without time zone,
  "kick_reason" text DEFAULT ''::text,
  "kicked_by" integer,
  "is_banned" boolean DEFAULT false NOT NULL,
  "recording_consent_given" boolean DEFAULT false NOT NULL,
  "reconnect_count" integer DEFAULT 0 NOT NULL,
  "first_joined_at" timestamp without time zone DEFAULT now() NOT NULL,
  "last_joined_at" timestamp without time zone DEFAULT now() NOT NULL,
  "last_left_at" timestamp without time zone,
  "last_seen_at" timestamp without time zone DEFAULT now() NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_participants_pkey" PRIMARY KEY (id)
);

-- Table 61/69 : public.live_polls
CREATE TABLE public."live_polls" (
  "id" integer DEFAULT nextval('public."live_polls_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "created_by" integer,
  "question" text NOT NULL,
  "options" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "votes" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "is_anonymous" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'active'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "closed_at" timestamp without time zone,
  CONSTRAINT "live_polls_pkey" PRIMARY KEY (id)
);

-- Table 62/69 : public.live_questions
CREATE TABLE public."live_questions" (
  "id" integer DEFAULT nextval('public."live_questions_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "user_id" integer NOT NULL,
  "author_name" text NOT NULL,
  "question" text NOT NULL,
  "answer" text DEFAULT ''::text,
  "answered_by" integer,
  "answered_by_name" text DEFAULT ''::text,
  "answered_at" timestamp without time zone,
  "upvoter_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_questions_pkey" PRIMARY KEY (id)
);

-- Table 63/69 : public.live_recordings
CREATE TABLE public."live_recordings" (
  "id" integer DEFAULT nextval('public."live_recordings_id_seq"'::regclass) NOT NULL,
  "session_id" integer NOT NULL,
  "course_id" integer NOT NULL,
  "started_by" integer,
  "title" text NOT NULL,
  "storage_file_name" text DEFAULT ''::text NOT NULL,
  "mime_type" text DEFAULT 'video/webm'::text NOT NULL,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "duration_seconds" integer DEFAULT 0 NOT NULL,
  "sha256_hash" text DEFAULT ''::text,
  "status" text DEFAULT 'recording'::text NOT NULL,
  "consent_confirmed" boolean DEFAULT false NOT NULL,
  "retention_days" integer DEFAULT 90 NOT NULL,
  "expires_at" timestamp without time zone,
  "deleted_at" timestamp without time zone,
  "deleted_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "live_recordings_pkey" PRIMARY KEY (id)
);

-- Table 64/69 : public.fraud_alerts
CREATE TABLE public."fraud_alerts" (
  "id" integer DEFAULT nextval('public."fraud_alerts_id_seq"'::regclass) NOT NULL,
  "payment_id" integer,
  "order_id" integer,
  "enrollment_id" integer,
  "user_id" integer,
  "alert_type" text NOT NULL,
  "severity" text DEFAULT 'medium'::text NOT NULL,
  "title" text NOT NULL,
  "details" text NOT NULL,
  "evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" text DEFAULT 'open'::text NOT NULL,
  "resolved_by" integer,
  "resolution_note" text DEFAULT ''::text,
  "resolved_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fraud_alerts_pkey" PRIMARY KEY (id)
);

-- Table 65/69 : public.loyalty_transactions
CREATE TABLE public."loyalty_transactions" (
  "id" integer DEFAULT nextval('public."loyalty_transactions_id_seq"'::regclass) NOT NULL,
  "idempotency_key" text,
  "account_id" integer NOT NULL,
  "customer_id" integer NOT NULL,
  "kind" text NOT NULL,
  "points_delta" integer NOT NULL,
  "balance_after" integer NOT NULL,
  "order_id" integer,
  "enrollment_id" integer,
  "payment_id" integer,
  "note" text DEFAULT ''::text,
  "created_by" integer,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY (id),
  CONSTRAINT "loyalty_transactions_idempotency_key_unique" UNIQUE (idempotency_key)
);

-- Table 66/69 : public.notification_dispatches
CREATE TABLE public."notification_dispatches" (
  "id" integer DEFAULT nextval('public."notification_dispatches_id_seq"'::regclass) NOT NULL,
  "idempotency_key" text,
  "channel" text NOT NULL,
  "event_type" text NOT NULL,
  "recipient" text NOT NULL,
  "customer_id" integer,
  "order_id" integer,
  "payment_id" integer,
  "template_name" text DEFAULT ''::text,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "provider" text DEFAULT 'unconfigured'::text NOT NULL,
  "provider_message_id" text DEFAULT ''::text,
  "status" text DEFAULT 'queued'::text NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "last_error" text DEFAULT ''::text,
  "sent_at" timestamp without time zone,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "notification_dispatches_pkey" PRIMARY KEY (id),
  CONSTRAINT "notification_dispatches_idempotency_key_unique" UNIQUE (idempotency_key)
);

-- Table 67/69 : public.payment_webhook_events
CREATE TABLE public."payment_webhook_events" (
  "id" integer DEFAULT nextval('public."payment_webhook_events_id_seq"'::regclass) NOT NULL,
  "provider" text DEFAULT 'saspay'::text NOT NULL,
  "event_key" text NOT NULL,
  "event_type" text DEFAULT 'unknown'::text NOT NULL,
  "provider_reference" text DEFAULT ''::text,
  "signature_valid" boolean DEFAULT false NOT NULL,
  "webhook_timestamp" integer,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "processing_status" text DEFAULT 'received'::text NOT NULL,
  "error_message" text DEFAULT ''::text,
  "payment_id" integer,
  "received_at" timestamp without time zone DEFAULT now() NOT NULL,
  "processed_at" timestamp without time zone,
  CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY (id)
);

-- Table 68/69 : public.refund_requests
CREATE TABLE public."refund_requests" (
  "id" integer DEFAULT nextval('public."refund_requests_id_seq"'::regclass) NOT NULL,
  "refund_reference" text NOT NULL,
  "payment_id" integer NOT NULL,
  "order_id" integer,
  "enrollment_id" integer,
  "customer_id" integer,
  "amount" integer NOT NULL,
  "currency" text DEFAULT 'XAF'::text NOT NULL,
  "refund_method" text DEFAULT 'manual_transfer'::text NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'requested'::text NOT NULL,
  "requested_by" integer,
  "requested_at" timestamp without time zone DEFAULT now() NOT NULL,
  "approved_by" integer,
  "approved_at" timestamp without time zone,
  "approval_note" text DEFAULT ''::text,
  "rejected_by" integer,
  "rejected_at" timestamp without time zone,
  "rejection_reason" text DEFAULT ''::text,
  "executed_by" integer,
  "executed_at" timestamp without time zone,
  "execution_note" text DEFAULT ''::text,
  "confirmed_by" integer,
  "confirmed_at" timestamp without time zone,
  "provider_refund_reference" text DEFAULT ''::text,
  "proof_file_id" integer,
  "confirmation_note" text DEFAULT ''::text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "refund_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "refund_requests_refund_reference_unique" UNIQUE (refund_reference)
);

-- Table 69/69 : public.invoices
CREATE TABLE public."invoices" (
  "id" integer DEFAULT nextval('public."invoices_id_seq"'::regclass) NOT NULL,
  "invoice_number" text NOT NULL,
  "idempotency_key" text,
  "document_type" text DEFAULT 'invoice'::text NOT NULL,
  "order_id" integer,
  "enrollment_id" integer,
  "payment_id" integer,
  "refund_request_id" integer,
  "customer_id" integer,
  "pdf_file_id" integer,
  "subtotal_amount" integer DEFAULT 0 NOT NULL,
  "discount_amount" integer DEFAULT 0 NOT NULL,
  "fee_amount" integer DEFAULT 0 NOT NULL,
  "tax_amount" integer DEFAULT 0 NOT NULL,
  "total_amount" integer DEFAULT 0 NOT NULL,
  "paid_amount" integer DEFAULT 0 NOT NULL,
  "balance_due" integer DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'XAF'::text NOT NULL,
  "snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "issued_by" integer,
  "issued_at" timestamp without time zone DEFAULT now() NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT "invoices_pkey" PRIMARY KEY (id),
  CONSTRAINT "invoices_idempotency_key_unique" UNIQUE (idempotency_key),
  CONSTRAINT "invoices_invoice_number_unique" UNIQUE (invoice_number)
);

-- -----------------------------------------------------------------------------
-- 3. Propriété des séquences (68) — équivalent exact de SERIAL
-- -----------------------------------------------------------------------------
ALTER SEQUENCE public."ai_agent_permissions_id_seq" OWNED BY public."ai_agent_permissions"."id";
ALTER SEQUENCE public."ai_agents_id_seq" OWNED BY public."ai_agents"."id";
ALTER SEQUENCE public."ai_approvals_id_seq" OWNED BY public."ai_approvals"."id";
ALTER SEQUENCE public."ai_audit_logs_id_seq" OWNED BY public."ai_audit_logs"."id";
ALTER SEQUENCE public."ai_conversations_id_seq" OWNED BY public."ai_conversations"."id";
ALTER SEQUENCE public."ai_memory_id_seq" OWNED BY public."ai_memory"."id";
ALTER SEQUENCE public."ai_messages_id_seq" OWNED BY public."ai_messages"."id";
ALTER SEQUENCE public."ai_mission_logs_id_seq" OWNED BY public."ai_mission_logs"."id";
ALTER SEQUENCE public."ai_missions_id_seq" OWNED BY public."ai_missions"."id";
ALTER SEQUENCE public."ai_notifications_id_seq" OWNED BY public."ai_notifications"."id";
ALTER SEQUENCE public."ai_schedules_id_seq" OWNED BY public."ai_schedules"."id";
ALTER SEQUENCE public."ai_system_settings_id_seq" OWNED BY public."ai_system_settings"."id";
ALTER SEQUENCE public."ai_usage_id_seq" OWNED BY public."ai_usage"."id";
ALTER SEQUENCE public."audit_logs_id_seq" OWNED BY public."audit_logs"."id";
ALTER SEQUENCE public."beneficiary_history_id_seq" OWNED BY public."beneficiary_history"."id";
ALTER SEQUENCE public."bundle_items_id_seq" OWNED BY public."bundle_items"."id";
ALTER SEQUENCE public."bundles_id_seq" OWNED BY public."bundles"."id";
ALTER SEQUENCE public."contact_messages_id_seq" OWNED BY public."contact_messages"."id";
ALTER SEQUENCE public."coupon_redemptions_id_seq" OWNED BY public."coupon_redemptions"."id";
ALTER SEQUENCE public."coupons_id_seq" OWNED BY public."coupons"."id";
ALTER SEQUENCE public."course_sessions_id_seq" OWNED BY public."course_sessions"."id";
ALTER SEQUENCE public."courses_id_seq" OWNED BY public."courses"."id";
ALTER SEQUENCE public."customer_interactions_id_seq" OWNED BY public."customer_interactions"."id";
ALTER SEQUENCE public."customer_merge_logs_id_seq" OWNED BY public."customer_merge_logs"."id";
ALTER SEQUENCE public."customers_id_seq" OWNED BY public."customers"."id";
ALTER SEQUENCE public."enrollments_id_seq" OWNED BY public."enrollments"."id";
ALTER SEQUENCE public."fee_history_id_seq" OWNED BY public."fee_history"."id";
ALTER SEQUENCE public."fee_rules_id_seq" OWNED BY public."fee_rules"."id";
ALTER SEQUENCE public."form_drafts_id_seq" OWNED BY public."form_drafts"."id";
ALTER SEQUENCE public."fraud_alerts_id_seq" OWNED BY public."fraud_alerts"."id";
ALTER SEQUENCE public."invoices_id_seq" OWNED BY public."invoices"."id";
ALTER SEQUENCE public."lessons_id_seq" OWNED BY public."lessons"."id";
ALTER SEQUENCE public."live_access_logs_id_seq" OWNED BY public."live_access_logs"."id";
ALTER SEQUENCE public."live_attendance_id_seq" OWNED BY public."live_attendance"."id";
ALTER SEQUENCE public."live_documents_id_seq" OWNED BY public."live_documents"."id";
ALTER SEQUENCE public."live_incidents_id_seq" OWNED BY public."live_incidents"."id";
ALTER SEQUENCE public."live_invitations_id_seq" OWNED BY public."live_invitations"."id";
ALTER SEQUENCE public."live_messages_id_seq" OWNED BY public."live_messages"."id";
ALTER SEQUENCE public."live_participants_id_seq" OWNED BY public."live_participants"."id";
ALTER SEQUENCE public."live_polls_id_seq" OWNED BY public."live_polls"."id";
ALTER SEQUENCE public."live_questions_id_seq" OWNED BY public."live_questions"."id";
ALTER SEQUENCE public."live_recordings_id_seq" OWNED BY public."live_recordings"."id";
ALTER SEQUENCE public."live_rooms_id_seq" OWNED BY public."live_rooms"."id";
ALTER SEQUENCE public."live_sessions_id_seq" OWNED BY public."live_sessions"."id";
ALTER SEQUENCE public."loyalty_accounts_id_seq" OWNED BY public."loyalty_accounts"."id";
ALTER SEQUENCE public."loyalty_settings_id_seq" OWNED BY public."loyalty_settings"."id";
ALTER SEQUENCE public."loyalty_transactions_id_seq" OWNED BY public."loyalty_transactions"."id";
ALTER SEQUENCE public."notification_dispatches_id_seq" OWNED BY public."notification_dispatches"."id";
ALTER SEQUENCE public."notifications_id_seq" OWNED BY public."notifications"."id";
ALTER SEQUENCE public."order_items_id_seq" OWNED BY public."order_items"."id";
ALTER SEQUENCE public."orders_id_seq" OWNED BY public."orders"."id";
ALTER SEQUENCE public."payment_beneficiaries_id_seq" OWNED BY public."payment_beneficiaries"."id";
ALTER SEQUENCE public."payment_reconciliations_id_seq" OWNED BY public."payment_reconciliations"."id";
ALTER SEQUENCE public."payment_webhook_events_id_seq" OWNED BY public."payment_webhook_events"."id";
ALTER SEQUENCE public."payments_id_seq" OWNED BY public."payments"."id";
ALTER SEQUENCE public."price_history_id_seq" OWNED BY public."price_history"."id";
ALTER SEQUENCE public."products_id_seq" OWNED BY public."products"."id";
ALTER SEQUENCE public."profiles_id_seq" OWNED BY public."profiles"."id";
ALTER SEQUENCE public."referrals_id_seq" OWNED BY public."referrals"."id";
ALTER SEQUENCE public."refund_requests_id_seq" OWNED BY public."refund_requests"."id";
ALTER SEQUENCE public."resources_id_seq" OWNED BY public."resources"."id";
ALTER SEQUENCE public."reviews_id_seq" OWNED BY public."reviews"."id";
ALTER SEQUENCE public."service_requests_id_seq" OWNED BY public."service_requests"."id";
ALTER SEQUENCE public."services_id_seq" OWNED BY public."services"."id";
ALTER SEQUENCE public."site_settings_id_seq" OWNED BY public."site_settings"."id";
ALTER SEQUENCE public."stored_files_id_seq" OWNED BY public."stored_files"."id";
ALTER SEQUENCE public."teacher_assignments_id_seq" OWNED BY public."teacher_assignments"."id";
ALTER SEQUENCE public."testimonials_id_seq" OWNED BY public."testimonials"."id";

-- -----------------------------------------------------------------------------
-- 4. Clés étrangères (176) — ordre topologique + auto-références
-- -----------------------------------------------------------------------------
ALTER TABLE ONLY public."ai_schedules" ADD CONSTRAINT "ai_schedules_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."course_sessions" ADD CONSTRAINT "course_sessions_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."lessons" ADD CONSTRAINT "lessons_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."resources" ADD CONSTRAINT "resources_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permissions_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permissions_updated_by_profiles_id_fk" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_conversations" ADD CONSTRAINT "ai_conversations_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_memory" ADD CONSTRAINT "ai_memory_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_memory" ADD CONSTRAINT "ai_memory_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_memory" ADD CONSTRAINT "ai_memory_validated_by_profiles_id_fk" FOREIGN KEY (validated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_missions" ADD CONSTRAINT "ai_missions_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_missions" ADD CONSTRAINT "ai_missions_requested_by_profiles_id_fk" FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_system_settings" ADD CONSTRAINT "ai_system_settings_updated_by_profiles_id_fk" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."audit_logs" ADD CONSTRAINT "audit_logs_actor_id_profiles_id_fk" FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."bundles" ADD CONSTRAINT "bundles_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."coupons" ADD CONSTRAINT "coupons_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."customers" ADD CONSTRAINT "customers_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."customers" ADD CONSTRAINT "customers_merged_into_customer_id_customers_id_fk" FOREIGN KEY (merged_into_customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."customers" ADD CONSTRAINT "customers_profile_id_profiles_id_fk" FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fee_rules" ADD CONSTRAINT "fee_rules_updated_by_profiles_id_fk" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_rooms" ADD CONSTRAINT "live_rooms_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_rooms" ADD CONSTRAINT "live_rooms_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."loyalty_settings" ADD CONSTRAINT "loyalty_settings_updated_by_profiles_id_fk" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."notifications" ADD CONSTRAINT "notifications_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."payment_beneficiaries" ADD CONSTRAINT "payment_beneficiaries_last_verified_by_profiles_id_fk" FOREIGN KEY (last_verified_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payment_reconciliations" ADD CONSTRAINT "payment_reconciliations_run_by_profiles_id_fk" FOREIGN KEY (run_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."price_history" ADD CONSTRAINT "price_history_changed_by_profiles_id_fk" FOREIGN KEY (changed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."teacher_assignments" ADD CONSTRAINT "teacher_assignments_assigned_by_profiles_id_fk" FOREIGN KEY (assigned_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."teacher_assignments" ADD CONSTRAINT "teacher_assignments_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."teacher_assignments" ADD CONSTRAINT "teacher_assignments_teacher_id_profiles_id_fk" FOREIGN KEY (teacher_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_ai_conversations_id_fk" FOREIGN KEY (conversation_id) REFERENCES public.ai_conversations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_approvals" ADD CONSTRAINT "ai_approvals_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_approvals" ADD CONSTRAINT "ai_approvals_mission_id_ai_missions_id_fk" FOREIGN KEY (mission_id) REFERENCES public.ai_missions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_approvals" ADD CONSTRAINT "ai_approvals_reviewed_by_profiles_id_fk" FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_mission_logs" ADD CONSTRAINT "ai_mission_logs_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_mission_logs" ADD CONSTRAINT "ai_mission_logs_mission_id_ai_missions_id_fk" FOREIGN KEY (mission_id) REFERENCES public.ai_missions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."ai_usage" ADD CONSTRAINT "ai_usage_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_usage" ADD CONSTRAINT "ai_usage_conversation_id_ai_conversations_id_fk" FOREIGN KEY (conversation_id) REFERENCES public.ai_conversations(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_usage" ADD CONSTRAINT "ai_usage_mission_id_ai_missions_id_fk" FOREIGN KEY (mission_id) REFERENCES public.ai_missions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."bundle_items" ADD CONSTRAINT "bundle_items_bundle_id_bundles_id_fk" FOREIGN KEY (bundle_id) REFERENCES public.bundles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."contact_messages" ADD CONSTRAINT "contact_messages_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."customer_interactions" ADD CONSTRAINT "customer_interactions_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."customer_interactions" ADD CONSTRAINT "customer_interactions_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."customer_merge_logs" ADD CONSTRAINT "customer_merge_logs_merged_by_profiles_id_fk" FOREIGN KEY (merged_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."customer_merge_logs" ADD CONSTRAINT "customer_merge_logs_source_customer_id_customers_id_fk" FOREIGN KEY (source_customer_id) REFERENCES public.customers(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public."customer_merge_logs" ADD CONSTRAINT "customer_merge_logs_target_customer_id_customers_id_fk" FOREIGN KEY (target_customer_id) REFERENCES public.customers(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public."enrollments" ADD CONSTRAINT "enrollments_assigned_agent_id_profiles_id_fk" FOREIGN KEY (assigned_agent_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."enrollments" ADD CONSTRAINT "enrollments_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."enrollments" ADD CONSTRAINT "enrollments_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."enrollments" ADD CONSTRAINT "enrollments_session_id_course_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.course_sessions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."enrollments" ADD CONSTRAINT "enrollments_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."form_drafts" ADD CONSTRAINT "form_drafts_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."form_drafts" ADD CONSTRAINT "form_drafts_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."orders" ADD CONSTRAINT "orders_assigned_agent_id_profiles_id_fk" FOREIGN KEY (assigned_agent_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."orders" ADD CONSTRAINT "orders_coupon_id_coupons_id_fk" FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."orders" ADD CONSTRAINT "orders_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."stored_files" ADD CONSTRAINT "stored_files_owner_customer_id_customers_id_fk" FOREIGN KEY (owner_customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."stored_files" ADD CONSTRAINT "stored_files_owner_profile_id_profiles_id_fk" FOREIGN KEY (owner_profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."stored_files" ADD CONSTRAINT "stored_files_uploaded_by_profiles_id_fk" FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fee_history" ADD CONSTRAINT "fee_history_changed_by_profiles_id_fk" FOREIGN KEY (changed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fee_history" ADD CONSTRAINT "fee_history_fee_rule_id_fee_rules_id_fk" FOREIGN KEY (fee_rule_id) REFERENCES public.fee_rules(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_sessions" ADD CONSTRAINT "live_sessions_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_sessions" ADD CONSTRAINT "live_sessions_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_sessions" ADD CONSTRAINT "live_sessions_room_id_live_rooms_id_fk" FOREIGN KEY (room_id) REFERENCES public.live_rooms(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_sessions" ADD CONSTRAINT "live_sessions_teacher_id_profiles_id_fk" FOREIGN KEY (teacher_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public."beneficiary_history" ADD CONSTRAINT "beneficiary_history_beneficiary_id_payment_beneficiaries_id_fk" FOREIGN KEY (beneficiary_id) REFERENCES public.payment_beneficiaries(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."beneficiary_history" ADD CONSTRAINT "beneficiary_history_changed_by_profiles_id_fk" FOREIGN KEY (changed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_actor_id_profiles_id_fk" FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_approval_id_ai_approvals_id_fk" FOREIGN KEY (approval_id) REFERENCES public.ai_approvals(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_audit_logs" ADD CONSTRAINT "ai_audit_logs_mission_id_ai_missions_id_fk" FOREIGN KEY (mission_id) REFERENCES public.ai_missions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_notifications" ADD CONSTRAINT "ai_notifications_agent_id_ai_agents_id_fk" FOREIGN KEY (agent_id) REFERENCES public.ai_agents(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_notifications" ADD CONSTRAINT "ai_notifications_approval_id_ai_approvals_id_fk" FOREIGN KEY (approval_id) REFERENCES public.ai_approvals(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."ai_notifications" ADD CONSTRAINT "ai_notifications_mission_id_ai_missions_id_fk" FOREIGN KEY (mission_id) REFERENCES public.ai_missions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_coupons_id_fk" FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."order_items" ADD CONSTRAINT "order_items_bundle_id_bundles_id_fk" FOREIGN KEY (bundle_id) REFERENCES public.bundles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."order_items" ADD CONSTRAINT "order_items_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public."order_items" ADD CONSTRAINT "order_items_service_id_services_id_fk" FOREIGN KEY (service_id) REFERENCES public.services(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."referrals" ADD CONSTRAINT "referrals_qualifying_order_id_orders_id_fk" FOREIGN KEY (qualifying_order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."referrals" ADD CONSTRAINT "referrals_referee_customer_id_customers_id_fk" FOREIGN KEY (referee_customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."referrals" ADD CONSTRAINT "referrals_referrer_customer_id_customers_id_fk" FOREIGN KEY (referrer_customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."reviews" ADD CONSTRAINT "reviews_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."reviews" ADD CONSTRAINT "reviews_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."reviews" ADD CONSTRAINT "reviews_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."reviews" ADD CONSTRAINT "reviews_replied_by_profiles_id_fk" FOREIGN KEY (replied_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."reviews" ADD CONSTRAINT "reviews_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."service_requests" ADD CONSTRAINT "service_requests_assigned_agent_id_profiles_id_fk" FOREIGN KEY (assigned_agent_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."service_requests" ADD CONSTRAINT "service_requests_converted_order_id_orders_id_fk" FOREIGN KEY (converted_order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."service_requests" ADD CONSTRAINT "service_requests_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."service_requests" ADD CONSTRAINT "service_requests_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_beneficiary_id_payment_beneficiaries_id_fk" FOREIGN KEY (beneficiary_id) REFERENCES public.payment_beneficiaries(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_proof_file_id_stored_files_id_fk" FOREIGN KEY (proof_file_id) REFERENCES public.stored_files(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_recorded_by_agent_id_profiles_id_fk" FOREIGN KEY (recorded_by_agent_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_reviewed_by_profiles_id_fk" FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payments" ADD CONSTRAINT "payments_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."stored_file_blobs" ADD CONSTRAINT "stored_file_blobs_file_id_stored_files_id_fk" FOREIGN KEY (file_id) REFERENCES public.stored_files(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_access_logs" ADD CONSTRAINT "live_access_logs_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_access_logs" ADD CONSTRAINT "live_access_logs_room_id_live_rooms_id_fk" FOREIGN KEY (room_id) REFERENCES public.live_rooms(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_access_logs" ADD CONSTRAINT "live_access_logs_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_access_logs" ADD CONSTRAINT "live_access_logs_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_attendance" ADD CONSTRAINT "live_attendance_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_attendance" ADD CONSTRAINT "live_attendance_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_attendance" ADD CONSTRAINT "live_attendance_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_documents" ADD CONSTRAINT "live_documents_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_documents" ADD CONSTRAINT "live_documents_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_documents" ADD CONSTRAINT "live_documents_uploaded_by_profiles_id_fk" FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_incidents" ADD CONSTRAINT "live_incidents_actor_user_id_profiles_id_fk" FOREIGN KEY (actor_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_incidents" ADD CONSTRAINT "live_incidents_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_incidents" ADD CONSTRAINT "live_incidents_resolved_by_profiles_id_fk" FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_incidents" ADD CONSTRAINT "live_incidents_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_incidents" ADD CONSTRAINT "live_incidents_target_user_id_profiles_id_fk" FOREIGN KEY (target_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_invitations" ADD CONSTRAINT "live_invitations_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_invitations" ADD CONSTRAINT "live_invitations_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_invitations" ADD CONSTRAINT "live_invitations_revoked_by_profiles_id_fk" FOREIGN KEY (revoked_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_invitations" ADD CONSTRAINT "live_invitations_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_invitations" ADD CONSTRAINT "live_invitations_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_messages" ADD CONSTRAINT "live_messages_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_messages" ADD CONSTRAINT "live_messages_deleted_by_profiles_id_fk" FOREIGN KEY (deleted_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_messages" ADD CONSTRAINT "live_messages_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_messages" ADD CONSTRAINT "live_messages_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_participants" ADD CONSTRAINT "live_participants_kicked_by_profiles_id_fk" FOREIGN KEY (kicked_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_participants" ADD CONSTRAINT "live_participants_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_participants" ADD CONSTRAINT "live_participants_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_polls" ADD CONSTRAINT "live_polls_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_polls" ADD CONSTRAINT "live_polls_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_questions" ADD CONSTRAINT "live_questions_answered_by_profiles_id_fk" FOREIGN KEY (answered_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_questions" ADD CONSTRAINT "live_questions_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_questions" ADD CONSTRAINT "live_questions_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_recordings" ADD CONSTRAINT "live_recordings_course_id_courses_id_fk" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_recordings" ADD CONSTRAINT "live_recordings_deleted_by_profiles_id_fk" FOREIGN KEY (deleted_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."live_recordings" ADD CONSTRAINT "live_recordings_session_id_live_sessions_id_fk" FOREIGN KEY (session_id) REFERENCES public.live_sessions(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."live_recordings" ADD CONSTRAINT "live_recordings_started_by_profiles_id_fk" FOREIGN KEY (started_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fraud_alerts" ADD CONSTRAINT "fraud_alerts_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fraud_alerts" ADD CONSTRAINT "fraud_alerts_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fraud_alerts" ADD CONSTRAINT "fraud_alerts_payment_id_payments_id_fk" FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fraud_alerts" ADD CONSTRAINT "fraud_alerts_resolved_by_profiles_id_fk" FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."fraud_alerts" ADD CONSTRAINT "fraud_alerts_user_id_profiles_id_fk" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_account_id_loyalty_accounts_id_fk" FOREIGN KEY (account_id) REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_created_by_profiles_id_fk" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE ONLY public."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_payment_id_payments_id_fk" FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."notification_dispatches" ADD CONSTRAINT "notification_dispatches_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."notification_dispatches" ADD CONSTRAINT "notification_dispatches_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."notification_dispatches" ADD CONSTRAINT "notification_dispatches_payment_id_payments_id_fk" FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_payment_id_payments_id_fk" FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_approved_by_profiles_id_fk" FOREIGN KEY (approved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_confirmed_by_profiles_id_fk" FOREIGN KEY (confirmed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_executed_by_profiles_id_fk" FOREIGN KEY (executed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_payment_id_payments_id_fk" FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_proof_file_id_stored_files_id_fk" FOREIGN KEY (proof_file_id) REFERENCES public.stored_files(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_rejected_by_profiles_id_fk" FOREIGN KEY (rejected_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."refund_requests" ADD CONSTRAINT "refund_requests_requested_by_profiles_id_fk" FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_customer_id_customers_id_fk" FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_enrollment_id_enrollments_id_fk" FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_issued_by_profiles_id_fk" FOREIGN KEY (issued_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_order_id_orders_id_fk" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_payment_id_payments_id_fk" FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_pdf_file_id_stored_files_id_fk" FOREIGN KEY (pdf_file_id) REFERENCES public.stored_files(id) ON DELETE SET NULL;
ALTER TABLE ONLY public."invoices" ADD CONSTRAINT "invoices_refund_request_id_refund_requests_id_fk" FOREIGN KEY (refund_request_id) REFERENCES public.refund_requests(id) ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- 5. Index explicites (163) — hors index PK (69) et UNIQUE (36)
-- -----------------------------------------------------------------------------
CREATE INDEX idx_ai_agents_code ON public.ai_agents USING btree (code);
CREATE INDEX idx_ai_agents_status ON public.ai_agents USING btree (status);
CREATE INDEX idx_courses_featured ON public.courses USING btree (featured);
CREATE INDEX idx_courses_status ON public.courses USING btree (status);
CREATE INDEX idx_products_category ON public.products USING btree (category);
CREATE INDEX idx_products_status ON public.products USING btree (status);
CREATE INDEX idx_profiles_email ON public.profiles USING btree (email);
CREATE INDEX idx_profiles_role ON public.profiles USING btree (role);
CREATE INDEX idx_services_position ON public.services USING btree ("position");
CREATE INDEX idx_ai_schedules_enabled ON public.ai_schedules USING btree (is_enabled);
CREATE INDEX idx_ai_schedules_event ON public.ai_schedules USING btree (event_trigger);
CREATE INDEX idx_ai_schedules_type ON public.ai_schedules USING btree (schedule_type);
CREATE INDEX idx_course_sessions_course_id ON public.course_sessions USING btree (course_id);
CREATE INDEX idx_lessons_course_position ON public.lessons USING btree (course_id, "position");
CREATE INDEX idx_resources_course_id ON public.resources USING btree (course_id);
CREATE INDEX idx_ai_agent_perms_agent ON public.ai_agent_permissions USING btree (agent_id);
CREATE INDEX idx_ai_agent_perms_key ON public.ai_agent_permissions USING btree (permission_key);
CREATE INDEX idx_ai_conversations_agent ON public.ai_conversations USING btree (agent_id);
CREATE INDEX idx_ai_conversations_channel ON public.ai_conversations USING btree (channel);
CREATE INDEX idx_ai_conversations_session ON public.ai_conversations USING btree (session_key);
CREATE INDEX idx_ai_conversations_user ON public.ai_conversations USING btree (user_id);
CREATE INDEX idx_ai_memory_active ON public.ai_memory USING btree (is_active);
CREATE INDEX idx_ai_memory_agent ON public.ai_memory USING btree (agent_id);
CREATE INDEX idx_ai_memory_category ON public.ai_memory USING btree (category);
CREATE INDEX idx_ai_memory_trust ON public.ai_memory USING btree (trust_level);
CREATE INDEX idx_ai_missions_agent ON public.ai_missions USING btree (agent_id);
CREATE INDEX idx_ai_missions_created ON public.ai_missions USING btree (created_at);
CREATE INDEX idx_ai_missions_priority ON public.ai_missions USING btree (priority);
CREATE INDEX idx_ai_missions_requested_by ON public.ai_missions USING btree (requested_by);
CREATE INDEX idx_ai_missions_status ON public.ai_missions USING btree (status);
CREATE INDEX idx_audit_logs_action ON public.audit_logs USING btree (action);
CREATE INDEX idx_audit_logs_created ON public.audit_logs USING btree (created_at);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs USING btree (entity_type);
CREATE INDEX idx_bundles_active ON public.bundles USING btree (is_active);
CREATE INDEX idx_coupons_active ON public.coupons USING btree (is_active);
CREATE INDEX idx_customers_channel ON public.customers USING btree (acquisition_channel);
CREATE INDEX idx_customers_email ON public.customers USING btree (email);
CREATE INDEX idx_customers_phone_norm ON public.customers USING btree (phone_normalized);
CREATE INDEX idx_customers_status ON public.customers USING btree (status);
CREATE INDEX idx_customers_whatsapp_norm ON public.customers USING btree (whatsapp_normalized);
CREATE INDEX idx_fee_rules_scope ON public.fee_rules USING btree (scope_type, scope_target_id);
CREATE INDEX idx_live_rooms_course ON public.live_rooms USING btree (course_id);
CREATE INDEX idx_live_rooms_status ON public.live_rooms USING btree (status);
CREATE INDEX idx_notifications_user_id ON public.notifications USING btree (user_id);
CREATE INDEX idx_payment_beneficiaries_active ON public.payment_beneficiaries USING btree (is_active);
CREATE INDEX idx_payment_beneficiaries_method ON public.payment_beneficiaries USING btree (method_type);
CREATE INDEX idx_payment_reconciliations_status ON public.payment_reconciliations USING btree (status);
CREATE INDEX idx_price_history_entity ON public.price_history USING btree (entity_type, entity_id);
CREATE INDEX idx_teacher_assignments_course ON public.teacher_assignments USING btree (course_id);
CREATE INDEX idx_teacher_assignments_teacher ON public.teacher_assignments USING btree (teacher_id);
CREATE UNIQUE INDEX uq_teacher_assignments_teacher_course ON public.teacher_assignments USING btree (teacher_id, course_id);
CREATE INDEX idx_ai_messages_conv ON public.ai_messages USING btree (conversation_id);
CREATE INDEX idx_ai_messages_created ON public.ai_messages USING btree (created_at);
CREATE INDEX idx_ai_approvals_agent ON public.ai_approvals USING btree (agent_id);
CREATE INDEX idx_ai_approvals_created ON public.ai_approvals USING btree (created_at);
CREATE INDEX idx_ai_approvals_mission ON public.ai_approvals USING btree (mission_id);
CREATE INDEX idx_ai_approvals_status ON public.ai_approvals USING btree (status);
CREATE INDEX idx_ai_mission_logs_created ON public.ai_mission_logs USING btree (created_at);
CREATE INDEX idx_ai_mission_logs_mission ON public.ai_mission_logs USING btree (mission_id);
CREATE INDEX idx_ai_usage_agent ON public.ai_usage USING btree (agent_id);
CREATE INDEX idx_ai_usage_created ON public.ai_usage USING btree (created_at);
CREATE INDEX idx_ai_usage_provider ON public.ai_usage USING btree (provider);
CREATE INDEX idx_bundle_items_bundle ON public.bundle_items USING btree (bundle_id);
CREATE INDEX idx_contact_messages_customer_id ON public.contact_messages USING btree (customer_id);
CREATE INDEX idx_contact_messages_status ON public.contact_messages USING btree (status);
CREATE INDEX idx_customer_interactions_cid ON public.customer_interactions USING btree (customer_id);
CREATE INDEX idx_customer_interactions_created ON public.customer_interactions USING btree (created_at);
CREATE INDEX idx_customer_merge_source ON public.customer_merge_logs USING btree (source_customer_id);
CREATE INDEX idx_customer_merge_target ON public.customer_merge_logs USING btree (target_customer_id);
CREATE INDEX idx_enrollments_course_id ON public.enrollments USING btree (course_id);
CREATE INDEX idx_enrollments_customer_id ON public.enrollments USING btree (customer_id);
CREATE INDEX idx_enrollments_session_id ON public.enrollments USING btree (session_id);
CREATE INDEX idx_enrollments_user_id ON public.enrollments USING btree (user_id);
CREATE INDEX idx_form_drafts_status ON public.form_drafts USING btree (status);
CREATE INDEX idx_form_drafts_user_form ON public.form_drafts USING btree (user_id, form_key);
CREATE INDEX idx_loyalty_accounts_tier ON public.loyalty_accounts USING btree (tier);
CREATE INDEX idx_orders_channel ON public.orders USING btree (channel);
CREATE INDEX idx_orders_customer_id ON public.orders USING btree (customer_id);
CREATE INDEX idx_orders_status ON public.orders USING btree (order_status);
CREATE INDEX idx_orders_user_id ON public.orders USING btree (user_id);
CREATE INDEX idx_stored_files_category ON public.stored_files USING btree (category);
CREATE INDEX idx_stored_files_entity ON public.stored_files USING btree (entity_type, entity_id);
CREATE INDEX idx_stored_files_owner ON public.stored_files USING btree (owner_profile_id);
CREATE INDEX idx_stored_files_sha256 ON public.stored_files USING btree (sha256);
CREATE INDEX idx_fee_history_rule_id ON public.fee_history USING btree (fee_rule_id);
CREATE INDEX idx_live_sessions_course ON public.live_sessions USING btree (course_id);
CREATE INDEX idx_live_sessions_room ON public.live_sessions USING btree (room_id);
CREATE INDEX idx_live_sessions_start ON public.live_sessions USING btree (scheduled_start_at);
CREATE INDEX idx_live_sessions_status ON public.live_sessions USING btree (status);
CREATE INDEX idx_live_sessions_teacher ON public.live_sessions USING btree (teacher_id);
CREATE INDEX idx_beneficiary_history_bid ON public.beneficiary_history USING btree (beneficiary_id);
CREATE INDEX idx_ai_audit_action ON public.ai_audit_logs USING btree (action);
CREATE INDEX idx_ai_audit_agent ON public.ai_audit_logs USING btree (agent_id);
CREATE INDEX idx_ai_audit_created ON public.ai_audit_logs USING btree (created_at);
CREATE INDEX idx_ai_audit_severity ON public.ai_audit_logs USING btree (severity);
CREATE INDEX idx_ai_notifs_created ON public.ai_notifications USING btree (created_at);
CREATE INDEX idx_ai_notifs_dedupe ON public.ai_notifications USING btree (dedupe_key);
CREATE INDEX idx_ai_notifs_read ON public.ai_notifications USING btree (is_read);
CREATE INDEX idx_ai_notifs_severity ON public.ai_notifications USING btree (severity);
CREATE INDEX idx_coupon_redemptions_coupon ON public.coupon_redemptions USING btree (coupon_id);
CREATE INDEX idx_coupon_redemptions_customer ON public.coupon_redemptions USING btree (customer_id);
CREATE INDEX idx_coupon_redemptions_order ON public.coupon_redemptions USING btree (order_id);
CREATE INDEX idx_order_items_order_id ON public.order_items USING btree (order_id);
CREATE INDEX idx_order_items_product_id ON public.order_items USING btree (product_id);
CREATE INDEX idx_order_items_type ON public.order_items USING btree (item_type);
CREATE INDEX idx_referrals_referrer ON public.referrals USING btree (referrer_customer_id);
CREATE INDEX idx_reviews_entity ON public.reviews USING btree (entity_type, entity_id);
CREATE INDEX idx_reviews_moderation ON public.reviews USING btree (moderation_status);
CREATE INDEX idx_service_requests_customer_id ON public.service_requests USING btree (customer_id);
CREATE INDEX idx_service_requests_status ON public.service_requests USING btree (request_status);
CREATE INDEX idx_service_requests_user_id ON public.service_requests USING btree (user_id);
CREATE INDEX idx_payments_customer_id ON public.payments USING btree (customer_id);
CREATE INDEX idx_payments_enrollment_id ON public.payments USING btree (enrollment_id);
CREATE INDEX idx_payments_order_id ON public.payments USING btree (order_id);
CREATE INDEX idx_payments_provider_checkout ON public.payments USING btree (provider_checkout_id);
CREATE INDEX idx_payments_provider_ref ON public.payments USING btree (provider_reference);
CREATE INDEX idx_payments_status ON public.payments USING btree (payment_status);
CREATE INDEX idx_payments_user_id ON public.payments USING btree (user_id);
CREATE UNIQUE INDEX uq_payments_idempotency_key ON public.payments USING btree (idempotency_key);
CREATE INDEX idx_live_access_logs_created ON public.live_access_logs USING btree (created_at);
CREATE INDEX idx_live_access_logs_decision ON public.live_access_logs USING btree (decision);
CREATE INDEX idx_live_access_logs_session ON public.live_access_logs USING btree (session_id);
CREATE INDEX idx_live_access_logs_user ON public.live_access_logs USING btree (user_id);
CREATE INDEX idx_live_attendance_course ON public.live_attendance USING btree (course_id);
CREATE INDEX idx_live_attendance_session ON public.live_attendance USING btree (session_id);
CREATE INDEX idx_live_attendance_user ON public.live_attendance USING btree (user_id);
CREATE INDEX idx_live_documents_course ON public.live_documents USING btree (course_id);
CREATE INDEX idx_live_documents_session ON public.live_documents USING btree (session_id);
CREATE INDEX idx_live_incidents_course ON public.live_incidents USING btree (course_id);
CREATE INDEX idx_live_incidents_created ON public.live_incidents USING btree (created_at);
CREATE INDEX idx_live_incidents_session ON public.live_incidents USING btree (session_id);
CREATE INDEX idx_live_incidents_severity ON public.live_incidents USING btree (severity);
CREATE INDEX idx_live_incidents_status ON public.live_incidents USING btree (status);
CREATE INDEX idx_live_invitations_course ON public.live_invitations USING btree (course_id);
CREATE INDEX idx_live_invitations_email ON public.live_invitations USING btree (invited_email);
CREATE INDEX idx_live_invitations_user ON public.live_invitations USING btree (user_id);
CREATE INDEX idx_live_messages_created ON public.live_messages USING btree (created_at);
CREATE INDEX idx_live_messages_session ON public.live_messages USING btree (session_id);
CREATE INDEX idx_live_participants_session ON public.live_participants USING btree (session_id);
CREATE INDEX idx_live_participants_status ON public.live_participants USING btree (connection_status);
CREATE INDEX idx_live_participants_user ON public.live_participants USING btree (user_id);
CREATE UNIQUE INDEX uq_live_participants_session_user ON public.live_participants USING btree (session_id, user_id);
CREATE INDEX idx_live_polls_session ON public.live_polls USING btree (session_id);
CREATE INDEX idx_live_questions_session ON public.live_questions USING btree (session_id);
CREATE INDEX idx_live_recordings_course ON public.live_recordings USING btree (course_id);
CREATE INDEX idx_live_recordings_session ON public.live_recordings USING btree (session_id);
CREATE INDEX idx_live_recordings_status ON public.live_recordings USING btree (status);
CREATE INDEX idx_fraud_alerts_payment ON public.fraud_alerts USING btree (payment_id);
CREATE INDEX idx_fraud_alerts_severity ON public.fraud_alerts USING btree (severity);
CREATE INDEX idx_fraud_alerts_status ON public.fraud_alerts USING btree (status);
CREATE INDEX idx_loyalty_tx_account ON public.loyalty_transactions USING btree (account_id);
CREATE INDEX idx_loyalty_tx_customer ON public.loyalty_transactions USING btree (customer_id);
CREATE INDEX idx_notif_dispatches_channel_status ON public.notification_dispatches USING btree (channel, status);
CREATE INDEX idx_notif_dispatches_customer ON public.notification_dispatches USING btree (customer_id);
CREATE INDEX idx_notif_dispatches_order ON public.notification_dispatches USING btree (order_id);
CREATE INDEX idx_payment_webhook_payment ON public.payment_webhook_events USING btree (payment_id);
CREATE INDEX idx_payment_webhook_status ON public.payment_webhook_events USING btree (processing_status);
CREATE UNIQUE INDEX uq_payment_webhook_provider_event ON public.payment_webhook_events USING btree (provider, event_key);
CREATE INDEX idx_refund_requests_payment ON public.refund_requests USING btree (payment_id);
CREATE INDEX idx_refund_requests_status ON public.refund_requests USING btree (status);
CREATE INDEX idx_invoices_customer ON public.invoices USING btree (customer_id);
CREATE INDEX idx_invoices_order ON public.invoices USING btree (order_id);
CREATE INDEX idx_invoices_payment ON public.invoices USING btree (payment_id);

COMMIT;

-- =============================================================================
-- Requête de contrôle (optionnelle — à exécuter après COMMIT dans Neon SQL Editor)
-- Résultat attendu : tables=69, pk=69, unique_cons=36, fk=176, seq=68, idx_total=268
-- =============================================================================
-- SELECT
--   (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r') AS tables,
--   (SELECT count(*) FROM pg_constraint con JOIN pg_namespace n ON n.oid=con.connamespace WHERE n.nspname='public' AND con.contype='p') AS pk,
--   (SELECT count(*) FROM pg_constraint con JOIN pg_namespace n ON n.oid=con.connamespace WHERE n.nspname='public' AND con.contype='u') AS unique_cons,
--   (SELECT count(*) FROM pg_constraint con JOIN pg_namespace n ON n.oid=con.connamespace WHERE n.nspname='public' AND con.contype='f') AS fk,
--   (SELECT count(*) FROM pg_sequences WHERE schemaname='public') AS seq,
--   (SELECT count(*) FROM pg_indexes WHERE schemaname='public') AS idx_total;
