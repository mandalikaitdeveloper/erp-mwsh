# Review — RUST-TURBO sync: schema design, S01 exception, lessons-learned (DESIGN, workflow docs)

- Reviewer: codex:gpt-6-luna (effort high), `codex exec -s read-only`
- Author: claude:claude-opus-5-5, with one read-only subagent for the parity sweep
- Source: RUST-TURBO `ec53986..c85e76e` (schema design, S01 authenticated-only, lessons-learned)
- Pattern: one full sweep with all findings, one fix batch, scope-limited verification of the fix
  diff (`.agents/prompt-review.md` rule 7, lesson L012)

## Part 1 — schema design and S01 (commits e48ef18d, 0cb2d643, 19460366)

| Round | Commit | Verdict | Findings | Disposition |
|---|---|---|---|---|
| Full sweep | e48ef18d | REVISE | 5 medium, 6 low | 10 fixed in 0cb2d643. Skill-relative paths kept: the repo uses that form (`docs/conventions/discovery.md` cites `orchestrator/references/transports.md`) |
| Verification | 0cb2d643 | REVISE | 1 low: FS01 sentence too long | Fixed in 19460366; re-checked in Part 2, slice A |

The first verification run hung on an open stdin and was stopped (lesson L016).

## Part 2 — lessons-learned and parity fixes (commits a3f5bf11, b3f7beed)

Parity sweep (subagent, read-only) compared every skill, prompt, and flow doc with RUST-TURBO.
It found F1–F12. Fixed in b3f7beed: F1–F4, F6, F9–F12. Open, for the user: F5, F7, F8.

| Round | Commit | Slice | Verdict | Findings | Disposition |
|---|---|---|---|---|---|
| Full sweep | b3f7beed | A: 28 files in `.agents/` | REVISE | 3 medium, 4 low | All fixed in 8dee4eea |
| Full sweep | b3f7beed | B: 22 docs and root files | REVISE | 2 medium, 4 low | All fixed in 8dee4eea |
| Verification 1 | 8dee4eea | fix diff | REVISE | 7 closed; A-F2, A-F4, A-F6, A-F7, D-06 incomplete | Fixed in the next commit |
| Verification 2 | next commit | fix diff | REVISE | 4 closed; A-F4: the example abbreviated three file names | Fixed by the author in the commit of this record: all four RUST-TURBO file names written in full, existence checked with `ls`. No further round (one-line text change) |

Open for the user:
- F5: the API sends some English messages (`Too many requests`, `Account is not active`) that
  toasts show. RUST-TURBO L009 maps API codes to Indonesian. Porting it needs a product decision.
- F7, F8: `docs/testing/api-integration.md` and `docs/testing/browser-ui.md` are legacy
  Indonesian drafts. `docs/conventions/writing-standard.md` asks for English docs.
- RUST-TURBO `github-tracking/SKILL.md` still cites `feature-execute` step 3.8; its lesson edit
  made it step 3.9. ERP has 3.9.
