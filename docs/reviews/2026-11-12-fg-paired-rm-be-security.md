# Security review — FG paired RM link (be track)

Plan: `docs/plans/2026-11-11-fg-paired-rm-link.md`, tasks T1–T7 (T2a, T2b included).
Diff: `git diff 85391a71..739d3a35 -- apps/api packages/shared` (merges of `main` excluded from the review scope).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api (inventory/fg paired-rm route, controller, service; inventory/fg service update and import; inventory/rm service update, list filters, Others bulk action, and import; inventory/shared pair-invariant and rm-write; lib/prisma-errors; scripts/backfill-paired-rm.ts; migration 20261112090000_fg_rm_pair_invariant; tests)
Skill: backend-security-review
Findings: F1 low (A10, D03), F2 low (D14, J05), F3 low (D13), F4 info (S11). No high or medium finding. `bun run check:security`: 0 BSEC findings.
Remediation: F1 fixed in the next commit (`{ maxWait: 5_000, timeout: 15_000 }` on the pair service, FG update, and RM update transactions). F2, F3 accepted as risks and F4 kept by design (user decision at the gate, 2026-11-12).
Re-review: the F1 diff changes only the transaction options of three `$transaction` calls; no new query, lock, route, or response field. `tsc --noEmit` and `bun test src/test/inventory/` (1285 pass) after the fix. No new test for F1: a held-lock test that waits for the timeout makes the suite slow (same as fg-trash-paired-rm F2).
Status: PASS

Routes reviewed: `fg.route.ts` 14 registrations, `paired-rm.route.ts` 1, `rm.route.ts` 13, `fg/import/import.route.ts` 4, `rm/import/import.route.ts` 4. Each registration has `requirePerm` as its first middleware.
New route: `POST /api/app/inventory/fg/:slug/paired-rm` — `requirePerm(inventory:fg:write)`, then `bodyLimit` 4 KiB, `validate("param")`, `validate("json", RequestFGPairedRmSchema)` (strict). The controller also checks `inventory:rm:write`, `forecast:recipe:write`, and `inventory:rm:read` in mode `EXISTING`.
Changed behavior on existing routes: `PATCH /inventory/fg/:slug`, `PUT /inventory/rm/:slug`, `PATCH /inventory/rm/forecast-eligibility`, both import executes (422 or a skipped row for a pair change), `GET /inventory/rm` (optional `paired`, exact `barcode`).

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`inventory/fg/paired-rm/paired-rm.service.ts:47`, `fg/fg.service.ts` `update`, `rm/rm.service.ts` `update` — the transactions use the Prisma defaults (`maxWait` 2 s, `timeout` 5 s) (A10, D03).**
   Risk: these paths now wait for the pair row locks (FG → RM). A recipe import, a Prodev write, or a PO approve that holds one of those rows for more than 5 s ends the request with P2028, which answers 500, not 409. Nothing partial is written.
   Proposed fix: `{ maxWait: 5_000, timeout: 15_000 }` on the three transactions, as `fg.service.ts` `softDelete` and `restore` do (fg-trash-paired-rm security F2).
   Disposition: accepted, fixed (user decision 2026-11-12).

2. **`inventory/rm/import/bulk/bulk.upsert.ts`, `fg/import/bulk/bulk.upsert.ts` — a chunk can deadlock with a PO submit or approve (RM → FG) (D14, J05).**
   Risk: Postgres aborts one transaction. The import chunk rolls back as a whole; BullMQ retries the job (`attempts: 3`). No partial write. The same order conflict exists for FG trash (L061, README D14 row).
   Proposed fix: none. Accept and keep the README D14 row.
   Disposition: accepted as a risk (user decision 2026-11-12).

3. **`apps/api/prisma/seed.ts:201` — the seed upserts RM `unit_id` and `is_others` without the pair rule (D13).**
   Risk: a seed run on a database where a seeded RM is paired to an FG of another unit stops with `check_violation`. Development and test databases only; the seed guard needs `SEED_TARGET_DB`.
   Proposed fix: none in this branch. Accept; the trigger message names the pair.
   Disposition: accepted as a risk (user decision 2026-11-12).

