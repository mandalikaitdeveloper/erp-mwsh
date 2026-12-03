# CODE review fe r1, slice D — po-number-format

- Reviewed commit: `b517039c6` (diff `e42831ab0..b517039c6` of the slice files)
- Stage: CODE, track `fe`, round 1, slice D of 4 (slices A to D split the fe diff by file)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-fe`), model `gemini-4-neon-xhigh`
- Builder: Codex CLI, model `gpt-6.1-terra`, effort `xhigh`; orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_7d023e5a0cc7`, dispatch `ctx_c60449a088da`, message `msg_5e74aa4b6952`
- Slice files:
  - `apps/web/src/test/purchase/po/components/po-detail.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-list.test.tsx`
  - `apps/web/src/test/purchase/po/po-list-tabs.test.ts`
  - `apps/web/src/test/purchase/po/po.approval-policy.service.test.ts`
  - `apps/web/src/test/purchase/po/po.settings.service.test.ts`
  - `docs/reviews/2026-12-02-po-number-format-fe-security.md`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Slice D has three medium test-coverage and test-validity gaps in `apps/web/src/test/purchase/po/components/po-detail.test.tsx` (missing AC55 missing-prefix UI assertion, missing pencil permission-denial and isolated `number_change_block` / slot-exclusion tests, and a vacuous AC68/FQ08 refresh-failure hand-off test) plus three low findings. `po-list-tabs.test.ts`, `po.approval-policy.service.test.ts`, and `po.settings.service.test.ts` match the contract and `FQ07` without weakening. On the orchestrator note, `use.po-command.ts:9-10` passes `FS1` and `FA03`'s MUST NOT (`rm.queries` is explicitly permitted; `tracking-scope` adds no file-level cycle and `fe` ownership barred editing `features/auth/`), leaving only a non-blocking low DRY follow-up under `docs/conventions/discovery.md` §4.

Findings:
- id: FD-1
  severity: medium
  rule: FQ02 / AC55 (BR8)
  path: apps/web/src/test/purchase/po/components/po-detail.test.tsx:209-217
  evidence: Plan T13 and AC55 (`docs/modules/purchase/po-number-format/README.md:351`) require a UI test proving that for a `FRAGRANCE` PO when `number_series` is `null`, the pencil is hidden and `"Tanggal & Nomor PO"` in `"Ubah PO"` shows `"Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem."`. Lines 195-196 and 211 only render a `LOCAL` PO with `number_series: null` and never open `"Ubah PO"`; no other test in `apps/web/src/test/purchase/po/` asserts this text (`amend-po-number.test.tsx:99-104` only tests `number_series: undefined`). Scenario: if `amend-po-number.tsx:46` rendered the reload text for `series === null`, the entire PO UI suite would still pass.
  fix: Add a UI test in `po-detail.test.tsx` with `category: "FRAGRANCE"`, `"purchase:po:fragrance:amend"`, `status: "ORDERED"`, `number_change_block: null`, and `number_series: null` that asserts the pencil is absent, clicks `"Ubah PO"`, and verifies `"Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem."`, hidden date/number controls, and an enabled `"Catatan perubahan"` input.
- id: FD-2
  severity: medium
  rule: FQ02, FS01 (frontend-auth Checklist C), DS-O03, testing-policy.md (guard isolation)
  path: apps/web/src/test/purchase/po/components/po-detail.test.tsx:172-217
  evidence: Three of the five pencil display guards (`ui.md:84-86`, `po-detail.tsx:165`) and the slot-exclusion rule (`ui.md:57`) are untested. (1) `beforeEach` (`:176`) unconditionally grants `"purchase:po:local:amend"`; no test renders an eligible `ORDERED` PO without that category's amend key (e.g. `read` only, or `purchase:po:import:amend` on a `LOCAL` PO) to prove `"Ubah tanggal dan nomor PO"` is hidden. (2) Line 210 sets both `status: "PARTIALLY_RECEIVED"` and `number_change_block: "HAS_RECEIPT"` together, so `status !== "ORDERED"` masks `po.number_change_block === null`; removing `po.number_change_block === null` from `po-detail.tsx:165` breaks zero tests. (3) No test verifies that when `slot.attempt` holds another command (e.g. `approve` or `submit`), the pencil and sibling write buttons (`po-detail-actions.tsx:92,95,97`) are hidden.
  fix: Add tests in `po-detail.test.tsx` for (a) an eligible `ORDERED` PO without `purchase:po:local:amend` (and with only `purchase:po:import:amend`) hiding the pencil, (b) `status: "ORDERED"` with `number_change_block: "HAS_RECEIPT"` and `"HAS_QC_INCOMING"` hiding the pencil while keeping `"Ubah PO"`, and (c) an active non-amend attempt in `slot` hiding the pencil and other command actions.
