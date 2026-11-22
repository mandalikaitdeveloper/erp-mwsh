# PO Approval General Backend Security Review

Scope: apps/api, diff `d4486040a..HEAD` (tasks T3 and T4: `approval.service.ts`, `po.service.ts` approval inbox and `viewer_can_decide`, removal of `lib/rbac/approval-hierarchy.ts`, `incoming-arrival.shared.ts`, and the changed tests)
Skill: backend-security-review
Findings: No 🔴 finding. Two 🟡 findings (F1 a decision trusts the token permissions with no database re-check; F2 the separation of duties compares one email per account) and four ℹ️ notes (F3 inbox reach, F4 the arrival message data, F5 dead code outside the ownership of this launch, F6 lock order). Details below, each with a proposed fix.
Remediation: dispositions of the orchestrator (2026-11-22):
- F1 rejected with evidence. The approve-key check was token-based before F1 too (`assertPurchaseOrderPermission` reads `actor.perms`, unchanged); the removed hierarchy read rank and Position, not the key. A Role reassignment revokes the access tokens at once (`apps/api/src/modules/application/rbac/account/account.service.ts:85`, `revokeAccountAccess`, #387). A Role permission edit keeps issued tokens up to `ACCESS_TOKEN_TTL_SEC` (900 s) for every key in the API: pre-existing, unchanged by this change, outside its scope.
- F2 accepted as the approved rule (BR11, user Q5; plan N2). No code change.
- F3, F4, F6 notes. No change.
- F5 accepted and fixed in `e0a33abec`: `takeSharedLock` removed from `apps/api/src/lib/rbac/locks.ts` (`rg takeSharedLock apps packages` found no caller and no test); the comment at `packages/shared/src/purchase/po/po.schema.ts:586-587` now reads "PENDING_APPROVAL, approve key of the category, not the creator or the submitter" (comment only). `LEGACY_PO_APPROVER_EMAILS` stays: no test needs the change.
Re-review: on `e0a33abec` from the repo root and `apps/api`: `bun run --cwd packages/shared gate` exit 0 (1665 pass, 0 fail); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, 1 old warn; arch 33 pass; typecheck 0); `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase src/test/qc src/test/rbac src/test/lib` exit 0 (1558 pass, 0 fail, 121 files); `bun run check:parity` exit 0 (0 error, 0 warn). No 🔴 finding remained; F1 is rejected with evidence, F2 is accepted by the approved rule, and F5 is fixed.
Status: PASS

## Security Review — PO approval general (backend)

