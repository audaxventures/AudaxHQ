-- Verclara — makes the "Ready to invoice" reminder threshold a per-workspace
-- setting (Settings → Invoicing) instead of a fixed 7 days. A work item that
-- has sat in Ready to invoice for at least this many days is highlighted on
-- the Billing page and flagged on the dashboard.
--
-- Not breaking, purely additive — every workspace starts at 7, the value
-- that was previously hardcoded.
--
-- Run once: psql "$DATABASE_URL" -f migrations/057_ready_to_invoice_nudge_days.sql

alter table businesses add column if not exists ready_to_invoice_nudge_days integer not null default 7
  check (ready_to_invoice_nudge_days between 1 and 90);
