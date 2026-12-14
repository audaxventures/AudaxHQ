-- Verclara — an optional company logo for each client, lead and partner,
-- shown in place of the coloured initials chip on list pages, record
-- headers, the dashboard and Billing. The file lives in the public
-- business-assets storage bucket under `${business_id}/companies/...`
-- (the same bucket and namespacing as the workspace's own logo), so a
-- workspace deletion still removes it.
--
-- Not breaking, purely additive — every record starts with no logo, which
-- shows the coloured initials exactly as before.
--
-- Run once: psql "$DATABASE_URL" -f migrations/059_company_logos.sql

alter table clients add column if not exists logo_path text;
alter table leads add column if not exists logo_path text;
alter table partners add column if not exists logo_path text;
