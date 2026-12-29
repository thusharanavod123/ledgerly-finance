# Ledgerly Finance

Management reporting for service businesses. Owners and finance staff can track delivered work, collection, bills and monthly results in separate company workspaces. This is not a bank ledger, tax or payroll system.

## Run locally

Use Node 24 and npm 11. Run from the repository root.

1. Run `npm ci`. Copy `.env.example` to `.env.local` with `Copy-Item .env.example .env.local` on Windows.
2. For a disposable local Supabase stack, start Docker Desktop, run `npx supabase init` once, then `npx supabase start`. The CLI applies the migration on first initialization. If the database already exists, use `npx supabase migration up --local`. Use `npx supabase status` to obtain local connection details. See [local development](https://supabase.com/docs/guides/local-development/cli/getting-started).
3. Alternatively create a fresh Supabase project and run [the migration](supabase/migrations/202612290001_ledger.sql) once as postgres in SQL Editor. Leave the ledger schema outside the Data API exposed schemas. The migration creates a private receipts bucket and read policy. Do not add public policies.
4. Set the variables below. Configure Auth email sign-in, Site URL and allowed redirect URL for http://localhost:3000/ and your eventual HTTPS origin. Configure mail delivery for confirmation and recovery in production. Local Supabase captures Auth mail in its development inbox.
5. Run `npm run dev`, open http://localhost:3000, sign up, confirm your email if prompted and create a workspace. Team creates email-bound staff links valid for seven days. Share manually through a private channel. No invitation email is sent. After verification reopen the original link if needed.
6. Optional fictional seed for an isolated development project only. Create demo@example.test in Auth then apply `supabase/seed.sql` once in SQL Editor. It skips a missing account. Never run this on a customer project.

| Variable | Value |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | Project API URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Publishable or anonymous client key |
| DATABASE_URL | Server only. Postgres owner connection URI with escaped password, direct or Supabase pooler, TLS for hosted databases |
| SUPABASE_SERVICE_ROLE_KEY | Server only. Storage service key for private upload, authorized viewing and scanning |
| OPENAI_API_KEY | Optional server-only key. Omit for manual review and calculated explanations |
| SCAN_MODEL, REPORT_MODEL | Optional Responses API model IDs, default gpt-4.1-mini. Verify access and structured output support, including image and PDF input for scans |

## Architecture and controls

Next.js App Router, TypeScript, Tailwind, adapted shadcn/ui button and Recharts. The public shell contains no company data. Supabase JS handles the browser session. POST /api validates the bearer with Auth getUser and requires confirmed email. The active workspace selector passes an untrusted candidate ID. The server checks membership and owner role within a transaction on every scoped operation, including file retrieval. Profiles and invite acceptance use verified identity. Company creation adds the first owner and a walk-in customer atomically. Removing owners is disabled.

The postgres connection is privileged and bypasses RLS. Keep it exclusively on the server. Server queries constrain company, use composite keys, and set the audit actor locally. RLS supplies an additional boundary for authenticated database reads. Ordinary clients have no ledger write grants. Membership removal prevents subsequent reads. Refresh to clear previously displayed data. Signed attachment URLs remain bearer capabilities for up to 90 seconds. Storage paths are company UUID / attachment UUID. Audit triggers save before and after rows in the same transaction. Settings shows the latest 100 changes. Restrict operator access to audit data and backups.

- Customer archive keeps invoice history. Finalize only delivered work. Invoice dates determine revenue. Drafts and voids contribute nothing. Reverse payments with reasons, void the invoice, then use Create replacement to link a new draft. Reversal corrects the ledger only.
- Payments use request UUIDs, company transaction locks and invoice row locks. Active payments cannot exceed the invoice. They count toward collections on payment date. Current unpaid amounts and overdue amounts use all dates and the company's local calendar. Overdue starts the day after due date.
- Active expense dates determine spending regardless of payment. Expense edits are audited. Currency locks after the first expense or invoice. Nine supported currencies have two decimals. Whole quantities multiply integer unit prices in minor units. Reject extra decimal places, sum exact lines, round displayed margin to hundredths of a percentage point with ties away from zero. Chart geometry uses numbers for display only.
- Profit equals recorded revenue less expenses. Zero revenue leaves margin unavailable. A partial month compares through the same day capped at previous month end. Completed periods compare entire months. New categories and changes of at least 25% prompt review. Missing entries cannot establish inactivity.
- Owner CSV exports use the selected month for invoice, payment, expense or summary dates. Current balances are labeled as of today. Expense search and category filters also apply. Quoting and formula guards are in lib/domain.ts.

## AI and documents

A user selects a document before any provider call. Maximum 3,000,000 bytes, 20 MP JPEG or PNG decoded by Sharp, or 1–5 unencrypted PDF pages parsed by pdf-lib. Set an ingress body limit of 3.2 MB including multipart overhead. Type validation is not malware scanning. Treat documents as untrusted and add quarantine scanning before accepting files from unknown parties. If PDF embedding is blocked, open the original with the short-lived link.

Scan sends only the selected document to OpenAI. It has no tools. Review missing values, supplier, currency, duplicate candidates and printed final total. Resolve mismatches manually without FX conversion. Subtotal and tax are checks only. Matching hashes or supplier plus document number or date and amount flag candidates. Reviewed attachments have a unique expense link. Failed scans allow manual entry. No automatic expense writes.

Explain my month uses a server-computed versioned snapshot. Only calculated text and review IDs go to the provider. The model prioritizes review IDs, while code renders summary, changes, contributors, balances and limitations from approved facts. This constrained design prevents free-form numerical claims. Invalid references or outages yield a calculated report. Cached provider results match the snapshot. Changes or a new as-of date invalidate it on reload. See [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [PDF inputs](https://developers.openai.com/api/docs/guides/pdf-files).

The default company allowance is 50 attempts per database calendar month, adjustable to 0–500. Each user gets five attempts per rolling minute across companies. The server reserves usage before calling, records available token metadata and limits concurrent duplicate work for 60 seconds. Provider timeout is 25 seconds with zero automatic retries. Explicit retries can consume quota. No dollar estimates. Review provider data handling before enabling.

## Verification

- `npm run check`, `npm test`, `npm run build`.
- `npx playwright install chromium` then `npm run e2e`. Stop any other dev server for this checkout. Ports 3123, 55377 and 55378 must be free. The test uses an in-memory PGlite instance, isolated local Auth and Storage substitutes and a preloaded fake provider. Never deploy these test servers. Windows with installed Chrome can set `$env:LOCAL_CHROME='1'`.
- For actual Supabase verification on a disposable local stack only, set local values in .env.local then run `node --env-file=.env.local -e "process.env.RUN_LOCAL_SUPABASE='1';process.argv=['node','vitest','run','tests/live.test.ts'];import('./node_modules/vitest/vitest.mjs')"` or export those variables and RUN_LOCAL_SUPABASE=1 before npm test. This creates two test accounts, companies, records and an attachment and leaves them for inspection. Checks invitation expiry, private object policies, concurrent payments and revocation. Embedded PostgreSQL serializes queries and cannot prove independent connection races.

## Deployment and recovery

1. Apply versioned migrations to staging and run acceptance checks first. Configure a separate production Supabase project, Auth redirects and SMTP. Keep local seeds and test scripts out of production.
2. Deploy to a Node 24 host with network access to Postgres, Supabase and optionally OpenAI. Set public variables before build and secrets in the runtime vault. Run `npm ci`, `npm run build`, `npm start`. Require HTTPS, appropriate pool capacity, request size controls and at least 60 seconds for scans. Rebuild if public keys change.
3. Smoke-test sign-in, recovery, role boundaries, private uploads and totals with authorized test records. Monitor database connections, request errors, upload failures, usage and stale jobs. Never log bearer values or documents.
4. No backup configuration or hosting plan has been verified. In Database → Backups document available restore points, retention and whether point-in-time recovery is purchased. If unavailable, schedule encrypted off-site logical dumps including ledger data and schema with an appropriate Auth recovery plan. Record actual recovery point and downtime objectives. Changes after the newest usable copy can be lost. See [Supabase backup scope](https://supabase.com/docs/guides/platform/backups).
5. Back up receipt bytes separately using authenticated Storage downloads to encrypted versioned storage with independent credentials. Keep manifests with object keys, hashes and timestamps aligned to database restore points. Database backups cover metadata, not object bytes. CSV files omit permissions, history and documents.
6. To restore, suspend writes, preserve the damaged state, restore to an isolated environment from a selected database recovery point, recover Auth identities and grants, then restore private files to matching paths through Storage. Reconcile hashes, row counts, customer balances, audit history and sample monthly totals. Check RLS with two accounts, invalidate old links and sessions as needed, reconnect the app and resume writes after verification. Rehearse periodically and record actual recovery time.

## Limits

Designed for small workspaces. Reads currently load the authorized workspace in full and paginate expenses in the browser. Reload for changes by other users. Use server pagination and incremental aggregates before large imports. No ownership transfer, automatic invitation delivery, bank reconciliation, tax engine, inventory or payment processing. The browser suite does not verify real email or provider behavior. A failed storage/database transaction may leave an orphaned object requiring operator reconciliation.
