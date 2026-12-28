# Backend security review: SO upload review, track be (T11)

Plan: `docs/plans/2026-12-28-so-upload-review.md`, task T11 (self-review BE). Branch `feature/so-upload-review-be`.
Scan range: `926b478d97..HEAD` (T7 `a891fb5af3`, T8 `3f9eeacc42`, T9 `9f61f1ddaa`, T10 `88c29a40da`).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/warehouse/stock-opname
Skill: backend-security-review

## Routes reviewed: 14 routes of the touched sub-features

| Route | Key | Change in this track |
| --- | --- | --- |
| `POST /:slug/post` | `warehouse:opname:write` | T10: extreme item → 409 after the lock |
| `POST /:slug/approve` | `warehouse:opname:approve` + `forbidActAs` | T10: `extreme_confirmed_count`, 422, hash |
| `POST /:slug/return`, `POST /:slug/cancel` | approve; write or approve | none |
| `POST /:slug/finish` | `warehouse:opname:write` | T9: status rule |
| `POST /:slug/corrections` | `warehouse:opname:write` | T9: status rule |
| `POST /:slug/counts/preview` | `warehouse:opname:write` | T8: preview fields |
| `GET /:slug/items`, `GET /:slug` | read | T7: `extreme_only`, `abs_difference`, `is_extreme`, `extreme_count` |
| `start`, `count-template`, `item-options`, `items`, `GET corrections` | unchanged | none |

No route changed its key or its middleware order. `validate("json", RequestApproveStockOpnameSchema)` is a `z.strictObject`
with `extreme_confirmed_count` as an integer ≥ 0 (no upper bound; the server compares it with its own count).

## Findings

Section result: no 🔴 and no 🟡 finding. Two notes were weighed and closed.

1. **Note N-1, rejected with evidence (S14, A09):** the activity log of an approve does not name `extreme_confirmed_count`.
   A successful approve always has a confirmed number equal to the server count (the service refuses any other number
   inside the opname lock). The count follows from the lines, and the decision row names the approver. A log field adds nothing
   a reviewer cannot derive. Proposed fix if the owner wants it anyway: add the count to the controller log description.
2. **Note N-2, not a security item (formatting):** `plan.service.ts` line `const ITEM_LINE_COLUMNS =Prisma.sql` (T7) lacks a space
   after `=`. Proposed fix: add the space. It changes no behavior.

## Checklist

1. Authorization (S01, S05, S14): every route keeps its `requirePerm`. Approve and return keep `forbidActAs`. The approver key is
   read from the database in the transaction (`currentAuthority`) before the replay answer. The PJ cannot approve through the
   post route: post needs status COUNTED, and a COUNTED opname holds no extreme item (BR30).
2. SQL (D04, D05, D09): the new SQL fragment (`extreme`, `absDifferenceOrder`) uses `Prisma.sql` tagged templates and the constant
   `EXTREME_PCT`. `abs_difference` and `extreme_only` come from the shared schema enum and boolean. No raw interpolation. The
   approve check reads all lines with one `findMany` (no `await` in a loop).
3. Input (H02, H03): the body goes through `validate("json")`. The strict object rejects unknown keys.
4. Data exposure (H04, S03, BR10): while the result is hidden (COUNTING round 1), the preview never adds `system_qty`, `difference`,
   or `is_extreme`; `extreme_only` is ignored and `abs_difference` falls back to the group order; `summary.extreme_count` and
   `is_extreme` are null. Tests: `preview-review.test.ts` (AB10), `extreme.service.test.ts` (AB6 for the hidden result).
   The 422 message states the server extreme count to an approve-key holder. That holder reads the same number in the detail.
5. Fraud and integrity (S10–S14, D12–D14):
   - The client sends only a confirmed number. The server counts the extreme items itself after `lockOpname`, after the replay
     check and the status check (N3), and before any posting.
   - Replay (S11): the hash of an approve adds `extreme_confirmed_count` when it is above 0. A replay with another count answers
     409 `IDEMPOTENCY_CONFLICT`. A missing count and 0 hash alike, and a key stored before BR32 still replays.
   - Race (T07, L381): a correction that makes an item extreme takes the opname row lock first; the approve that waits on the
     lock then reads the new count and answers 422. The held-lock test proves it.
   - Post of a stale COUNTED opname with an extreme item answers 409 and posts nothing (AB12).
   - State transition (D12): `settleItemStatus` and `finishItemLines` use the same `needsApproval` rule inside the locked
     transaction. A cross-table invariant ("POSTED has no unconfirmed extreme item") has no database constraint; the opname row
     lock plus the service check hold it (D13 accepted for a rule that spans two tables).
6. Abuse cases of the plan: AB10 (preview leak), AB11 (approve without the check), AB12 (post bypass) each have a test.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
| --- | --- | --- | --- | --- | --- | --- | --- |
| POST approve | ok: server count (S10) | ok: hash with count (S11) | ok: key + DB re-read (S14) | ok: scope 404 (S05) | ok: int ≥ 0, compared | ok: status 409 | n/a |
| POST post | ok | ok: unchanged | ok | ok | n/a | ok: status 409 | n/a |
| POST finish / corrections | ok | ok: unchanged | ok | ok | ok: unchanged | ok: status 409 | n/a |
| POST counts/preview | ok: no system field when hidden | n/a (writes nothing) | ok | ok | ok: unchanged | ok | ok: unchanged parser |

### Coverage (owasp.md)
- Idempotency: found and fixed in design: approve hash covers the confirmed count; replay with another count is 409. Checked the post route: unchanged.
- Race conditions: not found: checked the opname row lock order (opname, Warehouse, items) and the held-lock test of correction against approve.
- N+1: not found: checked `countExtremeItems`, `previewItemCounts`, and the list SQL; one query each.
- A01 Access control / API1 / API5 / API7: not found: checked keys, `forbidActAs`, scope, and the PJ rule on every route above.
- A02 Misconfiguration / API8: n/a: no config, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: the request hash keeps `sha256` through `stockRequestHash`.
- A05 Injection: not found: checked the tagged-template SQL fragments.
- A06 Insecure design / API6: not found: the extreme rule has one TypeScript helper and one SQL twin with the same rounding (N2).
- A07 Authentication / API2: n/a: no token or login change.
- A08 Data integrity: not found: see checklist 5 (status rule and lock).
- A09 Logging and alerting: not found: see note N-1; approve and post keep their activity log.
- A10 Exceptional conditions: not found: the 422 and 409 answers are typed `AppError` values with no internal text.
- API3 Object properties: not found: preview adds fields only when the result is visible.
- API4 Resource consumption: not found: `take` caps are unchanged; the preview file cap (1 MB) is unchanged.
- API9 Inventory: n/a: no new route.
- API10 Third-party APIs: n/a.

## Checks run before this record

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, arch 131 pass, tsc clean).
- `bun run --cwd apps/api test:serial src/test/warehouse/stock-opname/`: 269 pass, 0 fail.
- `bun run --cwd apps/api test:serial src/test/warehouse/my-tasks/`: 13 pass, 0 fail.
- `bun run check:parity`: exit 0.

Findings: none open; N-1 rejected with evidence, N-2 is not a security finding.
Remediation: none needed for security. N-2 (one space) goes to the code review.
Re-review: the scan `bun run check:security` runs in the orchestrator step O7; this launch ran the four checks above on commit `88c29a40da`.
Status: PASS
