# QC full inspection: CODE review of the backend track, round 1

- Reviewed commit: fd63629a5 (`git diff e6cc723b0..fd63629a5 -- apps/api docs/reviews`, tasks T10 to T15)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (3 high, 4 medium, 1 low)

The orchestrator checked each finding against the code before its disposition.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | On a PO line in BOX of a PCS item, a destructive test of 13 PCS posts 13 BOX, so the stock loses 130 PCS | Confirmed, and older than this change: every outcome of a check posts it so on `staging` (`incoming.decision.service.ts:285` at e6cc723b0), and the special-test trigger asks for that number. The unit of the quality numbers on such a line is an open user decision (lot-inspection README → Codebase findings, PQ BR16). The user decides if "Sortir 100%" is offered on such a line |
| F2 | medium | On such a line BR4 compares a sample in PCS with a quantity in BOX, so the choice can be hidden wrongly | Confirmed. Waits for the same decision |
| F3 | high | The box rules of a count read the plan unit. A KG line of a PCS item then refuses its weights, and the limit of 500 boxes does not apply | Accepted. The box rules, the choice, and the move read the unit of the PO line. The first part is older than this change |
| F4 | medium | One idempotency key, used for two documents at once, can deadlock | Rejected for this change. The lock order is older. The web never gives one key to two documents. Postgres ends one transaction, so nothing wrong is stored; a resend then gets the 409 |
| F5 | medium | A full count on a finished count gets 409 `QC_LOT_ALREADY_COUNTED`, not the 400 of the table | Rejected as a code change. The 409 names the cause and is the answer of every count today. api.md now says so |
| F6 | medium | A field error can hide the 403 or 400 of the open HOLD | Accepted. The state and key checks of the HOLD go before the field rules |
| F7 | medium | Four test gaps: the hash of `full_inspection` in a correction, another account on a correction, the code of a mixed count, and a KG count with one missing weight | Accepted |
| F8 | low | A reason that a move sends without need is dropped, although it is in the hash | Accepted. The order stores every supplied reason of a move (data.md) |

BE-SEC-02 is BR18 now (T29). BE-SEC-03 to BE-SEC-06 stay follow-ups.
