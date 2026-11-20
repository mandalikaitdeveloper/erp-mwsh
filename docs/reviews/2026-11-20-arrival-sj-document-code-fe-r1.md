# CODE review r1 (track fe) — arrival-sj-document

Reviewed commit: 7f8776ae9 (`feature/purchase-arrival-sj-upload-fe`; fork SHA 9fb78626f)
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`, new session
Builder: claude:sonnet
Target: `git diff 9fb78626f..7f8776ae9 -- apps/web/ docs/reviews/`

## Reply

Verdict: REVISE  
Summary: [Certain] Tiga temuan medium: permission Purchase belum digate di lampiran, upload dapat memakai ulang key untuk isi file berbeda, dan kolom lampiran tidak sesuai `ui.md`.

Findings:
- id: F1
  severity: medium
  rule: FS01
  path: apps/web/src/features/qc/incoming/components/incoming-detail.tsx:73,181
  evidence: `canWriteAttachment` hanya memeriksa `qc:incoming:create`; `AttachmentList` selalu menampilkan Unduh. `ui.md:117-126` mensyaratkan permission baca kategori Purchase untuk semua aksi lampiran. Actor tanpa permission itu melihat aksi yang berujung 403.
  fix: Sertakan `categoryRead` pada permission upload/delete. Gate Unduh dengan permission baca kategori Purchase.

- id: F2
  severity: medium
  rule: FS10
  path: apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx:44,61-76
  evidence: Dialog mengirim `File` langsung. `qc-mutation.ts:26-35` membedakan file hanya dari nama, ukuran, tipe, dan `lastModified`. Setelah hasil request tidak pasti, memilih file berbeda dengan metadata sama, judul, tipe dokumen, dan versi sama memakai key lama. Jika konten berbeda, server menolak replay sebagai konflik idempotensi.
  fix: Tambahkan ID pilihan file ke variabel mutation agar pilihan baru menghasilkan key baru. Jangan kirim ID itu di `FormData`.

- id: F3
  severity: medium
  rule: -
  path: apps/web/src/features/qc/attachment/components/attachment-list.tsx:85-99
  evidence: Tabel menampilkan `Tipe`, `Judul`, `Ukuran`, dan `Tipe File`. `ui.md:84,89` meminta `File`, `Diunggah oleh`, dan `Tanggal` dengan data `original_name`, `uploaded_by`, dan `created_at`; field tersebut tidak dirender.
  fix: Tampilkan nama file asli, pengunggah, dan tanggal sesuai `ui.md`.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; seluruh module docs dan plan (T12–T15, N1b/N4/N5, Ownership fe); seluruh 12 source file dan 9 test file target; shared incoming/attachment schemas; `qc-mutation.ts`; frontend rules, code-review/security-review/auth checklists, `docs/DESIGN.md`, testing policy. Integritas: idempotensi—F2; race—tidak ditemukan pada FE, lock milik BE; N+1—tidak ditemukan, tes service memeriksa panggilan API persis. OWASP: A01/API1/API5/API7—F1; A02/API8—n/a, tanpa perubahan konfigurasi; A03—n/a, tanpa perubahan dependensi; A04—tidak ditemukan, tanpa perubahan token/rahasia; A05—tidak ditemukan, nama file dirender sebagai teks React; A06/API6—F2; A07/API2—n/a, tanpa perubahan autentikasi; A08—F2; A09—n/a, tanpa perubahan logging; A10—tidak ditemukan, error ditangani tanpa stack; API3—tidak ditemukan, DTO shared dipakai; API4—tidak ditemukan pada validasi sisi klien; API9—n/a, tanpa endpoint FE baru; API10—n/a, tanpa integrasi pihak ketiga baru.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak ada browser run; bukti visual hanya tes komponen yang dibaca. Route BE berada di luar worktree; route-side authorization dan batas body perlu verifikasi setelah merge. Tanpa Git, kecocokan file worktree dengan SHA reviewed tidak dapat diverifikasi.

## Dispositions

- F1: accepted. `incoming-detail.tsx:66` already computes `categoryRead`; the gates did not use it.
  The detail read needs the same key on the server (`incoming.service.ts:548`), so the gap is a
  UX gap, not an access gap. Fix dispatch to the fe worker.
- F2: accepted. Same class as plan note N5; the selection id reached the create dialog only.
- F3: accepted. The list kept the columns it had before the change (`Judul`, `Ukuran`,
  `Tipe File`); `ui.md` → Section `Lampiran` names other columns. The author of `ui.md` did not
  read the present list, and the worker did not follow the `Elements` row.

Business rules touched: none.

## Candidate lessons

- L208: a fix for a shared hook goes to every caller of the hook (F2).
- L209: before a track checkpoint, compare each `Elements` row and matrix line of `ui.md` with
  the component (F1, F3).
