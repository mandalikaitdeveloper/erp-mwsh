# DESIGN review r2 — POS stock documents (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-10-23). Author: Claude Code (claude-opus-5-5). Reviewed commit: `414e370c`. Scope: fix diff `b12c95eb..414e370c -- docs/modules` plus the five module doc files; r1 record `2026-10-23-pos-stock-documents-design-r1.md`.

Verdict: REVISE
Summary: [Certain] Tujuh temuan R1 sudah diperbaiki. F3 baru sebagian: perlindungan seluruh sumber movement sudah dinyatakan, tetapi guard clean FG belum mengatur sinkronisasi dengan posting paralel.

R1 status:
- F1: fixed — `docs/modules/integration/stock-document/flow.md:77` menetapkan baseline; rumus pada baris 82 mempertahankan delta yang sudah diterapkan. AC4 menguji kedua urutan.
- F2: fixed — `docs/modules/integration/stock-document/flow.md:43` mengambil seluruh lock FG sebelum insert. Baris 124 menetapkan urutan id; AC9 menambahkan race dengan FG bertumpang tindih.
- F3: partly fixed — `docs/modules/integration/stock-document/README.md:79` melindungi movement seluruh sumber. Namun, guard pada `flow.md:137` belum melindungi pemeriksaan riwayat dari posting paralel; lihat N1.
- F4: fixed — `docs/modules/integration/stock-document/README.md:81` menetapkan filter negatif untuk ketiga pembaca. AC12 pada baris 98 mencakup ketiganya.
- F5: fixed — `docs/modules/integration/stock-document/README.md:68` memeriksa saldo terkini. `data.md:115` mempertahankan legitimasi saldo historis melalui riwayat assignment; AC8 mencakup pergantian bulan.
- F6: fixed — `docs/modules/integration/stock-document/README.md:79` mempertahankan outlet dengan assignment atau dokumen. Soft delete assignment aktif menghasilkan 409; AC13 mencakup perilakunya.
- F7: fixed — `docs/modules/integration/stock-document/api.md:16` menyediakan endpoint opsi dengan permission integration. `ui.md:44` menggunakannya tanpa `outlet:read`; AB13 menguji penolakan akses.
- F8: fixed — `docs/modules/integration/stock-document/api.md:27` menetapkan pagination, maksimum 100, dan urutan stabil. `ui.md:59` menetapkan ukuran 20; baris 66 menyimpan halaman dalam URL.

Findings:
- id: N1
  severity: high
  rule: K5, D14, T07
  path: docs/modules/integration/stock-document/flow.md:137
  evidence: "[Certain] Guard FG hanya menyebut query batch dan FK Restrict. StockMovement tidak memiliki FK ke FinishGood (`apps/api/prisma/schema.prisma:988`); FK dokumen tidak melindungi movement import. [Likely] Skenario: clean memeriksa FG trashed tanpa riwayat; import yang sudah berjalan menulis movement dan saldo, lalu commit; clean menghapus kandidat tersebut. Pola clean saat ini menghapus berdasarkan daftar id (`fg.service.ts:509`), sehingga FG dan saldo dapat terhapus meskipun movement sudah ada. Import mengambil lock FG pada `bulk.upsert.ts:108`, tetapi rancangan clean tidak mengambil lock yang sama sebelum memeriksa riwayat. Transaksi saja tidak menutup celah ini pada [Read Committed PostgreSQL](https://www.postgresql.org/docs/14/transaction-iso.html#XACT-READ-COMMITTED). AC13 hanya menguji riwayat yang sudah ada."
  fix: "Tetapkan lock FG dalam urutan id sebelum membaca riwayat dan menghapus kandidat, dalam transaksi yang sama. Pertahankan urutan domain/forecast → FG. Tambahkan uji race deterministik: import memegang lock, clean menunggu, import commit, lalu clean melewati FG tersebut."
  disposition: Accepted. FG clean now locks the finalized-forecast rows, then every trashed FG row FOR UPDATE in id order, then reads the movement history and the document lines, then deletes only FG without history, in one transaction (flow.md FG clean guard row and Lock order note; BR17). Every FG movement writer (FG import, adjust, reject, QC handover, stock documents) holds the FG row lock while it writes (bulk.upsert.ts:108, stock-ledger.ts:99). AC13 adds the deterministic race: an import holds the lock, clean waits, then keeps the FG.

Coverage: Diff perbaikan dan catatan R1; kelima dokumen dibaca penuh dan cocok dengan 414e370c. Diperiksa: konsistensi aturan, status, acceptance criteria, SOP decisions, referensi kode yang terkait perbaikan, serta katalog backend/frontend. Urutan lock posting sesuai `stock-ledger.ts:46`. Simulasi opening: saldo September 42, sale November −1 tiba sebelum opening Oktober 50 menghasilkan Oktober 50 dan November 49, sama dengan urutan sebaliknya. Dua bagian opening untuk FG berbeda juga independen: FG-A 42→50 dan FG-B 10→20 menghasilkan saldo sama pada kedua urutan.

Limitations: Review statis DESIGN. Skenario race N1 belum direproduksi; tidak ada tes atau gate dijalankan. Tidak ada berkas diubah, dibuat, atau dihapus.
