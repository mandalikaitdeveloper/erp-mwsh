# QA final review r1 — item stock FG reject (S7b)

- Stage: QA final review (team mode), stage CODE, round 1.
- Reviewed commit: `98a5054b1` (branch `feature/item-stock-fg-reject`, base `fab9ca600`).
- QA holder: Mikael (orchestrator session, position QA).
- Reviewer: Codex CLI (codex:gpt-6-luna high), dispatch `ctx_343c5cbb36a4`, in the detached review worktree. The reviewer wrote no file.
- Verdict: REVISE (1 medium).

## Findings and dispositions

| ID | Severity | Path | Finding (short) | Disposition |
|---|---|---|---|---|
| QF1 | medium | `docs/qa/2026-12-02-item-stock-fg-reject.md:8`, `:31-155` | (a) The report names head `f78920eaf`, not the reviewed `98a5054b1`. (b) The PASS black box rows cite the case output, not the saved check of each Expected clause (L379) | (a) rejected: the template and L384 name the last code commit that QA tested as the head; the report and ledger commits come later. The report now says so. (b) accepted: each API row gives the count of checks that passed per case (from `bb-api.json`); each live row says the orchestrator checked each clause on the cited screenshot; BB23 and BB27 name the automated proof of the clauses the screenshot does not show |

Round 2 reviews the delta of the report.

## Round 2

- Reviewed commit: `0c43316ca`. Delta `98a5054b1..0c43316ca` (99 lines).
- Reviewer: Codex CLI (codex:gpt-6-luna high), dispatch `ctx_453a9461f096`. Verdict: **APPROVED**, no finding.
- QF1 (b): fixed. QF1 (a): the rejection holds (template comment, L384).
