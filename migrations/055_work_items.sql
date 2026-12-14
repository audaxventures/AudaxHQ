-- Verclara — Billing rework, phase 1: turns the per-client invoice list into
-- a simple "work items to bill" tracker. Each row in `invoices` is now
-- presented in the UI as a work item: what the work is, hourly vs project,
-- estimated hours, billable hours, rate, and whether it's been billed yet.
--
-- 1. A new READY_TO_INVOICE status sits between NOT_INVOICED (shown in the
--    UI as "In progress") and INVOICED. It's the "remember to bill this"
--    reminder state. Like NOT_INVOICED it is NOT revenue — every revenue
--    query counts only INVOICED and PAID (see src/lib/types.ts
--    BILLED_INVOICE_STATUSES).
-- 2. estimated_hours: how long the work is expected to take, so billable
--    hours can be compared against it.
-- 3. invoice_ref: optional pointer to the invoice in the accounting
--    software (e.g. "INV-1042") once it's been billed there.
--
-- Not breaking, purely additive — no existing rows, columns, or status
-- values change. PAID stays available as an optional final step.
--
-- Run once: psql "$DATABASE_URL" -f migrations/055_work_items.sql
-- (ADD VALUE can't run inside an explicit transaction block on older
-- Postgres versions; psql -f runs each statement on its own, which is fine.)

alter type invoice_status add value if not exists 'READY_TO_INVOICE' before 'INVOICED';

alter table invoices add column if not exists estimated_hours numeric(8, 2);
alter table invoices add column if not exists invoice_ref text;
