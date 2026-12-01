# CODE review r1 — item stock S7a, track be

- Reviewed commit: de12bac1c
- Reviewer: agy:gemini-4-neon-high (8 slices)
- Verdict: REVISE

Findings and dispositions (orchestrator):

- 08 APPROVED with 2 low (accepted).
- 01: F1 high (raw 23505 as P2010 unmapped → 500), F2 high (idempotency P2002 turned into STOCK_POSTING_CONFLICT; caller replay handler dead), F3 medium (live-target check before replay), F4 medium (missing error-path tests), F5-F6 low: accepted, fixed in aff5ed43b.
- 02: F1 medium (same as 01 F2 at the service), F2 medium (request hash without item type: cross-type replay), F3-F4 low: accepted, fixed in 587b5f1c4.
- 03: F1 medium (last_balance SQL phantom and dropped carry), F2 medium (trashed Warehouse in has_period_row), F3 medium (AC59 test missing), F4-F5 low: accepted, fixed in a068d8985.
- 04: F1-F2 medium (RM report and limiter budget tests), F3-F4 low: accepted, fixed in 3e7572629.
- 05: F1 medium (tab db client bypass), F2-F3 medium (tests that cannot fail), F4-F6 low: accepted, fixed in 5efe2d574.
- Batch 1 residual (in-lock replay after the state guards): fixed in f3acf6395.
- 06: F1-F2 medium, F3 low; 07: F1 medium, F2-F3 low; 08 lows: accepted, fixed in b60a52c24, e75d97614, 2c9742559.
