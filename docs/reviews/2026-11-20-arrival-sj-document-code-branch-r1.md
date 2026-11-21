# CODE review r1 (whole branch) — arrival-sj-document

Reviewed commit: a63c912b7 (`feature/purchase-arrival-sj-upload`; base ee56c6dbd)
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`, new session
Builder: claude:sonnet (code), claude:fable (docs and records)
Target: `git diff ee56c6dbd..a63c912b7 -- apps/ packages/ docs/modules/ docs/prd/`

## Reply

Verdict: REVISE  
Summary: [Certain] Dua temuan medium terbuka: replay upload gagal setelah Incoming dibatalkan; dokumen izin tidak cocok dengan pemeriksaan kode.

Findings:
- id: F1
  severity: medium
  rule: S11, T08
  path: apps/api/src/modules/application/qc/attachment/attachment.service.ts:157
  evidence: Setelah upload berhasil, jika Incoming dibatalkan sebelum retry, `owner.status === "CANCELLED"` melempar `QC_ATTACHMENT_LOCKED` sebelum `findUploadReplay` di baris 166. Retry dengan key dan payload sama gagal mengembalikan hasil pertama, padahal file sudah tersimpan.
  fix: Periksa replay identik sebelum menolak upload baru pada status `CANCELLED`. Tambah tes retry setelah pembatalan; upload baru tetap harus ditolak.
- id: F2
  severity: medium
  rule: S01
  path: docs/modules/qc/arrival-sj-document/README.md:80
  evidence: README dan matriks izin di `ui.md:117-123` menyebut izin baca kategori PO cukup untuk membuat kedatangan. Kode `incoming.service.ts:651` meminta aksi `receive`; `po-permissions.ts:76-80` juga mensyaratkan izin kategori `receive`. Aktor dengan `qc:incoming:create` dan izin kategori `read` saja mendapat 403.
  fix: Dokumentasikan izin kategori `receive` untuk membuat kedatangan. Pertahankan izin kategori `read` untuk baca dan operasi lampiran.

Coverage: Slice A kontrak/migrasi; Slice B controller, service, route, fixture, dan tes terkait; Slice C layanan, form, komponen, serta tes multipart/izin/idempotensi; Slice D Postman; dokumen modul, plan, PRD, katalog aturan backend/frontend, checklist auth/security, kebijakan tes, desain UI, dan bukti security penulis.

### Coverage (owasp.md)
- Idempotency: found: tes create mencakup replay, konflik, dan request paralel; `useQCMutation` memakai ID pilihan file. F1: retry upload setelah pembatalan tidak mengembalikan hasil pertama.
- Race conditions: not found: create dan delete memakai lock; tes mencakup create paralel, dua delete, dan delete yang berbarengan dengan receive; trigger DB menjaga file SJ aktif.
- N+1: not found: create memakai `createManyAndReturn`; detail memakai satu `include`; guard hapus memakai satu `count`; tes layanan frontend memeriksa panggilan API persis.
- A01 Access control / API1 / API5 / API7: found: F2 mencatat izin yang didokumentasikan lebih lemah daripada izin `receive` yang diwajibkan kode; route dan service tetap memeriksa izin. Tidak ada URL pengguna yang diambil.
- A02 Misconfiguration / API8: not found: body limit ada; perubahan tidak menyentuh CORS, header, atau konfigurasi.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: not found: file memakai SHA-256 untuk hash request dan storage key acak; tidak ada secret baru.
- A05 Injection: not found: SQL memakai template tag; nama file ditampilkan sebagai teks; tidak ada HTML mentah.
- A06 Insecure design / API6: found: F1 melanggar perilaku replay pertama setelah status berubah.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi atau sesi.
- A08 Data integrity: found: F1 membuat hasil retry berbeda setelah upload sukses.
- A09 Logging and alerting: not found: mutasi mencatat activity log; file punya audit event.
- A10 Exceptional conditions: found: F1 mengembalikan error untuk efek yang sebelumnya berhasil.
- API3 Object properties: not found: schema ketat menolak field server-owned; response memakai DTO.
- API4 Resource consumption: not found: request dibatasi 101 MiB; jumlah file, ukuran total, ukuran tiap file, dan file aktif dibatasi.
- API9 Inventory: not found: tidak ada route baru; Postman memuat multipart dan `document_type`.
- API10 Third-party APIs: n/a: tidak ada API pihak ketiga baru.

Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. Bukti verifikasi penulis dibaca, tidak dijalankan ulang.

## Dispositions

- F1: accepted. `upload` refused a cancelled arrival before the replay check
  (`attachment.service.ts:157` against `:166`). Fixed in `de4511f09` by a fix dispatch: the
  identical replay is checked first; a new upload to a cancelled arrival is still refused. The
  worker checked `remove`: it already replays before the status guard; a test pins it.
- F2: accepted. A docs error of the author: the create needs the Purchase category receive key
  (`incoming.service.ts:651`, `po-permissions.ts:76-80`), not the read key. README → Actors,
  `ui.md` → Screens and Permission matrix, and `api.md` are fixed. The code is right and does
  not change.

Business rules touched: none. The permission of the create is the present rule of the code.

## Candidate lessons

- L211: an idempotent replay is checked before every state guard (F1).
- F2 is the L205 class (a claim about code without reading the code); no new lesson.
