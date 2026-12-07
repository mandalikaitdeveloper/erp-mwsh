# DESIGN review — item recipe line unit (F1)

Reviewer: Codex `gpt-6-luna`, effort high (user choice, 2026-12-07), Orca worker, run `run_8c7ad092fe71`, detached review worktree.
Author: Claude Code `claude-opus-5-5`. Target: the F1 sections of `docs/modules/production/recipe/`, unit-conversion README and api.md, item api.md.

| Round | Commit | Verdict | Findings | Disposition |
|---|---|---|---|---|
| 1 | `faa919224` | REVISE | F1 medium (H06): api.md said the fingerprint adds `unit_text` to a row tuple, but `import.service.ts:69-81` hashes the resolved group line tuple | Accepted. The snapshot line holds the resolved `unit_id`, and the tuple includes it (`f04bad846`). Author self-correction in the same commit: the 409 channels of ui.md matched to the code |
| 2 | `f04bad846` | APPROVED | none | – |

Candidate lessons: describe a fingerprint by the exact tuple of the code (`path:line`), not by a response field name. Already covered by L267 (JSON tuples); no new lesson.
