# Security review: Purchase flow simplify, BE track (T7–T9)

Reviewer: Claude Sonnet 5.5 (building session, self-review). Commits: `aa04a230f` (T7), `1ec17da6f` (T8), `1be24470c` (T9).
Routes reviewed: 4 new or changed.

- `GET /purchase/po/settings/approval-policy` — category read or `system:settings:manage`.
- `PUT /purchase/po/settings/approval-policy` — `system:settings:manage`, `forbidActAs`, `validate("json")`.
- `POST /purchase/po/:slug/submit` — behavior change only (policy lock, revision check).
- `GET /purchase/po/candidates/ready` and `GET /purchase/po` (scopes `open` and `all`, supplier-name search).

## Findings

None at 🔴 or 🟡 severity that blocks. Two 🟢 notes:

1. 🟢 `candidates/ready.service.ts` searches `raw_materials.name`, `barcode`, and `slug` with `ILIKE`. `raw_materials` has no trigram index (S22). The query is bounded: the month, year, and `APPROVED` filters run first through `rm_work_orders(year, month, status)`, search is at most 100 characters, and `take` is at most 100. Accepted. Add an index only when a month holds many thousand work orders.
2. 🟢 `purchase_order_approval_policy_changes` has no database trigger that blocks UPDATE or DELETE (S17). No code path updates or deletes it. The migration CHECK constraints guard the mode change and a non-blank reason. A trigger is a contract change for ARC; not done here.

## Policy writes (S01, S02, S05, S10, S11, S14, D12–D14, BR16, BR17, BR22)

| Check | Result | Evidence |
|---|---|---|
| Gate on the write route | `requirePerm(system:settings:manage)` first; 401 and 403 tests (buyer with order keys gets 403, mode and history unchanged) | `approval-policy.routes.test.ts` |
| Act-as | `forbidActAs` after the permission check | route file |
| Actor and timestamps | Actor id and email come from the token (`c.get("user")`), reason is trimmed, revision and timestamps are server-set | `settings.service.ts` |
| Input | Strict schema: boolean mode, revision regex, trimmed reason 1–500 characters; blank, missing, long, malformed, and unknown fields return 400 and write nothing | tests AC34 |
| Lost update | Exclusive transaction advisory lock, then compare `expected_revision`; two parallel writes on one revision give one 200 and one 409 | test "serializes two writes" |
| Same mode | No row, no history, no activity log | test "same mode" |
| Atomicity | Policy row and history row commit in one transaction; the activity log follows success in the controller and carries no reason text | test "saves the mode" |
| Rollout gate | `PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED` default false (tested in a subprocess); writes answer 503 `PURCHASE_APPROVAL_POLICY_WRITES_DISABLED`; reads keep working | tests |
| Pending POs | Status and version unchanged after a mode change (BR17) | test AC22 |

## Status integrity on submit (S11, S14, D12, D14, BR13, BR17–BR19)

- Lock order: shared policy lock, then PO row lock, then the existing locks. Writers take the same key exclusively and take no PO lock, so no cycle exists. A held-lock test proves both directions: a submit waits for a write in flight, and a write waits for a submit in flight.
- Replay is checked before the revision check. The revision joins the request hash only when sent, so legacy hashes stay valid. The same key with another revision is 409 `IDEMPOTENCY_CONFLICT`.
- A stale or missing revision after the first runtime change returns 409 `STALE_PURCHASE_APPROVAL_POLICY_REVISION` before any status, approval, change, or decision row exists. Tested in both directions (on→off, off→on).
- The direct-publish path still requires the category publish key (403 test with the persisted mode).
- `approve` and `request-correction` are unchanged. A pending PO stays decidable after the mode turns off (AC17 test).

## Category scope (S05, S22, D10, BR20, AB4)

