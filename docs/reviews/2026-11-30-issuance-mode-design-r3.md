# DESIGN review r3 — issuance-mode

- Reviewed commit: b4e77c6c0 (delta 14d1cddd8..b4e77c6c0)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_aba7f5f86316`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] The run status path is wrong, and the role and import flows still have gaps when the mode changes. The safety-stock polarity and permission corrections match the code.

Previous findings (reviewer): F16, F18, F19, F20, F24 fixed; F17, F21, F22, F23, F25, F26, F27 partly open → F28–F38.

## Findings and dispositions

- F28 medium (H05, H06) `api.md:43` — the status path is `GET /api/app/forecast/rm/run/:jobId` (`rm-forecast.route.ts:62`, `run.route.ts:23-27`, web `rm.service.ts:93-94`).
  - Disposition: **accepted**. api.md and AC35 corrected (202, then 200 with `state` `failed`).
- F29 medium (D12, D14, FS01) `flow.md:77` — the mode read in the role update is not locked; a stale hidden editor can grant a copied hidden key after the mode turns on.
  - Disposition: **accepted**. The role update reads the mode with `FOR SHARE` on the settings row; lock order `RBAC_GRANT`, role row, settings row (the settings save locks only its row). The web drops source RM Issuance keys at copy time and sends the target's loaded keys unchanged. The remaining window (editor loaded off, saved on) is the existing lost update of every role key: the role update has no version check (`role.service.ts:186-216`); recorded in flow.md.
- F30 medium (T07) `README.md:162` — AC38 cannot grant `:lock` while active.
  - Disposition: **accepted**. AC38 now grants while inactive, turns the mode active, then saves.
- F31 low (FS01) `README.md:154` — AC30 has an empty visible diff.
  - Disposition: **accepted**. The source adds a visible key (`inventory:fg-issuance:read`).
- F32 medium (DS-M07, FU10) `ui.md:79` — Catat has no uncertain-outcome state (`bulk-save-dialog.tsx:115-123`).
  - Disposition: **accepted as a documentation fix**. The claim "existing handling" was wrong. This change does not touch the save flow; ui.md records a known deviation and states that a resubmit of the same values is safe (upsert per RM, channel, month). Adding DS-M07 to the dialog is out of scope.
- F33 medium (DS-M05, FU10) `ui.md:37` — the terminal message can vanish; a stale-true tab shows restart; a failed status is HTTP 200, not 409.
  - Disposition: **accepted**. The reason `RM_ISSUANCE_DISABLED` hides restart at once, sets the flag false, refetches it; the message stays until dismissal or navigation.
- F34 medium (D10, H06) `flow.md:40` — the Others list and report order by demand also with `sortBy=code` (`rm-forecast.read.shared.ts:386-396`, `:419-472`); `updated_at` is not an accepted sort (`rm-forecast.schema.ts:39`).
  - Disposition: **accepted**. Precedence stays as today; only the demand value changes. `updated_at` is named an internal fallback.
- F35 low (H01) `README.md:184` — SOP row still said barcode prefix.
  - Disposition: **accepted**. Row says contains.
- F36 low (DS-F01, DS-F02) `ui.md:39` — Forecast RM has a filter row, so it is a list report; role list floorplan missing.
  - Disposition: **accepted**.
- F37 low (T07) `README.md:161` — AC37 fixture not pinned; a chunk-3 failure retries.
  - Disposition: **accepted**. Distinct eligible barcodes, qty > 0, no locked row, empty baseline; failure injected on every attempt; assert after the final failure.
- F38 low `flow.md:51` — ratio formula missing; AC39 fixture incomplete.
  - Disposition: **accepted**. Both formulas stated with `forecast.formula.utils.ts:32-36,47-53`; AC39 pins BOM usage > 0 and factor 1 and asserts quantity = Z × stored `absolute_error`.

Open high/medium after dispositions: 0 unfixed.
