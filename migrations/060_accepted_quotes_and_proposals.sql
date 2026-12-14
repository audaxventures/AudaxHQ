-- Verclara — Billing, phase 4: accepted quotes waiting to start, and proposal
-- documents on quotes.
--
-- 1. A new ACCEPTED status ("Accepted — not started") between the quote
--    statuses and NOT_INVOICED ("In progress"). A client can say yes to a
--    quote long before the work begins (they want to wait, scheduling, ...);
--    this keeps that work out of In progress until it actually starts:
--
--      Quote sent → Accepted (queued) → In progress → Ready to invoice → Invoiced → Paid
--
--    Accepting stamps quote_decided_date and snapshots quoted_amount /
--    quoted_hours, exactly as accepting straight into In progress already
--    did. Like the quote statuses it is neither revenue nor unbilled work:
--    revenue still counts only INVOICED and PAID, and the "to bill" figures
--    only NOT_INVOICED and READY_TO_INVOICE.
-- 2. proposal_file_name / proposal_file_path / proposal_file_size: one
--    optional proposal document attached to a work item (usually a quote).
--    The file lives in the private client-documents Supabase bucket under
--    businessId/clientId/proposals/..., so deleting the client sweeps it up
--    with the rest of its files. Kept on the work item rather than in the
--    documents table on purpose: billing is owner-only, and the client's
--    Uploads tab is visible to team members with access to that client.
--
-- Not breaking, purely additive.
--
-- Run once: psql "$DATABASE_URL" -f migrations/060_accepted_quotes_and_proposals.sql
-- (ADD VALUE can't run inside an explicit transaction block on older
-- Postgres versions; psql -f runs each statement on its own, which is fine.)

alter type invoice_status add value if not exists 'ACCEPTED' before 'NOT_INVOICED';

alter table invoices add column if not exists proposal_file_name text;
alter table invoices add column if not exists proposal_file_path text;
alter table invoices add column if not exists proposal_file_size bigint;
