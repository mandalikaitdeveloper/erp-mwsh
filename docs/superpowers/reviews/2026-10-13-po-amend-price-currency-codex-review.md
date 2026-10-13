# PO amend price/currency — Codex cross-agent review and arbitration

Reviewer: Codex CLI (separate session, read-only), taken at `59bdef22` plus uncommitted frontend work.
Verdict: REVISE (4 medium findings, no new security gaps).
Arbitration: `receiving-code-review`, with each finding re-verified against `af4ffeca`. The user approved the fixes on 2026-10-13.

| ID | Finding | Verified | Resolution |
|---|---|---|---|
| F1 | Drawer `totalChanged` ignored IDR-only total changes (per-part IDR rounding), so the server answered `AMEND_PAYMENT_TERMS_REQUIRED` | Yes | `083d89c7`: also compare `totalIdr`; hook regression test (RED→GREEN) |
| F2 | The AMENDED audit stored `currency` only when the currency changed, so history rendered in the current PO currency after a later switch | Yes | `7951355b`: every snapshot that carries money records `currency`; service test (RED→GREEN) plus a timeline regression with sequential amends. **Rejected part:** deriving the currency of already stored audits from history. The feature is not deployed, so no money-bearing AMENDED rows exist (YAGNI). |
| F3 | With all terms PAID, the resolver checked only the nominal sum, not the IDR sum | Yes | `7951355b`: without an UNPAID term, both sums must equal the totals, otherwise `PAYMENT_TERMS_TOTAL_MISMATCH`; resolver test (RED→GREEN) |
| F4 | The drawer summary formatted the "Total IDR" row in the PO currency (`$21.600,00`) | Yes | `083d89c7`: that row is always formatted as IDR; component test (RED→GREEN) |

## Round 2 (Codex, `857d91e2`): APPROVED with one low finding

| ID | Finding | Verified | Resolution |
|---|---|---|---|
| F5 (low) | After F2, price-only audits carry `currency`, so the timeline showed "Mata uang: USD → USD (kurs  → )" | Yes, regression introduced by the F2 fix | The currency line now renders only when before ≠ after; timeline test (RED→GREEN) |
