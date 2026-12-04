# PLAN review r1–r3 — item stock S7c1 (transfer on items, GOOD only)

- Stage: PLAN · Reviewer: Codex CLI, `gpt-6-luna`, effort `high` (user choice, 2026-12-04, after DESIGN r1 ran at
  `medium`), `codex exec -s read-only`, Orca terminals · Author: Claude Code (claude-opus-5-5)
- Plan: `docs/plans/2026-12-04-item-stock-s7c1.md`

| Round | Reviewed commit | Verdict | Findings |
|---|---|---|---|
| r1 | `257efad5f` | REVISE | F1–F6, all medium, all accepted. No new DESIGN defect found |
| r2 | `31b3226df` (delta from `257efad5f`) | REVISE | F1, F2, F4, F5, F6 fixed; F3 not complete |
| r3 | `5fc770986` (delta from `31b3226df`) | APPROVED | None |

## r1 findings and dispositions

| ID | Finding | Disposition |
|---|---|---|
| F1 | AC12, AC106, AC109 name the transfer detail screen, but only service cases verified them; AC109 edit and cancel outcomes missing | Accepted. T18 adds the detail UI cases; T10 adds the edit and cancel outcomes of AC109 (`31b3226df`) |
| F2 | `transfer-print.ts` (Packing List, Surat Jalan) had no owner task | Accepted. T18 owns it with `transfer-print.test.ts` (`31b3226df`) |
| F3 | Replay, payload conflict, and parallel replay not named for every write | Accepted. T9, T10, T11 add replay and conflict cases (`31b3226df`); T13 adds same-key parallel replays (`5fc770986`) |
| F4 | Races for Send, Cancel, and reduction missing | Accepted. T13 adds parallel Send, Cancel against Send, parallel reductions, Cancel against reduction (`31b3226df`) |
| F5 | No N+1 evidence for the Daftar and item options | Accepted. T8 and T9 add `spyOn` call-count cases for 1 and 25 items and a ledger hand review (`31b3226df`) |
| F6 | AC122 spans transfer and opname; S7c1 holds only transfer | Accepted. AC122 split: transfer part in S7c1, opname part in S7c2 (`31b3226df`) |

## Candidate lessons

- The author first built the r3 prompt with `sed` from the r2 prompt, against `.agents/prompt-review.md` rule 8, and
  rebuilt it from a heredoc before launch. The existing rule covers it; no new lesson unless it repeats.
- DESIGN r1 at effort `medium` approved in about 2 minutes; PLAN r1 at `high` found six medium gaps (plan-level, not
  design defects). Supports rule 7 (effort `high` for DESIGN and PLAN).
