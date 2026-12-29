# Backend security review: purchase draft flexibility, track be-split (T34)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T34 (self-review BE). Branch `feature/purchase-draft-flexibility-be-split`.
Scan range: `d98af10130..HEAD` (T32 service, the T32 follow-up, T33 routes, and the T34 fixes).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po/split, apps/api/src/modules/application/purchase/po/po.route.ts
Skill: backend-security-review

## Routes reviewed: 2

| Route | Gate | Validation | Log |
| --- | --- | --- | --- |
| `POST /api/app/purchase/po/:slug/split/preview` | `requireAnyPerm` of the three `:write` keys; the service checks the category (S05) | `validate("param")`, `validate("json", RequestSplitPreviewSchema)` (strict) | none: it writes nothing (D8) |
| `POST /api/app/purchase/po/:slug/split` | the same three keys; the lock steps check the category before any lock and again under the PO lock | `validate("param")`, `validate("json", RequestSplitSchema)` (strict, `idempotency_key`, `expected_version`) | one `UPDATE` row; none on a replay (BR18) |

The mount in `po.route.ts` is one import line and one mount line before the `/:slug` handlers (N8). The preview path comes first in `split.route.ts`.
No other route of the module changed. The actor comes from `c.get("user")` only (S10).

## Findings

One low finding, fixed. Three integration items belong to other tracks or to the orchestrator.

1. **F-1 (low, S22, D14): the save rules of the resulting drafts ran in parallel on one transaction connection.** `assertSaveRules` used
   `Promise.all` over the resulting drafts. A transaction holds one connection, so the queries queue up and `pg` warns
   ("Calling client.query() when the client is already executing a query"; it fails in pg 9). The first refusal wins in draft order, so the
   result does not change. Fix: the drafts are checked one after the other, at most 11 (the draft bound of the lock helper), and the first
   refusal stops the loop.
   Proof limit: `pg` warns once per process and the basis `recomputeDraft` warns first (see I-1), so no test can tell the two sources apart.
   The test-first rule could not be met for this one fix. The behavior is the same, and all 34 tests of `./src/test/purchase/po/split` stay green.

Integration items (no change made here):

- **I-1 (low, basis file, not changed by this track):** `recomputeDraft` in `draft-action.lines.shared.ts:349` runs three `findMany` calls
  with `Promise.all` inside the action transaction. This is the source of the `pg` deprecation warning that all split tests print.
  Owner: be-basis (ARC). It should become sequential awaits before pg 9.
- **I-2 (be-merge open check (c)):** a draft that a parallel action removes while the split waits for the PO row lock answers **404**,
  not 409 `STALE_PURCHASE_ORDER_VERSION`. `lockPurchaseOrder` of the basis finds no row after the delete commits. The split changes nothing and
  leaves no key row. Test: `split.races.test.ts` → "the origin draft is merged away while the split waits" (held lock, no sleep). It passes and documents the 404.
- **I-3 (open check (a)):** an FG quantity that is not whole in the item unit is refused by the service with **422** (`itemUnitQuantity`,
  BR15), not 400. The schema holds only 2 decimals. The route test asserts 422 and the text "bilangan bulat".

Notes weighed and closed:

- **N-1 (accepted, D09):** `applySegments` awaits `moveLine` or `divideLine` per divided line, and `runSplit` awaits `recomputeDraft` per resulting draft.
  Each loop is bounded by the request schema (100 lines per part, 10 parts) and by the 60 s transaction timeout. The writes need the order of
  the lock steps, and one connection serves the transaction anyway. No list endpoint is affected.
- **N-2 (accepted, S22):** `loadLines` has no `take`. It reads the lines of one locked draft, and the draft save caps a draft at 100 lines.
  The preview reads the same set without a lock.
- **N-3 (accepted):** the preview takes no key and no lock (D8); the write repeats every check. A preview of a draft in `PENDING_APPROVAL`
  returns the `IN_APPROVAL` blocker; any other status answers 422.
- **N-4 (accepted, S26):** the activity text holds `body.kind` (an enum) and slugs that the server made. No user text reaches the log.
- **N-5 (coverage note):** AB3 and AB4 (category scope) have no split-specific test. The category check is the basis lock step 1 and step 4
  (`draft-action.locks.test.ts`, "403 before any unit lock"). The split calls `lockDraftActionResources` first, and `previewSplit` calls
  `assertCategoryPermissionBeforeLocks` first. The plan names AB1 and AB2 for T32 and T33.

## Checklist

1. Authorization (S01, S05): both routes have `requireAnyPerm` first. Tests: 401 on both paths, 403 for a read-only key on both paths, with
   nothing changed (`split.routes.test.ts`). The category check runs before any lock and again under the PO lock.
2. SQL (D04, D05, BSEC003): no raw statement in the folder (grep run, no `$queryRaw`, no `Unsafe`, no `Prisma.raw`). All writes go through Prisma
   or the basis writers.
