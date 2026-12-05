# CODE review fe r1 — forecast-percentage-settings

- Reviewed commit: 69df34ae0 (fe track head; diff 8bf6b5621..69df34ae0)
- Reviewer: AGY 1.5.24 on Orca 1.4.290, model gemini-4-neon-high (family google), four parallel slices
- Slice A: settings-form-values, global-settings-panel, service and hook tests (dispatch ctx_45808283560b)
- Slice B: percentage-settings-card, warehouse-safety-table, operational-settings-section, their tests (ctx_cd5cc88fabf4)
- Slice C: history-snapshot-diff, forecast-month-cell, their tests (ctx_bd570596c2a4)
- Slice D: columns, forecast-periods-header, forecast-safety-hints, their tests (ctx_5c34cdc6864e)
- `git status --short` empty in every review worktree before and after.
- Builder: Claude Code (claude-opus-5-5), position FE

Verdict: APPROVED (A, B, C, D: APPROVED; 4 low findings: A1, B1, C1, D1)

## Slice A

Verdict: APPROVED
Summary: Reviewed Slice A of the FE track at 69df34ae0 (settings-form-values.ts, global-settings-panel.tsx, and the three logic test files for form values, settings service, and settings hooks) against plan tasks T14-T17, module docs, and the frontend/security/auth rule catalogs. Contract usage, lock-window fallback, form wiring, permission gating, and integrity handling (idempotency, draft/concurrent-refresh races, and N+1) are solid with no high or medium findings. One low FQ07 finding remains where getGlobalSettings tests do not assert the exact apiFetchMock.mock.calls list.

