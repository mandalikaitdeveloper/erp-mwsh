# PLAN review r3 — po-number-format

- Reviewed commit: `c22f27400` (delta `985fb2600..c22f27400 -- docs/plans`)
- Stage: PLAN, round 3 (delta round; previous: [r2](2026-12-02-po-number-format-plan-r2.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_642892159c1b`, dispatch `ctx_2ef3a1da7cfd`, message `msg_4659ed6dd05f`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Rencana memindahkan audit replay ke tahap implementasi dan integrasi. Pemeriksaan sebelum build masih diperlukan, dan instruksi koreksi setelah merge dapat mengubah hook yang sudah sesuai desain.

Findings:
- id: P3-F1
  severity: medium
  rule: FS12, FQ08, BR17
  path: docs/plans/2026-12-02-po-number-format.md:54
  evidence: T11 mengambil daftar dari flow.md. N8 mengaudit service setelah dibangun. flow.md:169–179 meminta pemeriksaan setiap kode terhadap urutan replay sebelum build. Menyalin daftar ke hook tidak membuktikan urutan tersebut.
  fix: Sebelum build, petakan setiap kode ke urutan service yang direncanakan dan tandai kode yang bisa muncul sebelum lookup. Pertahankan audit T7/T8 dan pencocokan N7 setelah merge.

- id: P3-F2
  severity: medium
  rule: FS12, BR17
  path: docs/plans/2026-12-02-po-number-format.md:139
  evidence: N8 mengirim setiap selisih ke pemilik hook. Jika approve yang dibangun memeriksa versi sebelum lookup, penghapusan STALE_PURCHASE_ORDER_VERSION dari hook menyembunyikan selisih daftar. Resend setelah commit tetap gagal mendapatkan jawaban tersimpan, melanggar BR17 dan urutan di flow.md:169–175.
  fix: Bandingkan service dan hook dengan flow.md. Kirim koreksi ke pemilik implementasi yang menyimpang.

- id: P3-F3
  severity: low
  rule: D13, D14, T07
  path: docs/plans/2026-12-02-po-number-format.md:107
  evidence: N3 belum menentukan pemilik fixture bersufiks. Jika POL20261203001-A memakai po_id milik PO yang di-approve, guard mengizinkan kepemilikan seri yang sama sesuai data.md:44. Skenario itu tidak menghasilkan 409 yang diminta.
  fix: Pasang fixture bersufiks pada PO lain. Buktikan approve menunggu lock seri sebelum transaksi fixture commit.

- id: P3-F4
  severity: low
  rule: D13
  path: docs/plans/2026-12-02-po-number-format.md:47
  evidence: T25 menghapus direktori kerja apps/api dari instruksi migrate deploy. Konfigurasi Prisma berada di apps/api/prisma.config.ts. Perintah dari root repo tidak memakai konfigurasi itu.
  fix: Jalankan kedua migrate deploy dan migrate status dari apps/api dengan DATABASE_URL milik database rehearsal.

Round 2 check:
P2-F1: fixed. T25 menerapkan migrasi pendahulu pada salinan sebelum mengambil snapshot kedua tabel. Perjelas direktori kerja sesuai P3-F4.
P2-F2: not fixed. Audit kode aktual sudah dijadwalkan pada T7 dan T8, dengan pencocokan setelah merge. Pemeriksaan urutan sebelum build masih hilang sesuai P3-F1.
P2-F3: fixed. Teks bersufiks memakai sort key berbeda dan tetap memegang nilai seri yang sama. Perjelas pemilik fixture sesuai P3-F3.
P2-F4: fixed. Ledger menyimpan jawaban awal sebagai konteks. Persetujuan dan mode diminta setelah PLAN berstatus APPROVED.
P2-F5: fixed. T13 menetapkan AC71 sebagai tes regresi urutan empat nomor. DataTable sudah menerima rows menurut urutan endpoint.
P2-F6: fixed. N4 menambahkan pemeriksaan log query untuk memastikan pemetaan number_series tidak menambah lookup supplier.
Coverage: Delta rencana 985fb2600..c22f27400, temuan dan disposisi PLAN r2, serta disposisi r1 yang terkait. Saya memeriksa bagian clone pada README, guard dan suffix pada data.md, Detail read dan Lost answer pada flow.md, SQL guard lama, render daftar PO, lokasi konfigurasi Prisma, serta langkah 7 feature-plan.
Limitations: Review statis dengan akses baca. Tes, gate, dan rehearsal database berada di luar lingkup.
```

## Dispositions (author, `claude:claude-opus-5-5`)

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| P3-F1 | medium | Accepted | Fix: N9 maps every code of the `flow.md` lists to the planned service order before the build, and names the codes raised before the replay lookup (route schema, 401, 429, `FORBIDDEN`, `NOT_FOUND`). T11 cites N9 |
| P3-F2 | medium | Accepted | Fix: N8 compares the built services and the hooks with N9; the side that deviates gets the fix dispatch; a hook list is never trimmed to match a deviating service |
| P3-F3 | low | Accepted | Fix: N3 puts the suffix row on another PO and proves the wait with `pg_locks` before the commit |
| P3-F4 | low | Accepted | Fix: T25 runs both `migrate deploy` calls and `migrate status` from `apps/api` with the rehearsal `DATABASE_URL` |
