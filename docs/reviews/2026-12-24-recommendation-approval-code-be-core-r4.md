# CODE review r4 — Recommendation approval, track be-core

- Reviewed commit: f4ad77f04d (delta a41d5c90dd..f4ad77f04d)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_49138f40fd48
- Verdict: REVISE as returned (1 medium, 1 low). After the dispositions: no high and no medium, so the track gate is APPROVED
- Round: 4
- Review checkout: detached scratch checkout at f4ad77f04d; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Perbaikan blocker PO dan pemeriksaan `ended_at` memenuhi temuan ronde 3. Batas SQL 10 detik memperpendek waktu kueri, tetapi koneksi masih bisa tertahan setelah HTTP 504 karena anggaran waktu belum memasukkan antrean koneksi.

Findings:
- id: R4-F1
  severity: medium
  rule: S22, API4
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:89
  evidence: Prisma dapat menunggu koneksi hingga 5 detik sebelum memulai timer transaksi 50 detik. Jika koneksi diperoleh pada detik ke-4 dan SQL dimulai 49 detik setelah transaksi terbuka, PostgreSQL dapat menjalankannya hingga detik ke-63. Aplikasi mengirim 504 pada detik ke-60, sementara rollback menunggu SQL aktif selesai. [Prisma 7.9.1](https://github.com/prisma/prisma/blob/7.9.1/packages/client-engine-runtime/src/transaction-manager/transaction-manager.ts#L140-L190) · [PostgreSQL 16](https://www.postgresql.org/docs/16/runtime-config-client.html#GUC-STATEMENT-TIMEOUT)
  fix: Pertahankan batas SQL 10 detik. Sesuaikan batas transaksi dengan sisa waktu permintaan dan sisakan waktu untuk antrean koneksi serta rollback.
- id: R4-F2
  severity: low
  rule: "-"
  path: apps/api/src/test/forecast/recommendation/recommendation.read-timeout.test.ts:25
  evidence: Tes menyatakan koneksi sudah dilepas, tetapi hanya mencocokkan pesan pembatalan SQL. Tes tetap lulus jika koneksi belum kembali ke pool.
  fix: Verifikasi koneksi kembali ke pool setelah pembatalan, atau ubah nama tes agar hanya menyatakan pembatalan SQL.

Round 3 status:
- R3-F1: fixed. `recommendation.blockers.shared.ts:82–89` mempertahankan `open_qty` per baris untuk keempat indikator. `recommendation.read.shared.ts:335` menghitung `draft_po_count` dari slug unik.
- R3-F2: partly fixed. `recommendation.service.ts:89–93` menerapkan batas SQL 10 detik. Antrean koneksi masih memungkinkan kueri berjalan melewati HTTP 504.
- R3-F3: fixed. `rm-forecast.work-order-guards.test.ts:236` membandingkan `ended_at` akhir dengan timestamp persis penulis pertama.

Coverage: Seluruh delta ronde 4 untuk `f4ad77f04d`, ketiga temuan ronde 3, dan kode yang langsung menentukan dampak perubahan.
Limitations: Review statis. Tes, gate, dan Git tidak dijalankan. Identitas commit mengikuti delta yang diberikan. Filter Priority `R3-R1-F10` tetap menjadi tanggung jawab ARC pada fase merge.

## Dispositions (orchestrator, ARC)

- R4-F1 (medium → low): the worst case holds one pooled connection for at most 3 s after the 504 (connection wait 4 s, statement start at 49 s,
  statement end at 63 s). The hold is bounded, writes nothing, and shows nothing, so it is a resource detail, not a S22 breach.
  Fix it anyway with the simple budget: `maxWait` 5 s + transaction `timeout` 45 s + statement timeout 10 s = 60 s.
- R4-F2 (low): accepted. Rename the test so that it claims only the statement cancel.

Decision "Lewati ronde low-only" (2026-12-25) applies: the lows are fixed without another round. The O7 whole-branch CODE review covers the head.
