# PLAN review r2 — rm-model-safety

- Reviewed commit: `2b46a3f5f`; delta `7fe4afce0..2b46a3f5f -- docs/modules docs/plans`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_300c8fc38ebe`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `2b46a3f5f`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (6 medium, 3 low)

Summary (verbatim): [Certain] SHA 2b46a3f5f cocok. Rencana masih dapat menghasilkan kuantitas RM yang meleset dan meloloskan verifikasi yang tidak menguji fixture baru atau cabang yang dijanjikan. Perbaiki temuan medium sebelum start bundle.

## Dispositions

All 9 accepted after a check against the code. No user decision was needed.

| ID | Sev | Finding (short) | Evidence checked | Disposition and fix |
|---|---|---|---|---|
| P2 | medium | N1 misses FG GENERAL (`recipe-bom.shared.test.ts:121-140`, safety 0 → 8) and the materials `stock_gap` −30 → −32 | `recipe-bom.shared.test.ts:140`; `materials.service.test.ts:154` | Accepted. N1 lists five old expectations with their new values |
| P7 | low | T4 and T5 imply Safety Stock FC for Others | `recipe-bom.shared.ts:167-171` | Accepted. T4 ends "FG Others 0"; T5 ends "FG Others memberi 0"; AC13 matches |
| P11 | medium | `check:golden` before the commit sees no new fixture; no `check:arch`; no `large_value` tag | `golden-fixtures.arch.test.ts:10`, `:97-101`; `apps/api/package.json:34` | Accepted. T6 runs `check:arch` and runs `check:golden` after the task commit; N8 and README SOP T13 map the four tags |
| P16 | medium | A safety line above the safe integer loses precision before `decimalProduct` | `recipe-bom.utils.ts:14-20` | Accepted. The rounded safety line passes the BOM guard before it becomes a number (README SOP D07, data.md); AC18 d (S 9,007,199,254,740,995 → 400) |
| P17 | medium | An anchor overflow message carries "Grup anchor <nama>: " | `rm-planning.source.shared.ts:184-190` | Accepted. BR11 and AC18 b name the prefix; T8 adds the anchor variant |
| P18 | medium | AC19 a sort case has no task | README AC19 a | Accepted. T9 adds the `sortBy=need_produce` desc case with RM S 500 before RM R 440 |
| P19 | medium | RED asked for unchanged cases; AC5 and AC12 renders cannot fail first; the N6 mutation cannot fail AC18 b | `material-summary.tsx:18-19`; `work-order-dialog.tsx:62`, `:169` | Accepted. T6 asks RED only for changed behavior and names the regression controls; T12 marks AC5 and AC12 as coverage controls; N6 lists one mutation per behavior, including the BR11 guard bypass |
| P20 | low | README QA scope still BR1–BR10; BR8 cites the local BR11 | README | Accepted. QA scope BR1–BR11; BR8 cites fg-safety-stock BR11 |
| P21 | low | N7 cites only the log range for AB1 | `forecast.routes.test.ts:53`, `:277-295` | Accepted. N7 names the permission matrix case and the log range |

Fixed from round 1 (reviewer): P1, P3–P6, P8–P10, P12–P15 fixed; P2, P7, P11 partly fixed (closed in this batch).

## Candidate lessons

- A golden check that reads committed files must run after the task commit, not in the pre-commit
  Verification (P11).