3. Input (H02, H03, S06, S22): strict schemas; slugs, quantities, and the reason have bounds in `@erp/shared` (10 parts, 100 lines per part, 100 keep rows,
   quantity above 0, `keep` at least 0). The unit precision is a service rule (BR11) with a test for RM and FG. A line slug that the draft does not hold answers 400.
4. Data exposure (H04, E04): the response holds slugs, versions, and line counts. Blocker rows hold the item name, quantities, and the unit, for
   the caller's own category only. No Prisma text reaches the client.
5. Idempotency (S11, T08): `runPoAction` stores scope `po-split:<actor>` + key + hash in the action transaction. A replay returns the first result and writes
   no second log row. Another body answers 409 `IDEMPOTENCY_CONFLICT`. A parallel pair of one key makes one effect (`split.races.test.ts`).
6. Races (D12, D14, T07): the lock steps 1–7 of the basis. A submit that commits while the split waits gives 422 `IN_APPROVAL`; a stale version gives
   409 `STALE_PURCHASE_ORDER_VERSION`; a merged-away draft gives 404 (I-2). All three tests use a held lock, no sleep decides the order.
7. Integrity (S10, S12, S13, BR12): the server reads every stored value (strict schema, AB2 test with four forged keys). The WO sum guard
   (`assertWorkOrderSumsUnchanged`) runs after the writes. The history rows and unit events are append-only writes (S17).
8. Save rules (BR19): the PO date rule and S4-1 BR11 run for every resulting draft inside the transaction; a refusal rolls back (AC29, one row with `message` per ARC change 79784c7650).
9. Organization scope (S09): no tenant boundary is added.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
| --- | --- | --- | --- | --- | --- | --- | --- |
| POST /:slug/split | ok (AB2, strict schema, S10) | ok (key replay, parallel test) | ok (403) | ok (basis category lock, N-5) | ok (400 for 0, negative, 11 parts, 101 lines; 422 for FG and RM precision; QUANTITY_MISMATCH, UNALLOCATED_QUANTITY, AB1) | ok (only DRAFT; `PENDING_APPROVAL` gives `IN_APPROVAL`; other status 422) | n/a |
| POST /:slug/split/preview | ok (strict schema) | n/a (read-only) | ok (403) | ok (basis category check) | ok (same schema and plan) | ok | n/a |

### Coverage (owasp.md)
- Idempotency: not found: checked the key scope, the replay before state, the 409 conflict, and the parallel pair (`split.races.test.ts`).
- Race conditions: found (low, integration item I-2): a merged-away draft answers 404; checked the held-lock tests for submit, stale version, and delete.
- N+1: not found: checked every `await` in a loop (N-1); both loops are bounded by the schema and need the lock order.
- A01 Access control / API1 / API5 / API7: not found: `requireAnyPerm` on both routes, category check in the service, actor from the token, no outbound call.
- A02 Misconfiguration / API8: n/a: no config, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: the key hash uses the basis `hashRequest`.
- A05 Injection: not found: no raw SQL; no user text in the log message or a header.
- A06 Insecure design / API6: not found: server-computed totals, source, and versions; the WO sum guard and the key back the rules.
- A07 Authentication / API2: n/a: no token or login change.
- A08 Data integrity: not found: checked the sum guard, the history rows, and the rollback on a refused save rule.
- A09 Logging and alerting: not found: one activity row per write; none for a replay or a preview.
- A10 Exceptional conditions: found (low, F-1 and I-1): the `pg` concurrent-query warning; the other answers are typed `AppError` values.
- API3 Object properties: not found: strict request schemas (AB2), mapped response DTOs.
- API4 Resource consumption: not found: bounds in the schema (N-1, N-2), 60 s transaction timeout, at most 11 drafts in the lock helper.
- API9 Inventory: not found: two routes under the existing PO mount; they are internal (`/api/app`), not integration routes.
- API10 Third-party APIs: n/a: no outbound call.

## Checks run before this record

- `bun run --cwd apps/api test ./src/test/purchase/po/split`: 34 pass, 0 fail (3 files).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error and 1 existing warning outside this track, arch 131 pass, tsc clean).
- `bun run --cwd apps/api typecheck:heap`: exit 0.
- New tests of T34: FG precision (service and route), merged-away origin (held lock). Mutation proof for the FG service test: the FG case switched off in
  `assertUnitPrecision` makes the test fail ("Received promise that resolved"); the code was restored.

Findings: F-1 fixed (low); I-1, I-2, I-3 recorded for the orchestrator.
Remediation: F-1 sequential save-rule checks; the three open checks of the orchestrator have tests.
Re-review: `bun run check:security -- --base a26f39deb5bc26eab7ca456b938604705b4c914b --head HEAD` on commit `9e99a0c1f9`: `security-quality: PASS (125 changed files, 2 security scope(s))`.
Status: PASS