- id: FD-3
  severity: medium
  rule: FQ08, DS-M07, AC68 (BR17)
  path: apps/web/src/test/purchase/po/components/po-detail.test.tsx:231-248
  evidence: The AC68 / FQ08 refresh-failure test has three defects. (1) `wrapper` (`:166-169`) creates an empty `QueryClient` with no `purchasePoKeys.detail("po-a")` query and `detailMock` is never configured to reject (nor reset in `beforeEach` `:180-189`); `refetchQueryTargetsFresh` (`apps/web/src/lib/query-refresh.ts:44-53`) returns `false` solely because zero cached queries exist (`complete = false`) without calling `detailMock`, so even a broken `refreshQueryKeys` passes. (2) `po-detail.test.tsx:231-248` mounts `PurchaseOrderDetail` with a spy `onRefreshResult={report}` while `po-detail-page.test.tsx:18-23` mocks `PurchaseOrderDetail` with a dummy button; no UI test mounts `PurchaseOrderDetailPage` together with the real `PurchaseOrderDetail` + `AmendDrawer` to prove the hand-off to `"PO tersimpan. Data terbaru gagal dimuat."` and `"Muat Ulang"` (`frontend-testing/references/patterns.md:187-189`, reference `tracking-detail.test.tsx:403-416`). (3) `vi.mock("jotai")` (`:67-70`) routes every `useSetAtom` call to `notificationMock` and `:246` omits a call-count or `errorAtom` check, so an error toast on the failed refresh (banned by `DS-M07`) would pass undetected.
  fix: Reset `detailMock` in `beforeEach`, populate/mount a real detail query whose refetch rejects (and test a paused offline refresh), prove the real `PurchaseOrderDetailPage` ↔ `AmendDrawer` hand-off showing `"PO tersimpan. Data terbaru gagal dimuat."` with `"Muat Ulang"` after `"Simpan Perubahan"` closes the sheet, and assert via a real Jotai store that `notificationAtom` fires once and `errorAtom` stays empty.
- id: FD-4
  severity: low
  rule: FU06 / AC71
  path: apps/web/src/test/purchase/po/components/po-list.test.tsx:78-84
  evidence: `numbers = ["FOM03122026-027", "POI20261203001", "POL20261203001", "POL20261204001"]` is already in ascending lexicographical order. Scenario: if `PurchaseOrderListTable` accidentally re-sorted rows ascending by `po_number` in the browser (`FU06`), this test would still pass.
  fix: Keep the AC71 four-number assertion and add a case with non-alphabetical / descending input order (e.g. `["POL20261204001", "FOM03122026-027", "POL20261203001", "POI20261203001"]`) to prove the table preserves endpoint order without client-side sorting.
- id: FD-5
  severity: low
  rule: frontend-security-review (Evidence file / Report format)
  path: docs/reviews/2026-12-02-po-number-format-fe-security.md:6
  evidence: `Findings:` item 1 summarizes the `01c27a6c1` fixes without listing `file:line` and rule IDs (`frontend-security-review/SKILL.md:201` requires `<none | numbered list with file:line and rule ID>`; commit `b517039c6` dropped the file path from `81908f6ea`). At line 17, `Entry points:` omits the concrete backend paths (`PATCH /:slug/amend`, `POST /:slug/approve`, `POST /:slug/submit`, `GET /:slug`), the `read` endpoint for `number_series`, and the `publish` permission key required for flag-off submit (`api.md:13`). All machine-checked `check:security` labels (`Scope`, `Findings`, `Remediation`, `Re-review`, `Status: PASS`) and all 17 `owasp.md` rows are present.
  fix: List the concrete files and rule IDs (`FQ07`, `FQ08`, `FS12`) in `Findings:` item 1 and enumerate the concrete route paths and keys (including `publish` for flag-off submit and `GET /:slug` `read`) in `Entry points:`.
- id: FD-6
  severity: low
  rule: FA03, docs/conventions/discovery.md §4 (Orchestrator note)
  path: apps/web/src/features/purchase/po/use.po-command.ts:9-10
  evidence: Rule-text decision on the two cross-feature imports: (1) `@/features/forecast/rm/rm.queries` (`:10`) is explicitly permitted by `FA03` ("MAY import another feature's queries") and `FS1` (not `.service.ts`), adds no file-level cycle (`rm.queries.ts` does not import `purchase/po`), and mirrors pre-existing `use.po.ts:30`. (2) `@/features/purchase/tracking/tracking-scope` (`:9`, also `po-detail-page.tsx:9`) passes `FS1` (not `.service.ts`) and creates no file-level cycle (`tracking-scope.ts` imports only `features/auth/*` and `lib/store`, and `purchase/po` ↔ `purchase/tracking` cross-imports pre-existed in `po-tracking-link.tsx:5` and `use.po-reject-followup.ts:8`). However, `trackingAuthScopeFromStore` and `useTrackingAuthScope` are tracking-agnostic auth-session helpers now used by a second feature; per `docs/conventions/discovery.md` §4 ("A pattern that appears a second time moves into the shared place") and `FA03` ("Keep feature dependencies acyclic"), they belong in `apps/web/src/features/auth/` (not `lib/` or `hooks/`, which must not import `@/features/*`). Non-blocking here because plan Ownership (`docs/plans/2026-12-02-po-number-format.md:174`) barred `fe` from writing outside `features/purchase/po/`.
  fix: Leave `rm.queries` as-is. In a follow-up chore with write scope over `features/auth/` and `features/purchase/tracking/`, move the auth-scope helpers from `features/purchase/tracking/tracking-scope.ts` into `features/auth/` and update both `tracking` and `po` callers.

