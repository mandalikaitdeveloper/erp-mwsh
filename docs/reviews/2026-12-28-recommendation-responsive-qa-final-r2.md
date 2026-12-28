# Responsive RM Recommendation · QA final round 2

Reviewer: Claude Code Sonnet, high effort. Reviewed commit: `f749e7864`. Verdict: APPROVED.
Scope: integrated QA correction delta and evidence. No high or medium finding remains.

## Accepted risks

- F1 (low). The component test grants approval. A separate saved Chrome case verifies reader, adjust-only and planner access without approval.
  Each role opened the month and year controls without Persetujuan Bulan at 390 and 1440 px.
  The manager test also verified Escape focus on desktop. See `access.ts` and `access.log` in the QA evidence folder.
- F2 (low). Qty WO and Priority stay visible on screen for direct access.
  The original hidden preferences still apply to CSV and print. The two controls appear checked and disabled under Kolom.
  Reset ke Default restores both fields in reports and clears saved order and pins. The Chrome case verified both payloads before and after reset.
  Keep this behavior to honor the existing report preferences. No automatic preference migration.

## Reviewer record

```text
QA FINAL review, stage CODE, round 2/2. Reviewed commit f749e7864 (HEAD matched). Author Codex. Read-only. Settings: model=sonnet effort=high.

Verdict: APPROVED
Summary: QA round 1 findings F1-F5 are fixed in code, tests and records, and no high or medium finding is open. Two low items remain.

Findings:
- id: F1
  severity: low
  rule: FQ02 (permission gating, critical conditional rendering), README reader access, ui.md E1/E3
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:307; apps/web/src/features/forecast/rm/components/index.tsx:274-278; apps/web/src/test/forecast/rm/components/index.test.tsx:75-76
  evidence: The fix moved RmPeriod inside renderTrigger. A user without forecast:rm:approve now gets the period picker only through renderTrigger?.(null, fallback) on the early return. index.test.tsx and item-identity.test.tsx mock has() as always true. forecast-list-load-error.test.tsx denies all but renders no recommendation group. The browser reader case in extra.ts does not check the period. If line 307 regresses to return null, readers and planners lose period selection and these tests stay green. The current code is correct by reading.
  fix: Add one component test: group FFO, no approve key, assert the period button exists and Persetujuan Bulan is absent (at 390 px and wide).
- id: F2
  severity: low
  rule: README Q4 (respect explicit visibility), FU05 context, follow-up of round 1 F2
  path: apps/web/src/components/ui/table/data.tsx:252 and 362; apps/web/src/components/ui/table/column-settings.tsx:89,93
  evidence: Saved {workorder:false, work_order_priority:false} from staging: the grid forces both visible, so Kolom shows them checked and disabled, while CSV and Print omit them. No per-column control restores them. Only Reset ke Default does, and it also clears saved order and pins (checked: table.resetColumnVisibility then onResetPinning). Exclusion follows the accepted disposition; only the mismatch with the panel remains.
  fix: Accept and note it in the QA report or Q4, or clear the saved false entries for fixed anchors after a user decision. Not a merge blocker.

Fix verification:
- F1 (monthly keyboard): portal removed; trigger renders inside the RmPeriod popover; onCloseAutoFocus focuses the trigger or falls back to the period button. Narrow test present. keyboard-red.log shows the Chrome state before the fix (focus and open PASS, Escape lost focus); keyboard.log shows focus, open and return to November 2026 PASS.
- F2 (hidden WO in reports): report ids filter columnVisibility false; CSV and Print tests present; report.log saved visibility PASS at 1440, 1024, 390, 1440 and same export order PASS.
- F3 (review sheet focus): SheetTrigger wraps the count button; focus test present; keyboard.log selection focus PASS.
- F4 (report order with suspended pins): order built from saved normalized pins, not fitted pins; test with 198 px center and saved order present.
- F5 (stale status): README AB1-AB5 PASS and QA report linked.
Records: self-review rows for FE (bba202a03), ARC (9a8c65b26), QA (bba202a03) and earlier SA, ARC, FE rows exist. QA report has BB1-BB26 and WB1-WB31. All 80 test references match name and line (script check). Affected UI log 100 files / 1577 pass; logic log 641 files / 8031 pass.

Coverage: full apps/web and docs delta 273503d9d..f749e7864; data.tsx report projection, column-pinning.ts, column-settings.tsx, RM_PINS and column defs, rm-selection-review.tsx, rm-filter-row.tsx RmPeriod, sheet consumers (discontinue and prodev pass no renderTrigger, behavior unchanged), planning-report.ts allowlist, QA round 1 record and dispositions, ledger, QA report sections, evidence logs and keyboard, report, extra scripts.
OWASP and integrity: A01/API1/API3/API5 not found (approve gate unchanged, no server change). A05 not found (no raw HTML, report allowlist intact). API4 and N+1 not found (no new request). Idempotency and race not found (no mutation or transport change). A06/API6, A08, A10 not found in the delta. A02, A03, A04, A07/API2, A09, API7-API10 n/a (no change).
Limitations: no tests, gates, app or browser run; Chrome results are read from author logs. Wide-layout focus return after Escape is verified by code reading only (test and keyboard.ts cover 390 px). full-ui.log (523 files / 7687 pass, started 17:58) predates bba202a03 (18:11), so it is not evidence for the final code; the final full UI run must be on bba202a03 or later. QA signature and that run are pending by design and not counted as findings. Unchanged code outside the delta was not re-reviewed.
```
