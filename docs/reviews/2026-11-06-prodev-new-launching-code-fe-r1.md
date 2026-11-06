# CODE review r1, track fe — Prodev New Launching

- Reviewed commit: 34f12e48 (feature/prodev-new-launching-fe; diff d495e1df..34f12e48, 90 files in 4 slices)
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high (user choice 2026-11-06), `codex exec -s read-only`
- Builder: claude:sonnet workers
- Slices: 1a (29 files, feature code), 1b (20, wiring and tests), 2 (19, modal and Recommendation), 3 (22, other modules)

## Slice 1a

Verdict: REVISE  
Summary: [Certain] Satu pelanggaran arsitektur route masih terbuka: route daftar mengelola state modal dan merender modal fitur secara langsung.  
Findings:
- id: F1
  severity: high
  rule: FA01
  path: apps/web/src/app/(application)/prodev/index.tsx:22
  evidence: `ProdevListPage` menyimpan `createOpen` lalu merender `ProjectionModal` di baris 23–27. FA01 membatasi route agar hanya merender komponen fitur.
  fix: Pindahkan state dan komposisi modal ke komponen layar di `features/prodev`; biarkan route merender satu komponen fitur.

Coverage: Seluruh 28 file dalam `/tmp/prodev-new-launching/fe-slice1a.txt` dibaca melalui diff; tes terkait `projection.service.test.ts`, `use.projection.test.tsx`, dan `detail.test.tsx`; `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/{README.md,ui.md,api.md}`, baris plan T16–T22, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, aturan `frontend-dev-flow`, checklist `frontend-code-review` dan `frontend-security-review`, serta bukti keamanan frontend.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Route backend tidak tersedia di worktree FE, jadi otorisasi server belum diverifikasi terhadap implementasi aktual.
## Slice 1b

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan pada slice 1b. Stepper, sidebar, scope RBAC, route tree, dan tes yang berubah sesuai kriteria yang ditinjau.

Findings:
- None.

Coverage: `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/README.md`, `ui.md`, `api.md`, plan T16–T22, frontend review dan security checklist, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, bukti security review; seluruh 20 berkas slice dalam `/tmp/prodev-new-launching/review-fe-34f12e48-s1b.diff`: `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/ui/stepper.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`, serta 16 berkas tes di `apps/web/src/test/`.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Implementasi route backend tidak diperiksa dalam review slice frontend; pencocokan permission UI mengacu pada `api.md` dan bukti security review.
## Slice 2

Verdict: REVISE  
Summary: [Certain] Ada dua pelanggaran aturan MUST pada pemuatan BOM dan validasi form browser. [Likely] Pemicu konfirmasi tersembunyi juga membuat fokus keyboard kembali ke elemen yang tidak dapat diakses.

Findings:
- id: F1
  severity: high
  rule: FT05
  path: apps/web/src/features/prodev/components/projection-modal/step-bom.tsx:113
  evidence: `useEffect` memanggil `copyReference`, yang memanggil loader BOM dan mengambil data saat komponen dipasang. FT05 melarang pengambilan data melalui effect.
  fix: Pindahkan pemuatan ke alur aksi saat pengguna memasuki langkah BOM, atau gunakan query hook dan sinkronkan hasilnya melalui alur form yang sesuai.

- id: F2
  severity: high
  rule: DS-N02
  path: apps/web/src/features/prodev/components/projection-modal/form-dialog.tsx:164
  evidence: `<Form>` merender `<form>` tanpa `noValidate`; wrapper [main.tsx](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-prodev-fe/apps/web/src/components/ui/form/main.tsx:16) juga tidak menambahkannya. Form ini memakai `required`, `min`, dan `max` di [step-group.tsx](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-prodev-fe/apps/web/src/features/prodev/components/projection-modal/step-group.tsx:85) dan [step-period.tsx](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-prodev-fe/apps/web/src/features/prodev/components/projection-modal/step-period.tsx:39). Browser dapat menampilkan bubble validasi dan menahan submit sebelum pesan Zod tampil.
  fix: Aktifkan `noValidate` pada form, lalu tampilkan kesalahan melalui react-hook-form dan Zod.

