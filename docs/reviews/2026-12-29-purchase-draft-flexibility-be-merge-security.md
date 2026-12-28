# Security review — purchase draft flexibility, be-merge track (T27–T29)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T30.
Diff: `git diff d98af10130..HEAD -- apps/api` (fork SHA to the T30 commit).
Reviewer: claude:claude-sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api/src/modules/application/purchase/po/merge (route, controller, schema, service), `po.route.ts` mount, tests under apps/api/src/test/purchase/po/merge
Skill: backend-security-review
Findings: F1 low (S05, AB4): the scope refusal sat in the controller and turned every `ForbiddenError` into 404 after the service had started; F2 info (S22); F3 info (D14). No high or medium finding.
Remediation: F1 accepted and fixed in the T30 commit, test-first. The service now checks the write category of every named draft before the idempotency row, any lock, and any write (`assertDraftsInWriteScope` in `merge.service.ts`). It answers `NotFoundError` "Purchase Order tidak ditemukan". `hideOutOfScope` is removed from `merge.controller.ts`, so the 403 of other actions (for example the supplier change, AB3) is not remapped. F2 and F3 rejected, dispositions below.
Re-review: F1 RED before the fix: `bun run --cwd apps/api test ./src/test/purchase/po/merge/merge.service.test.ts` gave 21 pass, 2 fail (both new tests received `ForbiddenError: Permission required: purchase:po:import:write` instead of 404). GREEN after the fix: `bun run --cwd apps/api test ./src/test/purchase/po/merge` gave 48 pass, 0 fail (3 files, includes the AB4 route tests for both routes). `bun run --cwd apps/api check:arch`: 131 pass, 0 fail. `bun run --cwd apps/api typecheck:heap`: clean. `bun run --cwd apps/api check:conventions`: 0 error, 1 older warn R007 in `item/item-forecast.service.ts:227`, not this track. The `check:security` scan output: `security-quality: PASS (125 changed files, 2 security scope(s))` (section "Scan output").
Status: PASS

Routes reviewed: 2 (`POST /api/app/purchase/po/merge/preview`, `POST /api/app/purchase/po/merge`, both in `merge.route.ts`). Each registration has `requireAnyPerm(fragranceWrite, importWrite, localWrite)` as its first middleware, then `validate("json", …, 400)`. `po.route.ts` only mounts the sub-router. The other sub-routers of `po.route.ts` are unchanged.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`merge/merge.controller.ts` (before T30) — scope refusal ran in the controller (S05, AB4).**
   Risk: `hideOutOfScope` turned every `ForbiddenError` into 404 after the service ran. The mapping was too wide: it would also hide any other 403 of the merge. The category check also sat behind the shared domain lock in `lockDraftActionResources`, not before the idempotency row.
   Status: fixed. See Remediation. Tests: `merge.service.test.ts` → "AB4, S05: a draft outside the write categories of the actor answers 404" (merge: 404 and unchanged state including `purchaseOrderActionRequest` count; preview: 404). `merge.routes.test.ts` → "AB4: scope" stays green for both routes.

## Info

2. **`merge.service.ts` `runMergeAction` — awaits in loops (D09, S22).**
   Disposition: no fix. The loops run over at most 10 drafts (`max(10)` in the shared schema) and at most 100 result lines (`RESULT_OVER_LIMIT` blocks more, checked before any write). The bound is a schema limit and a blocker, not an argued estimate. The preview reads 10 drafts with one `findMany` and one `include` tree; it has no loop of queries.
3. **`merge.service.ts` `lockDraftsOrStale` — lock order (D14).**
   Disposition: no fix here. It wraps `lockDraftActionResources` (basis helper, ARC lock order). The orchestrator lifts it to the basis lock helper at integration.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR7, BR8, AC10 | `merge.service.test.ts` (three drafts, lines, Priority, WO sums) |
| BR9, AC15 | `merge.service.test.ts` (preview; no row written) |
| BR12, AB8 | `merge.service.test.ts` (409 `RECOMMENDATION_ALLOCATION_LOCKED`, nothing changes) |
| BR15, BR16, AC33 | `merge.service.test.ts` (history row, unit events) |
| BR17, AC26, AB6 | `merge.races.test.ts` (parallel merges; merge against submit, both orders) |
| BR18, AC28, AB5 | `merge.races.test.ts` (replay, conflict, parallel key, replay after change) |
| BR19 | `merge.service.test.ts` (S4-1 rule as one blocker row) |
| BR22–BR24, AC34, AC37 | `merge.service.test.ts` |
| AB2 | `merge.routes.test.ts` (strict schema, 400) |
| AB4 | `merge.routes.test.ts` + new service tests of T30 |
| AB9 | `merge.routes.test.ts` (11 drafts, 1 draft, repeated slug → 400); `merge.service.test.ts` AC14 (60 + 45 lines → `RESULT_OVER_LIMIT`, nothing changes) |
| AB1 | n/a for the merge: no quantity comes from the client; the server sums stored values (S10) |
| AB3, AB7 | other tracks (supplier change) |

