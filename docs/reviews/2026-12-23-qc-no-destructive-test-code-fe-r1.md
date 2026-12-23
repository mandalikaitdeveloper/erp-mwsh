# Review — qc no destructive test, CODE fe r1

- Reviewed SHA: 32810b088 (diff from c1f2f05ea, `apps/web`)
- Reviewer: AGY 1.6.2, model gemini-4-neon-high, `cli` read-only (`--mode plan --sandbox`), detached worktree `loach-review`
- Builder: claude-opus-5-5 (worker); orchestrator: claude-opus-5-6
- Verdict: APPROVED (4 low)

## Dispositions (claude-opus-5-6)

- F1, F2, F3, F4: accepted. One fix commit of the web worker; the CODE branch review covers it.

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] The FE track cleanly implements every row of `ui.md` ("Change 2026-12-22") and plan notes N4, N7, and N11, preserves old drafts carrying the removed `destructive` tick (AC58), keeps all refusal/uncertain-save paths and server error mappings visible, and retains every test of kept rules (BR16, BR18, BR20, BR21, `LOT_SORTED`, Goods Issue detail refresh). Four low-severity cleanup items remain (enum map exhaustiveness after T16, a leftover `reason` field in `incoming.service.test.ts`, an unused `uom` prop on `StoredSpecialTests`/`DecisionSpecialTests`, and stale `BR23` comments); none blocks merge.

Findings:
- id: F1
  severity: low
  rule: FU07
  path: apps/web/src/features/qc/components/qc-labels.ts:106-108
  evidence: "`ISSUE_REVERSAL_BLOCKED` was weakened from `Record<QCIssueReversalBlockedDTO, string>` to `Partial<Record<QCIssueReversalBlockedDTO, string>>` while `LOT_DECIDED` still exists in `@erp/shared` until T16 (`issue-detail.tsx:49` adds `?? null`). Plan N5 does not list `qc-labels.ts` for T16 cleanup, so after T16 drops `LOT_DECIDED`, `Partial<Record<...>>` stays partial and will no longer fail `typecheck` if a new `QCIssueReversalBlockedDTO` value is added."
  fix: "Either track `qc-labels.ts:106` and `issue-detail.tsx:49` in T16 to restore `Record<QCIssueReversalBlockedDTO, string>`, or type `ISSUE_REVERSAL_BLOCKED` as `Record<Exclude<QCIssueReversalBlockedDTO, \"LOT_DECIDED\">, string>` (matching `SAMPLING_PLAN_REASON` at `qc-labels.ts:26`) so T16's `rg -e LOT_DECIDED` check catches and tightens it automatically."

- id: F2
  severity: low
  rule: -
  path: apps/web/src/test/qc/incoming/incoming.service.test.ts:302-306
  evidence: "`orderFullInspection` test still passes `reason: \"Visual juga buruk\"` on `quality`, even though `RequestQCIncomingFullInspectionSchema.reason` is already optional (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:273`). Plan N5 drops `reason` from that schema in T16 without listing `incoming.service.test.ts` among ARC's T16 edits, and Plan N11 requires T12–T13 to drop removed-name uses not reserved for T16; leaving it here will break `typecheck` and `RequestQCIncomingFullInspectionSchema.safeParse` in T16."
  fix: "Remove `reason: \"Visual juga buruk\"` from `quality` in `apps/web/src/test/qc/incoming/incoming.service.test.ts:302-306` and test `QUALITY` and `COUNT` moves without `reason`."

- id: F3
  severity: low
  rule: -
  path: apps/web/src/features/qc/incoming/components/incoming-decision-history.tsx:135-148
  evidence: "After removing the Goods Issue line from `DecisionSpecialTests`, `DecisionSpecialTests({ decision, onOpen }: DecisionDefectsProps)` ignores its `uom` prop, and `StoredSpecialTests` accepts `uom: string | null` only to pass it unused to `DecisionSpecialTests`. Four call sites (`incoming-decision-history.tsx:51`, `decision-hold-panel.tsx:41`, `incoming-decision-lot.tsx:212`, `lot-check-view.tsx:99`) still pass `uom`."
  fix: "Remove `uom` from `StoredSpecialTestsProps` and narrow `DecisionSpecialTests` props to `Omit<DecisionDefectsProps, \"uom\">`, then drop the unused `uom` argument at those four call sites."

- id: F4
  severity: low
  rule: -
  path: apps/web/src/features/qc/incoming/use.incoming-decide.ts:47
  evidence: "Changed files still reference removed `special-test BR23` instead of `full-inspection AC23` (`LOT_SORTED`): `use.incoming-decide.ts:47` (`a decided lot ends the reversal of its special test samples (special-test BR23)`), `apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx:271`, and `apps/web/src/test/qc/issue/use.issue.test.tsx:90`. Outside this diff, `apps/web/src/features/qc/incoming/use.incoming.ts:328,340` and `apps/web/src/features/qc/incoming/components/lot-check-view.tsx:96` also keep stale `BR23`/Goods Issue comments."
  fix: "Update the comments and test title in the changed files to cite `full-inspection AC23` (`LOT_SORTED`) rather than removed `BR23`."

