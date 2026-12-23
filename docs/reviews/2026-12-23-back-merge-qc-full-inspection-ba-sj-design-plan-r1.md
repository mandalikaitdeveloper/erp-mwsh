# Review DESIGN+PLAN r1 — back-merge QC full inspection, BA texts, internal SJ

- Reviewed commit: `284a357a78`
- Reviewer: codex:gpt-6-luna, effort medium, two parallel slices (Orca `worker-start`)
- Author: claude:claude-opus-5-5
- Plan: [2026-12-23-back-merge-qc-full-inspection-ba-sj](../plans/2026-12-23-back-merge-qc-full-inspection-ba-sj.md)

## Slice S1 — data, migrations, contract, business rules

Verdict: REVISE

- F1 (medium, BR3 / AC4): AC4 says the AC58 `rg` finds no file, but BR3 keeps `sj_number_internal` in `LEGACY_KEYS`; the reviewer asks AC4 to cite the AC58 command with its exclusions.
  - Author: partly accepted. The AC58 `rg` already excludes `incoming-stored-result.shared.ts` and its test (`docs/modules/item/release/README.md` AC58), so AC4 holds as written. AC4 and T8 now say "run verbatim with its three exclusions" and name the excluded file.

Coverage (reviewer): Discovery and Design, BR3–BR6, AC4–AC8, T2, T7, T8, T14; main's internal SJ migration; the stored-result reader; `20261221100200`; AC58 and release data §10. No other fault in the guard, the constraint, or the fresh order.

## Slice S2 — tasks, verification, ownership, writing

Verdict: REVISE (both findings withdrawn by the reviewer in the same reply)

- F1 (withdrawn): T14 and Postman ownership — `docs/team.md` gives `apps/api/docs/postman/**` to ARC; no violation.
- F1 (withdrawn): `apps/api/src/test/setup.ts` sits inside the T6 group of N2; not unowned.

Coverage (reviewer): plan sections Change brief to Ledger, `feature-plan` rules, plan-checks, `docs/team.md`, writing standard, the changed path list.

## Author additions (same round)

- T2, T5, T11 Files now name the main paths outside `qc/` and `purchase/tracking/` that N2 maps to them: `packages/shared/src/enums.ts`; `apps/api/src/app.ts`, `purchase/internal/reject-followup.shared.ts`; web `components/providers/notification.tsx`, `components/ui/form/date-picker.tsx`, `lib/utils/print-report.ts` and their tests.
