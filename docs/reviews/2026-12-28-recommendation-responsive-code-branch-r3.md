# Responsive RM Recommendation · authorized CODE fix check

scope: fix-only

Reviewer: Claude Opus, high effort. Verdict: APPROVED. User authorization followed the Standard cap.
The only code under review was `25760fe3d..06a10b4d8`. The reviewer verified HEAD `81ff36753`.

## Accepted risks

- R2-F1-L1 (low). Keep the relative display order of multiple optional pins on one side.
  The staging sequence applies to unaffected columns. This matches the user decision and the visible pin order.
  The comment refers to the declared sequence as the base. It does not explain tie ordering.
  The six additional cases cover both sides with at most one optional pin on each side.

## Reviewer record

```text
I reviewed only the R2-F1 fix diff (25760fe3d..06a10b4d8, two files), read-only and by reading code. The verdict is APPROVED: R2-F1 is fixed, and I found one low finding about the order between several optional pins. What remains is your disposition of that low finding, then QA.

Verdict: APPROVED
Reviewed commit: 81ff36753 (HEAD matched on the first command). The saved diff is identical to git diff 25760fe3d..06a10b4d8. HEAD adds four docs files only.
Reviewer: Claude Opus 5.6, configured effort high.
Summary: Without a saved order, the report now starts from the declared staging order and ignores saved pins on the fixed anchors. Only optional pins move, and an explicit saved order still takes the rendered order.

Findings:
- id: R2-F1-L1
  severity: low
  rule: README Q4 (does not define the order between several pins); code comment accuracy
  path: apps/web/src/components/ui/table/data.tsx:361, 365-366
  evidence: The comment says optional pins move "in the declared order". The code takes them from normalizedPinning, which sorts by the current leaf order (column-pinning.ts:17-20). Without a saved order, that is RM_DISPLAY_ORDER (data.tsx:394-397). Scenario: saved left pins moq and net_stock, no saved order. Staging puts moq before net_stock. The new report gives sku, name, net_stock, moq, then the rest in staging order. This matches the pin order on screen and affects only the pinned columns, so it does not break the stated requirement for unaffected columns. The new tests use at most one optional pin per side, so they do not cover it.
  fix: Choose one. Either filter declared by the pinned ids to keep the staging order between pins, or keep the behavior and change the comment to say the pins follow the on-screen order. A case with two pins on one side would lock the choice.

R2-F1 disposition: fixed.
- Saved sku and name: excluded through centerPins, so the order stays sku, name, moq, recipe_safety_stock_avg and so on.
- Saved workorder and work_order_priority on the right: also excluded, and they keep their declared place.
- Optional left pins follow SKU and name. Optional right pins trail the other declared fields.
- Hidden columns stay out, because declared is filtered by the rendered ids. The moved set prevents duplicates.
- Explicit order: a non-empty savedOrder skips the block and uses renderedIds, as before.
- Isolation: only the responsive RM list passes defaultDisplayOrder. Every other DataTable host still uses renderedIds.

Tests: the six new cases (three pin sets, CSV and Print PDF) assert the full column list through the real list and table, with only the report hook mocked. The beforeEach clears mocks and localStorage, so the cases are independent. From the code, the old branch would fail all six, which agrees with your RED evidence.

Coverage: both changed files in the diff, the R2 record, README Q4, BR7 and AC13, ui.md E7, the plan ledger, and the security record. For context: the ordering, pinning and persistence parts of data.tsx, column-pinning.ts, recommendation-columns.tsx, the report column path in the RM list, recommendationPrintColumns, visibleRmPlanningColumns, and the staging column ids at a26f39deb.
Integrity and OWASP on this diff: Idempotency, race conditions and N+1: n/a, no write or request added. A05 and API3: the report allowlist RmPlanningColumnSchema still filters the ids. A01, API1, API5: no permission code touched. Other rows: n/a, only client column order changed.

Limitations: I ran no tests, gates, security scan, app or browser; the RED, GREEN and scan results are yours. I did not reopen other round 1 or round 2 items. I changed no file in the repository.
```