Coverage:
- Core docs and rules: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`, `.agents/skills/frontend-auth/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`.
- Plan, module docs, security evidence, and full diff: `docs/plans/2026-12-22-qc-no-destructive-test.md`, `docs/modules/qc/special-test/{README,ui,api,flow,data}.md` ("Change 2026-12-22"), `docs/reviews/2026-12-23-qc-no-destructive-test-fe-security.md`, `/private/tmp/claude-501/s/443015880968/scratchpad/review/code/fe-32810b088.diff` (all 2,683 lines, 38 files).
- All 17 changed production files read in full:
  - `apps/web/src/features/qc/components/qc-labels.ts`
  - `apps/web/src/features/qc/incoming/components/decision-hold-panel.tsx`
  - `apps/web/src/features/qc/incoming/components/full-inspection-move-card.tsx`
  - `apps/web/src/features/qc/incoming/components/incoming-decision-history.tsx`
  - `apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx`
  - `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`
  - `apps/web/src/features/qc/incoming/components/sort-result-form.tsx`
  - `apps/web/src/features/qc/incoming/components/special-test-card.tsx`
  - `apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts`
  - `apps/web/src/features/qc/incoming/incoming-decision-forms.ts`
  - `apps/web/src/features/qc/incoming/incoming-errors.ts`
  - `apps/web/src/features/qc/incoming/prints/ba-hold-print.ts`
  - `apps/web/src/features/qc/incoming/prints/quality-report-print.ts`
  - `apps/web/src/features/qc/incoming/use.incoming-decide.ts`
  - `apps/web/src/features/qc/issue/components/issue-detail.tsx`
  - `apps/web/src/features/qc/issue/components/issue-list-table.tsx`
  - `apps/web/src/features/qc/issue/use.issue.ts`
- All 21 changed test files read in full (`apps/web/src/test/purchase/po/po-reject-followups.test.tsx`, 16 files under `apps/web/src/test/qc/incoming/`, and 4 files under `apps/web/src/test/qc/issue/`).
- Related contract and caller files read in full: `packages/shared/src/qc/incoming/{decision-calculation.ts,incoming-decision.schema.ts,incoming.schema.ts}`, `packages/shared/src/qc/issue/issue.schema.ts`, `apps/web/src/lib/utils/error.ts`, `apps/web/src/features/qc/{qc-form.ts,use.qc-command.ts,use.qc-draft.ts}`, `apps/web/src/features/qc/incoming/{incoming-decision-plans.ts,incoming-final-form.schema.ts,incoming-count-form.schema.ts,use.incoming.ts,use.incoming-decision-form.ts,use.lot-command-recovery.ts}`, `apps/web/src/features/qc/incoming/components/{incoming-decision-dialog.tsx,incoming-decision-standard.tsx,decision-defect-lines.tsx}`.
- Main questions verified:
  1. Old device drafts (AC58) and other stored shapes: `parseDecisionDraft` (`incoming-decision-form.schema.ts:73-86`) strips only `destructive` via `withoutTick` before strict `SpecialTestFormSchema` parsing while keeping all visual entries, special test cards, chosen versions, and `File`/stored photos (tested in unit and UI tests for `true` and `false`). Pre-`special-test` and pre-`full-inspection` shapes still parse via `DecisionDraftSchema` defaults; `count` and `final` drafts never stored `destructive`; `full-inspection` moves keep no device draft (`draftOf: () => null`).
  2. `ui.md` "Change 2026-12-22": all 13 element rows, the 3 permission-matrix updates, and the `States` paragraph (removal of `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` and `QC_SPECIAL_SAMPLE_LOT_DECIDED`, retention of `FS12` recovery) hold in components, `ba-hold-print.ts`, `quality-report-print.ts`, and `incoming-decision-history.tsx`.
  3. Move card refusals and uncertain saves: `FullInspectionMoveCard` (`full-inspection-move-card.tsx:39-75`) routes every refusal through `useQCRefusal` → `showQCApiError(error, form.setError, () => null)` to `<QCFormError>`, reloads on `409`, handles `MOVE_ENDED` and `HOLD_REPLACED`, and keeps `<QCCommandNotice>`, `Kirim Ulang`, and `FullInspectionMoveNotice` on uncertain saves.
  4. Server error paths: `decisionPathMapper` + `showQCApiError` map `special_tests.N.{name,sampling_standard_slug,sampling_plan_key,sampling_reason,total_issue_qty,defects,defects.M.*}`, `special_tests`, `photos.K`, `special_tests.N.destructive` (`null` → `root`), `reason` on `FullInspectionMoveCard` (`null` → `root`), and all unmapped/root errors to visible controls or alerts (`InputForm`, `slugError`, `DecisionDefectLines` `serverError`, `DefectLineFields` `messages`, `sampleError`, `QCFormError`).
  5. Kept rule tests: BR16 (`incoming-decision-form.schema.test.ts:403,489,494`, `incoming-special-test.test.tsx`), BR18 (`ba-hold-print.test.ts`), BR20 (`incoming-decision-history.test.tsx`, `quality-report-print.test.ts`), BR21 (`incoming-decision-form.schema.test.ts:378,387,395`, `incoming-special-test.test.tsx:456`), `LOT_SORTED` (`issue-detail.test.tsx`, `use.issue.test.tsx:161,167`), and Goods Issue detail invalidation (`use.issue-lot-decided.test.tsx` all 5 mutations + `use.incoming-decide.test.tsx:268-279`) are all preserved.

### Coverage (owasp.md)
- Idempotency: not found — checked `use.incoming-decide.ts`, `use.incoming.ts`, `use.issue.ts`, `use.lot-command-recovery.ts`, `full-inspection-move-card.tsx`, and tests (`incoming-full-inspection-move.test.tsx`, `use.incoming-decide.test.tsx`, `use.issue.test.tsx`); `command.submit`/`command.resend` preserve one UUID key per dialog open and keep key + payload while uncertain (FS10, FS12).
- Race conditions: not found — checked `full-inspection-move-card.tsx`, `use.incoming-decide.ts`, `use.issue.ts`, and `incoming-decision-forms.ts`; `expected_version` and `expected_lot_version` remain in every write payload and `409` reloads the live document; server locks own concurrency (backend track).
- N+1: not found — checked all 17 changed production files and service/hook tests; no API call added, no fetch in loops or per row (FD06), and existing exact `apiFetch` / service call assertions remain intact (FQ07).
- A01 Access control / API1 / API5 / API7: not found — checked `full-inspection-move-card.tsx:58` (`<Can allOf={[qc.incomingRelease, poPermission(..., "read")]}>`), `issue-detail.tsx:125` (`has(PERMISSIONS.qc.issueReverse)`), `incoming-decision-history.tsx:40` (`poPermission(..., "read")`); no route guard weakened and no user-supplied URL fetch added; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no server/Vite config, CORS, env var, or header change in this track (existing FS08 note on web CSP/security headers unchanged).
- A03 Supply chain: n/a — no `package.json` or lockfile change.
- A04 Cryptography: n/a — no token, cookie, or cryptographic code touched.
- A05 Injection: not found — checked `ba-hold-print.ts`, `quality-report-print.ts`, and all changed TSX components; no `dangerouslySetInnerHTML`, and all print fields pass through `renderDocumentPrintHtml` escaping (FS03).
- A06 Insecure design / API6: not found — checked `incoming-decision-forms.ts` (`toSpecialTest` sends constant `destructive: false` until T16, omits sample size per AB1), `incoming-decision-form.schema.ts` (strict `SpecialTestFormSchema` rejects unknown keys), and `incoming-decision-lot.tsx`/`sort-result-form.tsx` (browser totals remain display-only, FD09).
- A07 Authentication / API2: n/a — no authentication or session-handling flow changed.
- A08 Data integrity: not found — checked `parseDecisionDraft` (`incoming-decision-form.schema.ts:73-86`: strips only own key `"destructive"` via `Object.fromEntries`, then validates with strict Zod schema, FT03) and removal of client-side `destructive` toggle; backend enforces `destructive: false` and drops columns in T7/T16.
- A09 Logging and alerting: n/a — no logging or alerting added in `apps/web`.
- A10 Exceptional conditions: not found — checked `FullInspectionMoveCard`, `IncomingDecisionDialog`, `use.incoming-decide.ts`, `use.issue.ts`, and `incoming-errors.ts`; no stack traces rendered (FS06), removed codes (`QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED`, `QC_SPECIAL_SAMPLE_LOT_DECIDED`) fail safe to uncertain if an older server ever emits them on resend (FS12).
- API3 Object properties: not found — checked `toDecisionCommand`, `toSpecialTest`, `FullInspectionMoveCard`, and `SpecialTestFormSchema`; the move request drops `reason` and no client-authoritative field is added (FS09).
- API4 Resource consumption: not found — checked `decisionPayloadTooLarge` (`256 KiB` cap preserved), `QC_DECISION_MAX_SPECIAL_TESTS` (`3`), `QC_DECISION_PHOTO_LIMIT` (`5` per test), and `QC_DECISION_MAX_DEFECTS` (`50`); no list or upload cap relaxed.
- API9 Inventory: n/a — no route added, removed, or renamed in `apps/web`.
- API10 Third-party APIs: n/a — no third-party API call in this track.

Limitations:
- Read-only review without shell or MCP tools: could not run `rg` across the full `apps/web/src` tree to independently prove zero stray references to removed names outside the 38 diff files and the additional caller/contract files inspected directly; relied on the author's reported `web gate`, `test:logic`, `test:ui`, and `verify-greps` runs (all exit 0) and on T16's final repository-wide `rg` check (Plan N5).
- Did not execute Vitest, TypeScript, or browser rendering; runtime behavior was verified statically from source and test code.
