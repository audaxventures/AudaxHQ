-- Verclara — Billing, phase 3: quoted / proposed work.
--
-- A quote is an early stage of a billing work item (a row of `invoices`), so
-- accepting one is a status change rather than a copy:
--
--   Draft quote → Quote sent → (accepted) In progress → Ready to invoice → Invoiced → Paid
--                            ↘ Declined / Expired
--
-- 1. Four new statuses, ordered before NOT_INVOICED. None of them is revenue
--    or unbilled work: revenue still counts only INVOICED and PAID, and the
--    "to bill" figures only NOT_INVOICED and READY_TO_INVOICE.
-- 2. quote_sent_date / quote_valid_until: when the quote went out, and the
--    optional date it's good until.
-- 3. quote_decided_date: when the client accepted, declined, or it expired.
-- 4. quoted_amount / quoted_hours: a snapshot of what was quoted, taken at
--    the moment of acceptance, so billed work can be compared to the quote.
-- 5. businesses.quote_follow_up_days: a sent quote with no answer after this
--    many days is flagged (Settings → Invoicing). Default 7.
--
-- Not breaking, purely additive — no existing rows, columns, or status
-- values change.
--
-- Run once: psql "$DATABASE_URL" -f migrations/058_quotes.sql
-- (ADD VALUE can't run inside an explicit transaction block on older
-- Postgres versions; psql -f runs each statement on its own, which is fine.)

alter type invoice_status add value if not exists 'QUOTE_DRAFT' before 'NOT_INVOICED';
alter type invoice_status add value if not exists 'QUOTE_SENT' before 'NOT_INVOICED';
alter type invoice_status add value if not exists 'QUOTE_DECLINED' before 'NOT_INVOICED';
alter type invoice_status add value if not exists 'QUOTE_EXPIRED' before 'NOT_INVOICED';

alter table invoices add column if not exists quote_sent_date date;
alter table invoices add column if not exists quote_valid_until date;
alter table invoices add column if not exists quote_decided_date date;
alter table invoices add column if not exists quoted_amount numeric(12, 2);
alter table invoices add column if not exists quoted_hours numeric(8, 2);

alter table businesses add column if not exists quote_follow_up_days integer not null default 7
  check (quote_follow_up_days between 1 and 90);
