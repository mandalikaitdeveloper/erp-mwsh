# Bulk FG status design review, round 3

Reviewed commit `21f6d78f7bf80cb36fa8432c19dedf0d3d948e40`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: APPROVED
Summary: Kelima temuan round 2 sudah ditangani diff `21f6d78f`, dan tidak ada temuan high atau medium yang masih terbuka [Certain]. F1 (medium) sudah tertutup. Sekarang ada `FGBulkStatusBlockedDetailsSchema` di kontrak shared, nilai `reason` berupa enum tertutup (`UNAVAILABLE`, `PRODEV_OPEN_MEMBER`), dan label UI untuk tiap `reason`. Diff ini juga menambah satu temuan low baru pada teks label UI.

Disposition check (round 2):
- F1: Tertutup [Certain].
  - `api.md:11` sekarang memberi nama skema `FGBulkStatusBlockedDetailsSchema`. Lokasinya di `packages/shared/src/inventory/fg/fg.schema.ts`, sama dengan dua skema lain (`api.md:7`). Frasa lama "shared error details schema" sudah hilang.
  - `api.md:13-18` mendefinisikan isi `details`. Isinya objek `{ blocked: [...] }` dengan field `slug`, `code` nullable, dan `reason` dari enum dua nilai.
  - `ui.md:43` memetakan setiap `reason` ke label Indonesia.
  - Web bisa mem-parse `details` tanpa salinan lokal. `ApiClientError` menyimpan seluruh body sebagai `body?: unknown` (`apps/web/src/lib/api.ts:34`, `:177`, `:202`). Karena itu skema shared bisa dipakai untuk parse body tersebut. Aturan F005 tetap terpenuhi.
  - Bentuk objek `{ blocked }` tidak bentrok dengan pembaca 422 yang ada. `hasValidationDetails` hanya menerima array (`apps/web/src/lib/utils/error.ts:99-104`).
  - Nilai `PRODEV_OPEN_MEMBER` sama dengan kode error yang sudah ada (`apps/api/src/modules/application/inventory/shared/prodev-member.shared.ts:7`).
  - `UNAVAILABLE` menggabungkan missing dan Trash. Ini pilihan yang sah, karena B3 dan AB3 memperlakukan keduanya sama. `code` null untuk `UNAVAILABLE` juga konsisten dengan fallback ke slug di `ui.md:41`.
- F2: Tertutup [Certain].
  - AC5 (`README.md:49`) dan AB4 (`README.md:58`) sekarang memakai "protected by Prodev", sesuai B4.
  - Istilah "lock" di dokumen bahasa Inggris tinggal dipakai untuk row lock: `README.md:12`, `:14`, `:17`, `:66`, serta `flow.md:8` dan `:16`.
  - `flow.md:10-11` masih memakai "blockers". Maknanya tetap sama dengan "blocking FG", jadi tidak bentrok dengan arti lock.
- F3: Tertutup sesuai disposisi [Certain]. Teks wireframe di `ui.md:26` sekarang "Dapat mencakup pilihan dari halaman lain". Disposisi memilih tidak menambah kalimat out-of-scope. Itu keputusan author yang tercatat untuk temuan low, jadi saya terima.
- F4: Tertutup [Certain].
  - B5 (`README.md:39`) sekarang menyebut "authenticated actor".
  - Baris S11 (`README.md:73`) menulis cakupannya sebagai FG master data, dengan alasan replay no-op (B5, AB5). Kata "n/a" tidak dipakai secara literal, tetapi maksudnya jelas.
- F5: Tertutup [Certain].
  - Heading `## Open questions` sudah kembali (`README.md:76`).
  - Owner (user) dan blocks ("before implementation") sudah ada di `README.md:80`.
  - Formatnya masih paragraf, bukan baris `- <question> — owner, blocks` seperti template. Ini deviasi kosmetik, isinya sudah lengkap.

Findings:
- id: F1
  severity: low
  rule: writing standard (one term, one meaning); DESIGN "requirement dua tafsir"
  path: docs/modules/inventory/fg/ui.md:43
  evidence: Diff ini menambahkan label **Status produk terkunci** untuk `PRODEV_OPEN_MEMBER`. Masalahnya ada dua. Pertama, label ini membawa lagi konsep "lock" ke teks yang dibaca user, padahal disposisi F2 round 2 menyisakan "lock" hanya untuk row lock. Kedua, label ini tidak memberi tahu user penyebabnya. Pesan untuk aksi baris yang sudah ada lebih jelas: "FG dipakai Proyeksi Prodev yang masih OPEN" (`apps/api/src/modules/application/inventory/shared/prodev-member.shared.ts:5`). Jadi FG yang sama bisa tampil dengan alasan berbeda di aksi baris dan di aksi bulk [Likely]. Ini tidak memblokir implementasi.
  fix: Ganti label menjadi **Dipakai Proyeksi Prodev yang masih OPEN**, atau teks lain yang sejalan dengan `PRODEV_OPEN_FG_MESSAGE`.

Coverage: Saya membaca seluruh `/tmp/erp-fg-status-review.7iJnfc3O/design-r3.diff` dan `docs/reviews/2026-11-10-fg-bulk-status-design-r2.md`, termasuk Dispositions. Saya juga membaca seluruh `docs/modules/inventory/fg/api.md`, `ui.md`, dan `README.md`. Dari `.agents/prompt-review.md` saya baca baris 1-150 untuk format jawaban. Dari template `module-documentation` saya baca `README.md:55-70` (Open questions). Saya menjalankan grep "lock", "blocker", "unavailable", "details", dan "reason" di `docs/modules/inventory/fg/`. Klaim kontrak saya cek ke kode: `apps/web/src/lib/api.ts` (`ApiClientError.body`), `apps/web/src/lib/utils/api.error.ts`, `apps/web/src/lib/utils/error.ts` (pembaca `details`), `apps/api/src/lib/errors.ts:45-48` (`ConflictError` dengan `code` dan `details`), dan `prodev-member.shared.ts:5-7`. Review ini scope-limited (round 3), jadi saya tidak mengisi ulang blok owasp.md. Coverage OWASP dari round 1 dan 2 tetap berlaku. Satu-satunya perubahan ada di A06/API6: kontrak detail blocker sekarang terdefinisi, jadi statusnya not found.

Limitations: Saya hanya membaca baris `flow.md` yang muncul di hasil grep, tidak seluruh file. Saya tidak membaca ulang `data.md` karena tidak ada di diff. Saya tidak memeriksa apakah `findOpenProdevMemberFgIds` mengembalikan ID per FG, padahal itu dibutuhkan untuk membangun `details.blocked`. Hal ini lebih tepat dicek di tahap PLAN atau CODE. Sesuai instruksi, saya tidak menjalankan tes, gate, atau git.

## Disposition

F1 is low severity. Keep the short status label in the FG dialog. It identifies the affected FG and offers removal from the selection.