Findings:
- id: A1
  severity: low
  rule: FQ07
  path: apps/web/src/test/forecast/settings/settings.service.test.ts:25-29
  evidence: Neither the pre-existing getGlobalSettings test (line 22, which uses toHaveBeenCalledWith) nor the added "keeps warehouse_safety of the response" test (lines 25-29, which has no call assertion) asserts exact call equality via apiFetchMock.mock.calls, whereas updateGlobalSettings (line 56) and updateForecastHorizon (line 65) do; a duplicate GET inside getGlobalSettings would not fail the suite.
  fix: Add expect(apiFetchMock.mock.calls).toEqual([["/forecast/settings"]]); to "keeps warehouse_safety of the response" (and optionally replace line 22's toHaveBeenCalledWith with the same exact-calls check).

Coverage: Checked all 5 slice files (apps/web/src/features/forecast/settings/settings-form-values.ts, apps/web/src/features/forecast/settings/components/global-settings-panel.tsx, apps/web/src/test/forecast/settings/settings-form-values.test.ts, apps/web/src/test/forecast/settings/settings.service.test.ts, apps/web/src/test/forecast/settings/use.settings.test.tsx) and diff 8bf6b5621..69df34ae0, plus cross-checked packages/shared/src/forecast/settings/settings.schema.ts, settings.service.ts, use.settings.ts, settings.queries.ts, app/(application)/forecast/settings.tsx, sidebar.config.ts, settings.route.ts, lib/utils/error.ts, and docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md against docs/plans/2026-12-05-forecast-percentage-settings.md (T14-T17), docs/modules/forecast/percentage-settings/{README,ui,api,flow}.md, AGENTS.md, CLAUDE.md, frontend-dev-flow rules (FA/FT/FD/FF/FU/FS/FQ), DESIGN.md (DS-xxx), frontend-auth, and integrity classes (S11/FS10 idempotency: singleton whole-row PUT without idempotency_key; D12-D14 races: client dirty-draft and in-flight-edit preservation; D09/FQ07 N+1: single GET/PUT calls).
Limitations: Read-only review per task instructions; did not run tests, typecheck, convention/arch checks, verify-greps, or browser checks. Sibling FE slices (B-D) and unmerged BE track changes (T11 settings write/lock and old-field ignore) were outside this slice and require verification in their respective slices and post-merge branch review.

## Slice B

Verdict: APPROVED
Summary: Slice B (OperationalSettingsSection, PercentageSettingsCard, WarehouseSafetyTable, and both component test suites) at commit 69df34ae0 matches BR11, AC14, ui.md Elements/Copy, DS-O03 plain-text read-only display, and the recorded DS-C09 highlight exception with zero high or medium findings. One low finding was noted for a stale assertion in global-settings-panel.test.tsx referencing the removed "Jendela Waktu" card heading.

Findings:
- id: B1
  severity: low
  rule: -
  path: apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx:550,584
  evidence: Both lines assert `expect(screen.queryByText("Jendela Waktu")).toBeNull()`, but `PercentageSettingsCard` replaces the "Jendela Waktu" card and never renders that heading in any variant, making those assertions vacuous (neighboring assertions on lines 549, 551, and 583 still guard visibility).
  fix: Replace `expect(screen.queryByText("Jendela Waktu")).toBeNull()` with `expect(screen.queryByRole("list", { name: "Alur hitung" })).toBeNull()`, and add `expect(screen.queryByRole("table")).toBeNull()` at line 584.

Coverage: Checked commit 69df34ae0 and diff 8bf6b5621..69df34ae0 across all 5 slice files (apps/web/src/features/forecast/settings/components/percentage-settings-card.tsx, warehouse-safety-table.tsx, operational-settings-section.tsx, and apps/web/src/test/forecast/settings/components/percentage-settings-card.test.tsx, global-settings-panel.test.tsx), plus context files (global-settings-panel.tsx, settings-form-values.ts, settings.schema.ts, select.tsx, table.tsx, settings.tsx, sidebar.config.ts, fe-security evidence). Verified plan T14-T17, README BR2/BR11/AC14, ui.md Elements/Copy/visibility/permission matrix, frontend rules (FA/FT/FD/FF/FU/FS/FQ), DESIGN.md (DS-C01-C09, DS-L01-L07, DS-N01-N05, DS-O03, DS-S01, DS-A02-A05), and integrity classes (FS10/FS12 N/A for singleton PUT without idempotency_key; draft-vs-refresh race safety; zero HTTP N+1; no contract drift).
Limitations: Did not run tests, typecheck, conventions, arch checks, or live browser visual inspection per read-only review instructions; relied on static code inspection and the recorded verification output in docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md.

## Slice C

Verdict: APPROVED
Summary: Slice C (commit 69df34ae0, diff base 8bf6b5621) correctly implements BR12, BR14, AC15, and AC25 in SnapshotDiff and ForecastMonthCell with matching tests and zero contract drift. No high or medium findings exist; one low pre-existing prop-typing nit on a touched signature is noted.

Findings:
- id: C1
  severity: low
  rule: FT06
  path: apps/web/src/features/forecast/components/forecast-month-cell.tsx:15-21
  evidence: The modified function signature retains a pre-existing inline anonymous props type (`export function ForecastMonthCell({ ... }: { readOnly?: boolean; period: Period; ... })`) instead of a named `ForecastMonthCellProps` interface/type.
  fix: Extract `interface ForecastMonthCellProps` (or `type ForecastMonthCellProps`) in `forecast-month-cell.tsx` and type the parameter with it.

Coverage:
- Files inspected (full read + diff 8bf6b5621..69df34ae0): `apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx`, `apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx`, `apps/web/src/features/forecast/components/forecast-month-cell.tsx`, `apps/web/src/test/forecast/components/forecast-components.test.tsx`.
- Supporting context checked: `AGENTS.md`, `CLAUDE.md`, `docs/plans/2026-12-05-forecast-percentage-settings.md` (T14-T17), `docs/modules/forecast/percentage-settings/{README,ui,api,flow}.md` (BR1-BR14, AC1-AC29; focused on BR12, BR14, AC15, AC25), `packages/shared/src/forecast/settings/{settings,history}.schema.ts`, `packages/shared/src/forecast/forecast.schema.ts`, `apps/web/src/features/forecast/components/columns.tsx`, `apps/web/src/test/forecast/components/columns.test.tsx`, `apps/web/src/features/forecast/settings/components/history-panel.tsx`, `docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, and the `frontend-code-review`, `frontend-security-review`, and `frontend-auth` checklists.
- Requirements & rules verified: BR14/AC25 legacy (`Safety Stock Gudang (lama)` with missing -> `0% (Nonaktif)`) and 6-row scoped `warehouse_safety` labels/values in `SnapshotDiff`; BR12/AC15 per-month `safety_addition > 0` gating, removal of `isFirstMonth` (verified zero remaining callers across `apps/web/src`), tooltip `"Safety Stock Gudang ({p}% × rata-rata Sales)"`, and updated scope application-month info copy; L235 AC label fidelity in both test files; FA01-FA10, FT01-FT09, FD01-FD10, FU01-FU10, FS01-FS12, FQ01-FQ08, DS-C01-C09, DS-N01-N05 (untouched legacy `<table>` at `history-snapshot-diff.tsx:158` and `<button>` at `forecast-month-cell.tsx:85` remain recorded Known Deviations in `docs/DESIGN.md:896-897`).
- Integrity & OWASP coverage (slice scope):
  - Idempotency (S11, FS10, FS12): n/a — `SnapshotDiff` is display-only; `ForecastMonthCell` renders read-only for `PERCENTAGE` and introduces no mutation.
  - Race conditions (D12-D14): not found — both components compute synchronously from props with no async effects or shared-state writes.
  - N+1 (D09, FD06, FQ07): not found — zero `apiFetch`/query calls in either component; rendering N history rows or M month cells issues 0 HTTP requests.
  - A01 Access control / API1 / API5 / API7: not found — `ForecastMonthCell` gates editability with `PERMISSIONS.forecast.adjust` (plus `isPercentage` always read-only); `SnapshotDiff` renders inside `/forecast/settings` (`forecast:read`); no URL redirects or SSRF; tenant isolation n/a (S09).
  - A02 Misconfiguration / API8: n/a — no config, env, or transport change in slice.
  - A03 Supply chain: n/a — no dependency change.
  - A04 Cryptography: n/a — no token/crypto code in slice.
  - A05 Injection: not found — React text nodes only, no `dangerouslySetInnerHTML`, no `href`/`src` built from user data.
  - A06 Insecure design / API6: not found — `safety_addition`, `safety_stock_outlet`, `safety_stock_warehouse`, and `safety_stock_warehouse_percentage` are read from server DTOs, not computed on client.
  - A07 Authentication / API2: n/a — no auth/session handling changed.
  - A08 Data integrity: not found — `history-snapshot-diff.tsx` handles both legacy and scoped `SETTINGS` snapshots without data loss; `ForecastMonthCell` displays server values per month.
  - A09 Logging and alerting: n/a — no `console.*` or logging added.
  - A10 Exceptional conditions: not found — null/empty snapshots and missing `found` month or `safety_addition` are handled safely without rendering errors or stack traces.
  - API3 Object properties: not found — strict `@erp/shared` DTO types used (`ForecastConfigSnapshotDTO`, `ResponseForecastDTO`), no local schema copy.
  - API4 Resource consumption: not found — bounded per-snapshot row mapping and single-period lookup; no new requests.
  - API9 Inventory: n/a — no route added.
  - API10 Third-party APIs: n/a — no third-party calls.

Limitations: Read-only review per task instructions; tests, typecheck, and gates were not executed in this session (relied on code inspection and the author's recorded verification in `docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md`). Other FE track files outside Slice C (T14, T15, and the other T16/copy-fix files) are reviewed in parallel slices.

## Slice D

Verdict: APPROVED
Summary: Slice D (commit 69df34ae0 vs 8bf6b5621) cleanly removes the unused isFirstMonth prop from ForecastMonthCell in columns.tsx, updates all four remaining "setiap bulan" Percentage safety-stock texts to reflect BR6/BR12 application months, and aligns the component and logic tests including a faithful AC15 test. No high or medium findings were found; one low advisory finding notes that ForecastPeriodsHeader also renders the updated legend on the out-of-scope Others tab.

Findings:
- id: D1
  severity: low
  rule: BR1, BR12
  path: apps/web/src/features/forecast/components/forecast-periods-header.tsx:7,37
  evidence: SAFETY_ADDITION_LEGEND now reads "Forecast Percentage sudah termasuk Safety Stock Toko + Gudang di bulan penerapan (Top 6 atau Lainnya)." and renders unconditionally on line 37. ForecastPeriodsHeader is also rendered by getForecastOthersColumns (apps/web/src/features/forecast/others/components/columns.tsx:72, showGrowth={false}), where BR1/AC11 state FG Others gets no Toko/Gudang addition and others/components/columns.tsx:128 says "Tidak ada Safety Stock, Toko, atau Gudang." Pre-existing unconditional render on an out-of-scope tab, but naming "(Top 6 atau Lainnya)" increases terminology confusion with "Others".
  fix: Add an optional showSafetyLegend prop (defaulting to showGrowth or true with others/components/columns.tsx passing false in a follow-up) so the Forecast Others header omits the regular-FG Percentage safety legend.

Coverage: Checked HEAD 69df34ae0 and diff 8bf6b5621..69df34ae0 plus full source of all 6 slice files (apps/web/src/features/forecast/components/columns.tsx, forecast-periods-header.tsx, forecast-safety-hints.ts; apps/web/src/test/forecast/components/columns.test.tsx, index.test.tsx, forecast-safety-hints.test.ts) and context files (forecast-month-cell.tsx, index.tsx, others/components/columns.tsx, docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md) against AGENTS.md, CLAUDE.md, docs/plans/2026-12-05-forecast-percentage-settings.md (T14-T17 and copy fix), docs/modules/forecast/percentage-settings/{README,ui,api,flow}.md (BR1-BR14, AC1-AC29, especially BR6, BR12, AC4, AC15), .agents/skills/frontend-dev-flow/references/rules.md (FA/FT/FD/FF/FU/FS/FQ, F001-F008), docs/DESIGN.md (DS-xxx), frontend-code-review, frontend-security-review, and frontend-auth. Checked contract drift (no local @erp/shared copies), AC label fidelity (L235: columns.test.tsx:304-323 matches AC15/AC4), test mocking boundaries (FQ03), and integrity classes (idempotency S11/FS10 and race conditions D12-D14 N/A: read-only display/copy files with no mutations; N+1 D09/FQ07 clear: no API calls in the 3 source files and index.test.tsx:535-537 asserts one Growth call per visible year).
Limitations: Did not run tests, typecheck, or convention/security gates (forbidden by read-only review instructions); codegraph index is absent in this worktree so cross-file caller lookup used read-only rg; files outside slice D (settings card, history diff, forecast-month-cell changes, security evidence update) belong to other parallel slices.

## Dispositions

| ID | Disposition |
| --- | --- |
| A1 (low) | Accepted. Fixed with the next fe batch (T24): `settings.service.test.ts` asserts the exact `apiFetch` calls. |
| B1 (low) | Accepted. Fixed in T24 (`f71d1fbd6`). The first version of this record missed this row and D1; corrected after T24. |
| C1 (low) | Accepted. Fixed with the next fe batch (T24): `ForecastMonthCellProps` named type in `forecast-month-cell.tsx`. |
| D1 (low) | Accepted. Fix dispatch after T24: `showSafetyLegend` prop, false on the Others tab. |

Accepted risks: none.