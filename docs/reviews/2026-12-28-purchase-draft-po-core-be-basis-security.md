# Security Review — Draft PO core, be-basis track (T8–T11)

Scope: apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts (history types out of the timeline, T8), apps/api/src/test/migration/po-draft-core.migration.test.ts (migration constraint tests, T9), apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts and apps/api/src/modules/application/purchase/po/po.service.ts (submit gate BR6/BR9, T10), apps/api/src/modules/application/purchase/po/approval/blockers.utils.ts, apps/api/src/modules/application/purchase/internal/purchase-order-priority.shared.ts, apps/api/src/modules/application/purchase/internal/purchase-order-history.shared.ts (blocker, Priority, and history helpers, T11)
Skill: backend-security-review
Findings: 2 low, 0 must fix (F1 and F2 below); both fixed
Remediation: F1 and F2 fixed in commit fbc238794c, with one RED-first test each in `po.history-snapshot.test.ts`.
Re-review: bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD → security-quality: PASS (45 changed files, 1 security scope(s)), run on fbc238794c
Status: PASS

## Backend Security Review — be-basis (apps/api)

Routes reviewed: 0 changed. The track adds no route, no permission key, no request or response field, no migration file, no queue, and no dependency. The migration SQL (T6) is outside this track; T9 only tests it.

### 🔴 Must fix
None.

### 🟡 Should fix
1. **FIXED in fbc238794c** — **purchase-order-history.shared.ts `diffDraftSnapshots` — line lookup by slug uses plain objects (S10, D07)**
   Risk: `before.lines[slug]` for a slug named `constructor` or `__proto__` returns an inherited value, not `undefined`, so a line would be read as an existing line with garbage values. Today the slugs are server-generated (`poi-…`), so no caller can reach this: Low.
   Fix: read lines with `Object.hasOwn(lines, slug)`, or build the snapshot with `Map`/`Object.create(null)`. Add one test with a slug `constructor`.
2. **FIXED in fbc238794c** — **purchase-order-history.shared.ts `sameValue` — equality is `JSON.stringify` (S17)**
   Risk: two arrays (`charges`, `payment_terms`) with the same content and another key order compare as changed, so a save with no real change writes a `DRAFT_UPDATED` row. The history gets one extra row; no value is lost and no value leaks: Low.
   Fix: compare with a stable stringify that sorts object keys, or build the arrays with a fixed key order in one writer function. Add a test with the same array and swapped key order.

### Coverage (owasp.md)
- Idempotency: n/a — no write endpoint changed. The bulk claim table is only tested (T9: null `response`, unique scope and key, 64-character hash); T28 owns the claim logic and its race tests.
- Race conditions: not found — the gate still runs after the lock step in `runPublishChecks`, inside the transaction. `readCompletenessInput` reads `manual_qty` from the locked item rows. The new helpers are pure.
- N+1: not found — `readCompletenessInput` keeps its single `Promise.all` batch; it gains one column and no query. The blocker, Priority, and history helpers do no I/O.
- A01 Access control / API1 / API5 / API7: not found — no route, guard, or scope check changed. The gate stricter than before closes a back door: an incomplete draft cannot reach `PENDING_APPROVAL` or publish, also with the approval setting off (AB5, tested).
- A02 Misconfiguration / API8: n/a — no config, header, or CORS change.
- A03 Supply chain: n/a — no dependency change; `check:audit` not needed.
- A04 Cryptography: n/a — nothing hashed or encrypted. The 64-character `request_hash` CHECK is tested only.
- A05 Injection: not found — no SQL added. T9 test SQL uses bound parameters and fixed identifiers, on a disposable replay database.
- A06 Insecure design / API6: not found — BR6 and BR9 keep the submit and approve gate as one function for submit, bulk submit, flag-off submit, and approve. D5 is tested: approve refuses a `PENDING_APPROVAL` PO without terms or ETA.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — the new CHECK rules are proven by T9: `ordered_qty >= 0` with `manual_qty <= ordered_qty`, no line on a `DRAFT_*` history row, and the hash length.
- A09 Logging and alerting: not found — the timeline skip logs nothing new; a draft history row is never shown in the `timeline` of the detail (H06), so no before and after value of a draft reaches an old web build.
- A10 Exceptional conditions: not found — `parseHistoryChanges` never throws on a broken row and gives `changes: []`. `deriveBlockers` ignores unknown keys. Tested.
- API3 Object properties: not found — `parseHistoryChanges` reads only the closed key lists, so an unknown stored key never reaches the response; objects and arrays become JSON text.
- API4 Resource consumption: not found — the helpers are linear in the size of one row; one row stays bounded (data.md → Bounds of the stored snapshot). `src/test/purchase` ran without new slow cases.
- API9 Inventory: n/a — no endpoint added in this track.
- API10 Third-party APIs: n/a — no outbound call.

### ✅ Checked, no issue
- Authorization: no route touched. The helpers hold no actor, no permission, and no scope; the callers (be-read, be-draft, be-submit) own `requirePerm` and the category check.
- SQL and N+1: no `await` in a loop in the changed production code. T9 reuses the `qc-migration-replay` helper; scratch rows skip foreign keys only inside a replay database named `<test database>_replay_*`, and the test database itself is untouched.
- Fraud and integrity: the server still computes totals and status. The gate reads stored line values only (`manual_qty`, allocation existence), never a request value (S10). Decimals compare with `Prisma.Decimal`, no float (S12).
- Tests: the removed hotfix expectations are replaced by BR6/BR9 cases; the five S12e timeline audit tests are kept beside the new draft type cases.

### Abuse-case walk
No mutating endpoint is in scope. The one behavior change (the gate) is a state transition guard.

| Case | Result |
|---|---|
| 1 tamper: a client sends no ETA, no terms, or no note | refused by the gate with 422 `PO_INCOMPLETE` (AC11, AC28, AB5) |
| 2 repeat | n/a: no write path in this track |
| 3 low-priv, 4 other scope | n/a: no route in this track |
| 5 amount: price or quantity 0 | listed as `items` by the gate (AC11); `ordered_qty = 0` is legal only on a draft line (T9) |
| 6 posted record: a PO with an old status | `deriveBlockers` gives `[]` for every status except `DRAFT` and `PENDING_APPROVAL` |
| 7 file or CSV | n/a |

### Deploy note (not a finding)
The stricter gate makes a `PENDING_APPROVAL` PO without terms, ETA, or a note above its allocation answer 422 at approve until a correction (README D5, accepted by the user 2026-12-27). The deploy checks 1 and 2 of flow.md count these POs on a production dump before release.
