# Security review: be-basis track of the recommendation approval (T10–T15, with T90 and SE1)

Date: 2026-12-25
Branch: feature/recommendation-approval-v3-contract (contract worktree; plan Execution Context → Deviation)
Plan: docs/plans/2026-12-24-recommendation-approval.md (T16), plan branch at a419ff4fc8
Position: BE (Orca worker, task `task_cf67d9d671a0`; this run is the `self-review BE` of be-basis)
Reviewer: claude:claude-opus-5-5, the model that also built the track. The Codex CODE review of T17 reads the same range.
Range: `1c58f79c15^..9390b29ee6` (the parent of the T90 commit to the last test commit; PK1, P1-R8-F3)
Commits: T90 `1c58f79c15`, T10 `83be565bbc`, SE1 `6581fa9f27` and `79e6c4a5fd`, T11 `17946869bd`, T12 `41924c7e3f`,
T13 `64fa87e75e`, T14 `c95b443e59`, T15 `43ed746b55`, T16 test fixes `9390b29ee6`. The merge `9f19a4806e` and the plan
commits in the range change only `docs/`.

Scope: apps/api (forecast/internal/sign-off: the stage, the content, the legacy closing guard, the unit identity, the signed action check order, the unit lock; the old sign-off functions of General, Prodev, and Discontinue; purchase/po: the allocation gate of createDraft and replaceDraft; purchase/po/candidates: the bulk approve messages; forecast/discontinue/material: the Priority report column; prisma migration 20261230000100_recommendation_approval), packages/shared/src/forecast/recommendation
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: the source is the source of `d6445c1809` (the CODE review r1 to r4 fixes of T17; r4 adds one id helper and test changes only; r3 moves the completeness check of the locked WO set before the stage gate: the snapshot reader, the bound before the recovery, one locked WO row set for the lock-set check, the item checks, the gate, and the write, the item checks before any unit code, EXCLUSIVE locks on legacy units for the allocation writers, the typed preview skip); this record adds no code.
`bun run check:security -- --base 1c58f79c15^ --head HEAD` on `d6445c1809`: exit 0, `security-quality: PASS (67 changed files, 1 security scope(s))`.
Status: PASS

Status rule: PASS means no high or medium finding is open. be-basis adds no route, no permission key, no request field that
the server trusts, and no job. It changes the answers of existing routes for a unit of the new flow and for a finished legacy unit.

## Routes reviewed

32 routes. No route, method, middleware, or permission key changed in the range. Each one still has `requirePerm` or
`requireAnyPerm` first (BSEC001).

- Old sign-off routes (15): `forecast/rm/sign-off`, `forecast/discontinue/sign-off`, and `prodev/:projection/sign-off`, each
  `GET /`, `POST /`, `POST /revoke`, `POST /approver`, `POST /approver/revoke`. The sign and revoke routes keep
  `requirePerm(finalize | prodev.manage)` or `requireAnyPerm(approver keys)` and `forbidActAs`. Changed behavior: after the
  EXCLUSIVE unit lock, `assertLegacyUnitsOpen` answers 409 `RECOMMENDATION_FLOW_UNIT` for a new-flow unit and 409
  `RECOMMENDATION_LEGACY_CLOSED` for a finished legacy unit (T13). The approver key check (403) stays before the transaction.
- WO writers and approve (RM item save, reset, approve, correction save and delete; Prodev upsert, discard, correction;
  Discontinue save; candidates single and bulk approve): `WRITER_GATE` and `APPROVE_GATE` gain a `recommendation` rule.
  For a legacy unit the old rule is unchanged. A new-flow unit answers 409 `RECOMMENDATION_LOCKED` in WAITING_APPROVAL and
  APPROVED, and approve per row answers 409 `RECOMMENDATION_FLOW_UNIT` (T11).
- PO draft create and replace, Add To PO of the candidates: the allocation gate runs over the target allocations (T14).
- Discontinue material report CSV and print: the new `work_order_priority` column prints an empty cell (T90).

No `me/` route and no global lookup list is in scope.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Items checked in depth

- **Permission before the gate in createDraft** (`po.service.ts`, `createDraft`) [Certain, read and run]. T14 moved
  `assertPurchaseOrderPermission(actor, lockedSupplier, "write")` before `lockWorkOrders` and the gate. An actor of
  another category gets 403 and learns nothing about the unit of a WO (S05). `replaceDraft` already checks the
  permission right after `lockPurchaseOrder`, before the gate.