4. **Info — the pair POST has no `idempotency_key` (S11).**
   The action writes master data, not stock, money, or a document. A replay answers 409 `FG_ALREADY_PAIRED`, and two parallel creates leave one RM (AB13, `paired-rm.service.test.ts`). By design.
   Disposition: no change.

## Coverage (owasp.md)

- Idempotency: not found — master data action; replay 409 and a parallel create test (AB13). F4 info.
- Race conditions: not found — FG → RM lock protocol (P13) in the pair service, FG edit, RM edit, both imports, and the backfill; the trigger reads the other row `FOR SHARE`; held-lock tests in `pair-invariant.shared.test.ts`, `pair-invariant.writers.test.ts`, `paired-rm.service.test.ts`, and the migration test. F1, F2 are timeout and deadlock outcomes, not lost updates.
- N+1: not found — one query per file for the import previews, `IN` lists per chunk for the import locks, one query for the Others bulk check, no await over rows.
- A01 Access control / API1 / API5: not found — every route gated; the conditional keys of the pair route have one 403 test each; no owner-scoped data (ERP master data has no tenant, S09).
- A02 Misconfiguration / API8: not found — no config, CORS, or header change; no new env.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, key, or secret change.
- A05 Injection / API10: not found — tagged templates and `Prisma.join` only; the activity log strips control characters (S26, AB19); no outbound call.
- A06 Insecure design / API6: not found — abuse cases AB10–AB22 have tests; the QC one-to-one handover is protected by P11.
- A07 Authentication / API2: not found — the route uses the app token chain; 401 test.
- A08 Data integrity: not found — the constraint trigger backs P11 (D13); the migration refuses to run on broken pairs (P15); the RM sheet sync runs after commit.
- A09 Logging: not found — `logActivity` on the pair POST; no secret in the log text.
- A10 Exceptional conditions: found — F1.
- API3 Object properties: not found — the request is strict; the actor comes from the token; `RM_BARCODE_TAKEN` details only with `inventory:rm:read` (H04, AB18).
- API4 Resource consumption: not found — 4 KiB body limit, `rm_slug` max 255, `barcode` max 50, `take` capped.
- API7 SSRF: n/a — no URL input.
- API9 Inventory: not found — the route is listed in `docs/modules/inventory/fg/api.md`; Postman in T11.

## ✅ Checked, no issue

- Authorization: 36 registrations in the five route files, all gated; the new route has 401 and four 403 tests (`paired-rm.routes.test.ts`).
- SQL: no `$queryRawUnsafe`; every raw query is a tagged template; the trigger SQL has no dynamic SQL.
- Input: strict body, `bodyLimit` 413 test, query keys validated (422 for a long barcode).
- Data exposure: response is `ResponseFGSchema`; `is_paired` reaches only RM readers (RM list key).
- Fraud and integrity: server computes the new RM (name, unit, barcode) from the locked FG; the client sends only a mode and an RM slug (S10).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /inventory/fg/:slug/paired-rm | ok: strict body, extra field 422 (AB11) | ok: 409, one RM (AB13) | ok: 403 per key (AB10) | n/a: no owner scope | n/a | n/a | ok: control characters removed from the log (AB19) |
| PATCH /inventory/fg/:slug (unit) | ok: 422 PAIR_UNIT_LOCKED | ok: parallel edits refused (AB20) | unchanged key | n/a | n/a | n/a | n/a |
| PUT /inventory/rm/:slug (unit, Others) | ok: 422 PAIR_UNIT_LOCKED | ok (AB20) | unchanged key | n/a | n/a | n/a | n/a |
| PATCH /inventory/rm/forecast-eligibility | ok: whole batch 422 (AB21) | ok | unchanged key | n/a | n/a | n/a | n/a |
| FG and RM import execute | ok: row skipped (AB17) | ok: BullMQ `jobId = import_id` | unchanged key | n/a | n/a | n/a | unchanged CSV handling |
