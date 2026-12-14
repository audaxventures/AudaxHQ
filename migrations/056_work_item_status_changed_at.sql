-- Verclara — Billing phase 2: records when a work item's status last
-- changed, so items left sitting in "Ready to invoice" can be flagged
-- ("ready for 9 days") on the Billing page, the dashboard, and the Daily
-- Brief. Existing rows stay null and fall back to created_at.
--
-- Not breaking, purely additive.
--
-- Run once: psql "$DATABASE_URL" -f migrations/056_work_item_status_changed_at.sql

alter table invoices add column if not exists status_changed_at timestamptz;