- **Allocation gate target set** (`allocationGateTargets`, `assertAllocationStage`) [Certain, read and run]. The client
  cannot skip the gate by a body value. The stored allocations come from the database after the PO row lock
  (`readStoredAllocations`), and the request allocations come from the validated body. A target is a new line key (item,
  unit, WO), a raised quantity, or a raised WO total. A request that lowers or keeps an allocation is not a target, so it
  never adds placed quantity to a closed unit. The lock-set check covers every locked unit (409 `STALE_RM_WORK_ORDER`).
  The closure guard and the stage check run over the target units; BR30 legacy WOs skip only the stage check.
  The quantity cap of a WO is unchanged and still runs after the gate. The mutation "no closure guard" failed the new
  case in `candidates.item-candidates.test.ts` (recommendation approval BR27, PI1) and was restored.
- **Legacy closing guard** (`recommendation-legacy-guard.shared.ts`) [Certain, read and run]. It runs under the
  EXCLUSIVE unit lock in the four sign-off transactions, and under the SHARED unit locks plus the WO row locks in the
  allocation gate (D14). The open-WO read is one tagged-template query with `= ANY(${ids}::int[])`; no
  `$queryRawUnsafe`. The sum uses `allocated_qty - cancelled_qty` in the item unit (A24). The held-lock tests of T13
  prove the order.
- **Stage computation** (`recommendation-stage.shared.ts`) [Certain, read]. The latest row is chosen by `seq`, never
  by a timestamp. `loadLatestSignOffs` is one `DISTINCT ON` query; the unit filter is built from `Prisma.sql` fragments
  with bound values and the enum casts as code constants. `lockUnits` takes all keys in one set-based query in
  ascending order. `endStaleEmptyConfirmations` is a guarded update (`ended_at: null`) under the EXCLUSIVE lock; its
  `ended_at` uses the app clock like the other sign-off ends, and no rule compares it (the order is `seq`).
- **Signed action check order** (`recommendation-action-request.shared.ts`) [Certain, read and run]. The key lookup
  runs before the locks and again under them. The scope holds the action and the actor id from the token, the key is
  lower-cased once, and the request hash is `hashRequest` of the canonical body. Another hash answers 409
  `IDEMPOTENCY_CONFLICT` through `assertSameRequest`. The first result is stored in the same transaction; a P2002 on
  the key replays the winner. No route calls it yet (be-core and be-approve do); T12 tests the order with spies.
- **Unit identity of a change row** (`recommendation-unit-identity.shared.ts`) [Certain, read]. The unit comes from
  the item, the scope, and the period in the database, never from the client. One batched group read (D09). The
  migration CHECK `rm_work_order_changes_unit_shape_check` backs the shape (D13); SE1 made each scope branch
  `IS NOT DISTINCT FROM`, so a NULL scope cannot pass a branch.
- **Fingerprint and Trash filter** (`sign-off-content.shared.ts`) [Certain, read]. A legacy unit keeps the four-field
  tuple and the rows of today, so no old sign-off turns stale at the cutover. A new-flow unit adds Priority and drops the
  rows of an item in Trash. The legacy read is one query for all units.
- **Migration edits** (SE1) [Certain, read]. The file now opens with `BEGIN` and ends with `COMMIT`, so a failure
  leaves none of migration B. `recommendation_sign_offs_end_note_check` refuses an end note without an end reason. The
  migration is not deployed anywhere (contract lock on this branch only).
- **Contract** [Certain, read]. `ResponseRecommendationApprovePreviewSchema` gains an optional `rows` array of
  `RecommendationItemRowSchema` (a response field; the server fills it in be-approve). No request field changed.
- **Bulk approve messages** (`candidates.service.ts`) [Certain, read]. Two fixed Indonesian messages for the two new
  codes. No user value reaches them.

## Business rules and tests (L007)

