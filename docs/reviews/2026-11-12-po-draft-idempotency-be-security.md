# Security review — manual PO draft idempotency (be track)

Plan: `docs/plans/2026-11-12-po-draft-idempotency.md`, tasks T2–T3.
Diff: `git diff 859a0f35..34c1dfa3 -- apps/api` (contract SHA to the T3 commit).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api (purchase/po service, controller, route; purchase/po/candidates service; new purchase/internal/draft-request.shared; tests under src/test/purchase/po)
Skill: backend-security-review
Findings: F1 low (S22, A10), F2 info (S11), F3 info (T08). No high or medium finding. `bun run check:security -- --base 4e59151b` (merge base with `main`): PASS (31 changed files, 1 security scope). The default two-dot `main..HEAD` diff also lists 2 `apps/web` files that newer `main` commits changed (`483a452a`), not this branch, and then asks for `frontend-security-review`; BSEC findings are 0 in both runs.
Remediation: none needed for a high or medium finding. Checkpoint decision (orchestrator): F1 accepted and fixed in `5b78b223`; F2 and F3 rejected (no change, dispositions below).
Re-review: F1 fix re-checked on 5b78b223. `bun run --cwd apps/api test src/test/purchase/po/po-draft-idempotency.service.test.ts`: RED before the fix (1 fail: raw P2028 "A query cannot be executed on an expired transaction"), GREEN after it (8 pass, 0 fail); `bun run --cwd apps/api test src/test/purchase/po/candidates/`: 119 pass, 0 fail (Add To PO keeps its message and code); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: 0 error (1 older warn R007), arch 23 pass, `tsc` clean. Earlier track checks on 34c1dfa3: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: 0 error (1 older warn R007 in `forecast/settings/settings.service.ts:171`), arch 23 pass, `tsc` clean; `bun run --cwd apps/api test src/test/purchase/po/`: 791 pass, 0 fail; `bun run --cwd apps/api build` and `bun run --cwd apps/web typecheck:heap`: clean.
Status: PASS

Routes reviewed: `purchase/po/po.route.ts` 8 registrations and 9 sub-routers (`settings`, `deleted-draft`, `receipt`, `amend`, `term-document`, `candidates`, `prodev-source`, `approval`, `payment-term`). Each registration has `requireAnyPerm` as its first middleware. The sub-routers are unchanged.
Changed behavior on existing routes: `POST /api/app/purchase/po` (required `idempotency_key`, replay, 409, no second activity log), `POST /api/app/purchase/po/candidates/:category/:rm_slug/add-to-draft` (same lock, lookup, and key insert, moved to `purchase/internal/draft-request.shared.ts`; lock order key → supplier kept). `PUT /:slug` and `PATCH /:slug/cancel` do not pick the key; the non-strict object strips it (route tests).

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`po/po.service.ts:1601-1622` (`createManualDraft`) — a lock wait past the transaction limits answers 500 (S22, A10).**
   Risk: the manual create now shares the advisory-lock pool (`config/prisma.ts:7`, `max: 5`) with Add To PO, and holds one of its connections for the full draft write. The lock transaction uses the Prisma default `maxWait` (2 s) and `timeout: 30_000`. When more than 5 draft creates run at the same time and one waits longer than 2 s for a connection, or a second request with the same key waits longer than 30 s, Prisma throws P2028. `errorHandler` maps it to a generic 500 `INTERNAL_SERVER_ERROR`. No data is lost and no text leaks, but the client sees a server error instead of "try again". Add To PO maps the same error to 409 `PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT` (`candidates.service.ts:429-443`).
   Proposed fix: move the P2028 mapping to `purchase/internal/draft-request.shared.ts` with a neutral message ("Draft PO sedang diproses; coba lagi"), use it in both paths, and set an explicit `maxWait` on both lock transactions. A new error code for the manual path is a contract change (`PURCHASE_ORDER_ERROR_CODE`), so it needs the contract owner; reusing `PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT` needs none. Test: a held-lock test that holds the key lock longer than a short timeout and expects 409.
   Status: fixed in `5b78b223`. `mapDraftLockTimeout(error, message, code)` in `purchase/internal/draft-request.shared.ts` replaces `mapCandidateAdvisoryLockError`. Add To PO keeps 409 `PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT`; the manual create answers 409 `PURCHASE_PO_DRAFT_LOCK_TIMEOUT`, "Draf PO sedang diproses. Tunggu sebentar, lalu simpan lagi." (DS-W03). No contract change: `PURCHASE_ORDER_ERROR_CODE` lists only the codes the web branches on, and the web shows a create 409 with another code as the server message (ui.md → Messages). Test: `po-draft-idempotency.service.test.ts` → "S22: a key lock held past the lock transaction timeout > is 409 PURCHASE_PO_DRAFT_LOCK_TIMEOUT and creates no PO" (holds the key lock past the real 30 s timeout; no PO, no key row).
   Residual (not in the accepted fix, same as Add To PO): a pool start timeout (P2028 without `meta.timeout`, more than 5 lock transactions for longer than `maxWait`) still answers 500. No explicit `maxWait` was set.

## Info

2. **`po/po.service.ts:1615` — a replay returns the current PO with 201 also when it is no longer a DRAFT (S11).**
   Disposition: by design. README BR5 and the SOP decision "S11 replay" return the current state of the first draft, as Add To PO does. The replay checks `:read` (BR8), so it shows nothing the actor cannot read.
