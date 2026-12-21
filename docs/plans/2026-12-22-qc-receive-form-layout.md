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
- In `InternalBatchNumber` and `InternalBatchText` (`internal-batch-number.tsx`), tighten padding, constrain input width on desktop (`md:max-w-sm`), and align read-only internal batch text with input height (`min-h-9`).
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
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Fast verify output goes here after T2.

QA report: n/a — Fast tier presentation-only layout refactor inside one feature component

Lessons: none — no new mistake or incident
