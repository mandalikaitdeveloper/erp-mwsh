# DESIGN review r1 — po-number-edit

- Reviewed SHA: b96671efd
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_5d58d6662a56), read-only review worktree
- Author: claude:claude-opus-5-5 (orchestrator, doc author)
- Verdict: REVISE (0 high, 3 medium, 1 low)
- Fix commits: 0c288dee2, 5ccbf4f49

## Reply

```text
Verdict: REVISE
Summary: [Certain] The design covers the main flows, but it conflicts with backend D13 and H06, and its submit and timezone coverage has gaps.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/purchase/po-number-edit/data.md:33-37; .agents/skills/backend-dev-flow/references/rules.md:119
  evidence: The spec says active and retired numbers must never overlap, acknowledges no database constraint spans the two tables, and relies only on a service check under sequence locks; D13 requires a database constraint for each business invariant.
  fix: Add a database-enforced cross-table number reservation invariant, such as a shared unique reservation table or a database trigger, and retain the service check.
- id: F2
  severity: medium
  rule: H06
  path: docs/modules/purchase/po-number-edit/api.md:19-20,76; packages/shared/src/integration/purchase-order/purchase-order.schema.ts:6,51-68
  evidence: The design adds retired_po_numbers to existing v1 integration responses and calls the change additive; the existing response schema is strict, so a deployed consumer parsing it rejects the new field.
  fix: Preserve the v1 response shape or define a versioned or otherwise compatible integration contract before adding fields.
- id: F3
  severity: medium
  rule: -
  path: docs/modules/purchase/po-number-edit/README.md:142-143,163-168,256; docs/modules/purchase/po-number-edit/flow.md:56-59
  evidence: BR2 and BR3 require submit and publish checks, but the acceptance criteria test only draft save and change-action paths; a legacy draft that violates the new rule has no specified submit result or repair guidance.
  fix: Add ACs for submitting and publishing pre-existing invalid drafts, including expected 422 field feedback and the edit path that lets users correct them.
- id: F4
  severity: low
  rule: -
  path: docs/modules/purchase/po-number-edit/README.md:142,172; packages/shared/src/lib/period-month.ts:11-34
  evidence: AC11 uses 2026-11-30T22:00Z for a December WO, but both UTC month logic (future WO) and Asia/Jakarta logic (current business day) yield 2026-12-01, so this case cannot detect a timezone error.
  fix: Add a boundary case where the current business day differs from the UTC date and the WO month equals the Asia/Jakarta current month.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, all five target module docs, backend/frontend rule catalogs, relevant Screen Patterns, and the requested approval, PO, candidate, supplier, amend, integration, Prisma, shared schema/period, and web component source sections; Limitations: No implementation exists at this DESIGN stage, and tests or gates were not run as instructed.
```

## Dispositions

- F1 accepted. `rules.md:119` (D13) requires a database constraint. Fix: one registry table
  `purchase_order_numbers` (primary key `po_number` = given once, ever; partial unique on `po_id`
  for the current row) and a composite FK from `purchase_orders` (`id`, `po_number`). Backfill of
  existing numbers in the migration (`data.md`).
- F2 accepted; it changed user decision D4, so the user decided first (L022): the v1 response shape
  stays; only the lookup by a retired number is added. Evidence: `purchase-order.schema.ts:68`
  `.strict()`, H06 at `rules.md:131`.
- F3 accepted. AC29 (submit or publish of a legacy invalid draft → 422 on `po_date`, status stays
  DRAFT) and AC30 (repair through Edit draft, then submit).
- F4 accepted in part. The proposed case cannot fail either: BR4 gives the same date under UTC and
  Asia/Jakarta at every month boundary (business Dec 1 / UTC Nov 30: WO Dec → day 1 = Dec 1 vs.
  current → today = Dec 1; WO Nov → last day = Nov 30 vs. current → today = Nov 30). The case that
  separates them is BR3: AC31 (manual draft PO date 2026-12-01 at 2026-11-30T18:00Z is allowed).

## Candidate lessons

- Orca `worker-start --worktree new-child` created the review worktree from `main`
  (dcafb3dde), not from the session HEAD. Check the reviewed SHA in the review worktree before
  the reviewer reads (transports.md step 2 already says to detach; do it before `worker-start`
  when the worktree exists, or right after creation).