- `GET /candidates/ready`: scope is applied in SQL to both the row query and the count. A category the user cannot read returns 403. Without `category`, only readable categories count. Tests cover local-only, local+import, all, explicit category, and fragrance supplier with `IMPORT` source.
- `take` ≤ 100, `page` ≤ 10 000, `search` ≤ 100, strict schema. The `%`, `_`, and `\` characters are escaped. SQL uses tagged templates only.
- PO list: the new scopes keep the existing category join. The pending filter hides a PO of another category in rows and count (AC26 test). Supplier-name search resolves supplier ids with the restored trigram index and probes `purchase_orders.supplier_id`; the category filter still applies afterward (see the O7 correction).
- Legacy defaults are tested unchanged: no scope excludes DRAFT and PENDING_APPROVAL; `scope=draft` keeps both.

## O7 correction: supplier-name search query shape (S22, D04, D05, D10)

O7 found that the T9 `UNION ... JOIN suppliers` branch made the planner scan all `purchase_orders` rows for a selective search (migration plan test, `Seq Scan` 20,000 rows). Fix in `po.service.ts` `list()`:

- A first query resolves matching suppliers: `SELECT id FROM suppliers WHERE name ILIKE ${pattern}`. The main query adds `UNION SELECT id FROM purchase_orders WHERE supplier_id = ANY(${supplierIds}::int[])` only when ids exist.
- Parameterization: both statements are `Prisma.sql` tagged templates. The search pattern and the id array are bound parameters (`$n`, `$n::int[]`). No string concatenation, no `$queryRawUnsafe` (D04, BSEC003). The ids come from the database, not from the client.
- Scope and filters are unchanged: the category, status, supplier, RM, date, and payment filters still run in `filtered` after the union. A supplier match in another category cannot widen the result (tested). `UNION` keeps the ids unique (tested: a PO that matches by number and by supplier counts once). Total, rows, order, and wildcard behavior equal the Prisma `contains` oracle.
- No arbitrary match cap, no planner setting, no fixture logic. The supplier set is bounded by the suppliers table.
- Cost: one extra indexed read per search (0.02 ms, 2 buffers on the 100-supplier fixture).

Measured with `EXPLAIN (ANALYZE, BUFFERS)` under the normal planner (migration fixture, 20,000 POs, 100 suppliers):

| Case | Before (T9 join branch) | After |
|---|---|---|
| Selective search, no supplier match (`qzxneedle`, id search) | 2.285 ms, 621 buffers, Seq Scan 20,000 rows | 0.090 ms, 96 buffers, no scan (same as before T9: 0.088 ms, 96) |
| Supplier-name-only match, 4 POs | 3.79 ms, 848 buffers, Seq Scan | 0.40 ms, 323 buffers, `purchase_orders_supplier_id_po_date_idx` |
| Mid match, 200 of 20,000 POs (1%) | 3.37 ms, 818 buffers | 3.48 ms, 816 buffers (planner scans; reported, not asserted) |
| Broad match, 19,996 of 20,000 POs | 14.39 ms, 1,175 buffers | 13.87 ms, 1,173 buffers |

No wide or empty search got slower.

Commands: `bun run --cwd apps/api test:migration` (265 pass, 3 skip, 0 fail; the skips are the existing `test.skip` entries), `bun run --cwd apps/api test src/test/purchase` (887 pass, 0 fail), `bun run --cwd apps/api gate` (0 error, arch 31 pass, tsc exit 0).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT approval-policy | ok (server sets actor, revision) | ok (same mode no-op, CAS 409) | ok (403) | n/a (global) | n/a | n/a (history append-only) | n/a |
| POST submit | ok (mode read under lock) | ok (replay first) | ok (403 without publish in direct mode) | ok (category order key) | n/a | ok (DRAFT only, 409) | n/a |
| GET candidates/ready | n/a | n/a | ok (403) | ok (403 and scoped count) | n/a | n/a | ok (search escaped) |
| GET po (scopes) | n/a | n/a | ok | ok (category join) | n/a | n/a | ok (bound ILIKE) |

## Coverage (owasp.md)

Integrity classes:
- Idempotency: found, no gap. Submit keeps scope+key+hash; policy PUT is a revision compare-and-set with a same-mode no-op.
- Race conditions: found, no gap. Held-lock and parallel-write tests.
- N+1: not found. Ready page uses one count query, one page query, one batched `findMany`, one batched label read. No loop awaits.

OWASP Top 10:2025:
- A01: not found. Every route gated; scope in SQL. Tenant isolation n/a (S09).
- A02: not found. No new CORS, header, or debug route. Body is small and strict.
- A03: n/a. No dependency changed.
- A04: n/a. No secret or crypto change.
- A05: not found. Tagged SQL only; escaped search; no user text in log messages.
- A06: not found. Abuse-case walk done above.
- A07: n/a. No login or token change.
- A08: not found. Activity log after a committed change; history append-only in code. Note 2 above.
- A09: not found. Reason stays out of the activity log; no secret logged.
- A10: not found. Errors are `AppError` subclasses (409, 503, 403).

OWASP API Top 10:2023:
- API1 BOLA: not found. Ready and list scoped by category.
- API2 Broken Authentication: n/a. No change.
- API3 Property-level authorization: not found. Responses are strict DTOs.
- API4 Resource consumption: found, 🟢 note 1.
- API5 Function-level authorization: not found. Settings write needs its own key.
- API6 Sensitive business flows: not found. Policy change needs key, reason, revision.
- API7 SSRF: n/a. No outbound call.
- API8 Misconfiguration: not found. New flag in `env.ts` and `.env.example`, default off.
- API9 Inventory: n/a. New routes are in the API docs; Postman is T17 (ARC).
- API10 Unsafe consumption: n/a. No third-party input.

## Verification run in this session

- `bun run --cwd apps/api gate`: PASS (conventions 0 error, 1 existing warn; arch 31 pass; tsc exit 0).
- `bun run --cwd apps/api test src/test/purchase`: 887 pass, 0 fail .

Scope: apps/api (modules/application/purchase/po/{settings,approval,candidates}, internal, config/env.ts)
Skill: backend-security-review
Findings: none blocking; two 🟢 notes (raw_materials search without trigram index, S22; no database trigger on policy history, S17)
Remediation: none needed
Re-review: Correction. The earlier line said no code changed after the review. That held only for the first track scan. The O7 correction (supplier-name search query shape, commit `6d2b45611`) changed `po.service.ts` after it, and the "Remediation: none needed" line above predates that fix.
Track-only scans (BE worktree, run by this worker, not integrated): (1) first scan before the SQL fix, `security-quality: PASS (47 changed files, 1 security scope(s))`, with the Purchase suite at 887 pass, 0 fail; superseded for the final code. (2) newer scan after the SQL fix at `6d2b45611`, `security-quality: PASS (49 changed files, 1 security scope(s))`, with the Purchase suite at 887 pass, 0 fail, full `test:migration` at 265 pass, 3 skip, 0 fail, and the API gate green. Both used `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`.
Integrated (O7, coordinator evidence, not run by this worker): at merged commit `ed5ce43c8663f201dae2741755faf888f9fe2f6f`, base `a744a8d4430ada3a0085878f226d98684b9d4d1f`, the scan printed `security-quality: PASS (144 changed files, 2 security scope(s))`. This replaces the earlier coordinator observation at `9f66bdbdf401eb7836a11c8de882176baad8c570` (142 files), which predates the SQL fix. This worker did not run the integration scan.
Integrated, latest (coordinator evidence, not run by this worker): at integrated code commit `81e675d8a08a862253bd2448783ebb429384e130`, base `a744a8d4430ada3a0085878f226d98684b9d4d1f`, the scan printed `security-quality: PASS (150 changed files, 2 security scope(s))`. The coordinator reports that backend source is unchanged since the prior integration scan at `ed5ce43c8663f201dae2741755faf888f9fe2f6f` (144 files); this worker did not verify that and did not run the integration scan. The track scans (47 and 49 files) and the earlier integrated results above stay as history.
Status: PASS
