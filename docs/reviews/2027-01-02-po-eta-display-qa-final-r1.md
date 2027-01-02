# QA final review r1 — po-eta-display

- Reviewer: codex gpt-6-luna high, through an Orca worker (dispatch ctx_f9639cd0ec78) in the detached review worktree; `git status` empty after the review.
- Reviewed commit: e85f6b198 (diff aff8dd79f..e85f6b198, the QA report, every review file, the QA evidence folder)
- Prompt: /tmp/po-eta-display/review/qa-final-r1-orca.spec

Verdict: APPROVED
Summary: [Certain] T6–T9, the QA report, the ledger rows, the module docs, the plan, and the evidence match the scope. One low accessibility finding is open; no high or medium finding.

Findings:
- F1 (low, FU05): `apps/web/src/features/purchase/po/components/po-detail-items.tsx:100-106`. While the strip is closed, the toggle `aria-controls` names the card and row ids, but those strip nodes mount only while `open` is true (lines 79-80, 106-143). The IDREFs point to no element in the closed state. Fix: keep the nodes mounted and hidden, or make every `aria-controls` IDREF resolve while `aria-expanded` is false.

Disposition:
- F1: accepted (user rule: fix low findings on the same branch). Fix dispatched to FE (Orca ctx_e01c74a5c006): `aria-controls` only while open, with a failing UI case first. CODE delta review and QA final r2 follow.

Coverage: Self-review rows SA `3fc997d08`, ARC `9aa9df7b9`, FE `49d6d5b5d`; QA self-review pending this round. Black box cases for AC1, AC9, AC16, AC18–AC27; white box rows for BR1, BR7, BR9, BR11–BR13. N4 n/a; list items dialog unchanged by the scope decision; FA10 selection by backend values only; FT05 no effect; N3 keeps cell order and classes; print values escaped (`po-print.ts:203`). Integrity: idempotency — n/a; races — n/a; N+1 — not found. OWASP Top 10:2025 / API Top 10:2023: A01 / API1, API5, API7 — not found; A02 / API8 — n/a; A03 — n/a; A04 — n/a; A05 — not found; A06 / API6 — not found; A07 / API2 — n/a; A08 — n/a; A09 — n/a; A10 — not found; API3 — n/a; API4 — not found; API9 — n/a; API10 — n/a.
Limitations: No tests, gates, or browser session run, as instructed.