3. **`po/po.service.ts:1608` — the scope `po-draft:${actor.id}` has no `.slice(0, 64)` guard, unlike Add To PO (T08).**
   Disposition: no fix. `actor.id` is the account id from the PASETO token, checked by `requireActive`; `po-draft:` plus a 36-character id is 45 characters, inside `VarChar(64)` (SOP decision T08). A cut scope would merge two actors, so a guard that slices is worse than a database error.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR1, AC1 | `po-draft-idempotency.routes.test.ts` (no key → 400, non-UUID → 400, no PO) |
| BR2, AC5, AB3 | `po-draft-idempotency.routes.test.ts` (same key from two actors → two POs) |
| BR3, AC8 | `po-draft-idempotency.service.test.ts` (422 inside the transaction stores no key; the same key then creates) |
| BR4 | `po-draft-idempotency.service.test.ts` (stored hash = `hashRequest` of the body without the key; a new key gives the same hash) |
| BR5, AC2, AB1 | `po-draft-idempotency.service.test.ts` (`replayed` false then true, one PO, one key row), `po-draft-idempotency.routes.test.ts` (same slug, one `CREATE` activity row) |
| BR6, AC3, AB2 | `po-draft-idempotency.service.test.ts` (409, version unchanged), `po-draft-idempotency.routes.test.ts` (409 `IDEMPOTENCY_CONFLICT`, PO count unchanged) |
| BR7, AC4 | `po-draft-idempotency.service.test.ts` (held-lock race: one PO, both calls the same slug; fails with the key lock removed) |
| BR8, AC7, AB4 | `po-draft-idempotency.routes.test.ts` (write without read → replay 403, no new PO) |
| BR9 | `po-draft-idempotency.service.test.ts` (draft deleted → key row gone → the same key creates a new draft) |
| AC6 | `po-draft-idempotency.service.test.ts` (replay after replace returns version 2 and the new quantity) |
| BR10, BR11, AC9, AC10 | `fe` track (T4, T5) |

## Coverage (owasp.md)

- Idempotency: found and fixed by this change — the manual create now stores scope (operation + actor) + key + `request_hash` + `po_id` in the draft transaction, under `@@unique([idempotency_scope, idempotency_key])`; replay, conflict, and parallel tests exist. F1 (500 on a lock timeout) fixed: 409 `PURCHASE_PO_DRAFT_LOCK_TIMEOUT`.
- Race conditions: not found — the transaction-scoped advisory lock on scope + key serializes requests with one key before the lookup; the unique constraint is the second guard. The lookup runs in the lock transaction (read committed) after the lock, so it sees the row of the earlier holder. Held-lock race test; mutation check done (key lock removed → the test fails).
- N+1: not found — the new path adds one lock statement, one `findUnique`, and one `create`; no `await` in a loop.
- A01 Access control / API1 / API5: not found — the route keeps `requireAnyPerm(write keys)`; the service keeps the category write check in `createDraft`; a replay reads through `detail` with the category read check (BR8, 403 test); the key scope holds the actor id, so actor B never reaches actor A's PO (AC5).
- A02 Misconfiguration / API8: not found — no body limit, CORS, header, or route order change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — `hashRequest` is sha256 for equality only; no secret.
- A05 Injection: not found — the new raw SQL is a `Prisma.sql` tagged template with bound values (`hashtext(${...})`).
- A06 Insecure design / API6: not found — abuse-case walk below; AB1–AB4 have tests.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — key row and PO commit in one transaction (BR3, AC8 test); the controller logs `CREATE` only for a new draft.
- A09 Logging and alerting: not found — the activity line carries the PO slug only; the key is not logged.
- A10 Exceptional conditions: F1 fixed — an expired lock transaction (P2028) answers 409 `PURCHASE_PO_DRAFT_LOCK_TIMEOUT`, not a generic 500.
- API3 Object properties: not found — the create route picks named fields; replace and cancel strip `idempotency_key` (tests).
- API4 Resource consumption: F1 — the 5-connection lock pool is now shared by two draft writers.
- API7 SSRF / API10 Third-party APIs: n/a — no outbound call.
- API9 Inventory: not found — no new route; the Postman body is the `docs` task T6.

## ✅ Checked, no issue

- Authorization: `POST /` has 401 and 403 (read-only token, `is_system: false`) tests in the new suite and in `po.routes.test.ts`, `po.discount.routes.test.ts`, `po.charge-choices.test.ts`.
- SQL: one tagged-template advisory lock statement; the namespace string is unchanged, so Add To PO locks the same key as before.
- Fraud and integrity: the server computes totals and status as before (S10); the key is required (S11, H06 breaking change, Rollout in the README).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/app/purchase/po | ok — totals and status from the server; unknown keys stripped (S10) | ok — one PO; replay 201 with the same slug; parallel → one PO (S11, T07, T08); lock timeout → 409 (F1 fixed) | ok — 403 without write; replay without read → 403 (S01, BR8) | ok — the key scope holds the actor id; another actor gets a new draft (S05, T08) | ok — unchanged draft rules (422) | n/a — creates a DRAFT | n/a |
| POST /api/app/purchase/po/candidates/:category/:rm_slug/add-to-draft | ok — unchanged | ok — unchanged behavior, shared helper; 119 candidate tests pass | ok — unchanged | ok — unchanged | ok — unchanged | n/a | n/a |