Routes reviewed: 4 that this change touches. No route, key, or schema changed.
- `POST /api/app/purchase/po/:slug/approve` and `POST …/:slug/request-correction`: `requireAnyPerm(approve keys)` first, then `forbidActAs`, then `validate` (unchanged; N2 holds). The service still calls `assertPurchaseOrderPermission(…, "approve")` for the PO category.
- `GET /api/app/purchase/po/approvals`: `requireAnyPerm(approve keys)` (unchanged). The service filters by the categories the actor may approve.
- `GET /api/app/purchase/po/:slug`: `viewer_can_decide` is a display flag only.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/:slug/approve` | ok: actor from the token (S10); creator and submitter come from the locked PO and approval rows | ok: idempotency key replay; status check after the PO row lock | ok: 403 without the approve key of the category (S01) | ok: category scope by `assertPurchaseOrderPermission`; the creator and the submitter get 403 (S14), a system account too | n/a | ok: only `PENDING_APPROVAL` | n/a |
| POST `/:slug/request-correction` | ok | ok: status and version check under the lock | ok | ok: same SoD | n/a | ok | n/a |
| GET `/approvals` | ok: `category` filter is checked against the approvable categories | n/a | ok: 403 without a key; empty list for a foreign category | ok: own POs excluded (creator and pending submitter) | n/a | n/a | n/a |

Tests prove each row: `po.approval-hierarchy.test.ts` (AC16: lower-rank approver, system submitter, creator and submitter 403 including a system account, request correction, inbox, `viewer_can_decide`, route 200 and 403) and `po.decision.routes.test.ts` (peer account 200, SoD 403).

### 🔴 Must fix

None.

### 🟡 Should fix

1. **F1 — A decision trusts the permission list in the access token, and the old database read is gone (S01, S05).**
   Where: `approval.service.ts` (`approvePurchaseOrder`, `requestPurchaseOrderCorrection`), `middleware/auth.ts` (`requireActive`).
   Cause: `assertPurchaseOrderPermission` reads `actor.perms` from the token. Before this change the hierarchy check also read the approver's account, Role, and Position from the database under a row lock. That read refused an approver whose account had no Role or no ranked Position, and a Role change waited for the decision. Now only `requireActive` (account exists and is `ACTIVE`) reads the database.
   Risk: low to medium. An account that lost the approve key (Role change) keeps the right to decide until its access token expires (`ACCESS_TOKEN_TTL_SEC`). The same gap already exists for every other permission in the API. The approval is money-relevant (it issues a PO number and locks the rate), so one stale call has a lasting effect.
   Fix, either: (a) accept the risk, because the token TTL bounds it and the rest of the API behaves the same; or (b) re-read the approver's Role permissions in the decision transaction and answer 403 when the key is gone. (b) needs a shared helper in `lib/rbac/` and a test that demotes the account in the database and keeps its token. Recommendation: (a) for this change; open a follow-up for (b) as an API-wide rule.

2. **F2 — The separation of duties compares one email per account, so a person with two accounts passes (S14).**
   Where: `approval.service.ts` (both SoD checks, unchanged code).
   Cause: the check compares the actor email with `po.created_by` and `approval.submitted_by`. It cannot know that two accounts have one owner. The hierarchy gave a weak extra barrier (a peer or lower account could not decide). BR11 removed it on purpose (user Q5).
   Risk: low. It needs two accounts that both hold the approve key. The activity log still names each account.
   Fix: none in code. Accept as the approved rule (N2). Optional follow-up: a periodic report of POs where the creator and the approver share a device or a user record.

### ℹ️ Notes (no fix needed)

- **F3 — Inbox reach.** The inbox now lists every pending PO of the approvable categories except the viewer's own. It is bounded by the category check, `take` of the Query schema, and one `findMany` plus one `count` (no N+1). The old filter that hid POs by rank is gone; the data shown is the same list DTO that the approver may read.
- **F4 — The arrival message (#397).** The 422 `ARRIVAL_ROOM_EXCEEDED` message now names the RM name and code from the PO item snapshot (`rm_name_snapshot`, `rm_code_snapshot`). It adds no new data class: the same fields appear in the PO detail. The message goes into the JSON `message` field only; no log line or header uses it. The `details` path (`po_item_slug`, `room_qty`) is unchanged.
- **F5 — Dead code outside the ownership of this launch.** After this change `takeSharedLock` in `apps/api/src/lib/rbac/locks.ts` has no caller. `DIVISION_TREE` itself stays: the Division and Role writers take it exclusively. The comment at `packages/shared/src/purchase/po/po.schema.ts:587` still says "Position hierarchy". The seeded accounts `LEGACY_PO_APPROVER_EMAILS` in `src/test/setup.ts` no longer need the system Role. Fix: remove `takeSharedLock` and fix the comment in a task that owns those files (AGENTS.md guideline 6: this launch reports them and removes nothing).
- **F6 — Lock order (N1).** The decision transactions take the PO row lock first and no longer take `DIVISION_TREE` or the party rows. No other path takes a lock that now lacks a partner, so the deadlock risk of the old order is gone. Checked: `rg takeSharedLock` has no production caller left.

Scan: not run in this launch. The orchestrator runs `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` in O7.

The body above is the first review (checkpoint launch). Its F1 and F5 text describes the state before the dispositions. This line was edited after the last check; the orchestrator runs the scan again in O7.

## T17 request correction idempotency

Review of the T17 diff (`d051cfd48` contract, `46a88553f` service): `backend-security-review`, 2026-11-22. Scope: `POST /:slug/request-correction`, rules S11, T08, H06, S01, S10.

| Check | Result |
|---|---|
| Permission before replay | ok: `assertPurchaseOrderPermission` runs after the PO row lock and before `findDecisionReplay`. A caller without the approve key of the category gets 403 and never reads a stored response. |
| Scope per actor | ok: the scope is `po:<po id>:request_correction:<actor id>`. The actor id comes from the token (S10). Another actor with the same key is not a replay; the test shows it meets the status rule. |
| Payload binding | ok: the hash covers `expected_version`, `reason`, and the corrections in anchor order with a fixed field order. The key itself stays out of the hash. The same key with another payload is 409 `IDEMPOTENCY_CONFLICT`. |
| Race | ok: the PO row lock makes parallel calls with one key wait for each other. The unique index on scope and key is the backstop. Three parallel calls give one effect and two replays. |
| Same transaction | ok: `finishDecision` stores the key and the response in the transaction of the status change. A failed call stores no key. |
| Activity log | ok: the controller writes the log only when `replayed` is false. A replay adds no second row. |
| Data in the stored response | ok: the response is the PO detail that the actor may already read. It adds no new data class. A replay returns the first response, also after later PO changes (documented rule of the table). |
| Input validation | ok: `idempotency_key` is `z.uuid` and required on a strict schema. A body without it is 400 and nothing changes. |

Findings: none. No open finding.

Notes (no fix needed):

- **H06 rollout.** The required key is a breaking change of the request. The web build before T18 gets 400 on this endpoint. T18 and the contract commit ship in one branch, so no released client sends the old body.
- **Key table growth.** Each correction adds one row to `purchase_order_decision_requests`, like submit and approve. No retention rule exists for the table; this is an existing gap and not part of T17.

Scan: not run in this launch. The orchestrator runs `check:security` in O7.
