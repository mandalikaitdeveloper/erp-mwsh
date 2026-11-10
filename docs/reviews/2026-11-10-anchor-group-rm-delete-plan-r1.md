# Anchor group item removal on RM soft delete — PLAN review r1

Date: 2026-11-10
Stage: PLAN
Reviewed commit: 6e7d1748 (branch `hotfix/anchor-group-rm-delete`, base `f958e27a`)
Author: Claude Code (claude-fable-5)
Reviewer: AGY CLI 1.5.3, `gemini-3.8-flash-high`, `agy --mode plan --sandbox` (user choice 2026-11-10)

Reviewer probe (AGY 1.5.3, this repo, scratch worktree, throwaway branch, 2026-11-10): **pass**.
`write_file` and `command` were auto-denied in two runs; no file left (L070).

Note: the working tree held the uncommitted T1 and T2 edits during this run, so the reviewer
also read those files. The verdict binds to the plan at `6e7d1748` only.

## Reply (verbatim)

```text
Verdict: APPROVED
Summary: **[Certain]** Rencana kerja solid, memetakan akar masalah produksi secara tepat, dan menjaga isolasi arsitektur modular monolith tanpa pelanggaran aturan backend (A02, D03, D14, T03, T07). Urutan dependensi T1 → T2 → T3 konsisten dan seluruh kasus batas (grup tanpa anchor, grup tanpa anggota, restore, serta serialisasi lock baris RM) telah dimitigasi dan diuji.

Findings:
- id: F1
  severity: low
  rule: -
  path: [docs/plans/2026-11-10-anchor-group-rm-delete.md:34](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-10-anchor-group-rm-delete.md#L34)
  evidence: Tabel "Codebase findings" mencatat non-null assertion anchorItem berada pada [`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:167`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts#L167). Pada berkas aktual, baris 167 adalah pemeriksaan alasan validitas (`if (reasons.length > 0)...`) dan non-null assertion `group.items.find((item) => item.role === "ANCHOR")!` berada di baris 169.
  fix: Perbarui referensi baris pada tabel temuan plan menjadi `anchor-group.service.ts:169`.

Coverage:
- Dokumen tata kelola & konteks: [AGENTS.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/AGENTS.md), [product-context.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/product-context.md), [rules.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/.agents/skills/backend-dev-flow/references/rules.md), [architecture.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/.agents/skills/backend-dev-flow/references/rules/architecture.md), [testing-policy.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/conventions/testing-policy.md).
- Dokumen modul anchor group: `README.md`, `data.md`, `flow.md`, `api.md`, `ui.md` di bawah [docs/modules/forecast/anchor-group/](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/forecast/anchor-group/).
- Dokumen plan: [2026-11-10-anchor-group-rm-delete.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-10-anchor-group-rm-delete.md) (Change brief, Codebase findings 8 baris, Tasks T1–T3, Notes N1–N3, Ownership, Execution Context).
- Backend service, routing, controller & database schema:
  - [`apps/api/src/modules/application/inventory/rm/rm.service.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.service.ts#L280-L345) (`softDelete`, `restore`, `forceDelete`, `clean`)
  - [`apps/api/src/modules/application/inventory/rm/rm.route.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.route.ts) dan [`rm.controller.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/inventory/rm/rm.controller.ts)
  - [`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts) (`evaluateGroupItems`, `loadValidAnchorGroups`, `evaluateStoredGroups`)
  - [`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts#L150-L280) (`previewInSnapshot`, `prepareItems`, `create`, `update`, `remove`)
  - [`apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts#L167-L260) (`fetchRmPlanningScope`)
  - [`apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts#L63-L96) (`loadRmPlanningSource`)
  - [`apps/api/prisma/schema.prisma`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/prisma/schema.prisma#L1975-L2011) (`RmAnchorGroup`, `RmAnchorGroupItem`)
  - [`packages/shared/src/forecast/rm/anchor-group.schema.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/packages/shared/src/forecast/rm/anchor-group.schema.ts)
- Frontend components:
  - [`apps/web/src/features/forecast/settings/components/anchor-group-section.tsx`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/forecast/settings/components/anchor-group-section.tsx#L80-L98)
  - [`apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx#L70-L92)
- Test suites commit `6e7d1748`:
  - [`apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.shared.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.shared.test.ts)
  - [`apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts#L450-L475)
  - [`apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts)
  - [`apps/api/src/test/inventory/rm/rm.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/rm/rm.service.test.ts#L408-L520)

Limitations:
- Pengujian dinamis (`bun test`) dan runner gate otomatis tidak dijalankan secara langsung sesuai instruksi penugasan review plan ("Do not run tests or gates").
- Seluruh verifikasi didasarkan pada static inspection terhadap kode, skema, dan tes yang ada pada commit `6e7d1748`.
```

## Dispositions

- **F1 (low) — accepted.** The non-null assertion is at `anchor-group.service.ts:169`; line 167
  is the validity check. The plan's findings table now names line 169.
