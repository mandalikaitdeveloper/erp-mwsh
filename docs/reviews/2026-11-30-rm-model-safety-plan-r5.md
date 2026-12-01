# PLAN review r5 (cap) — rm-model-safety

- Reviewed commit: `68d3c952c`; delta `a589c4423..68d3c952c -- docs/modules docs/plans`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_fde9aa2bfa14`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `68d3c952c`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (1 medium, 1 low). Cap round (5, Full). Both findings are fixed below, so one
  `fix-only` round r6 may close the loop (`review-loop.md` step 7).

Summary (verbatim): [Certain] Saya meninjau delta PLAN ronde 5 pada 68d3c952c dan disposisi P25 serta P26. Bukti mendukung penolakan uji API terpisah untuk guard alokasi pada AC18 b. Mutasi materials masih perlu melewati satu guard tambahan, dan pemetaan tag AC17 c perlu diselaraskan.

## Dispositions

| ID | Sev | Finding (short) | Evidence checked | Disposition and fix |
|---|---|---|---|---|
| P27 | medium | With the guards at `materials.service.ts:105` and `:110` bypassed, `bomTotalsToWire` still converts the safety total and answers the same 400 | `lib/planning/recipe-bom.utils.ts:138` (`toWireNumber`); `materials.service.ts:127` | Accepted. N6: the materials mutation bypasses all three conversions together and must turn the AC18 b HTTP 400 test red |
| P28 | low | N8 maps only AC17 a to `rounding`; README SOP T13 maps AC17 a and c | plan N8 | Accepted. N8 maps AC17 a and c |

The reviewer accepted the P26 rejection on its evidence. Fixed from round 4 (reviewer): P25, P26 partly fixed (closed in this batch).
