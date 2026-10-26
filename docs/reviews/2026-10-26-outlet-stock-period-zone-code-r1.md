# CODE review r1 — outlet stock period zone (branch bugfix/outlet-stock-period-zone, Bug tier)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session. Author: Claude Code (claude-fable-5-1). Reviewed commit: `fd02b018` (diff `main..fd02b018`, apps/api/src).

Verdict: APPROVED
Summary: [Certain] The fix moves the default to the Asia/Jakarta business month and keeps the literal UTC date construction for years 0000–0099. The month-boundary test reproduces the old symptom and verifies the new result.

Findings: none.
Coverage: AGENTS.md; the saved diff; the security evidence; the two README lines on Asia/Jakarta; `period-month.ts`; `stock.utils.ts`; the caller sections of `stock.service.ts`; the backend rule catalog; a search for remaining UTC-month assumptions.
Limitations: no tests run. The years 0000–0099 rule is kept in the diff; its existing test (`keep years 0000-0099 literal`) is outside the diff and unchanged.

| Stage | Round | Reviewed commit | Verdict | Later changes |
|---|---|---|---|---|
| CODE | r1 | `fd02b018` | APPROVED | review record only |