- id: F3
  severity: low
  rule: FU05, DS-A02
  path: apps/web/src/features/prodev/components/projection-modal/confirm-on-demand.tsx:25
  evidence: `ConfirmDialog` memakai tombol `sr-only`, `tabIndex={-1}`, dan `aria-hidden`. Setelah dialog konfirmasi ditutup, fokus Radix kembali ke pemicu tersembunyi tersebut, sehingga pengguna keyboard atau pembaca layar kehilangan lokasi fokus yang dapat ditemukan.
  fix: Simpan elemen yang meminta konfirmasi dan pulihkan fokus ke elemen itu saat dialog ditutup.

Coverage: `add-fg-row.tsx`, `bom-lines.tsx`, `confirm-on-demand.tsx`, `form-dialog.tsx`, `projection-modal/index.tsx`, `row-fields.tsx`, `step-bom.tsx`, `step-group.tsx`, `step-members.tsx`, `step-period.tsx`, `corrections-dialog.tsx`, `discard-draft.tsx`, `recommendation/index.tsx`, `recommendation-table.tsx`, `work-order-dialog.tsx`, `detail.test.tsx`, `list.test.tsx`, `projection-modal.test.tsx`, `recommendation.test.tsx`; `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/{README.md,ui.md,api.md}`, `docs/plans/2026-11-05-prodev-new-launching.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, frontend rule and review skills, security evidence, related schema, hook, route, detail, permission, Stepper, and ConfirmDialog files.

Limitations: Tes, gate, dan pemeriksaan browser/visual tidak dijalankan sesuai instruksi. Route backend tidak tersedia di worktree ini; permission dibandingkan dengan `api.md` dan security evidence.
## Slice 3

Verdict: REVISE  
Summary: **[Certain]** Kontrak bulk approve belum menerima kode `SELF_APPROVAL`, padahal API Prodev akan mengembalikannya. Bukti keamanan mencatat temuan itu sebagai “verify after merge” tetapi tetap berstatus `PASS`.

Findings:
- id: F1
  severity: medium
  rule: FT02, FF05
  path: docs/reviews/2026-11-06-prodev-new-launching-fe-security.md:8
  evidence: Dokumen mencatat `SELF_APPROVAL` belum ada di enum bersama dan masih menunggu verifikasi setelah merge. Enum di `packages/shared/src/purchase/po/candidates/candidates.schema.ts:88-98` memang belum memuatnya, sementara respons bulk diparse di `apps/web/src/features/purchase/po/candidates/candidates.service.ts:85`. Sesuai BR21 di `docs/modules/prodev/README.md:143`, respons gagal itu dapat membuat parse melempar setelah sebagian Work Order berhasil disetujui. Namun bukti keamanan berakhir dengan `Status: PASS` di baris 83.
  fix: Setelah T15 menambahkan kode ke kontrak bersama, tambahkan tes FE untuk respons `SELF_APPROVAL`, verifikasi hasil merge, lalu tutup temuan dan perbarui status bukti keamanan.

Coverage: Membaca seluruh diff slice 3, termasuk file Forecast RM, PO Candidate, PO line, seluruh tes yang tercantum di `fe-slice3.txt`, dan bukti keamanan; membaca `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/README.md`, `ui.md`, `api.md`, baris rencana T16–T22, aturan frontend, checklist keamanan, dan `docs/DESIGN.md`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Route backend belum tersedia di worktree FE, jadi izin endpoint harus diverifikasi setelah merge.
## Dispositions (orchestrator)

- s1a F1 (high, FA01) — accepted. Move the modal state and composition into a feature screen component; the route renders one component.
- s2 F1 (high, FT05) — accepted. Load the reference BOM from the user action (entering step 3 / picking the FG), not from useEffect.
- s2 F2 (high, DS-N02) — accepted. `noValidate` on the Projection form; errors only from react-hook-form and Zod. The shared wrapper is not changed here.
- s2 F3 (low) — accepted. Restore focus to the element that asked for the confirmation.
- s3 F1 (medium) — accepted. The second contract change (be 7a7f6070) is cherry-picked into fe as 372006dc (flow §6.2, N9); the fix adds an fe test for a `SELF_APPROVAL` bulk row and closes the finding in the security evidence.
- s1b — approved, no finding.
