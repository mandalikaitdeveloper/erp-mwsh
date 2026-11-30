# DESIGN review r4 — issuance-mode

- Reviewed commit: dfc4645ec (delta b4e77c6c0..dfc4645ec)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_d25bb7ab37ed`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] AC39 recomputes the quantity from the rounded MAE and can fail although the run is right. The delta also leaves a mismatch between flow and UI for copied keys, and states the Catat retry and the Others order too broadly.

Previous findings (reviewer): F28, F30, F33, F35, F37 fixed; F29, F31, F32, F34, F36, F38 partly open → F39–F44.

## Findings and dispositions

- F39 medium (T07) `README.md:163` — quantity uses the unrounded MAE; columns round to 2 decimals (`schema.prisma:2489,2515`).
  - Disposition: **accepted**. Probe (`prepareRmRunCandidates`, history 10,10,10,11, SIMPLE_MOVING_AVERAGE, Z 1.65, factor 1): base 10, MAE 0.3333, quantity 0.55, ratio 5.50 active; 0 and 0 inactive. AC39 pins these values; flow.md names the rounded M1 `base_forecast` as the denominator.
- F40 medium (FS01) `flow.md:89` — ui.md still let the copy carry hidden source keys.
  - Disposition: **accepted**. ui.md now matches flow.md: the copy drops source RM Issuance keys; AC30 also saves after the mode turned inactive.
- F41 medium (DS-M07) `ui.md:79` — "resubmit is safe" is too broad: it overwrites another user's change and logs again (`issuance.service.ts:350-355`, `issuance.controller.ts:25-30`).
  - Disposition: **accepted**. ui.md states the real guarantee (one row per RM, channel, month) and the side effects of a resubmit.
- F42 medium (D10) `flow.md:40` — the Others order omits the `need_produce` priority and the no-data fallback (`rm-forecast.read.shared.ts:386-395,419-438,476-503`).
  - Disposition: **accepted**. flow.md lists the three steps (need_produce, demand, fallback) and what changes in each.
- F43 low (DS-F01, DS-F02) `ui.md:41` — the RBAC screen is the Struktur Organisasi org chart with a position sheet and `PermissionsDialog` (`org-chart-panel.tsx:87-109`, `role-sheet.tsx:143-149`).
  - Disposition: **accepted**. Row corrected; chart recorded as a known deviation.
- F44 low (T07) `README.md:154` — AC30 could have an empty visible diff; RM keys need `:read` (`permission-dependencies.ts:61-63`).
  - Disposition: **accepted**. Roles set up while inactive with `:read`; the target lacks `inventory:fg-issuance:read`.

Open high/medium after dispositions: 0 unfixed.
