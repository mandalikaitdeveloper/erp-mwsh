# CODE review r3 — item stock S7a, track fe

- Reviewed commit: f3d043839
- Reviewer: agy quota reached; luna medium gave no verdict on 3 slices (stop rule, user asked); user chose codex:gpt-6-luna high, 7 slices of 2 files
- Verdict: REVISE

Findings and dispositions (orchestrator):

- h1, h3, h5, h6, h7 APPROVED.
- h2 F1 medium (STOCK_INSUFFICIENT never raised): rejected. apps/api/src/lib/item-stock-ledger.ts:55 raises it; api.md:158 lists it. Confirmed by r4a.
- h2 F2 low (panel not locked while checking): accepted, fixed in 2afaf2089.
- h4 F1 medium (FQ08 outcome cases missing), F2 low (refresh test watched a probe key): accepted, fixed in 500a9e072.