## Coverage (owasp.md)

- Idempotency: not found — the merge stores scope (action + actor) + key + `request_hash` in the same transaction (`poActionRequestKey`, `runPoAction`). Replay returns the first result with `replayed: true` and no second activity log; another payload gives 409 `IDEMPOTENCY_CONFLICT`; a parallel identical request resolves to the winner (AB5 tests). The scope check now also runs on a replay, so an actor who lost the category key gets 404, not the stored result.
- Race conditions: not found — the shared domain lock, unit locks, supplier locks, and PO row locks follow the basis order; `expected_version` mismatch and a draft removed by a parallel action answer 409 `STALE_PURCHASE_ORDER_VERSION` (BR17); merge against submit tested in both orders (AB6).
- N+1: not found — see F2; every loop is bounded by 10 drafts and 100 lines.
- A01 Access control / API1 / API5: found and fixed (F1). Route key `requireAnyPerm(write keys)` first; the service checks the category `:write` key of each draft; out of scope is 404 (S05).
- A02 Misconfiguration / API8: not found — no CORS, header, or body limit change; the shared schema caps the body (10 drafts, reason length).
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — only `hashRequest` (sha256 for equality).
- A05 Injection: not found — the merge adds no raw SQL; the locks use the basis tagged templates.
- A06 Insecure design / API6: not found — abuse-case walk below.
- A07 Authentication / API2: n/a — no auth change; the actor comes from `c.get("user")`.
- A08 Data integrity: not found — the whole merge is one transaction; `assertWorkOrderSumsUnchanged` checks the WO sums (BR12); the version bumps once.
- A09 Logging and alerting: not found — the activity line holds the slugs after `withoutControlText`; the key is not logged; a replay logs nothing.
- A10 Exceptional conditions: not found — refusals are `AppError` subclasses with fixed messages; the S4-1 message goes into `details.message` as a stored text, not parsed (ARC change 79784c7650).
- API3 Object properties: not found — the schema is strict (AB2); the response is a mapped DTO with slugs, labels, versions, and counts.
- API4 Resource consumption: not found — see F2.
- API7 SSRF / API10 Third-party APIs: n/a — no outbound call.
- API9 Inventory: not found — 2 new routes, both under the documented module API (`docs/modules/purchase/draft-flexibility/api.md`).

## ✅ Checked, no issue

- Authorization: 2 routes gated, 401 and 403 route tests for both, AB4 404 tests for both (route and service level).
- SQL: no new raw SQL; no `$queryRawUnsafe`.
- Input: `validate("json", …, 400)` on both routes; no `c.req.json()`; no `z.coerce`.
- Fraud and integrity: the client sends slugs, versions, a main slug, a reason, and the key. The server computes quantities, prices, totals, status, and history (S10).
- Data exposure: the preview returns data only after the scope check (F1), and only for drafts the actor can write.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/app/purchase/po/merge | ok — strict schema (AB2); totals and lines from stored rows (S10) | ok — one effect, replay returns the first result (AB5, S11) | ok — 403 without a write key | ok — 404 for a draft of another category, nothing changes (AB4, fixed F1) | ok — no client quantity; result over 100 lines → `RESULT_OVER_LIMIT` blocker (AB9, service test) | ok — only DRAFT merges; a draft in approval is a blocker row, another status is refused (BR7, AB6) | n/a |
| POST /api/app/purchase/po/merge/preview | ok — strict schema | n/a — writes nothing | ok — 403 without a write key | ok — 404 before any data is read into the answer (AB4) | ok — 400 on 11 drafts | ok — blocker row `IN_APPROVAL`; another status is refused | n/a |

## Scan output

After `git fetch origin main staging`, base `origin/staging`, merge base `a26f39deb5bc26eab7ca456b938604705b4c914b`, head `6cb7038c07`:

`bun run check:security -- --base a26f39deb5bc26eab7ca456b938604705b4c914b --head HEAD`

`security-quality: PASS (125 changed files, 2 security scope(s))`

The 125 files include the contract, be-basis, and fe-basis merges below the fork SHA; BSEC findings are 0.