| Rule | Test |
| --- | --- |
| BR20 (legacy row decides the flow) | `forecast/sign-off/recommendation-fixtures.test.ts`, `recommendation-flow.stage.test.ts`, `sign-off.legacy-guard.test.ts` |
| BR1, BR4, BR7, flow.md Stage computation | `forecast/sign-off/recommendation-flow.stage.test.ts` |
| BR3, BR9 (content, Priority, Trash filter) | `forecast/sign-off/recommendation-flow.content.test.ts` |
| BR12, S11 (check order, replay, conflict) | `forecast/sign-off/recommendation-action-request.test.ts` |
| BR22, A29 (unit identity of a change row) | `forecast/sign-off/recommendation-unit-identity.test.ts` |
| BR27, AC45 (legacy closing) | `forecast/sign-off/sign-off.legacy-guard.test.ts` (General, Prodev, Discontinue routes and functions, held lock) |
| BR28, BR30, PI1 (allocation gate) | `purchase/po/po.allocation-gate.test.ts` ("T14: the allocation gate seam"), `purchase/po/candidates/candidates.allocation-gate.test.ts`, `candidates.item-candidates.test.ts` (finished legacy move) |
| S05 (permission before the gate) | `purchase/po/po.allocation-gate.test.ts` |
| A02, N16 (S1 edges per track) | `test/arch/slices.arch.test.ts` |

## Coverage (owasp.md)

- Idempotency: not found. The signed action check order stores scope, key, and hash in one transaction with a unique
  index (S11); no route uses it yet. The old sign-off routes keep their partial unique index and guarded updates.
- Race conditions: not found. The guard and the gates run under the unit advisory locks and the WO row locks in the
  documented order (D14); held-lock tests in T13 and T14.
- N+1: not found. Every new read is batched per scope or set-based (`loadUnitContents`, `findLegacyUnitKeys`,
  `loadLatestSignOffs`, `resolveUnitFlows`, `resolveChangeRowUnits`); no `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: not found. No route or key changed; createDraft now checks the category
  permission before the gate (S05).
- A02 Misconfiguration / API8: n/a. No config, CORS, header, or env change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. The fingerprint and request hash use the existing SHA-256 helpers; no secret.
- A05 Injection: not found. Every raw query is a tagged template or `Prisma.sql` with bound values; enum casts are code constants.
- A06 Insecure design / API6: not found. The closing guard blocks new allocations and old actions on finished legacy
  units; the target set keeps lowered and kept allocations editable.
- A07 Authentication / API2: n/a. No token or session change.
- A08 Data integrity: not found. CHECK constraints back the new shapes; SE1 closed the NULL branches; the stage is computed
  under the lock, never stored.
- A09 Logging and alerting: n/a. No log or activity change; refusals throw `ConflictError` before any write.
- A10 Exceptional conditions: not found. Every refusal is a typed 409 or 503 before a write; a throw rolls back the transaction.
- API3 Object properties: not found. The one new response field (`rows`) holds item rows the caller may read; no request field.
- API4 Resource consumption: not found. The unit lists come from capped request bodies or from one WO set; no new unbounded list.
- API9 Inventory: n/a. No new route.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST sign-off (maker, approver, revoke; 3 scopes) | ok: the unit and the flow come from the database | ok: EXCLUSIVE lock, partial unique index | ok: 403 before the transaction | n/a: units have no owner | n/a | ok: finished legacy unit 409 | n/a |
| WO writers and approve (single, bulk) | ok: stage from the database | ok: SHARED lock, version check | ok: unchanged keys | n/a | unchanged | ok: new-flow WAITING_APPROVAL and APPROVED 409 | n/a |
| PO draft create and replace, Add To PO | ok: stored allocations read after the PO lock | ok: PO version check, idempotency key of Add To PO unchanged | ok: 403 before the gate | ok: category check | ok: WO cap unchanged | ok: finished legacy move 409 | n/a |
| Discontinue material report CSV and print | n/a | n/a | unchanged | n/a | n/a | n/a | ok: the new cell is always empty |

## Verification

- `bun run --cwd apps/api test` on `43ed746b55`: exit 1, 13562 pass, 3 fail (all three from the be-basis gates).
  Fixed in `9390b29ee6` (setup, plus one assertion change approved by the orchestrator, msg_82f57ebf6b29, PI1).
- `NODE_ENV=test bun test --serial --isolate src/test/forecast/rm/rm-reset-work-order-eligibility.test.ts src/test/purchase/po/candidates/candidates.item-candidates.test.ts`: exit 0, 41 pass.
- `bun run --cwd apps/api test` on `9390b29ee6`: exit 0, 13566 pass, 0 fail, 853 files.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0.

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
