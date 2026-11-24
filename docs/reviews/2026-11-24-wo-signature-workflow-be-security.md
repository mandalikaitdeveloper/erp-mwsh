# Security review: WO signature workflow change, track be

Date: 2026-11-24 · Branch: `feature/wo-recommendation-signature-be` · Range: `git diff f4ca5e3ee..HEAD` (tasks T29–T34)
Plan: `docs/plans/2026-11-23-wo-recommendation-signature.md` → "Workflow change (2026-11-24)" · Module docs: `docs/modules/forecast/wo-signature/`

Scope: apps/api (forecast/internal/sign-off: stage, lock, legacy helper, gates, approver core; the WO writers of forecast/rm, prodev, discontinue; approve and correction in purchase/po/candidates; the PO allocation writers in purchase/po/po.service.ts; the six approver routes; the candidates list and approvers response; test/forecast, test/prodev, test/purchase/po, test/middleware). One contract edit: `work_order_released` in `packages/shared/src/purchase/po/candidates/candidates.schema.ts`.
Skill: backend-security-review
Findings: 0 high, 0 medium, 3 low. F1 (S14): the same account can sign as maker and as approver of one unit; BR26 has no separation rule. F2 (S22): `classifyOpenWorkOrders` reads the content of every unit of the bucket per list call (one read per unit, capped by the 500 WO limit). F3 (D10): the 500-row cap of the list counts WOs of DRAFT units before the BR24 filter, so hidden WOs use capacity.
Remediation: F3 fixed (commit `d4d9d875e`): the cap applies after the BR24 filter, read in pages of 500 (at most 20 pages) with a test of 510 hidden DRAFT WOs ahead of a DIRILIS WO. F1 decided: RBAC only, no maker/approver separation (BR26 unchanged). F2 accepted: the loop is per unit and per page, never per row. Also fixed after the CODE review: be1 F1 (commit `9c059d430`, `setCorrections` re-reads the unit set after the Projection lock and gives 409 STALE_VERSION when it changed; the other writers derive units from the request or re-derive them in `assertWorkOrderUnits`) and the order-dependent settings test (commit `804638eb3`).
Re-review: gates and tests at the HEAD of this file's commit are listed in the final report of the launch; no `check:security` finding (`security-quality: PASS`, 193 changed files).
Status: PASS
Finding status: F1 decided (RBAC only, BR26), F2 accepted, F3 fixed.

## Gates (T30–T32)

- Stage is computed from the active MAKER and APPROVER rows against the current fingerprint; a stale maker row is DRAFT (A8). No stored stage can drift.
- WO writers (RM save and reset, Prodev upsert, discard, corrections, Discontinue save): `WRITER_GATE`, 409 `RECOMMENDATION_LOCKED` unless DRAFT. Tests: `sign-off.writer-gates.test.ts`.
- Approve single and bulk, RM corrections: `candidates.workflow-gates.test.ts` (RED run: 9 fail without the production code, 0 fail with it). Bulk reports the row code `RECOMMENDATION_NOT_SUBMITTED`.
- PO allocation writers: the only insert of `po_work_order_allocations` is `createItemsAndAllocationsBatch`; its two callers (`createDraft`, `replaceDraft`) gate with `ALLOCATION_GATE`. Add-to-draft goes through them. `po.allocation-gate.test.ts` (RED run: 6 fail without, 0 fail with).
- Legacy WOs (BR30) pass the approve and allocation gates only; the writer gates have no legacy bypass.

## Locks (D12–D14)

- Order: `SUPPLIER_CATEGORY` → unit locks (ascending key, SHARED for writers, EXCLUSIVE for sign and revoke) → the existing order. Each writer reads unit keys without a lock, locks, takes row locks, then reads the stage.
- If the unit of a WO moves between the lock and the stage read (a group change), the call fails with 409 `STALE_RM_WORK_ORDER`. The client retries.
- Held-lock tests: AB9 (maker revoke vs approver sign), AB11 (allocation vs approver revoke, both directions), approve vs maker revoke.
- Approver revoke refuses with 409 `RECOMMENDATION_HAS_PO` under the EXCLUSIVE lock, so an allocation cannot slip in between the check and the revoke.

## Routes (S01, S02, S05, S10)

- Six approver routes: `requireAnyPerm` of the three candidate-approve keys, then `forbidActAs`, then `validate`. The service checks the key mapped to the group (AC44: wrong category 403). The actor comes from the token, never from the body (strict schemas, forged signer 422).
- Each POST writes `logActivity`; the text carries no email (S26). The six routes are in `BR7_ROUTES` of `forbid-act-as.routes.test.ts`.
- Tests: 401, 403 without key, 403 wrong category, act-as 403 `ACT_AS_BLOCKED`, 404, 409, 422, 201 and 200 with the response parsed by the shared schema.

## BR24 leak case (S03)

- The candidates list drops WOs of DRAFT units; legacy WOs stay. The approvers response builds `approvers[]` only from visible WOs. A DRAFT unit in `units[]` has label, stage, and WO count only (strict schema).
- Test `AC50 and the BR24 leak case`: the response text of a DRAFT unit with a non-legacy approved WO contains no approver email, name, signature key, or planner email.
- The main-group `sign_off` and `approver_sign_off` come from `viewSignOff`: a STALE, UNSIGNED, or DRAFT unit returns no signer and no image.
- `work_order_released` is a boolean per row; it leaks no identity.

## Findings and proposed fixes

- F1 low (S14): the maker of a unit can also sign "Diketahui" when the account holds a candidate-approve key. [Menebak] ARC may want a rule; the spec is silent. Fix: ask ARC; if yes, refuse when `approver.signer_account_id = maker.signer_account_id` with a new error code (contract change).
- F2 low (S22): one content read per unit per list or approvers call. Bounded by the number of units of the bucket and month. Accept.
- F3 low (D10): see Findings. Accept.

## Known test gap

`material-report.service.test.ts` "S18 … 50,000" ran for about 190 s in two full runs and passed in 8 s alone. Two backends ran the recipe SELECT with stale planner statistics (`n_live_tup` 1 against 50,000 seeded rows, autoanalyze late). The query is in code that this branch does not change. Not weakened, not skipped.

`settings.service.test.ts` "initializes only null ACUAN …" fails in the full run of `src/test/forecast/` (received `[35, 0, 35]`, expected `[35, 35, 0]`) and passes alone (28 pass). The assertion depends on row order without `orderBy`. The branch does not change forecast settings. Not weakened, not skipped.
