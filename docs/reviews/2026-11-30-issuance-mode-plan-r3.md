# PLAN review r3 — issuance-mode

- Reviewed commit: e1649e5c0 (delta e662f8266..e1649e5c0)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_bf6ae1d1171d`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] N8 routes the need_produce order to FG_BOM, but the path change alters other scope and order rules. N6 can drop a newer refetch, and N1 does not map the raw-query conflict to 409. T19 and T24 need clear limits for permission edits and QA evidence.

Previous findings (reviewer): P17, P18, P19, P20, P23 fixed (regressions → P24–P27); P21 → P28; P22 → P29.

## Findings and dispositions (all accepted; fixed in the next commit)

- P24 medium (BR11) — the active predicate admits every Others RM through `rm.is_others OR …` (`rm-planning.scope.shared.ts:263-269`). → N8: `is_others = true AND EXISTS eligible recipe` before count, order, pagination, SELECTED; T10 tests.
- P25 medium (D10) — moving every Others sort to the scope path drops "demand before `sortBy=code`" and the fallback (`:118-134`, `:285-298`). → N8: only `need_produce` changes path; other sorts keep the Others steps; T10 tests `sortBy=code` with and without demand, list = report.
- P26 medium (FD05) — one shared version drops a newer refetch answered later. → N6: per-request sequence plus an invalidation mark; T14 tests both completion orders.
- P27 medium (BR4) — "frozen at any point" blocks edits after the scope shows again; bulk label counts the whole catalog. → T19: reset pending RM changes on each transition, explicit edits save when visible, bulk counts visible keys; tests.
- P28 medium (D12, D14, T07) — a serialization failure on a raw query is P2010 (`prisma-errors.ts:51-78`); the handler knows only P2034 (`issuance.service.ts:247-255`). → N1 uses `isPrismaLockConflictError`; T7 tests 404, 409, and wait schedules.
- P29 medium (FQ06) — automated tests cannot replace manual QA (`testing-policy.md:60-72`, `docs/qa/README.md:17-33`). → T24: automated runs as evidence, manual API calls for API parts, interaction/visual parts `not verified` hold the sign-off.
