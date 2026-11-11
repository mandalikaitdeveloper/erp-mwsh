# PLAN review r1 — FG trash moves its paired RM

- Reviewed commit: 9ed2dada48a5f5e63de2286dc97f3834d9b5fd5b
- Reviewer: codex 0.167.0, gpt-6-luna, effort high, `-s read-only`
- Session: 01a1c977-e5a7-7480-888b-e70859c299fe
- Author: claude:claude-opus-5-5

## Reply

Verdict: REVISE
Summary: [Certain] D1–D5 tetap terjaga dalam rancangan. Tiga celah medium perlu diperjelas: pemuatan RM tanpa N+1, identitas RM di log, dan kode FG pada pesan konflik.

Findings:
- id: F1
  severity: medium
  rule: D09, T09
  path: docs/plans/2026-11-11-fg-trash-paired-rm.md:71
  evidence: Kontrak menambahkan `paired_rm` ke setiap `ResponseFGDTO`. `FG_INCLUDE` belum memuat relasi itu, sementara daftar mengambil hingga 500 baris. T3 menyebut D09, tetapi tidak menetapkan pemuatan relasi secara batch atau verifikasi satu dan banyak baris.
  fix: Tetapkan pemuatan lewat `FG_INCLUDE` atau query batch, lalu verifikasi bentuk batch pada daftar dengan satu dan banyak FG.
- id: F2
  severity: medium
  rule: D1, S02
  path: docs/plans/2026-11-11-fg-trash-paired-rm.md:75
  evidence: Log menggabungkan slug FG, slug RM, dan detail anchor group. `logActivity` memotong deskripsi menjadi 252 karakter ditambah elipsis (`apps/api/src/lib/activity-logger.ts:6-9`). Slug RM boleh mencapai 255 karakter (`apps/api/prisma/schema.prisma:833`), sehingga slug yang tercatat dapat terpotong dan tidak mengidentifikasi RM sepenuhnya.
  fix: Tetapkan format log yang mempertahankan identitas RM dalam batas 255 karakter, termasuk saat slug dan detail anchor panjang.
- id: F3
  severity: medium
  rule: D2, H06
  path: docs/plans/2026-11-11-fg-trash-paired-rm.md:76
  evidence: N6 hanya menampilkan `err.message`, tetapi N1 menetapkan kode FG pada `details.fg_codes`. N3 tidak meminta pesan konflik mencantumkan kode tersebut, jadi UI dapat menerima kode dalam details tetapi tidak menampilkannya.
  fix: Minta FE mem-parse details dan menampilkan kode FG, atau tetapkan format pesan backend yang mencantumkannya beserta pengujiannya.
- id: F4
  severity: low
  rule: DS-N03
  path: docs/plans/2026-11-11-fg-trash-paired-rm.md:62
  evidence: T6 memakai `DS-N03` untuk dialog konfirmasi. Aturan itu khusus untuk `<input type="file">`; tugas ini tidak menambah input file.
  fix: Ganti dengan ID aturan UI yang sesuai atau hapus rujukan tersebut.
- id: F5
  severity: low
  rule: D14
  path: docs/plans/2026-11-11-fg-trash-paired-rm.md:73
  evidence: Rekomendasi memetakan semua `isPrismaSerializationError` ke 409, tetapi helper itu juga menerima P2028, termasuk transaksi yang kedaluwarsa (`apps/api/src/lib/prisma-errors.ts:44-64`). Alasannya hanya membahas deadlock, sedangkan tes yang direncanakan hanya men-stub 40P01.
  fix: Batasi pemetaan ke deadlock dan serialization conflict, atau nyatakan P2028 juga sengaja menjadi 409 dan tambahkan pengujiannya.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, seluruh plan dan dokumen modul FG, kode siklus hapus/pulihkan FG dan RM, controller, route, helper inventory bersama, builder, recipe, PO, Prisma, kontrak shared, hooks dan kolom FE, dokumentasi legacy FG/RM, aturan backend/frontend, auth, security, testing, serta aturan UI terkait.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1 accepted. Checked: `FG_INCLUDE` has no `paired_rm` (`fg.service.ts:44-49`). Fix: N3 loads it through `FG_INCLUDE`; `list` uses one `findMany` with include (`fg.service.ts:204-207`), one batched relation query. T3 adds a three-FG list test.
- F2 accepted. Checked: `activity-logger.ts:6-9` cuts at 252; RM slug is `VarChar(255)`. Fix: N5 logs FG code (max 100), RM id (36) and barcode (max 50) first; route test with maximum lengths.
- F3 accepted. Fix: N3 fixes the 409 message text with the FG codes; T4 asserts it; N6 shows it.
- F4 accepted. `DS-N03` is the file input exception (`docs/DESIGN.md:396`). Fix: T6 cites `DS-N02` (ConfirmDialog mapping, `docs/DESIGN.md:388`).
- F5 accepted. `isPrismaSerializationError` also accepts P2028 (`prisma-errors.ts:59`). Fix: N3 proposes a narrower `isPrismaLockConflictError` without P2028, with tests. Still needs user approval.
