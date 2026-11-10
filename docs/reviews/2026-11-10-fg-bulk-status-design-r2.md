# Bulk FG status design review, round 2

Reviewed commit `8dbcedc0ac9f1032bf803f224ee3748865fb5b0e`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: REVISE
Summary: Satu temuan medium masih terbuka. `api.md:11` merujuk "shared error details schema", tetapi skema itu tidak ada di `@erp/shared`. Nilai `reason` juga belum didefinisikan, padahal AC5 bergantung pada data itu [Certain]. Disposisi F2 sampai F6 tertutup atau sesuai keputusan user. F1 tertutup sebagian karena celah kontrak di atas. F7 tertutup dengan deviasi template kecil.

Disposition check (round 1):
- F1: Tertutup sebagian. 409 `FG_BULK_STATUS_BLOCKED` dengan `details`, AC5, dan **Keluarkan dari pilihan** sudah menjawab masalahnya. `ConflictError` sudah menerima `details` (`apps/api/src/lib/errors.ts:47`), dan `errorHandler` meneruskannya (`apps/api/src/middleware/error.handler.ts:33`). Hapus slug tertentu juga bisa lewat updater `onRowSelectionChange` (`apps/web/src/hooks/use-table-report-selection.ts:11`) [Certain]. Sisa masalahnya ada di F1 baru di bawah.
- F2: Tertutup sesuai keputusan user. Status memakai seluruh pilihan, dan Others tetap per halaman (`ui.md:20`). Klaim ini cocok dengan `index.tsx:78` dan `:201` [Certain]. Sisa masalah low ada di F3 baru.
- F3: Tertutup. Slug pertama ditambah jumlah muat dalam batas `description VarChar(255)` (`schema.prisma:309`), karena slug FG maksimal 150 karakter [Certain].
- F4: Tertutup. B5 dan `flow.md` mewajibkan `updateMany`. Finding "Affected" untuk katalog juga sudah ditambahkan (`integration/catalog/fg/fg.service.ts:7-8` valid).
- F5: Tertutup. S01, C01, S02, S11, dan T07 sudah tercatat. Ada catatan kecil soal S11 di F4 baru.
- F6: Tertutup. Preseden `*.labels.ts` sudah ada (`features/prodev/prodev.labels.ts`, `features/purchase/po/po.labels.ts`, dan lainnya). Rujukan `columns.tsx:95` juga sudah benar.
- F7: Tertutup dengan deviasi template (F5 baru).

Findings:
- id: F1
  severity: medium
  rule: H06, F005/FD01 (no local schema mirror), DESIGN "requirement dua tafsir"
  path: docs/modules/inventory/fg/api.md:5, :7, :11; docs/modules/inventory/fg/ui.md:39-43
  evidence: `api.md:11` berbunyi "Use the shared error details schema." Saya mencari di `packages/shared/src` dengan pola `details:`, `ErrorSchema`, dan `ApiError`. Tidak ada skema error details bersama. Yang ada hanya `skipped_details` milik forecast (`forecast.schema.ts:183`) dan field string `details` (`group.schema.ts:65`). Di web, satu-satunya pembaca `details` mengasumsikan bentuk `{path, message}` untuk 400 dan 422 (`apps/web/src/lib/utils/error.ts:76`, `:97`). `api.md:5` dan `:7` hanya menyebut `RequestFGBulkStatusSchema` dan `ResponseFGBulkStatusSchema`. Akibatnya implementer FE harus memilih salah satu dari dua jalan. Jalan pertama, membuat tipe lokal `{slug, reason, code}`, yang melanggar F005. Jalan kedua, cast dari `unknown`. Nilai `reason` juga tidak didefinisikan (missing, trashed, dan Prodev sebagai satu atau tiga nilai?). Label Indonesianya juga belum ada, padahal `ui.md:39` mewajibkan "list the affected FG with each reason".
  fix: Di `api.md`, tambahkan skema ketiga, misalnya `FGBulkStatusBlockedDetailSchema` di `packages/shared/src/inventory/fg/fg.schema.ts`. Isinya `slug`, `code` nullable, dan `reason` sebagai enum tertutup, misalnya `NOT_FOUND | TRASHED | PRODEV_OPEN_MEMBER`. Di `ui.md`, tambahkan label UI per `reason` di `fg.labels.ts`. Hapus frasa "shared error details schema", atau ganti dengan nama skema yang baru.

- id: F2
  severity: low
  rule: writing standard (one term, one meaning)
  path: docs/modules/inventory/fg/README.md:49, :58; api.md:9; flow.md:103
  evidence: Satu konsep disebut dengan tiga istilah. AC5 memakai "locked FG", AB4 memakai "locked by an open Projection", `api.md:9` memakai "protected status change", dan flow memakai "blockers". Di dokumen yang sama, "lock" juga dipakai untuk row lock `FOR UPDATE` (D03, `flow.md` "Lock selected live FG by ID"). Akibatnya AC5 bisa dibaca sebagai "FG yang sedang di-row-lock transaksi lain".
  fix: Pakai "protected by Prodev" (sesuai B4) di AC5 dan AB4. Simpan istilah "lock" hanya untuk row lock.

