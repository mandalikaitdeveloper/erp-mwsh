# CODE review r2 and r3 (scope: fix-only), track fe — Prodev New Launching

- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`
- r2: commit 3a3ef396, diff 372006dc..3a3ef396 (fixes for r1). r3: commit 9083c387, diff 3a3ef396..9083c387.

## r2 reviewer reply

Verdict: REVISE
Summary: [Certain] Kelima temuan ronde 1 sudah ditutup. Ada satu temuan baru: `form-dialog.tsx` memakai `<form>` langsung, melanggar kewajiban FF01 untuk memakai wrapper `Form`.
Fix check:
- s1a F1: closed — Route `/prodev` kini hanya merender `ProdevProjectionScreen`; state modal dan komposisinya berada di komponen fitur.
- s2 F1: closed — BOM dimuat saat masuk ke langkah BOM atau saat dialog edit BOM dibuka. `StepBom` tidak lagi mengambil data lewat `useEffect`.
- s2 F2: closed — Form memiliki `noValidate`; validasi tetap memakai react-hook-form dan Zod.
- s2 F3: closed — Pemicu menyimpan elemen yang meminta konfirmasi dan mengembalikan fokus kepadanya; tes mencakup batal dan konfirmasi.
- s3 F1: closed — Enum bersama memuat `SELF_APPROVAL`; tes service, hook, dan row UI mencakup hasil gagal tersebut.
Findings:
- F1, high, FF01 — `apps/web/src/features/prodev/components/projection-modal/form-dialog.tsx:180`: Form menggunakan `FormProvider` dan elemen `<form>` langsung, melewati wrapper `@/components/ui/form/main`. Gunakan wrapper `Form` dan sesuaikan wrapper agar meneruskan `noValidate`.
Coverage: `apps/web/src/app/(application)/prodev/index.tsx`; `apps/web/src/features/prodev/components/projection-modal/confirm-on-demand.tsx`; `apps/web/src/features/prodev/components/projection-modal/form-dialog.tsx`; `apps/web/src/features/prodev/components/projection-modal/step-bom.tsx`; `apps/web/src/features/prodev/components/screen.tsx`; `apps/web/src/features/prodev/use.bom-copy.ts`; `apps/web/src/test/prodev/ui/confirm-on-demand.test.tsx`; `apps/web/src/test/prodev/ui/projection-modal.test.tsx`; `apps/web/src/test/prodev/ui/screen.test.tsx`; `apps/web/src/test/prodev/ui/step-bom.test.tsx`; `apps/web/src/test/purchase/po/candidates/candidates.bulk.service.test.ts`; `apps/web/src/test/purchase/po/candidates/components/bulk-approve.test.tsx`; `apps/web/src/test/purchase/po/candidates/use.candidates.bulk.test.tsx`; `docs/reviews/2026-11-06-prodev-new-launching-fe-security.md`. Tes tidak dijalankan sesuai instruksi.
### r2 disposition

- F1 (high, FF01) — accepted. `noValidate?` added to the shared `Form` props (orchestrator grant, additive); `form-dialog.tsx` uses `<Form ... noValidate>` (9083c387).

## r3 reviewer reply

Verdict: APPROVED
Summary: [Certain] r2 F1 tertutup: `form-dialog.tsx` kini memakai wrapper `Form` dan meneruskan `noValidate`. Tidak ada temuan baru pada diff perbaikan.
Fix check:
- r2 F1: closed — `form-dialog.tsx:179` memakai `<Form methods={form} noValidate ...>`. Wrapper meneruskan `noValidate` ke elemen `<form>` (`main.tsx:10,14–18`); tes baru memeriksa atribut aktif dan perilaku default (`form-wrapper.test.tsx:15–24`).
Findings: none
Coverage: `apps/web/src/components/ui/form/main.tsx`; `apps/web/src/features/prodev/components/projection-modal/form-dialog.tsx`; `apps/web/src/test/components/form/form-wrapper.test.tsx`. Membaca aturan frontend, `docs/DESIGN.md` bagian DS-N02/DS-A02 dan Known Deviations, laporan r1, hasil r2, serta alur BOM untuk memeriksa pemanggilan saat dialog terbuka dan navigasi langkah. Tes tidak dijalankan sesuai instruksi.
## Loop result

Track fe CODE review gate closed: APPROVED at 9083c387 (r3), no open finding.
