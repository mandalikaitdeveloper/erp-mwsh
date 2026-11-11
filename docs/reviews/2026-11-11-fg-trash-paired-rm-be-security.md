# Security review — FG trash moves its paired RM (be track)

Plan: `docs/plans/2026-11-11-fg-trash-paired-rm.md`, tasks T2–T4.
Diff: `git diff 74d4d937..c744dd37` (commits `57e1f378`, `c6cbd4f0`, `c744dd37`).
Reviewer: claude:opus (building session, flow §7).

Scope: apps/api (inventory/fg service and controller, inventory/rm service, inventory/shared/rm-trash.shared.ts, lib/prisma-errors.ts, tests)
Skill: backend-security-review
Findings: F1 low (D4, L061), F2 low (A10, D03), F3 info (S03, API3). No high or medium finding.
Remediation: F2 fixed in `319127f9` (`{ maxWait: 5_000, timeout: 15_000 }` on the `softDelete` and `restore` transactions). F1 deferred to issue #255 (option A; T7 records the behavior). F3 no change: D2 asks for the FG codes in the 409. Dispositions by the orchestrator.
Re-review: `git diff 73774152..319127f9` re-checked: 2 lines in `fg.service.ts`, transaction options only. No new query, lock, route, or response field. The lock order FG → RM and the 409 mapping are unchanged. No new test for F2: a held-lock test that waits for the timeout makes the suite slow.
Status: PASS

Routes reviewed: 14 registrations in `apps/api/src/modules/application/inventory/fg/fg.route.ts`, each with `requirePerm` (14 of 14).
Changed routes: `DELETE /api/app/inventory/fg/:slug` (`inventory:fg:delete`), `PATCH /api/app/inventory/fg/restore/:slug` (`inventory:fg:write`).
The RM routes are unchanged. `rm.service` `softDelete` and `restore` keep their responses (T2).

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:104,167` — an FG import revives a trashed FG and leaves its paired RM in trash (D4, L061).**
   Risk: an FG that comes back through the import has a trashed paired RM. The RM stays hidden from the RM list and the purchase recommendation. No data is lost; this state was possible before the change (D3: a direct RM delete).
   Proposed fix: out of this plan's scope. Option A: record the behavior in `docs/modules/inventory/fg/` (T7) and open a follow-up issue. Option B: in a new task, the import locks the revived FG rows, then their trashed paired RM rows (lock order FG → RM), and calls `restoreRawMaterial`. Recommendation: A in this branch, B as a follow-up.
   Disposition: option A accepted. Deferred to issue #255; T7 records the behavior. No code change in this branch.

2. **`apps/api/src/modules/application/inventory/fg/fg.service.ts` `softDelete` and `restore` — the transactions use the Prisma defaults (`maxWait` 2 s, `timeout` 5 s) (A10, D03).**
   Risk: the delete now waits for the paired RM row lock. A recipe import or a PO approve that holds the RM row for more than 5 s makes the delete end with P2028. P2028 is not a lock conflict (plan N3), so the client gets 500, not 409. Nothing partial is written.
   Proposed fix: pass `{ maxWait: 5_000, timeout: 15_000 }`, as `changeBulkStatus` does. A test is optional; a held-lock test that waits for the timeout makes the suite slow.
   Disposition: accepted and fixed in `319127f9`. No new test, for the reason above.

## ℹ️ Info

3. **`fg.service.ts` `assertPairedRmNotInUse` — the 409 message and `details.fg_codes` list the codes of other FG to a caller who holds only `inventory:fg:delete` (S03, API3).**
   Risk: low. FG codes are master data, D2 asks for the list, and the codes are capped at 20.
   Proposed fix: none (accepted by D2). If needed later: send `fg_codes` only when `hasPerm(c, inventory:fg:read)`.
   Disposition: rejected as a change. D2 asks for the FG codes in the 409. No change.

## Coverage (owasp.md)

- Idempotency: n/a for keys: no stock, money, or document posting. Repeat checked: `lockFGRow(…, liveOnly)` and the trashed-only restore lock make a second delete or restore answer 404 with no second effect.
- Race conditions: found and covered. Lock order FG → RM matches recipe save, recipe import, builder, and Prodev (all add an RM to a recipe `FOR SHARE … deleted_at IS NULL`). Held-lock test: "waits for a recipe save of another FG that holds the RM, then answers 409"; it fails when the RM lock is removed (mutation run). PO submit and approve lock RM → FG: a deadlock maps to 409 (`isPrismaLockConflictError`, unit test and service test).
- N+1: not found. `list`, `detail`, `restore`, and the builder load `paired_rm` through `FG_INCLUDE` (one batched query per page). The in-use check is one query with `LIMIT 20`.
- A01 Access control / API1 / API5 / API7: not found. Both changed routes keep `requirePerm` first (D1). 401 and 403 route tests with `is_system: false` tokens: delete with `inventory:fg:write` only → 403; restore with `inventory:fg:delete` only → 403. A mutation run that swapped the two keys failed both tests. No owner scope in this module.
- A02 Misconfiguration / API8: not found. No config, CORS, header, or env change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No token, password, or key handling.
- A05 Injection: not found. All new raw SQL is tagged (`Prisma.sql`, `$queryRaw\``); `Prisma.empty` and `Prisma.sql` fragments are code constants. `check:security` BSEC003 reported 0 findings.
- A06 Insecure design / API6: D1–D5 are user decisions in the plan. Accepted risk: a paired RM with stock or an open PO goes to trash with its FG (plan Design note). F1 is the one writer outside the restore endpoint.
- A07 Authentication / API2: n/a. No auth change; `authenticate` and `requireActive` run before the routes (401 tests).
- A08 Data integrity: not found. FG and RM writes are in one transaction; the 409 case writes nothing (test asserts FG, RM, and the anchor group item unchanged); a failed RM restore rolls back the FG restore (test). Sheet jobs run after commit (J02).
- A09 Logging and alerting: not found. Both handlers call `logActivity`. The log names the FG by code and the RM by id and barcode first; a test with a 100-character code and a 50-character barcode proves the cut keeps the full RM id.
- A10 Exceptional conditions: F2. A deadlock or serialization failure answers 409; P2028 still answers 500 by design (plan N3).
- API3 Object properties: F3 (info). The delete response maps `ResponseFGDeleteDTO` by hand; the RM id stays out of the response (route test parses with `.strict()`).
- API4 Resource consumption: not found. The in-use query is bounded (`LIMIT 20`, index `fg_recipe_items(rm_id)`). The export path loads one more relation, with the same batched shape as `forecast_param`.
- API9 Inventory: not found. No new route; the two routes keep their paths and methods.
- API10 Third-party APIs: n/a. The Google Sheets jobs are enqueued after commit with ids only; no third-party response is read.

