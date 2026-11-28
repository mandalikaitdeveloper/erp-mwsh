# Security review: PO and receipt number with six digits (track be)

Task: T10 · Branch: `feature/po-number-six-digits-be` · Base: `960340209` (contract lock)
Reviewed: `git diff 960340209..HEAD -- apps/api` (T7 `5d8e123f1`, T8 `9ee414bae`, T9 `c2a3812fc`) and the
contract it uses, `git show 960340209 -- apps/api/prisma packages/shared`
Plan: [2026-11-26-po-number-six-digits](../plans/2026-11-26-po-number-six-digits.md), task T10
Module: [purchase/po-number-six-digits](../modules/purchase/po-number-six-digits/README.md) (BR1–BR9, AC1–AC20, AB1–AB4)
Rules: S01, S05, S09, S10–S14, S17, S20, S22, D04, D05, D09, D10, D12–D14, H02–H04, E04, T07, T11

Scope: apps/api (`src/modules/application/purchase/internal/purchase-document-number.shared.ts`, `purchase/internal/purchase-order.shared.ts`, `purchase/internal/purchase.coverage.shared.ts`, `purchase/po/approval/approval.service.ts`, `purchase/po/amend/amend.service.ts`, `purchase/po/amend/amend.utils.ts`, `purchase/po/po.service.ts`, `forecast/rm/internal/rm-forecast.read.shared.ts`, and their tests) and the contract it uses (`apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261126111219_po_number_six_digits/`, `packages/shared/src/purchase/po/`). 21 changed files under `apps/api`, 8 contract files.
Skill: backend-security-review
Findings: none high, medium, or 🔴. Four low observations (O1–O4), each with its disposition below.
Remediation: O3 fixed in `ed068e112`; O1, O2, and O4 accepted with the orchestrator reasons below.
Re-review: `security-quality: PASS (46 changed files, 1 security scope(s))` from `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (exit 0) after the O3 fix.
Status: PASS

## Routes reviewed

The diff changes no route file and no controller. The five route files of the touched handlers were
re-read; every registration gates itself.

| Route | File:line | Gate |
|---|---|---|
| `PATCH /:slug/amend` | `po/amend/amend.route.ts:15` | `requireAnyPerm(fragranceAmend, importAmend, localAmend)`, then `validate("param", 400)` and `validate("json", 400)` |
| `POST /:slug/submit` | `po/approval/approval.route.ts:19` | `requireAnyPerm(...orderPermissions)`, `forbidActAs` |
| `POST /:slug/approve` | `po/approval/approval.route.ts:21` | `requireAnyPerm(...approvePermissions)`, `forbidActAs` |
| `GET /` and `GET /lines` | `po/po.route.ts:86`, `:96` | `requireAnyPerm(...readPermissions)` |
| `GET /purchase-orders/:po_number` (integration) | `integration/purchase-order/purchase-order.route.ts:17-21` | `requireAnyScope(PURCHASE_ORDER_SCOPES)`, `validate("param")`; the client identity comes from the API key of the parent router |

Scope check: `amend.service.ts:56` checks the amend permission of the PO's supplier category.
`po.service.ts:443-449` intersects the list categories with `purchaseOrderCategoriesForAction(actor,
"read")`. `integration/purchase-order/purchase-order.service.ts:125-137` filters the supplier category
from the key's scopes in the same `where` as the current and the retired number, so another category
gets the same 404 (`purchase-order.routes.test.ts:207-218`, AB4).

Tests: `amend.number.routes.test.ts:97` (401) and `:107` (403, other category). The integration route
keeps its 401, 403, and cross-category 404 tests.

## Findings

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Observations (low, dispositioned)

1. **O1 — `purchase/internal/purchase-order.shared.ts:788-816` (D13, D14, E04): the 23505 mapping
   depends on the adapter error shape.** Risk: `isNumberTakenError` reads
   `meta.driverAdapterError.cause.originalCode` and matches `originalMessage`. A Prisma or adapter
   change would let the guard-trigger 23505 reach `errorHandler` as a generic 500. It fails closed: no
   write, and the client still gets the fixed "Internal Server Error" (`error.handler.ts:56-66`), never
   SQL text. Proposed fix (later): also accept the `P2002` shape with `meta.target` naming
   `po_number`, and keep one test that asserts the 409 for the trigger path. Disposition: accepted —
   the mapping already handles P2002 and 23505 and fails closed. Two tests prove the current shape
   (`amend.number.test.ts:464`, `:507`).
2. **O2 — `purchase/po/amend/amend.service.ts:126-133` with `purchase-order.shared.ts:762-775` (BR3,
   AB3): an authorized amend user can exhaust the month.** Risk: manual `PO-YYYYMM-999999` raises
   `next_value` to 1000000, so the next automatic number of that month gets 409 until the next month. It
   is a documented, tested behavior (AB3, `amend.number.test.ts:421`) and the same shape existed at the
   9999 cap. Disposition: accepted — documented AB3 (module README SOP decisions, BR3). No code change.
3. **O3 — `purchase/po/approval/approval.service.ts:71-83` (D13): the approval path has no 23505
   mapping.** Risk: the guard trigger can fire on the automatic number of an approval. That path has no
   catch, so an inconsistent-data collision returns 500 instead of 409. It fails closed: the
   transaction rolls back, no number and no status change, and no SQL text leaves the API. The sequence
   is monotonic, so a collision needs rows that are already inconsistent. Proposed fix (later): map
   23505 there to the same fixed 409. Disposition: accepted, fixed in `ed068e112`:
   `isNumberTakenError` and `numberTakenError` moved to
   `purchase/internal/purchase-order.shared.ts:788-816` and both services import them; the approval
   number write maps 23505/P2002 to the same fixed 409 (`approval.service.ts:77-91`), proven by
   `po.approval.test.ts` (O3) with a seeded registry collision, 409 and no write.
4. **O4 — `purchase/po/amend/amend.service.ts:57-65` (T8 deviation, S05, D12): the status gate now
   reports the number-change text on the field.** The gate answers `NUMBER_CHANGE_BLOCK_MESSAGE.STATUS`
   on `po_date` or `po_number` when the status is not `ORDERED` or `PARTIALLY_RECEIVED`. It runs after
   `assertPurchaseOrderPermission` and still throws before any write, so a caller without the category
   permission gains nothing and no state changes. It now runs before the version check, so a stale
   client on a non-amendable PO gets 422 instead of 409 `STALE_VERSION`; the write path keeps its
   version guard (`updateMany` with `version`, `:409-430`). Disposition: accepted — deviation accepted
   for AC15 with no security effect. Test: `amend.number.routes.test.ts:215` (AC15).

## Live QA fix (Q2)

| Finding | Change | Security question | Disposition |
|---|---|---|---|
| Q2 (high): an amend of a legacy number (`POI…`, `POL…`, `PRO…`, `FOM…`) saved, answered 500, and every later detail read answered 500 | `PurchaseOrderNumberSchema` now accepts any stored text of 1–20 characters and checks no format (`po-date-rule.ts:78-84`, BR5, AC21); the manual request stays strict in `ManualPurchaseOrderNumberSchema` (`po-date-rule.ts:86-93`, S10) | Does the wider stored schema let a client write or read something new? No. It types the response and the persisted amend audit only (`po.schema.ts:396`, read at `purchase-order.mapper.shared.ts:481`). No request schema, route, permission, or scope uses it; the 1–20 character bound stays; the amend write path is unchanged | Accepted, fixed in `b91e5eda4` |

Re-review: `security-quality: PASS (61 changed files, 2 security scope(s))` from `bun run check:security -- --base "76ac92655847451c7711e109da6081450fc4e28c" --head HEAD` (exit 0).

## Business rule coverage

| Rule | Security question | Evidence |
|---|---|---|
| BR1, BR2 | Are new numbers server-computed? | Yes: one formatter `purchase-document-number.shared.ts:15-20`; callers `approval.service.ts:74`, `amend.service.ts:134`, `purchase.coverage.shared.ts:293` |
| BR3 | Is the cap enforced on the server and in the database? | Service 409 at `nextValue > 999999` (`purchase-order.shared.ts:725-728`), RCV 409 (`purchase.coverage.shared.ts:290`), `CHECK (next_value BETWEEN 1 AND 1000000)` (migration:13-17); AC6, AC7, AB3 tests |
| BR4 | Can a client reset the sequence? | No: `next_value` moves only up (`GREATEST`, `purchase-order.shared.ts:771-772`) |
| BR5 | Do old numbers stay readable without a new authority? | No new route or key; the audit response schema accepts any stored number (`po-date-rule.ts:78-84`) |
| BR6 | Is the manual number bounded? | Yes: six digits, month 01-12, non-zero, max 20 (`po-date-rule.ts:94-96`), the route validates it, and the month must equal the PO date month (`amend.utils.ts:103-118`) |
| BR7 | Does the number change keep the existing block? | Yes: `assertPurchaseOrderPermission` then the status gate, then `findNumberChangeBlock` (`purchase-order.shared.ts:835-848`); AC15 test |
| BR8 | Can two POs hold one sequence value? | No: the registry PK, the service equivalence check under the sequence lock (`amend.service.ts:118-127`), and the trigger with its advisory lock (migration:44-70); AB1 tests at the route and at SQL level |
| BR9 | Can a client inject a sort column? | No: `sort_by` is a `z.enum` (`po.schema.ts:281-284`), mapped to a fixed Prisma field or `Prisma.sql` constant (`po.service.ts:463-489`) |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `PATCH /:slug/amend` | ok (S10): `po_number` is the documented manual input, format and month checked; the floor only rises | ok: `expected_version` conditional write (`updateMany` with `version`); a second send is 409 `STALE_VERSION`, one effect | ok: 403 test (`amend.number.routes.test.ts:107`) | ok: category scope check before any read of the number; 404/403 by design | ok: the manual number stays inside 1..999999 and the CHECK allows `next_value` ≤ 1000000 | ok: the number change is refused on a receipt or a QC incoming (`findNumberChangeBlock`), 422 | n/a |
| `GET /` and `GET /lines` | n/a | n/a | ok: read keys | ok: categories intersected with the actor's readable set (`po.service.ts:443-449`) | n/a | n/a | n/a: no export in the diff |
| `GET /purchase-orders/:po_number` (retired number) | n/a: the number is a path value with `max(20)` | n/a | ok: API key scope | ok: category filter in the same `where`; same 404 as unknown (AB4) | n/a | n/a | n/a |

## Checks

- **Authorization (S01, S05, S20).** Five route files re-read, every registration gated (table above).
  No public route added. The actor comes from `c.get("user")` (`amend.controller.ts:11`). No identity
  from a path or body field. `forbidActAs` stays on submit and approve. 401/403 tests present for the
  amend route; the integration route keeps its API-key group and scope test.
- **SQL (D04, D05, D09, D10, S22).** No `$queryRawUnsafe` or `$executeRawUnsafe` in the changed files
  (grep: 0 hits). The list sort is a closed ternary on a `z.enum` value, and the direction and
  `NULLS LAST` are constants (`po.service.ts:463-489`). The search text stays bound (`${pattern}`,
  `:494-520`). `rm-forecast.read.shared.ts:951-955` orders by a fixed column list with bound `take` and
  `skip`. `take` is capped at 500 and `withListWindow` caps the window (`po.schema.ts:280, 289`). No
  `await` in a loop: the two new queries run once per request (`amend.service.ts:105`, `:124-127`). The
  equivalence lookup uses the expression index (migration:74) and `findFirst` with `LIMIT 1`.
- **Input (H02, H03, S06).** `po_number` goes through `ManualPurchaseOrderNumberSchema` (`max(20)` and a
  strict regex) at `validate("json", ..., 400)`; a direct service caller gets the same 422
  (`amend.utils.ts:103-111`, test `amend.number.test.ts:347`). `po_date` is `zDate`. No `z.coerce`. The
  schema is checked with the real library: `PO-202611-000050` and `PO-202611-000123` pass; `0000`,
  `000000`, `0200` (5 digits), and `1000000` fail.
- **Data exposure (H04, E04, S03).** `po_number_sort` never leaves the API: grep finds it only in SQL
  and in an internal select (`po.service.ts:512`, `rm-forecast.read.shared.ts:908, 928`), and every
  mapper names its fields (`po.service.ts:551-600`, `rm-forecast.read.shared.ts:958-970`). The 409
  carries the fixed text "Nomor PO sudah dipakai" (`purchase-order.shared.ts:789-790`); the trigger's message with
  the number stops at the adapter. The unhandled path returns "Internal Server Error". The activity
  description holds a slug and document numbers only (digits and hyphens).
- **Configuration (S04, S07, S08).** No `.env`, CORS, header, or dependency change in the diff. No
  `check:audit` needed.
- **Jobs and integrations (J04, J06, C04).** No queue, worker, or job payload changed. The integration
  read consumes no third-party response.
- **Organization scope (S09).** No tenant or organization boundary is added; no isolation is claimed.
- **Fraud and integrity (S10–S14, D12–D14, T07, T11).** All numbers come from the locked sequence. The
  client cannot set prices, status, or the actor through this change (the request schema is unchanged
  except the number pattern). The registry keeps one row per number ever given, the `current_*` CHECKs
  tie the current row to its owner, and no update or delete path is added to it or to
  `purchase_order_changes`. The guard trigger and the sequence CHECK are the database invariants of
  BR3 and BR8. Lock order: PO row, then sequence row, then the trigger's advisory lock (migration:44-47;
  `amend.service.ts:119-127`). Race tests: AB1 at the route with a held lock (`amend.number.test.ts:464`),
  BR10 parallel manual (`:507`), AB3 parallel month move (`:444`), and the two-transaction SQL race
  (`po-number-six-digits.migration.test.ts:266`).

### Coverage (owasp.md)

- Idempotency: not found as a new gap — the amend keeps its `expected_version` conditional write with a
  version bump (`updateMany` + `count` check); a repeat is 409 `STALE_VERSION`, not a second effect. The
  approval path keeps its decision idempotency key (`approval.service.ts:121-127`). No stock or money
  movement is added.
- Race conditions: not found — sequence row lock, then the registry advisory lock; service check plus a
  database trigger (D13, D14). Four tests, including a held-lock and a two-transaction case.
- N+1: not found — the new queries are one exact-string lookup and one four-digit lookup per amend
  (`amend.service.ts:105`, `:124-127`); the list and forecast paths add no query.
- A01 Access control / API1 / API5 / API7: not found — five gated routes, category scope on every path,
  no new identity, no user-supplied URL. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found — no config, CORS, or header change; the 60 s timeout stays.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, hash, or key code changed.
- A05 Injection: not found — tagged templates only, a closed sort set, and a validated number format.
- A06 Insecure design / API6: not found — abuse cases AB1–AB4 have tests; the manual number is bounded
  and the floor only rises; O2 is the accepted AB3 design.
- A07 Authentication / API2: n/a — no auth code changed.
- A08 Data integrity: not found — registry PK, CHECKs, guard trigger, version-guarded write; O1 and O3
  are fail-closed robustness notes.
- A09 Logging and alerting: not found — the activity log records the old and the new number; no secret
  and no control character; no new log of user text in a message string.
- A10 Exceptional conditions: not found — `AppError` mapping with fixed messages; unhandled errors give
  a fixed 500; the trigger text does not reach the client.
- API3 Object properties: not found — mapped DTOs; `po_number_sort` stays internal.
- API4 Resource consumption: not found — `take` ≤ 500, list window ≤ 10,000, indexed lookups, 60 s
  timeout unchanged. Gap S22 (no `statement_timeout`) is unchanged by this diff.
- API9 Inventory: n/a — no route added, removed, or renamed; the integration OpenAPI document needs no
  update.
- API10 Third-party APIs: n/a — no outbound call changed.

## Re-review

1. `bun run --cwd apps/api test src/test/purchase/po src/test/purchase/receipt/receipt.service.test.ts src/test/qc/incoming/incoming.receive.test.ts src/test/integration/purchase-order.routes.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts` — exit 0, 1073 pass, 0 fail, 69 files, 44.12 s.
2. `bun test --cwd apps/api src/test/migration/po-number-six-digits.migration.test.ts` — exit 0, 15 pass, 0 fail (CHECK bound, trigger 23505, AB1 two-transaction race).
3. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` — exit 0.
4. `bun run check:security -- --base "3aa2fd71491953c16460e02b82911adfdbc05de2" --head HEAD` — exit 0, `security-quality: PASS (45 changed files, 1 security scope(s))`.
5. `bun run check:security -- --base "3aa2fd71491953c16460e02b82911adfdbc05de2" --head HEAD` after the O3 fix — exit 0, `security-quality: PASS (46 changed files, 1 security scope(s))`.
6. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` — exit 0 (0 conventions errors, 74 arch tests pass, typecheck clean).
7. `bun run --cwd apps/api test src/test/purchase/ src/test/qc/incoming/ src/test/integration/purchase-order.routes.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts` — exit 0, 1441 pass, 0 fail, 93 files, 62.05 s.
8. `bun run --cwd packages/shared test` — exit 0, 2010 pass, 0 fail, 117 files.
9. `bun run check:parity` — exit 0, enum-parity 0 error, module-parity 0 warn.
