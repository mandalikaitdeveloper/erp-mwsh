# PLAN review r2 — POS stock documents plan 2 (branch feature/pos-stock-documents-plan2)

Reviewer: Codex CLI `gpt-6.1-sol`, effort high, `codex exec -s read-only`. Author: Claude Code (claude-opus-5-5). Reviewed commit: `cd9fe48f` (fix diff `bfe5ed61..cd9fe48f`).

Verdict: REVISE
Summary: [Certain] Guard impor per baris yang direncanakan aman terhadap save client, tetapi penolakan sebagian F2 belum menyelesaikan pelanggaran D09. Perbaikan juga memperkenalkan ekspektasi jumlah movement yang keliru untuk reject.

Findings:
- id: F2
  severity: medium
  rule: D09
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:45
  evidence: N5 secara eksplisit menambah satu lock dan satu read per baris. Loop berada pada bulk.upsert.ts:97, dengan transaksi per baris pada :100. Contohnya, 500 baris FG pada outlet yang sama menambah 1.000 query guard. D09 melarang query per baris; pola warehouse lama tidak memberikan pengecualian. Penempatan guard dalam transaksi memang menyelesaikan masalah race D14.
  fix: Tetapkan pemeriksaan batch yang mempertahankan lock sampai penulisan selesai. Jika pola per baris dipertahankan, perlukan pengecualian D09 yang disetujui pengguna.

- id: F7
  severity: low
  rule: T07, T08
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:31
  evidence: Tes baru meminta retry “adjust or reject” menghasilkan “one movement”. Reject create menulis dua movement, GOOD dan REJECT, pada reject.service.ts:225–228. Reverse juga menulis dua movement pada :282–285. Ekspektasi satu movement salah untuk reject.
  fix: Pisahkan skenario adjust, reject create, dan reject reverse. Pastikan replay mempertahankan satu efek: satu movement untuk adjust, dua untuk reject.

Round-1 dispositions:
- F1 → closed: N2 memisahkan lock dan pembacaan assignment dalam transaksi yang sama; T3 mencakup perubahan assignment selama penantian.
- F2 → open: batas transaksi dan keamanan race benar; query guard per baris tetap melanggar D09. Baris nol memang melewati seluruh penulisan.
- F3 → closed: N10 menetapkan replay setelah lock outlet sebelum 409, serta pemeriksaan setelah lock FG. Koreksi jumlah movement dicatat sebagai F7.
- F4 → closed: T12 menambahkan tes converter, array kosong, dan pemeliharaan outlet awal saat edit nama.
- F5 → closed: T6 kini bergantung pada T4, memakai save produksi, dan memeriksa assignment serta saldo.
- F6 → closed: T10 memakai script test dengan working directory `apps/api`.

Coverage: Diff perbaikan, seluruh plan, disposisi F1–F6, dan bagian terkait kelima dokumen modul. Memeriksa bulk.upsert.ts, lock warehouse/FG, adjust, reject create/reverse, converter/form, script test API, serta aturan backend/frontend dan feature-plan.

Limitations: Review statis atas berkas yang disediakan untuk cd9fe48f. Identitas checkout tidak diverifikasi karena git dilarang. Tes tidak dijalankan. Implementasi guard baru belum tersedia; keamanan race dinilai dari rancangan dan batas transaksi kode saat ini.
## Dispositions

- F2 (medium, D09): open for the user. The reviewer confirms the per-row guard is race-safe. It adds one lock and one read per changed row inside the existing per-row import transaction, which already runs about five queries per row (`bulk.upsert.ts:97-140`). A batch guard that keeps the lock until the write needs a new import design (one transaction over a chunk, with a lock order over every FG). Proposed to the user: a D09 exception for this guard, recorded in plan N5 and in the module README SOP decisions by T14. Closed: the user approved the exception on 2026-10-26 ("Setuju pengecualian").
- F7 (low): accepted. T7 now checks the replay effect apart for adjust (one movement), reject create (two), and reject reverse (two).
