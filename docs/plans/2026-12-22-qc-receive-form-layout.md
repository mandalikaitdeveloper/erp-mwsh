# Plan: QC Receive Form Layout

Date: 2026-12-22 · Branch: `refactor/qc-receive-form-layout` (from PR #1027 `0eca08ede`, flow §2.0) · Tier: Fast · Job: refactor
Modules: [qc/final-decision](../modules/qc/final-decision/ui.md)

## Brief

- Goal: Make the `Terima Fisik ke Gudang QC` dialog compact vertically; each box line currently stacks 5 full-width rows.
- Expected result: Each box line fits one horizontal row on desktop (`md:`) and a compact 2-column group on mobile, matching [final-decision/ui.md](../modules/qc/final-decision/ui.md#terima-fisik-dialog-change-2026-12-21).
- Non-goals: No API, contract, validation, behavior, or `Ubah Terima Fisik` changes.

## Design

- Widen `IncomingReceiveDialog` to `sm:max-w-4xl` (`incoming-receive-dialog.tsx`) so one box line fits horizontally on desktop without crowding.
- In `ReceiveBoxLines` (`receive-item.tsx`), replace the single-column vertical stack with a responsive grid: 2 columns on mobile (`Jumlah Box` and `Isi per Box` side by side, `Batch` full width, `Tidak ada batch` opposite `= Total` and delete), and one 5-column row on `md:` (`Jumlah Box`, `Isi per Box`, `Batch`, `Tidak ada batch`, `= Total` + delete), following `CountBoxLines` (`count-box-lines.tsx:75`) and `ui.md:118-120`.
- In `ReceiveItem` (`receive-item.tsx`), place `Jumlah dikirim supplier` and `Masuk ke <gudang>` on one wrapping metadata row beside `Item ini tidak datang`, preserving `Masuk ke` as its own element for tests.
- In `InternalBatchNumber` and `InternalBatchText` (`internal-batch-number.tsx`), tighten padding, constrain input width on desktop (`md:max-w-xs`), and align read-only internal batch text with input height (`min-h-9`).
- Note: `Terima Fisik` is an existing `DS-F04` wide line-item dialog; keeping all labels above inputs (`DS-O01`), touch targets on mobile (`DS-L07`), and semantic tokens (`DS-C01`).
- Coverage: Clear — presentation-only layout refactor of one feature folder; zero behavior or rule changes.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/receive-item.tsx`, `apps/web/src/features/qc/incoming/components/internal-batch-number.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` | `frontend-design`, `frontend-ui` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx && bun run --cwd apps/web typecheck`; visual: Terima Fisik dialog (desktop + mobile) | – |
| T2 | fe | FE | self-review | `docs/reviews/2026-12-22-qc-receive-form-layout-fe-security.md`, `docs/plans/2026-12-22-qc-receive-form-layout.md` | `frontend-security-review`, `frontend-verify` | `bun run --cwd apps/web check && bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx && bun run check:security`; self-review FE and hand-off to user | T1 |

## Execution Context

- Plan approved: user, 2026-12-22 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: agy:neon
- Code reviewer: codex:gpt-6.3-astra, effort high (user, 2026-12-22; `POLICY.md` → Manual merge rule 3 has no exemption for a refactor)
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| ui | T1 | agy:neon | `0eca08ede` → `4f2efe364` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx src/test/qc/incoming/incoming-batch-dialog.test.tsx && bun run --cwd apps/web check && bun .agents/skills/frontend-verify/scripts/verify-greps.ts --base 0eca08ede` | 0 | `frontend-design` + `frontend-ui`: 148/148 UI tests passed, 0 convention errors, 4/4 arch (11/11), tsc 0 errors, verify-greps 0 hits (50 added lines) |
| self-review FE | T2 | agy:neon | `4f2efe364` → `4f2efe364` | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | `frontend-security-review`: `docs/reviews/2026-12-22-qc-receive-form-layout-fe-security.md` (`Status: PASS`, `security-quality: PASS (215 changed files, 2 security scope(s))`) |
| verify | T2 | agy:neon | `4f2efe364` → `4f2efe364` | `bun run check:bun && bun run --cwd apps/web test:logic --maxWorkers=2 && bun run --cwd apps/web test:ui --maxWorkers=2` | 0 | `frontend-verify`: Bun 1.4.5 ok, test:logic 524 files 5306/5306 passed, test:ui 391 files 4765/4765 passed, routeTree tracked & clean |
| test fix Q1 | – | claude:claude-opus-5-6 | `3a141681d` → `b774150bb` | `bun run --cwd apps/api test:migration` on `postgres:16` | 1 → 0 | QA finding Q1 of qc-receive-quantity-difference (user 2026-12-22: fix it in PR #1027). RED 692 pass, 1 fail; GREEN 693 pass; L358 repeat, no new lesson |
| review CODE r1 | T1 | codex:gpt-6.3-astra high | `f24795b17` | `codex exec -s read-only` | REVISE at `f24795b17`; 3 open medium | F1–F3 medium, F4–F5 low; `docs/reviews/2026-12-22-qc-receive-form-layout-code-branch-r1.md` |
| fix CODE r1 | T1 | claude:claude-opus-5-6 | `f24795b17` → `dd2db3eaa` | `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web check` | 0; 0 | RED 2 fail, GREEN; 1,125 QC UI tests. Deviation: `ui.md`, `DESIGN.md`, and a new test file are outside the T1 Files. The visual check of T1 is not done: no browser approval, issue #1043. No lesson |
| review CODE r2 | T1 | codex:gpt-6.3-astra high | `2ad57a02f` | `codex exec -s read-only` | REVISE at `2ad57a02f`; 1 open medium | F1–F4 closed, F5 open low, F6 new; `docs/reviews/2026-12-22-qc-receive-form-layout-code-branch-r2.md` |
| verify | T2 | claude:claude-opus-5-6 | `2ad57a02f` | `bun run --cwd apps/web test:logic`; `test:ui` (3 shards); verify-greps; `check:security` | 0; 0; 0; 0 | 5,306 logic tests; 4,767 UI tests; no grep hit; PASS |
| fix CODE r2 | T1 | claude:claude-opus-5-6 | `2ad57a02f` → `c0c5d438c` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx` | 0 | F6: one class. RED 1 fail, GREEN. No lesson |
| review CODE r3 (fix-only) | T1 | codex:gpt-6.3-astra high | `27fbc64bb` | `codex exec -s read-only` | APPROVED at `27fbc64bb`; 0 open high or medium | F7 low, accepted; `docs/reviews/2026-12-22-qc-receive-form-layout-code-branch-r3.md` |
| verify | T2 | claude:claude-opus-5-6 | `27fbc64bb` | `bun run --cwd apps/web check`; `test:logic`; `test:ui` (3 shards); verify-greps; `check-parity --strict`; `check:security` | 0; 0; 0; 0; 0; 0 | 11 architecture, 5,306 logic, and 4,767 UI tests; PASS, 220 changed files |
| correction | – | claude:claude-opus-5-6 | `f24795b17` | – | – | Row "test fix Q1": the RED run is at `3a141681d` and the GREEN run at `f24795b17` |

## Record

```text
Frontend verification (commit 4f2efe364):
- check:bun ✅ Bun 1.4.5: sesuai packageManager
- contract ⏭️ skipped — packages/shared unchanged
- check ✅ (conventions: 0 error, 2 warn in untouched files; arch 4/4, 11/11 ✅; typecheck ✅)
- test:logic ✅ (524 files, 5306 passed)  test:ui ✅ (391 files, 4765 passed)
- build ⏭️ skipped — no route, vite.config.ts, root route, or dependency change
- route tree ✅ tracked, clean
- greps 6a–6i ✅ no hit (50 added lines vs 0eca08ede)
- check:security ✅ PASS (215 changed files vs origin/main; 6 changed files vs 0eca08ede; evidence docs/reviews/2026-12-22-qc-receive-form-layout-fe-security.md)
- bun audit ⏭️ skipped — no dependency change
- browser ⏭️ skipped — not requested
Lessons: none (lessons.ts check ✅; Fold due: 190 active lessons)
```

QA report: n/a — Fast tier presentation-only layout refactor inside one feature component

Lessons: none — no new mistake or incident
