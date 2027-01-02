# QA final review r1 — po-tracking-shipment-eta

- Reviewer: codex gpt-6-luna high, Orca worker (dispatch ctx_01dc55dbc523), detached review worktree at 326fbeea8; `git status` empty after the review.
- Reviewed commit: 326fbeea8 (diff 4852d367f..326fbeea8)
- Prompt: /tmp/po-eta-multi/review/qa-final-r1.spec

Verdict: REVISE
Summary: [Certain] AC18 is consistently recorded as 422 in the module README, api.md, API implementation, test, and Postman request description. The QA report has evidence traceability gaps in white-box test citations and API black-box evidence.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — White box testing
  path: docs/qa/2027-01-02-po-tracking-shipment-eta.md:65
  evidence: WB3, WB6, WB8, and WB10 truncate test titles with ellipses; WB9 uses the non-title label “days block.” The QA README requires exact test titles without ellipses. For example, the actual title at tracking.shipment-etas.test.ts:124 is “a PO without a PO ETA gives an unshipped entry with a null date; a planned shipment does not count as shipped.”
  fix: Replace shorthand and truncated citations in WB rows with the test file path and exact full test title for every cited case.
- id: F2
  severity: medium
  rule: docs/qa/README.md — Black box testing
  path: docs/qa/2027-01-02-po-tracking-shipment-eta.md:46
  evidence: BB12, BB17, and BB21 cite “curl run” as evidence, without a saved response excerpt, screenshot, or test name. The report therefore does not preserve reviewable evidence for the claimed API results.
  fix: Add response excerpts or another persistent evidence reference for the API assertions in BB12, BB17, and BB21.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, the full plan, the named module docs and change notes, QA README/template/report, BE/FE security evidence, changed-file and commit lists, cited AC18 implementation/test/Postman entries, ledger self-review rows, cited QA test locations/titles, and the available screenshots including the desktop PR pairs. Checked AC1–AC18 and BR1–BR9 coverage, report/template structure, screenshot account-data exposure, ledger SA/ARC/BE/FE commit references, and AC18 422 consistency. No password, token, or account email was visible in the inspected report or screenshots.
Limitations: Did not run tests or gates, as instructed. Did not independently replay the API curls because their response logs are not preserved in the review evidence.

## Dispositions

- F1: accepted. Every WB row now cites the test file path and the full test title; no ellipsis and no shorthand.
- F2: accepted. The API responses are saved in the evidence folder: `api-ac10-deliveries.json` (BB12) and `api-ac15-ac18.txt` (BB14, BB17, BB21, with the ETA before and after). The report cites them.
