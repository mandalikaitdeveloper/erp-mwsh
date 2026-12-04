# DESIGN review r1 — item stock FG reject (S7b)

Reviewed commit: `d44afc44c` · Reviewer: Codex CLI on Orca, `gpt-6-luna`, effort high · Author: Claude Code (`sonnet`, SA and ARC) · Review worktree: detached `item-stock-s7b-review`, `git status` clean before and after.
Slices: D1 (`data.md`, `api.md`, `flow.md` against the live code), D2 (README S7b rows, `ui.md` S7b screens, agreement with `api.md`).
Result: both slices `REVISE`. After the dispositions, no high or medium finding is open; one low finding is accepted and goes into the plan launch. The loop closes (`review-loop.md` step 6: a round with only low findings open counts as APPROVED).

## Slice D1

```text
Verdict: REVISE
Summary: [Certain] Desain S7b mengunci format nomor IRJ/IRR, tetapi enum live hanya mengizinkan RJF/RJR/TRF/SO; allocator meng-cast prefix ke enum PostgreSQL. Perubahan enum additive sudah disebut, namun mismatch implementasi sumber dan desain harus diangkat eksplisit sebagai dependensi perubahan dan diverifikasi pemetaan prefix-nya.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/warehouse/item-stock/data.md:56
  evidence: Desain menetapkan nomor IRJ dan IRR (juga flow.md:32-33), sedangkan apps/api/prisma/schema.prisma:145-150 enum hanya berisi RJF, RJR, TRF, SO; stock-document-number.ts:26 cast prefix langsung ke enum tersebut. Migration S7b menambah IRJ/IRR sudah tercatat, tetapi desain belum menjelaskan apakah nomor reject lama RJF/RJR dipertahankan atau format lama sengaja diganti.
  fix: Nyatakan keputusan kompatibilitas/pemetaan prefix secara eksplisit pada data/API contract log dan desain migration; pastikan scope prefix sequence serta dampak pada dokumen reject lama konsisten.

Coverage: Membandingkan delta S7b pada data.md, api.md, flow.md dengan schema Prisma, allocator nomor, validasi file, ledger, serta sumber reject/route yang dirujuk; meninjau model live balance dan klaim migration/link.
Limitations: Tidak menjalankan test atau command yang menulis; backend reject baru belum ada.
```

**Disposition F1: rejected.** The design states the decision: `data.md:142` adds `IRJ` and `IRR` to the existing values `RJF`, `RJR`, `TRF`, `SO`, and `data.md:144-145` says the item reject documents get their own monthly sequence, so the numbers never interleave with the old `RJF` and `RJR` (BR21, BR30). `data.md:180` keeps the table and the helper. The old reject keeps `RJF`/`RJR` unchanged (README: the old stock code stays unchanged). The enum addition is the S7b migration (`data.md:3`). No change.

## Slice D2

```text
Verdict: REVISE
Summary: [Certain] Tanggal batas pada field "Tanggal Kejadian" tidak cocok dengan aturan dan contoh AC98. [Certain] Rancangan sisi reject juga tidak menyertakan tampilan atau status untuk hasil tidak pasti setelah jawaban simpan hilang.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/warehouse/item-stock/ui.md:214
  evidence: Aturan layar menetapkan minimum "hari pertama bulan enam bulan sebelum bulan ini", tetapi AC98 menetapkan batas berdasarkan enam bulan sebelum hari ini: pada 2026-12-02, 2026-06-02 masih diizinkan dan 2026-06-01 ditolak.
  fix: Selaraskan BR15, AC98, dan UI.
- id: F2
  severity: medium
  rule: DS-M07
  path: docs/modules/warehouse/item-stock/ui.md:224
  evidence: Panel reject hanya menjanjikan toast kegagalan unggahan setelah dokumen tersimpan. Untuk jawaban create yang hilang, tidak ada status tidak pasti, aturan retry dengan idempotency key, atau cara membuka dokumen yang mungkin sudah tersimpan.
  fix: Tetapkan perilaku hasil create yang tidak pasti: pertahankan key untuk payload yang sama, tampilkan status tidak pasti, dan sediakan langkah pemulihan sesuai DS-M07.

Coverage: delta S7b pada README, layar reject, Riwayat Reject, dokumen reject, konfirmasi balik, matriks izin, tabel pesan, endpoint dan respons API terkait.
Limitations: Tidak membaca setiap baris SOP dan Coverage secara terpisah karena keluaran pencarian terpotong.
```

The reviewer ended its first turn without `worker_done`; one nudge made it send the same reply.

**Disposition F1: rejected.** The docs agree: `ui.md:97` and `ui.md:235` set the minimum to the first day of the month six months before the current month (2026-06-01 on 2026-12-02), and README AC98 accepts 2026-06-01 and refuses 2026-05-31 (calendar months, `reject.service.ts:64-78`). The finding reads AC98 as "six months before today"; AC98 does not say that.

**Disposition F2: accepted as low.** The Reject panel already has the DS-M07 uncertain outcome and one key per unchanged payload (`ui.md:96`, `ui.md:445`), and so does the Balik Dokumen dialog (`ui.md:100`, `ui.md:446`). The gap is the message text: the Messages rows `ui.md:208-212` are written for the Adjust panel (for example "Periksa daftar stok sebelum mengadjust lagi"). Fix: add the Reject and Balik Dokumen rows of the uncertain outcome, the close-while-uncertain text, and where "Periksa Data" leads (Riwayat Reject). The fix goes into the plan launch; the PLAN review checks it.

## Candidate lessons

- An Orca Codex reviewer printed its verdict and ended its turn without `worker_done` (D2). One `send` fixed it. Already covered by `transports.md` §3 ("Tell an Orca reviewer to put its complete formatted reply in the `worker_done` body", L291); no new lesson.
