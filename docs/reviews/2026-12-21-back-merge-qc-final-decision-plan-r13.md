# DESIGN+PLAN review r13 — back-merge QC final decision (#995): BR16 and T8d

Reviewed SHA: 590481c36 (delta 529371437..590481c36) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: T8d omits stock reader assertions affected by BR16. AC14 arithmetic follows BR16, BR16 names replaced case, T8d files exist, and listed W1–W3 scopes do not overlap.

Findings:
- id: P18
  severity: medium
  rule: D09
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:327
  evidence: loadLiveStockOfItems also feeds RM Recommendation in rm-forecast.read.shared.ts and rm-forecast.run.shared.ts, and discontinue.service.ts; existing assertions include rm-forecast.read.shared.test.ts current_stock at lines 170–171 and forecast.service.test.ts at lines 3763, 3775. T8d lists neither these readers nor tests, so changed HOLD inclusion can regress outside named verification.
  fix: Add affected RM recommendation/discontinue readers and stock assertions to T8d, or document why each path must retain GOOD-only behavior and add tests proving that boundary.

Coverage: Checked required HEAD; reviewed plan delta BR16, AC14, T8d, N10, T11 dependency, QA scope, ledger; verified T8d paths on BE branch; searched loadLiveStockOfItems readers/assertions; compared T8d ownership against N10 parallel task scopes; confirmed replacement test named.
Limitations: No tests run, as instructed. Parallel scope check based on N10 and T6f/T8c/T9/T10 plan file lists.

## Dispositions



- P18 accepted. T8d now names every reader of loadLiveStockOfItems (2026-12-21 grep) and the stock assertions of rm-forecast.read.shared.test.ts (:170-171) and forecast.service.test.ts (:3763, :3775); each reader follows BR16.
