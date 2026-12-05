# Review CODE contract + be r3 — item stock S7f

Reviewed SHA: `fa4a9ae2c` (delta `174278709..fa4a9ae2c`) · Reviewer: codex:gpt-6-luna effort medium, cli row · Author: claude:sonnet worker (fix dispatch `ctx_adc7af00bedd`)

Verdict: APPROVED  
Summary: [Certain] r2-F1 is fixed: the new outlet-balance race now runs 10 parallel postings and checks the resulting balance, row count, movement count, and quantity chain. [Certain] The delta changes only this test and adds no defect found in the reviewed change.  
Findings:
- None.
Coverage: `apps/api/src/test/lib/item-stock-ledger.test.ts` lines 1933–1949; full `/tmp/item-stock-outlet/review-be-r3.diff`; `.agents/skills/backend-testing/references/integrity.md`.  
Limitations: Tests and git were not run, as requested. The supplied diff contains only the race-test update.