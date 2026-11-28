# DESIGN review r1 — po-number-six-digits

- Reviewed SHA: 0c3a8fc9b
- Reviewer: codex:gpt-6-luna, effort high (Orca worker, detached review worktree, dispatch ctx_f73b89ef752f)
- Author: claude:claude-opus-5-5
- Run worktrees `git status --short` before and after: clean (0 lines)

## Reply

Verdict: REVISE
Summary: Saya meninjau dokumen desain terhadap sumber kode, aturan backend/frontend, serta UI dan kontrak. Saya menemukan celah konkurensi pada penjagaan kesetaraan nomor dan potensi siklus import pada formatter bersama. Perbaiki temuan berikut sebelum design disetujui; tidak ada perubahan file.

Findings:
- id: F1
  severity: high
  rule: D13, D14
  path: docs/modules/purchase/po-number-six-digits/data.md:16-17,31
  evidence: Dokumen mengakui pemeriksaan trigger saja dapat race, tetapi expression index yang direncanakan non-unique dan trigger tidak mengambil lock/advisory lock. Dua transaksi langsung dapat memasukkan PO-202611-0123 dan PO-202611-000123: masing-masing lookup tidak melihat transaksi lain, lalu kedua string lolos dari primary key. Ini melanggar BR8 dan AB1, meski service path mengunci sequence row.
  fix: Buat penjagaan database serialisasi yang race-safe per nomor normalisasi (misalnya advisory lock dalam trigger sebelum lookup), atau desain constraint/table normalized key yang tetap mengizinkan dua lebar untuk po_id yang sama.

- id: F2
  severity: medium
  rule: A03
  path: docs/modules/purchase/po-number-six-digits/flow.md:25-27; apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:13-15; apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:1-7
  evidence: Flow menyuruh formatter tunggal di purchase/internal dipakai oleh purchase.coverage.shared.ts. Jika formatter ditempatkan di purchase-order.shared.ts seperti caller approval/amend, coverage.shared.ts akan mengimpor purchase-order.shared.ts, sedangkan purchase-order.shared.ts sudah mengimpor coverage.shared.ts pada baris 15 dan baris 3-7. Itu membentuk siklus yang dilarang A03.
  fix: Tempatkan formatter murni di file internal tanpa dependensi coverage, lalu impor dari kedua file.

- id: F3
  severity: low
  rule: D10, D11
  path: docs/modules/purchase/po-number-six-digits/README.md:165-167; docs/modules/purchase/po-number-six-digits/data.md:41-43
  evidence: SOP decisions memberi label D10 pada pilihan kolom/index sort, tetapi katalog backend mendefinisikan D10 sebagai pagination list (.agents/skills/backend-dev-flow/references/rules.md:118). D11 adalah strategi penghapusan per tabel (.../rules.md:119), sedangkan alasan no-backfill berasal dari keputusan Q2 dan tidak ada tabel baru yang memerlukan strategi hapus.
  fix: Hapus label D10/D11 dari keputusan ini atau ganti dengan rule katalog yang benar; pertahankan no-backfill sebagai aturan BR5 atau keputusan bisnis Q2.

- id: F4
  severity: medium
  rule: -
  path: docs/modules/purchase/po-number-six-digits/api.md:12-16; docs/modules/purchase/po-number-six-digits/README.md:130-147
  evidence: API menyatakan POST /submit flag-off mengeluarkan nomor baru dan receipt reversal memakai allocator yang berubah, tetapi tidak ada AC khusus untuk jalur submit; AC1 hanya menguji approval, dan AC4 hanya receipt posting.
  fix: Tambahkan AC yang menguji nomor 6 digit pada submit flag-off, serta receipt reversal jika perilaku endpoint tersebut memang tercakup BR2/BR3.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; lima dokumen po-number-six-digits; empat dokumen po-number-edit; backend/frontend rule catalogs dan docs/DESIGN.md; kode allocator, amend, approval, submit/API references, receipt reversal, schema Prisma dan migration lama/registry, shared schemas, UI form, sort callers, serta pencarian pembaca/penulis po_number, receipt_number, dan purchase_document_sequences.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Migration SQL baru belum ada, sehingga urutan SQL aktual dan durasi lock indeks/backfill belum dapat dinilai.
## Dispositions

- F1 (high) — accepted. A trigger lookup without a lock lets two parallel inserts of `PO-202611-0123` and `PO-202611-000123` pass. Fix: the guard trigger takes `pg_advisory_xact_lock(<namespace>, hashtext(key))` before the lookup (pattern `apps/api/src/lib/account-session-lock.ts:12`); data.md invariant row explains the READ COMMITTED reread; AB1 adds a parallel SQL test.
- F2 (medium) — accepted. `purchase-order.shared.ts:13` imports `purchase.coverage.shared.ts`, so the reverse import is a cycle (A03). Fix: flow.md puts the formatter and the cap constant in a new pure file in `purchase/internal/`.
- F3 (low) — accepted. D10 and D11 labels removed from the SOP decisions of BR9 and BR5.
- F4 (medium) — accepted. AC19 (flag-off submit) and AC20 (receipt reversal, `receipt.service.ts:447`) added.

## Candidate lessons

- A DB guard that reads other rows needs its own lock even when the service path holds one (F1). Check `lessons-learned find advisory trigger` before a new lesson.
