# CODE review branch r3 (scope: fix-only) — rm-supplier-currency

- scope: fix-only
- Reviewed commit: b2ef0e72141303d7b988ee297bfcedb7f510d273 (diff 3cdfb1f7..b2ef0e72141303d7b988ee297bfcedb7f510d273 excluding docs/reviews and docs/plans: fix b6f5ff02, its test, UIT results, lesson L118)
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only, new session

Verdict: APPROVED  
Summary: **[Certain]** `optionalNumber` preserves empty values as `null` during form reset, so `Number(null)` no longer turns them into invalid zeroes. The change uses the shared RM fields for create and edit, and the reported UIT results match the document.

Findings:
- id: F1
  severity: low
  rule: FQ01
  path: apps/web/src/test/inventory/rm/components/form/edit-supplier-links.test.tsx:62
  evidence: The tests verify that empty `min_buy` and `lead_time` submit as `null`, and that lead time `0` blocks the request with a visible error. They do not directly test negative values or `min_stock`; the source change preserves numeric conversion for those values, leaving schema validation in place.
  fix: No fix required for approval. Consider adding direct negative-value and empty-`min_stock` assertions in future coverage.

Coverage: Read every changed file in the supplied diff, the frontend rules and review checklist, and checked the helper’s use for `min_buy`, `lead_time`, and `min_stock`, including shared create/edit fields. Reviewed row error rendering for shadcn input usage, accessible names, alert role, and semantic color tokens.  
Limitations: Did not run tests or commands that write to the repository, as instructed. The checked-in files show meaningful regression assertions, but do not independently establish that the new tests were observed failing before the fix.
Accepted risk (low): F1 — no direct test for a negative value or an empty min_stock; the same helper and the shared schema cover them.