## ✅ Checked, no issue

- Authorization: 2 changed routes gated, 401 and 403 tests per route; 14 of 14 FG registrations have `requirePerm`. The actor email comes from `c.get("user")`.
- SQL and N+1: tagged templates only; no `await` in a loop over rows.
- Fraud and integrity: locked check-then-act (FG row, then RM row); D2 409 with zero writes; D3, D4, D5 tests; sheet jobs after commit.
- Data exposure: no secret in responses, errors, or the activity log; error text has no Prisma text.
- Jobs: payloads carry ids and the RM slug only.
- Organization scope (S09): no organization boundary added or claimed.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| DELETE /inventory/fg/:slug | ok: no body; RM chosen by `paired_fg_id` on the server (S10) | ok: second call 404 under the FG row lock | ok: 403 without `inventory:fg:delete` | n/a: no owner scope | n/a | n/a: master data, soft delete only | n/a |
| PATCH /inventory/fg/restore/:slug | ok: no body (S10) | ok: second call 404 (trashed-only lock) | ok: 403 without `inventory:fg:write` | n/a | n/a | n/a | n/a |

## Checks run on the branch head (`c744dd37`)

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, 1 warn in an untouched file; arch 23 pass; typecheck clean).
- `bun run --cwd apps/api test src/test/inventory/`: exit 0, 1205 pass, 0 fail.
- `bun run --cwd apps/api test src/test/lib/prisma-errors.test.ts`: exit 0, 8 pass.
- `bun run check:parity`: exit 0.
- `bun run --cwd apps/web typecheck`: exit 2, 4 errors, all `paired_rm` missing in `ResponseFGDTO` fixtures under `apps/web/src/test/inventory/fg/`. The `fe` track owns them (T5).

## Checks run after the F2 fix (`319127f9`)

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, 1 warn in an untouched file; arch 23 pass; typecheck clean).
- `bun run --cwd apps/api test src/test/inventory/fg/`: exit 0, 507 pass, 0 fail.
- `bun run --cwd apps/api test src/test/lib/prisma-errors.test.ts`: exit 0, 8 pass.
- `bun run check:parity`: exit 0.
- `bun run check:security`: exit 0, PASS (15 changed files, 1 security scope), run after this file was updated.