- id: F3
  severity: low
  rule: DESIGN "unclear scope limits"
  path: docs/modules/inventory/fg/README.md:29; ui.md:26
  evidence: Kalimat Scope di r1, "The existing row action, Others actions, and report actions retain their contracts", sekarang sudah dihapus. Scope tinggal "Add the bulk status action to the current FG list in Data Master". Instruksi user menyebut Others dan Prodev UI di luar cakupan, tetapi tidak ada kalimat out-of-scope yang eksplisit. Selain itu, wireframe dialog menampilkan "Termasuk pilihan dari halaman lain" tanpa syarat. Teks itu salah jika semua FG yang dicentang ada di halaman aktif.
  fix: Tambahkan satu kalimat: "Out of scope: Others actions, report actions, the row action, and Prodev UI keep their behavior." Lalu tampilkan teks lintas halaman hanya jika `selectedCount` lebih besar dari jumlah pilihan di halaman aktif. Alternatif: ganti teksnya menjadi "Dapat mencakup produk dari halaman lain".

- id: F4
  severity: low
  rule: S11, S10
  path: docs/modules/inventory/fg/README.md:39, :73
  evidence: Baris S11 ditulis sebagai keputusan pengganti ("Use a status assignment with a no-op check"), bukan sebagai n/a beserta alasannya. Padahal S11 hanya berlaku untuk stock, money, atau document (`rules.md:148`). B5 juga hanya menyebut "status and timestamp". Padahal aksi baris dan Others juga mengisi `updated_by` dari aktor (`fg.service.ts:452`, `:473`).
  fix: Ubah alasan S11 menjadi "n/a: FG status is master data, not stock, money, or document. Replay is a no-op (B5, AB5)". Di B5, tambahkan bahwa `updated_by` diisi dari aktor token.

- id: F5
  severity: low
  rule: module-documentation template
  path: docs/modules/inventory/fg/README.md:76-78; .agents/skills/module-documentation/templates/README.md:67-69
  evidence: Template mewajibkan heading `## Open questions` dengan format "<question> — owner, blocks". Dokumen ini memakai `## Design assumption` tanpa owner dan tanpa blocks.
  fix: Kembalikan heading `## Open questions`. Tulis: "All-or-nothing rejection (B3, B4) with blocker removal? — owner: user, blocks: implementation". Setelah approval, catat sebagai keputusan user bertanggal.

Coverage: `docs/reviews/2026-11-10-fg-bulk-status-design-r1.md` (seluruhnya) dan `/tmp/erp-fg-status-review.7iJnfc3O/design-r2.diff` (seluruhnya, 150 baris). Lalu `docs/modules/inventory/fg/README.md`, `api.md`, dan `ui.md` (seluruhnya), serta `.agents/prompt-review.md`. Saya memverifikasi kode di `fg.service.ts:435-495` (Others, `changeStatus`, guard Prodev), `prodev-member.shared.ts` (`PRODEV_OPEN_MEMBER`), dan `lib/errors.ts` (`details` pada `ConflictError`). Selanjutnya `error.handler.ts` (penerusan `details`), `packages/shared/src` (pencarian skema error details), dan `apps/web/src/lib/utils/error.ts:60-110`. Lalu `use-table-report-selection.ts`, `table-report-selection.ts`, `index.tsx:70-89` dan `:185-219`, `integration/catalog/fg/fg.service.ts:1-20`, dan `schema.prisma:309`. Terakhir glob `*.labels.ts`, baris C01, J01, S01, S02, S11, H06, dan T07 di backend `rules.md`, F005 di frontend `rules.md`, serta template `module-documentation`. Coverage owasp.md dari round 1 tetap berlaku. Yang berubah hanya A06/API6 (found: F1 baru, kontrak detail blocker) dan A09 (not found: F3 r1 tertutup).

Limitations: Saya tidak membaca ulang `flow.md` secara utuh dan hanya memeriksa hunk diff-nya. Saya juga tidak membaca ulang `data.md` karena tidak ada di diff. Saya tidak memeriksa `findOpenProdevMemberFgIds` untuk memastikan fungsinya mengembalikan ID per FG, yang dibutuhkan untuk membangun `details`. Sesuai instruksi, saya tidak menjalankan tes, gate, atau git.

## Dispositions

| Finding | Decision |
|---|---|
| F1 | Accept. Name the new shared error schema, its reason values, and the display labels. |
| F2 | Accept. Use Prodev protection for the business rule and row lock for the transaction. |
| F3 | Accept the wireframe correction. Keep the scope statement focused on the checked FG status action. |
| F4 | Accept. Record the actor and the master data scope. |
| F5 | Accept. Restore the open questions heading and name the approval owner. |
