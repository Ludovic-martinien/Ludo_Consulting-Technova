-- =============================================================================
-- REVERSIBLE ROLLBACK SCRIPT — LOT 1 (LUDO_CONSULTING - TECHOVA)
-- =============================================================================
-- Drops ONLY the additive tables and additive columns introduced in Lot 1.
-- Preserves all 48 pre-existing tables and their historical data.
-- Run inside a transaction ONLY if reverting Lot 1 before Lot 2+ data exists.
-- =============================================================================

BEGIN;

-- 1. Drop additive foreign-key columns added to existing tables
ALTER TABLE "site_settings"
  DROP COLUMN IF EXISTS "saspay_display_enabled",
  DROP COLUMN IF EXISTS "tax_rate_bps",
  DROP COLUMN IF EXISTS "receipt_prefix",
  DROP COLUMN IF EXISTS "invoice_prefix",
  DROP COLUMN IF EXISTS "admin_alert_email",
  DROP COLUMN IF EXISTS "admin_alert_whatsapp",
  DROP COLUMN IF EXISTS "email_notifications_enabled",
  DROP COLUMN IF EXISTS "whatsapp_notifications_enabled";

ALTER TABLE "services"
  DROP COLUMN IF EXISTS "promo_ends_at",
  DROP COLUMN IF EXISTS "promo_starts_at",
  DROP COLUMN IF EXISTS "promo_price",
  DROP COLUMN IF EXISTS "compare_at_price",
  DROP COLUMN IF EXISTS "base_price";

ALTER TABLE "courses"
  DROP COLUMN IF EXISTS "promo_ends_at",
  DROP COLUMN IF EXISTS "promo_starts_at",
  DROP COLUMN IF EXISTS "promo_price",
  DROP COLUMN IF EXISTS "compare_at_price";

ALTER TABLE "products"
  DROP COLUMN IF EXISTS "promo_ends_at",
  DROP COLUMN IF EXISTS "promo_starts_at",
  DROP COLUMN IF EXISTS "promo_price",
  DROP COLUMN IF EXISTS "compare_at_price";

ALTER TABLE "contact_messages"
  DROP COLUMN IF EXISTS "attachments",
  DROP COLUMN IF EXISTS "channel",
  DROP COLUMN IF EXISTS "customer_id";

ALTER TABLE "service_requests"
  DROP COLUMN IF EXISTS "attachments",
  DROP COLUMN IF EXISTS "converted_order_id",
  DROP COLUMN IF EXISTS "assigned_agent_id",
  DROP COLUMN IF EXISTS "channel",
  DROP COLUMN IF EXISTS "customer_id";

ALTER TABLE "enrollments"
  DROP COLUMN IF EXISTS "assigned_agent_id",
  DROP COLUMN IF EXISTS "attachments",
  DROP COLUMN IF EXISTS "balance_due",
  DROP COLUMN IF EXISTS "paid_amount",
  DROP COLUMN IF EXISTS "coupon_code",
  DROP COLUMN IF EXISTS "discount_amount",
  DROP COLUMN IF EXISTS "channel",
  DROP COLUMN IF EXISTS "customer_id";

ALTER TABLE "payments"
  DROP COLUMN IF EXISTS "proof_file_id",
  DROP COLUMN IF EXISTS "reconciliation_status",
  DROP COLUMN IF EXISTS "recorded_by_agent_id",
  DROP COLUMN IF EXISTS "verified_at",
  DROP COLUMN IF EXISTS "idempotency_key",
  DROP COLUMN IF EXISTS "provider_environment",
  DROP COLUMN IF EXISTS "provider_status_raw",
  DROP COLUMN IF EXISTS "provider_checkout_url",
  DROP COLUMN IF EXISTS "provider_checkout_id",
  DROP COLUMN IF EXISTS "provider_reference",
  DROP COLUMN IF EXISTS "normalized_status",
  DROP COLUMN IF EXISTS "payment_kind",
  DROP COLUMN IF EXISTS "customer_id";

ALTER TABLE "order_items"
  DROP COLUMN IF EXISTS "item_title",
  DROP COLUMN IF EXISTS "bundle_id",
  DROP COLUMN IF EXISTS "service_id",
  DROP COLUMN IF EXISTS "course_id",
  DROP COLUMN IF EXISTS "item_type";

ALTER TABLE "orders"
  DROP COLUMN IF EXISTS "closed_at",
  DROP COLUMN IF EXISTS "attachments",
  DROP COLUMN IF EXISTS "is_pos_sale",
  DROP COLUMN IF EXISTS "assigned_agent_id",
  DROP COLUMN IF EXISTS "loyalty_discount_amount",
  DROP COLUMN IF EXISTS "loyalty_points_used",
  DROP COLUMN IF EXISTS "coupon_code",
  DROP COLUMN IF EXISTS "coupon_id",
  DROP COLUMN IF EXISTS "balance_due",
  DROP COLUMN IF EXISTS "paid_amount",
  DROP COLUMN IF EXISTS "tax_amount",
  DROP COLUMN IF EXISTS "discount_amount",
  DROP COLUMN IF EXISTS "fulfillment_status",
  DROP COLUMN IF EXISTS "channel",
  DROP COLUMN IF EXISTS "customer_id";

-- 2. Drop ONLY the 21 new Lot 1 tables (reverse dependency order)
DROP TABLE IF EXISTS "referrals" CASCADE;
DROP TABLE IF EXISTS "loyalty_transactions" CASCADE;
DROP TABLE IF EXISTS "loyalty_accounts" CASCADE;
DROP TABLE IF EXISTS "loyalty_settings" CASCADE;
DROP TABLE IF EXISTS "reviews" CASCADE;
DROP TABLE IF EXISTS "price_history" CASCADE;
DROP TABLE IF EXISTS "bundle_items" CASCADE;
DROP TABLE IF EXISTS "bundles" CASCADE;
DROP TABLE IF EXISTS "coupon_redemptions" CASCADE;
DROP TABLE IF EXISTS "coupons" CASCADE;
DROP TABLE IF EXISTS "notification_dispatches" CASCADE;
DROP TABLE IF EXISTS "invoices" CASCADE;
DROP TABLE IF EXISTS "refund_requests" CASCADE;
DROP TABLE IF EXISTS "payment_reconciliations" CASCADE;
DROP TABLE IF EXISTS "payment_webhook_events" CASCADE;
DROP TABLE IF EXISTS "form_drafts" CASCADE;
DROP TABLE IF EXISTS "stored_file_blobs" CASCADE;
DROP TABLE IF EXISTS "stored_files" CASCADE;
DROP TABLE IF EXISTS "customer_merge_logs" CASCADE;
DROP TABLE IF EXISTS "customer_interactions" CASCADE;
DROP TABLE IF EXISTS "customers" CASCADE;

-- 3. Restore NOT NULL only if no NULL rows exist (safe conditional check)
-- ALTER TABLE "orders" ALTER COLUMN "user_id" SET NOT NULL;
-- ALTER TABLE "order_items" ALTER COLUMN "product_id" SET NOT NULL;
-- ALTER TABLE "payments" ALTER COLUMN "user_id" SET NOT NULL;

COMMIT;
