# CODE branch review r1 — so-upload-review

Reviewed SHA: 324e634033 (git diff origin/staging..324e634033 -- apps packages) · Reviewer: codex:gpt-6-luna (cli, read-only, CODEX_HOME=~/.codex), effort medium; c3 rerun at effort high · Slices c1–c6

Result: c1, c2, c3, c5, c6 APPROVED; c4 REVISE with one finding, rejected below. No open accepted finding: the loop closes as APPROVED.

## Blocked runs (not counted as reviews)

- First runs of c3, c4, c6 answered BLOCKED: the reviewer ran the AGENTS.md boot sequence (`team:whoami` needs network; the read-only sandbox has none). The first c5 run read only part of its files. The spec now tells the reviewer to skip the boot sequence and to read files in 150-line steps; c3 was BLOCKED a second time on output truncation and passed at effort high with a narrower file list (L557). Raw outputs: /tmp/so-upload-review/out-c*-324e634033.blocked*.md.

## Slice c1

```text
Verdict: APPROVED  
Summary: **[Certain]** Slice c1 implements the extreme rule in TypeScript and SQL, including the rounded-percent boundary and hidden-result behavior. The contract tests validate the new query and approval fields; service tests exercise real database reads and filtering.

Findings:
- None.

Coverage: `docs/plans/2026-12-28-so-upload-review.md`; `docs/modules/warehouse/stock-opname/README.md`; revision sections in `ui.md`, `api.md`, and `flow.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`; `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts`; `apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts`; `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts`; `apps/api/src/test/warehouse/stock-opname/extreme.service.test.ts`; `packages/shared/src/warehouse/stock-opname/stock-opname.schema.test.ts`; `apps/api/src/test/warehouse/stock-opname/plan.service.test.ts`.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau, jadi status team tidak dapat diverifikasi. Saya hanya membuka cuplikan maksimal 150 baris per perintah; beberapa berkas tidak dibaca sampai selesai.
```

## Slice c2

```text
Verdict: APPROVED  
Summary: **[Certain]** T8 dan T9 sesuai task plan: preview menambahkan detail valid per baris, menyembunyikan hasil pada round 1, dan status memakai kondisi `outside_count > 0 OR extreme_count > 0`. Test yang dibuka mencakup AC41, AC44, AC45, AC46, dan AB10; saya tidak menemukan temuan pada slice ini.

Findings:
- None.

Coverage: `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts` (baris 1–150, 190–205, 280–345); `apps/api/src/test/warehouse/stock-opname/preview-review.test.ts` (baris 1–150); `apps/api/src/test/warehouse/stock-opname/extreme-status.service.test.ts` (baris 1–120). Membaca task T8–T9 di plan, BR28–BR31, AC41, AC44–AC46, AB10, serta revisi flow status.

Limitations: **[Certain]** Tidak membaca `stock-opname.shared.ts` atau checklist review yang diwajibkan, dan tidak memeriksa sisa baris pada file yang dibuka melewati batas yang disebutkan. Tidak menjalankan test atau gate, sesuai instruksi.
```

## Slice c3

```text
Verdict: APPROVED  
Summary: [Likely] Enforcement and transaction ordering match T10 and N3. The tests cover post rejection, approve count mismatches, idempotent replay, and a correction waiting on the opname lock.

Findings:
- None.

Coverage: `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts`; `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts`; plan T10 and N3.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak membaca berkas di luar slice.
```

## Slice c4

```text
Verdict: REVISE  
Summary: **[Certain]** Saya menemukan satu masalah pada dialog upload yang dapat mengirim permintaan preview untuk file lama setelah dialog ditutup atau file lain dipilih. Saya tidak dapat menyelesaikan pemeriksaan tes slice karena batas keluaran command membatasi pembacaan berkas.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:50-59
  evidence: `handleFileChange` menjalankan `previewCounts.mutateAsync` lalu selalu memanggil `setPreview(result)`. Jika pengguna memilih file A lalu file B sebelum preview A selesai, respons A dapat mengganti preview B; respons juga dapat memperbarui dialog setelah ditutup.
  fix: Abaikan respons preview yang bukan lagi milik pilihan file terbaru atau sesi dialog aktif. Batalkan permintaan sebelumnya bila service mendukung pembatalan.

Coverage: `docs/plans/2026-12-28-so-upload-review.md`; `docs/modules/warehouse/stock-opname/ui.md` (bagian awal saja); `.agents/skills/frontend-code-review/SKILL.md`; `apps/web/src/features/warehouse/stock-opname/stock-opname.queries.ts`; `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts` (baris 1–150); `apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx`; `apps/web/src/features/warehouse/stock-opname/components/detail/upload-preview-table.tsx`.

Limitations: Tidak sempat membuka tiga berkas tes, revisi 2026-12-28 pada dokumen modul, `frontend-dev-flow/references/rules.md`, checklist security frontend, atau sisa `use.stock-opname.ts`. Karena itu saya belum dapat memastikan cakupan AC/AB, aturan idempotensi, race, N+1, dan temuan lain.
```

## Slice c5

```text
Verdict: APPROVED  
Summary: [Certain] Dialog hanya mengirim konfirmasi setelah seluruh item ekstrem termuat dan dicentang. Saya tidak menemukan temuan pada file `approve-dialog.tsx` yang dibuka.

Findings:
- Tidak ada.

Coverage: `apps/web/src/features/warehouse/stock-opname/components/detail/approve-dialog.tsx`

Limitations: File lain dalam slice, tes, aturan frontend lengkap, `docs/DESIGN.md`, serta revisi dokumen modul tidak dibuka. Review ini belum mencakup seluruh slice c5.
```

## Slice c6

```text
Verdict: APPROVED  
Summary: **[Certain]** Slice c6 matches the T15 table and summary requirements. I found no review-blocking issues in the opened files.

Findings:
- None.

Coverage: `docs/plans/2026-12-28-so-upload-review.md` (T15); `docs/modules/warehouse/stock-opname/ui.md` (revision section); `apps/web/src/features/warehouse/stock-opname/components/detail/item-columns.tsx`; `apps/web/src/features/warehouse/stock-opname/components/detail/item-table.tsx`; `apps/web/src/features/warehouse/stock-opname/components/detail/summary-cards.tsx`; `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx`.

Limitations: **[Certain]** I did not run tests or gates, per instruction. I did not inspect other slices or the full branch diff.
```

## Dispositions

- c4 F1 (medium, stale preview response): rejected. The file input is disabled while a preview runs: `upload-dialog.tsx:158` `disabled={isBusy || uncertain}`, and `isBusy` includes `previewCounts.isPending` (`upload-dialog.tsx:114`), so file B cannot be chosen before preview A returns. A preview that returns after the dialog closes is cleared by the reset effect on the next open (`upload-dialog.tsx:56-64`). The code path is unchanged from `origin/staging` (`upload-dialog.tsx:74` there).
- First c5 run F1 (high, approve after a failed next page): rejected; the full rerun of c5 answered APPROVED. `approve-dialog.tsx:70` requires `!list.isError`; TanStack Query v5 sets the query to error when `fetchNextPage` fails, so the checkbox stays disabled. A list total that differs from `summary.extreme_count` is refused by the server with 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED` (T10, AC47).

## Accepted risks (low)

- N-2 from the be security self-review: `plan/plan.service.ts:194` `const ITEM_LINE_COLUMNS =Prisma.sql` lacks a space after `=`. Formatting only; no behavior change.
