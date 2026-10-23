# DESIGN review r3 — POS stock documents (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-10-23). Author: Claude Code (claude-opus-5-5). Reviewed commit: `9faee335`. Scope: fix diff `414e370c..9faee335 -- docs/modules`; records r1 and r2.

Verdict: REVISE
Summary: [Certain] N1 sudah diperbaiki pada tingkat desain. Namun, instruksi baru mempersempit lock forecast menjadi FINALIZED, berbeda dari perlindungan clean saat ini.

R2 status:
- N1: fixed — `flow.md:129` dan `flow.md:139` menetapkan lock FG sebelum membaca riwayat dalam transaksi yang sama. `README.md:99` menambahkan race deterministik. Import mengunci FG pada `bulk.upsert.ts:108`; adjust, reject, dan QC handover memakai ledger yang mengunci FG sebelum movement (`stock-ledger.ts:99`, `:234`). Receipt PO menulis RM saja (`receipt.service.ts:611`, `:1035`).

Findings:
- id: P1
  severity: medium
  rule: D11, D14, T07
  path: docs/modules/integration/stock-document/flow.md:139
  evidence: "[Certain] Instruksi menyebut lock “finalized-forecast rows”. Clean sekarang mengunci seluruh forecast kandidat tanpa filter status (`apps/api/src/modules/application/inventory/fg/fg.service.ts:497`), kemudian membaca status FINALIZED pada baris 503. Finalize mengunci DRAFT/ADJUSTED (`apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts:736`). Jika instruksi baru diterapkan secara literal, clean dapat melewati forecast DRAFT, memeriksa kandidat, lalu finalize commit sebelum penghapusan. Penghapusan FG kemudian menghapus forecast FINALIZED melalui Cascade (`apps/api/prisma/schema.prisma:462`). AC13 hanya menambahkan race import."
  fix: "Nyatakan bahwa clean mempertahankan lock seluruh forecast kandidat, tanpa filter status, sebelum lock FG. Pertahankan pemeriksaan dan pengecualian FG dengan forecast FINALIZED setelah lock. Tambahkan kriteria race finalize versus clean."
  disposition: Accepted. flow.md FG clean guard now says: lock every forecast row of the trashed FG, all statuses (existing, fg.service.ts:497), then the FG rows FOR UPDATE, then read FINALIZED forecasts, movement history, and document lines, then delete only FG without any of them. AC13 keeps the existing finalize-versus-clean guard.

Coverage: Fix diff; catatan R1/R2; README bagian BR17, AC13, dan SOP decisions; flow bagian pemrosesan, lock order, dan FG clean guard. Konsistensi diperiksa terhadap data.md, api.md, dan ui.md. Kode diperiksa: stock-ledger, FG clean, import, adjust, reject/reverse, QC handover receive/reverse, penulisan movement QC incoming/issue, receipt PO, finalize forecast, relasi Prisma terkait, dan fg.clean.references.test.ts. Hash kedua dokumen berubah cocok dengan blob tujuan dalam diff. Tidak ditemukan konflik tambahan pada urutan lock FG atau dokumen lainnya.

Limitations: Review statis DESIGN untuk 9faee335. Tidak menjalankan tes atau gate. Tidak mengubah, membuat, atau menghapus berkas.
