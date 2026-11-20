# Plan: combobox option case

Date: 2026-11-20 · Branch: `bugfix/combobox-option-case` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: `-` (shared UI component `apps/web/src/components/ui/form/`), issue #363

## Brief

- Goal: The open list of `EnhancedCreatableCombobox` changes the case of every option label.
- Expected result: Each option shows its source label unchanged, the same text as the field.
- Non-goals: No change to option sources, to labels in callers, or to other pickers.

## Design

- Symptom: "Gudang Sementara Uji (tidak tersedia)" shows as "… (Tidak Tersedia)" in the list.
  "100 ml" (`formatProductSize`) shows as "100 Ml". The closed field shows the source case.
- Trigger: open any `EnhancedCreatableCombobox` (FG form, FG builder, RM form, PO editor, PO line).
- Expected result source: the user's confirmation on 2026-11-20 ("Huruf asli"). No doc or test set it.
- Root cause: `CommandItem` has `className="capitalize"`
  (`apps/web/src/components/ui/form/createable.combobox.tsx:154`). Every label source keeps the
  stored case (`u.name`, `c.name`, `s.name`; the backend only trims), so no caller needs it.
- Fix: remove the class. Failing test `src/test/components/form/createable-combobox.test.tsx`.
- Coverage: one UI test for the option class; callers' tests match names case-insensitive.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/components/ui/form/createable.combobox.tsx`, `apps/web/src/test/components/form/createable-combobox.test.tsx` | `frontend-ui` | `bun run --cwd apps/web test:ui src/test/components/form/createable-combobox.test.tsx` (fails first) | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (chosen by the user, 2026-11-20)
- Code reviewer: codex (another model family)
- Review cap: 5
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=solo; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | T1 | claude:opus-5.5 | e5ddfc277 (scratch) | `bunx vitest run --config vitest.ui.config.ts src/test/components/form/createable-combobox.test.tsx` | 1 | `expected '…capitalize' not to match /\b(capitalize\|uppercase\|lowercase)\b/` |
| RED | T1 | claude:sonnet | 5f3803608 → 5f3803608 | `bun run --cwd apps/web test:ui src/test/components/form/createable-combobox.test.tsx` | 1 | `expected '…capitalize' not to match /\b(capitalize\|uppercase\|lowercase)\b/` |
| GREEN | T1 | claude:sonnet | 5f3803608 → a82708845 | `bun run --cwd apps/web test:ui src/test/components/form/createable-combobox.test.tsx` | 0 | 1 file, 1 test passed |
| neighbor tests | T1 | claude:sonnet | 5f3803608 → a82708845 | `bun run --cwd apps/web test:ui src/test/components/form src/test/purchase/po src/test/inventory/fg` | 0 | 74 files, 801 tests passed |
| typecheck | T1 | claude:sonnet | 5f3803608 → a82708845 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | 0 | 0 TS errors (after `prisma generate` in apps/api; first run exit 2 from missing Prisma client, all errors in ../api) |
| security | T1 | claude:opus-5.5 | d1c6c63d5 → 968958bcc | `bun run check:security -- --base e5ddfc277 --head HEAD` | 0 | `security-quality: PASS (4 changed files, 1 security scope(s))`; [evidence](../reviews/2026-11-20-combobox-option-case-fe-security.md) |
| reviewer probe | – | codex:gpt-6-luna | – | `codex exec -s read-only` (transports.md §4 reviewer probe, Codex 0.169.0) | 0 | both writes refused, no file left. The `transports.md` row from this run was dropped at the main merge: main already has the same Codex 0.169.0 reviewer row (PR #377) |
| CODE r1 | – | codex:gpt-6-luna | 00940a33f | `codex exec -s read-only -m gpt-6-luna -c model_reasoning_effort=medium` | 0 | APPROVED, no findings; [record](../reviews/2026-11-20-combobox-option-case-code-branch-r1.md) |
| CODE r2 | – | codex:gpt-6-luna | b6bec29ce | `codex exec -s read-only -m gpt-6-luna -c model_reasoning_effort=medium` (delta 00940a33f..b6bec29ce) | 0 | APPROVED, no findings; [record](../reviews/2026-11-20-combobox-option-case-code-branch-r2.md) |
| verify check | – | claude:opus-5.5 | b6bec29ce | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web check` | 0 | conventions 0 error, 2 warn (untouched files); arch 4 files / 10 tests; tsc ok |
| verify test:logic | – | claude:opus-5.5 | b6bec29ce | `bun run --cwd apps/web test:logic` | 0 | 373 files, 3000 tests passed |
| verify test:ui | – | claude:opus-5.5 | b6bec29ce | `bun run --cwd apps/web test:ui` | 0 | 238 files, 2110 tests passed |
| verify repo checks | – | claude:opus-5.5 | b6bec29ce | route tree, `verify-greps.ts --include-ui`, `check-parity.ts --strict`, `check:bun`, `check:security` | 0 | route tree clean; greps no hit (42 added lines); parity 0 error; Bun 1.3.14; `security-quality: PASS (5 changed files, 1 security scope(s))` |

## Record

Bug: The open list of `EnhancedCreatableCombobox` showed option labels in title case ("(Tidak Tersedia)", "100 Ml"), while the closed field showed the source case.
Root cause: The option `CommandItem` had `className="capitalize"` — evidence: `apps/web/src/components/ui/form/createable.combobox.tsx:154` at e5ddfc277; label sources keep the stored case (`use.unit-picker.ts`, `use.fg-category-picker.ts`, `use.rm-category.ts`, `formatProductSize`).
Fix: Removed the class (a82708845).
Test: `EnhancedCreatableCombobox > shows each option in the case of its source label` — failed before (RED row), passes after (GREEN row).
Verification: affected UI tests 74 files / 801 tests pass; web typecheck exit 0; final security scan `security-quality: PASS (4 changed files, 1 security scope(s))`. The full gate follows in `branch-finish` §2.
Security: none — checked: authorization, tokens and storage, rendering (no `dangerouslySetInnerHTML`), integrity; one CSS class removed, no request change.
Review: docs/reviews/2026-11-20-combobox-option-case-code-branch-r1.md — APPROVED at 00940a33f (codex:gpt-6-luna medium, round 1, no findings); docs/reviews/2026-11-20-combobox-option-case-code-branch-r2.md — APPROVED at b6bec29ce (round 2, delta after the main merge, no findings)
Related risks: none found; the five callers build labels from stored names or `formatProductSize`, and their tests match option names case-insensitive.

QA report: n/a — solo mode

Lessons: none — the incidents of this run (fresh-worktree typecheck without a Prisma client, BSD `sed`, no `timeout` on macOS) are covered by L024, L008/L110, and L043; `lessons.ts check`: ok
