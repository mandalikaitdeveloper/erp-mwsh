# PLAN review r4 — issuance-mode

- Reviewed commit: 40ff7afe9 (delta e1649e5c0..40ff7afe9)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_f8e14a11794c`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] The delta fixes P24–P29. Two gaps remain: scope consistency across sorts, and editor operations that cross a mode change.

Previous findings (reviewer): P24–P29 fixed.

## Findings and dispositions (all accepted; fixed in the next commit)

- P30 medium (BR11, D10) — the scope path applies visibility and excluded barcodes (`rm-planning.scope.shared.ts:204-209,270,281,303-308`); the Others branches do not (`rm-forecast.read.shared.ts:375-381,445-456`); switching `code` → `need_produce` changes the row set. → N8: one filter set for every active Others sort; T10 tests the same id set and count across sorts with `visibility=VISIBLE`.
- P31 medium (BR4, AC30) — a copy started while hidden whose source answer arrives after the scope shows again bypasses the reset (`use.permission-editor.ts:193-209`). → T19: the copy records its start state; target RM keys win when it started hidden or the mode changed; test with a held source answer.