Verify after merge:
- Verify real backend routes (`PATCH /api/app/purchase/po/:slug/amend`, `POST /api/app/purchase/po/:slug/approve`, `POST /api/app/purchase/po/:slug/submit`, `GET /api/app/purchase/po/:slug`, `GET /api/app/purchase/po`) against `requirePerm`/`requireAnyPerm`, category scoping, `publish` on flag-off submit, and creator/submitter refusal on approve.
- Run the N8/N9 post-merge audit matching built backend service error order (before vs after replay lookup) against `PO_COMMAND_POST_REPLAY_CODES` in `use.po-command.ts:23-29`.
- Verify backend `GET /api/app/purchase/po?scope=all&sort_by=po_number&sort_order=asc` ordering (AC71) and `GET /:slug` `number_series` (`null` when `PURCHASE_FRAGRANCE_PO_PREFIX` is unset, AC55).
- Verify T16 contract tightening (`po_number` removed, `idempotency_key` required on `RequestPurchaseOrderAmendSchema`) and run full `check:security`, `check:parity --strict`, and `apps/web` `gate` / `test:ui` / `build` on the integrated branch.

Coverage:
- Verified commit `b517039c6` and read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `docs/conventions/discovery.md`, `docs/architecture/0015-mutation-outcome-states.md`, `docs/modules/purchase/po-number-format/{README,ui,flow,api}.md`, `docs/plans/2026-12-02-po-number-format.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `frontend-code-review`, `frontend-security-review`, `frontend-auth`, `frontend-testing/references/patterns.md`, `owasp.md`, `scripts/check-security-quality.ts`, and `apps/web/scripts/conventions/fs1-no-cross-feature-service-import.ts`.
- Audited all 6 Slice D files and their diffs (`e42831ab0..b517039c6`): `po-detail.test.tsx`, `po-list.test.tsx`, `po-list-tabs.test.ts`, `po.approval-policy.service.test.ts`, `po.settings.service.test.ts`, and `docs/reviews/2026-12-02-po-number-format-fe-security.md`, cross-checked against `po-detail.tsx`, `po-detail-header.tsx`, `po-detail-page.tsx`, `po-detail-actions.tsx`, `po-list-table.tsx`, `po-list-tabs.ts`, `po.service.ts`, `use.po.ts`, `use.po-command.ts`, `tracking-scope.ts`, `rm.queries.ts`, `amend-drawer.tsx`, `amend-po-number.tsx`, `approve-dialog.tsx`, `submit-dialog.tsx`, `query-refresh.ts`, `use-command-outcome.ts`, `use-command-attempt-slot.ts`, `po-detail-page.test.tsx`, `amend-po-number.test.tsx`, `po.service.test.ts`, `use.po-command.test.tsx`, `tracking-detail.test.tsx`, and `@erp/shared/purchase/po/` schemas.
- Checked idempotency (`FS10`, `FS12`, `FQ08`), race/slot-exclusion (`ui.md:57,85-86`), and N+1 / exact call assertions (`FD06`, `FQ07`) across the slice.

Limitations:
- Did not execute tests, typechecks, convention scripts, or `check:security` per read-only reviewer instructions; relied on static inspection of `b517039c6` and the recorded evidence.
- Backend track (`feature/po-number-format-be`) and post-merge T16 contract tightening are not present on this branch, so live route enforcement, replay order (N8/N9), and backend sort/series responses could not be verified.
- Only Slice D files (plus the orchestrator note on `use.po-command.ts` and read-only cross-checks of referenced components/tests) were audited in full; slices A–C are covered by other reviewers.
payload: taskId=task_7d023e5a0cc7 dispatchId=ctx_c60449a088da outcome=succeeded
To give this worker more work: orca orchestration send --to dispatch:ctx_c60449a088da --subject "..." --body "..."
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 3 medium, 3 low. Each claim was checked against the code at `b517039c6` before the disposition. One fix batch goes to the fe worker; round 2 reviews the delta.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| FD-1 | medium | Accepted | AC55 entry from the detail (`po-detail.test.tsx:209-217`). Fix as proposed; shares fixtures with FB-4 |
| FD-2 | medium | Accepted | Pencil gating per category key, `number_change_block`, and an active attempt (`po-detail.test.tsx:172-217`). Fix as proposed; shared with FC-6 |
| FD-3 | medium | Accepted | `po-detail.test.tsx:231-248` fakes the saved-refresh hand-off. Fix: a real failing and paused refresh through the real page and sheet, with the toast atoms; shared with FA-3 |
| FD-4 | low | Accepted | AC71: add a descending input order case to `po-list.test.tsx` |
| FD-5 | low | Accepted | The fe security evidence names concrete files, rule IDs, routes and keys |
| FD-6 | low | Accepted, merged into FC-7 | Same import as FC-7; fixed there |
