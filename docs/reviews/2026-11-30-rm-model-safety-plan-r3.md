# PLAN review r3 — rm-model-safety

- Reviewed commit: `302c9dcbc`; delta `2b46a3f5f..302c9dcbc -- docs/modules docs/plans`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_46844c7aafe5`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `302c9dcbc`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (3 medium)

Summary (verbatim): [Certain] Delta cocok dengan commit 302c9dcbc. Tiga temuan medium masih terbuka pada cakupan guard overflow, prefiks pesan anchor, dan verifikasi mutasi.

## Dispositions

| ID | Sev | Finding (short) | Evidence checked | Disposition and fix |
|---|---|---|---|---|
| P22 | medium | The new safety-line guard runs in `loadBomProjection` before any group context, so AC18 d on an anchor RM has no prefix; BR11 promised one, also for materials | `rm-planning.source.shared.ts:123-127`, `:334-337`; `materials.service.ts:75` | Accepted. BR11 scopes the prefix to a converted overflow in a Forecast RM read of an anchor RM; a rounded safety line above the bound has no prefix on any read. AC18 d says so; T8 tests AC18 d on the anchor RM list and detail |
| P23 | medium | The later-month Safety FC becomes a number at `recipe-bom.shared.ts:118` before rounding, so a huge FC with a small recipe can pass the product guard | `schema.prisma:573` Decimal(18,2) | Accepted. data.md and N3: T6 keeps Safety FC a `Prisma.Decimal` until the BR4 rounding and the BR11 guard; AC18 e adds FC 9,007,199,254,740,992.00 with recipe 0.1 → 400 |
| P24 | medium | One guard bypass cannot fail every AC18 b test: anchor, Recipe, and materials keep their own guards | `rm-planning.source.shared.ts:332-337`; `recipe.service.ts:67`; `materials.service.ts:105`; testing policy | Accepted. N6 lists one mutation per guard: projection safety-line guard (T6), RM read (T7), anchor source (T8), Recipe conversion and materials allocation (T9) |

Fixed from round 2 (reviewer): P2, P7, P11, P18, P20, P21 fixed; P16, P17, P19 partly fixed (closed in this batch).
