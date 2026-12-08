# Backend security evidence — SOP gate gaps, track be (T1, T2)

Skill: backend-security-review (Bug tier gate, track `be`, branch `bugfix/sop-gate-gaps`)
Scope: apps/api (diff `432457f14..92be3a41f`): `src/test/arch/` S1 checker and baseline, `scripts/conventions/r002-log-activity.ts`, root `scripts/check-security-quality.ts` (BSEC005), `src/worker.ts` and `src/config/queue.ts` (example queue removed), `inventory/fg/import/bulk/bulk.upsert.ts`, eleven list services (outlet, warehouse, master unit, charge category, FG category, master user, user, integration client, division, stock condition, FG reject), `inventory/issuance/rm/issuance.service.ts`, and their tests.
Findings: none.
Remediation: none needed.
Re-review: `bun run check:security -- --base de30ccbe7 --head HEAD` → `security-quality: PASS (57 changed files, 2 security scope(s))`.
Status: PASS

## Security Review — SOP gate gaps (be)

Routes reviewed: 0 new or changed. No route, controller, request schema, permission key, or response shape changed.
The list services keep their routes, `requirePerm` keys, and `z.enum` sort whitelists; only a unique tie-break column joins the `orderBy`.

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)

- Idempotency: n/a — no endpoint posts stock, money, or a document in this diff; the bulk FG writer keeps its import-id idempotency.
- Race conditions: not found — checked the bulk FG slug path: one read of taken slugs inside the caller's transaction, `reservedSlugs` still guards duplicates within the batch, and the unique `finish_goods.slug` constraint stays the final guard.
- N+1: found and fixed — `bulk.upsert.ts` read the taken slugs once per new code row (D09, L145); now one read per batch (`bulk-upsert.slug.test.ts`).
- A01 Access control / API1 / API5 / API7: not found — no route or permission change; BSEC001 scan below.
- A02 Misconfiguration / API8: not found — the worker drops the example queue, which logged raw `job.data` (J06); no config or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no crypto, token, or password code touched.
- A05 Injection: not found — no raw SQL added; `orderBy` columns stay code constants or `z.enum` values (D05).
- A06 Insecure design / API6: not found — no new business flow.
- A07 Authentication / API2: n/a — no auth code touched.
- A08 Data integrity: improved — RM issuance totals sum `Decimal` values instead of floats (D07, S12); the conversion to `number` happens once per response value, as before.
- A09 Logging and alerting: not found — R002 now follows factory handlers and reports an unresolvable one; all factory handlers on staging call `logActivity` (`check:conventions` 0 errors).
- A10 Exceptional conditions: not found — the bulk writer throws a plain `Error` (worker path, E05) only if the slug helper breaks its one-slug-per-name contract.
- API3 Object properties: n/a — no response field added or removed.
- API4 Resource consumption: not found — list `take` maxima and `withListWindow` unchanged; the extra tie-break column uses existing unique indexes (`slug`, `email`, `code`, `document_number`).
- API9 Inventory: not found — the removed queue had no route and no producer.
- API10 Third-party APIs: n/a — no outbound call touched.

### ✅ Checked, no issue

- Authorization: no route change; the gate gaps closed in T1 (S1, R002, BSEC005) make later violations fail.
- SQL and N+1: no `$queryRawUnsafe`; the D09 hit fixed; dynamic sort keys still from whitelists.
- Fraud and integrity: no stock, money, or document posting path changed; decimal sums fix a float drift in a read model.

### Abuse-case walk

No mutating endpoint is in scope. The bulk FG writer runs in the import worker behind the unchanged `execute` route (`requirePerm`, idempotent import id).

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| (none changed) | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
