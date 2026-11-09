# Prodev FG from reference — CODE review fe r1

Date: 2026-11-09
Stage: CODE, track fe (Full)
Reviewed commit: fa1492d2 (branch `feature/prodev-fg-from-reference-fe`, fork `92edca04`; diff `92edca04..fa1492d2 -- apps/web`, 26 files)
Builder: claude:opus (worker), after an earlier codex:gpt-6-luna launch (L093)
Reviewer: AGY 1.5.2, `gemini-3.8-flash-high`, `--mode plan --sandbox` (user choice; isolation probe passed on 1.5.2)

## Reply (verbatim)

```text
Verdict: APPROVED
Summary: Implementasi track FE pada commit `fa1492d2` telah memenuhi seluruh spesifikasi rencana kerja (Tasks T7–T10, Notes N8–N10), dokumentasi modul (`docs/modules/prodev/README.md` BR1, BR15, BR23–BR26, AC22–AC32, `ui.md`, `api.md`), dan katalog aturan frontend (`FA`, `FT`, `FD`, `FF`, `FU`, `FS`, `FQ`, `DS-xxx`). Kontrak `@erp/shared` dipatuhi secara langsung tanpa duplikasi skema lokal, pemetaan kesalahan server (400 `details`) ke baris tabel via `mapServerPath` berjalan presisi, batas 20 FG dan pencegahan HTTP N+1 ditangani dengan benar, serta pengujian logika dan UI mencakup seluruh skenario regresi dan kasus batas.
Findings: none
Coverage:
- Files (26):
  - [summary-tab.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/detail/summary-tab.tsx)
  - [add-fg-row.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/add-fg-row.tsx)
  - [form-dialog.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/form-dialog.tsx)
  - [reference-label.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/reference-label.ts)
  - [row-fields.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/row-fields.tsx)
  - [step-bom.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/step-bom.tsx)
  - [step-group.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/step-group.tsx)
  - [step-members.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/step-members.tsx)
  - [step-period.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/components/projection-modal/step-period.tsx)
  - [option.queries.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/option.queries.ts)
  - [option.service.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/option.service.ts)
  - [prodev.labels.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/prodev.labels.ts)
  - [projection-form.schema.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/projection-form.schema.ts)
  - [use.bom-copy.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/use.bom-copy.ts)
  - [use.option.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/features/prodev/use.option.ts)
  - [projection-form.test.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/logic/projection-form.test.ts)
  - [projection.queries.test.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/logic/projection.queries.test.ts)
  - [projection.service.test.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/logic/projection.service.test.ts)
  - [use.bom-copy.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/logic/use.bom-copy.test.tsx)
  - [use.option.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/logic/use.option.test.tsx)
  - [use.projection.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/logic/use.projection.test.tsx)
  - [detail.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/ui/detail.test.tsx)
  - [list.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/ui/list.test.tsx)
  - [projection-modal.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/ui/projection-modal.test.tsx)
  - [recommendation.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/ui/recommendation.test.tsx)
  - [step-bom.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-pfgr-fe/apps/web/src/test/prodev/ui/step-bom.test.tsx)
- Rules:
  - FA (FA01–FA09, F003, FS1, FL1–FL3, FN1)
  - FT (FT01–FT09, F001, F004, F006)
  - FD (FD01–FD10, F005)
  - FF (FF01–FF08, F004, F007)
  - FU (FU01–FU08, DS-N01–DS-N05, DS-C01–DS-C07, DS-A01–DS-A05)
  - FS (FS01–FS11, security evidence review)
  - FQ (FQ01–FQ07, penegasan pemanggilan `apiFetch` eksak dan uji integrasi perilaku tanpa mock unit under test)
Limitations: Peninjauan dilakukan murni melalui inspeksi kode statis, pembacaan diff git, dan telaah dokumen modul/rencana/keamanan tanpa eksekusi langsung perintah shell, test runner (`vitest`), linter/archunit script (`check:conventions`, `check:arch`), atau TypeScript compiler (`tsc`) sesuai batasan strict read-only tool sandbox.
```

## Disposition

APPROVED with no finding. The code review gate of track fe is closed at `fa1492d2`.
