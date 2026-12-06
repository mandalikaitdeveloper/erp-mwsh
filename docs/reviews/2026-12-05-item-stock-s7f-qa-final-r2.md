# Review QA final r2 — item stock S7f

Reviewed SHA: `74e59885a` (delta `1f2554b03..74e59885a`) · Reviewer: codex:gpt-6-luna effort medium, cli row

Verdict: REVISE
Summary: [Likely] BB-AC163 now includes the movement and balance-update timeline around the sale. It still does not record the item GOOD balance immediately before and after the sale, so the accepted F1 request for a direct before/after comparison is not fully evidenced.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — Black box testing
  path: docs/qa/2026-12-05-item-stock-s7f.md:98
  evidence: The row reports zero item movements and zero balance-row updates during the document window, but it does not give the item GOOD quantity before and after. Q5 says the balance is GOOD 6, without recording both comparison values.
  fix: Record the item GOOD balance at OTL-TP immediately before and after the sale, with the item and location identified, and cite the saved read-only evidence.
Coverage: `/tmp/item-stock-outlet/review-qa-r2.diff`; `/tmp/item-stock-outlet/qa-final-r1.md`; `docs/qa/README.md`; `docs/qa/template.md`; `docs/qa/2026-12-05-item-stock-s7f.md` around BB-AC163 and Q5. The delta’s other edits add no defect found.
Limitations: I did not run Git or tests, inspect ignored evidence files, or independently verify the database queries and reported values.
## Dispositions

- F1 (medium): **accepted**. BB-AC163 now records item GOOD of `QA7F-GOR30W` at OTL-TP: 6.00 before the documents (last movement `qty_after`, 20:15:32.497) and 6.00 after the sale (balance row, `updated_at` 20:15:32.493); read-only `psql` on `flamboyan_s7f_qa` by the QA holder.
