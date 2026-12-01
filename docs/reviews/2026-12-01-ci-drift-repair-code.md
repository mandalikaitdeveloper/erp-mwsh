# CODE review: CI drift repair (2026-12-01)

Reviewer: codex:gpt-6-luna, effort high, read-only Orca worker in the detached worktree `ci-drift-review` (another model family than the authors claude:haiku and claude:opus).
Plan: docs/plans/2026-12-01-ci-drift-repair.md (T1–T8).

| Round | Head | Scope | Verdict | Findings |
|---|---|---|---|---|
| T4 | b47438694 | `runs-on` switch to the self-hosted runner, timeouts | APPROVED | none |
| r2 slice A | 87eba4a6e | T5, T6, T7 in `.github/workflows/sop-gate.yml` | APPROVED | none |
| r2 slice B | 87eba4a6e | T8 member code order `COLLATE "C"`, AC21 seed, integration docs | REVISE | low: section `name_key` sort uses the database collation (`forecast-group.service.ts:117`) |
| r2 slice C | 87eba4a6e | benchmark test temp dirs and fixture tables | APPROVED | none |
| r2 slice D | 87eba4a6e | `::1`, QC S3 fake, login counters, issuance sentinel, act-as Queue spy | APPROVED | none |
| r2 slice E | 87eba4a6e | merge of staging 62fd1cdbd: migration tests, reject test, lesson renumber | APPROVED | none |
| r2 slice B round 2 | 66e56a0b4 | `name_key COLLATE "C"`, BR8 byte-order test, OpenAPI and README | APPROVED | none; the slice B low finding is closed |
| r2 slice F | 5d907261a | T1–T3 commits d849f12cb..3154334a0 at HEAD state | APPROVED | none |

Disposition of the slice B low finding: accepted. The user chose byte order for the section name key ("Pakai COLLATE \"C\" juga"). Fix 66e56a0b4 with a RED-first BR8 test.

Later commits after the reviewed heads hold only merges of `staging` (lesson renumbering, no code conflict), lesson L386, and records.
