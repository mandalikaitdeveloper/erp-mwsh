# CODE review be r2 — po-number-format

- Reviewed commit: `8d13d19c2` (delta `8878c33ba..8d13d19c2`)
- Stage: CODE, track `be`, round 2 of cap 5; round 1: `2026-12-02-po-number-format-code-be-r1-{a,b,c}.md`
- Reviewer: Codex CLI through Orca 1.4.286 (`worker-start --agent codex --model gpt-6.2-sol --effort high`, detached review worktree `po-number-format-review-be`). Fallback code reviewer chosen by the user on 2026-12-02 after the agy quota stop; the be builder is Claude, another family. The reviewer answered in Indonesian (AGENTS.md language rule)
- Orchestrator: Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_1631d1dd49b7`, dispatch `ctx_d51ea2cb735f`, message `msg_6baa105d14e2`
- Delta files:
  - `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`
  - `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
  - `apps/api/src/test/config/env.test.ts`
  - `apps/api/src/test/purchase/po/amend/amend.number.test.ts`
  - `apps/api/src/test/purchase/po/po.approval.test.ts`
  - `apps/api/src/test/purchase/po/po.decision.routes.test.ts`
  - `apps/api/src/test/purchase/po/po.number-format.test.ts`
  - `apps/api/src/test/purchase/po/po.number-locks.test.ts`
  - `docs/reviews/2026-12-02-po-number-format-be-security.md`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Perbaikan ronde 1 menutup skenario yang dilaporkan, dengan BA-2 dijadwalkan di T19. Delta memperkenalkan satu temuan medium pada konversi tanggal dan dua temuan low pada respons kirim ulang dan isolasi tes.

Findings:

- id: R2B-1
  severity: medium
  rule: BR3, BR9, BR11
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:29
  evidence: `zDate` menerima `0100-01-01T00:00:00+01:00` karena tanggal lokalnya valid. Instannya jatuh pada `0099-12-31` UTC. `Date.UTC(99, 11, 31)` menggeser tahun ke 1999. Jika input itu dipakai sebagai ETA, amend menyimpan 1999-12-31. Jika dipakai sebagai tanggal PO LOCAL tanpa WO, amend juga dapat menerbitkan nomor untuk 1999 dan memensiunkan nomor sebelumnya.
  fix: Salin `Date` dan nolkan jam dengan `setUTCHours(0, 0, 0, 0)` agar tahun tetap sama. Tambahkan regresi dengan offset yang melewati batas tahun.

- id: R2B-2
  severity: low
  rule: N9, BR17
  path: apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:709
  evidence: Saat baris sequence dihapus oleh penulis SQL ketika kirim ulang menunggu lock, amend, approve, dan submit tanpa approval dapat mengembalikan 409 `CONFLICT`. Error terjadi setelah lookup replay gagal menemukan hasil dan transaksi dibatalkan, tetapi kode generik ini belum memiliki pemetaan N9. UI tetap menampilkan status tidak pasti meski server sudah memastikan percobaan itu tidak tersimpan.
  fix: Gunakan kode khusus kegagalan lock sequence. Catat kode itu pada kontrak error dan daftar N9. Uji pemetaan kirim ulang setelah integrasi FE.

- id: R2B-3
  severity: low
  rule: T06, T07
  path: apps/api/src/test/purchase/po/po.number-locks.test.ts:340
  evidence: Tes baru menunggu `locking` setelah blok `finally`. Jika kueri pengamat atau DELETE melempar error, koneksi ditutup lalu tes keluar sebelum transaksi Prisma selesai. Cleanup dapat berjalan saat transaksi itu masih memakai baris sequence.
  fix: Tunggu `locking` di dalam `finally` setelah lock dilepas. Pastikan penantian tetap berjalan jika penutupan koneksi gagal.

Round 1 check:
BA-1 — fixed. Child Bun memakai `--no-env-file` dan hanya mengisi dua variabel wajib saat nilainya belum ada. Commit mencatat uji mutasi default.
BA-2 — deferred to T19. Koreksi jalur validasi Zod masuk tugas dokumentasi.
BB-1 — fixed. Pencocokan teks mengecualikan nomor aktif PO sendiri. Regresi memeriksa nomor, registry, dan `last_value`.
BB-2 — fixed. Hasil `FOR UPDATE` kosong melempar 409. Tes baru menghapus baris setelah mengamati lock wait.
BB-3 — fixed. Cleanup mencakup sequence terkait. Tes N3 dan AB2 menunggu panggilan di `finally` setelah pelepasan holder.
BC-1 — fixed. Skenario tanggal UTC yang sama, AUTOMATIC, PARTIALLY_RECEIVED, dan ETA ditutup. Batas tahun menimbulkan R2B-1.
BC-2 — fixed. Cleanup log mencakup ACTOR dan EDITOR.
BC-3 — fixed. Tes AB8 menyimpan nilai pensiun milik PO sendiri pada tanggal baru dan memeriksa ketiga baris registry.
BC-4 — fixed. Tes AB8 memakai `holdRetired`.

Verify after merge: Jalankan typecheck dan parity setelah T16. Cocokkan kode kirim ulang amend, approve, dan submit dengan hook FE sesuai N9. Uji pesan konflik nomor, prefix kosong, sequence habis, serta perilaku kirim ulang untuk R2B-2.

Coverage: Sembilan file delta pada `8878c33ba..8d13d19c2`, disposisi ronde 1, BR9–BR15 dan AB8, flow amend, T7/T8/N3/N4/N9, serta bukti security. S11/T08: pengulangan payload berkunci membaca respons tersimpan sebelum perubahan tanggal, sedangkan payload berbeda menimbulkan konflik. D12–D14/T07: dua penulis serial pada sequence dan pemeriksaan registry tetap di dalam transaksi, dengan kelemahan tes di R2B-3. D09: perubahan tanggal lokal di memori dan cek registry satu kueri, tanpa kueri per baris. OWASP: A01/API1/API5 meninjau izin kategori dan scope replay, A02/API8 isolasi dotenv, A05 parameter SQL, A06/API6 serta A08 integritas tanggal dan nomor, A09 audit, A10 kode konflik, API3 pembentukan nomor di server, API4 kueri terbatas. A03/A04/A07/API2/API7/API9/API10 berada di luar perubahan dependensi, kriptografi, autentikasi, URL, rute, dan integrasi.

Limitations: Review statis dan baca-saja. Tes, gate, dan perilaku `apps/web` belum diverifikasi dalam ronde ini. Bukti eksekusi berasal dari catatan builder.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 1 medium, 2 low. Each claim was checked against the code at `8d13d19c2` before the disposition.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R2B-1 | medium | Accepted | `amend.service.ts:29` builds the day with `Date.UTC(y, m, d)`, which maps years 0 to 99 to 1900 to 1999; `zDate` accepts `0100-01-01T00:00:00+01:00` (UTC day 0099-12-31). Fix: copy the date and call `setUTCHours(0, 0, 0, 0)`; regression test with an offset that crosses a year boundary |
| R2B-2 | low | Rejected | The only non-test delete of `purchase_order_number_sequences` is the operator reset script `apps/api/scripts/reset-purchase-v15.ts:20`; no application path deletes the row. A generic 409 after the replay lookup keeps the outcome uncertain, which ADR 0015 §7 names as the safe side: a resend gets the stored answer or the same clear refusal. A new error code is a contract change after the lock for an operator-only fault |
| R2B-3 | low | Accepted | `po.number-locks.test.ts:340` awaits `locking` after `finally`. Fix: await it inside `finally` after the lock release, also when the connection close fails |
