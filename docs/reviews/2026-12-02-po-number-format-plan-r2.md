# PLAN review r2 — po-number-format

- Reviewed commit: `985fb2600` (delta `0b50d03a8..985fb2600 -- docs/plans`)
- Stage: PLAN, round 2 (delta round; previous: [r1](2026-12-02-po-number-format-plan-r1.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_65ef6886a651`, dispatch `ctx_b2653fc2d8da`, message `msg_5aebb23aadbd`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Rehearsal belum bisa mengambil snapshot registry dari clone yang disebut. Audit replay dijadwalkan sebelum service amend siap, tes konflik dapat mengenai guard lama, dan persetujuan yang dicatat mendahului PLAN review.

Findings:
- id: P2-F1
  severity: medium
  rule: D13, AC36, L023
  path: docs/plans/2026-12-02-po-number-format.md:47
  evidence: T25 mengambil snapshot `purchase_order_numbers` segera setelah restore. README modul baris 102–107 dan 124–125 mencatat bahwa `erp_mandalika_20261027` belum memiliki tabel itu. Snapshot registry sebelum migrasi akan gagal.
  fix: Terapkan migrasi pendahulu pada restore lokal hingga commit sebelum T4. Ambil snapshot kedua tabel, jalankan migrasi T4, lalu bandingkan nomor per baris.

- id: P2-F2
  severity: medium
  rule: FS12, FQ08, BR17
  path: docs/plans/2026-12-02-po-number-format.md:54
  evidence: T11 hanya bergantung pada T6 dan mengaudit service sebelum TDD FE. T8 baru menambahkan replay amend. `amend.service.ts:31–44` pada basis track FE langsung memeriksa status dan versi setelah izin. T11 dapat berjalan sebelum lookup yang harus diaudit tersedia.
  fix: Periksa urutan yang dirancang sebelum FE mulai. Tugaskan audit kode aktual pada T7 dan T8, lalu wajibkan pencocokan dengan daftar FE setelah merge.

- id: P2-F3
  severity: medium
  rule: D13, D14, T07
  path: docs/plans/2026-12-02-po-number-format.md:107
  evidence: Fixture N3 memasukkan nomor kandidat yang sama. Guard lama memeriksa sort key yang sama dan berjalan lebih dulu (`data.md:45`, `20261126111219_po_number_six_digits/migration.sql:48–63`). Tes dapat mendapat 409 dan rollback meski guard seri baru tidak berfungsi.
  fix: Tahan insert dengan teks berbeda dan seri sama, misalnya `POL20261203001-A` untuk kandidat `POL20261203001`. Pastikan approve menunggu guard seri. Periksa 409 tanpa field, rollback, dan nilai berikutnya saat retry.

- id: P2-F4
  severity: medium
  rule: flow §5, feature-plan step 7
  path: docs/plans/2026-12-02-po-number-format.md:201
  evidence: Ledger mengikat jawaban untuk `0b50d03a8` secara otomatis setelah PLAN APPROVED. Commit itu mendapat REVISE. `feature-plan/SKILL.md:82–88` menempatkan persetujuan pengguna setelah loop PLAN.
  fix: Catat jawaban awal sebagai konteks. Setelah PLAN APPROVED, minta pengguna menyetujui paket design dan plan yang direview. Catat persetujuan dan mode pada commit approval.

- id: P2-F5
  severity: low
  rule: L268, testing-policy §TDD
  path: docs/plans/2026-12-02-po-number-format.md:56
  evidence: T13 mewajibkan tes render AC71 gagal sebelum perubahan. `po-list-table.tsx:159–171` sudah meneruskan `rows` ke DataTable, dan `data.tsx:237–242` memakai `manualSorting: true`. UI yang ada sudah dapat merender fixture terurut.
  fix: Jadikan AC71 tes regresi. Periksa empat teks nomor di kolom "Nomor PO" sesuai urutan dari endpoint.

- id: P2-F6
  severity: low
  rule: D09, T09
  path: docs/plans/2026-12-02-po-number-format.md:120
  evidence: Jumlah query yang sama untuk satu dan banyak baris tetap lulus bila detail menambah satu lookup supplier. `flow.md:124–125` mensyaratkan reuse supplier yang sudah dimuat tanpa query tambahan.
  fix: Tambahkan pemeriksaan bentuk query atau assertion bahwa pembentukan `number_series` tidak melakukan lookup supplier tambahan.

Round 1 check:
P1-F1: fixed. T7 mempertahankan formatter PO. T8 memiliki file formatter dan mempersempitnya setelah pemanggil lama dilepas.
P1-F2: fixed. T8 menolak root `po_number` dengan 400, termasuk saat dikirim bersama perubahan lain.
P1-F3: not fixed. Pemetaan 409 sudah ditentukan. Fixture dapat berhenti di guard lama sebagaimana P2-F3.
P1-F4: fixed. T8 menugaskan route AC56 dan route AB4. AB4 memeriksa tepat satu pemilik nilai `030`.
P1-F5: fixed. T13 menugaskan tes pencil, alias, judul nomor tersimpan, dan render AC71. Syarat RED AC71 tercatat di P2-F5.
P1-F6: fixed. T12 memiliki dan menjalankan tes flags-only dengan assertion kunci.
P1-F7: not fixed. Dua hasil resend sudah dicakup. Audit service amend dijadwalkan sebelum implementasinya tersedia, sebagaimana P2-F2.
P1-F8: not fixed. T4 menambahkan checksum. T25 belum menyiapkan schema untuk snapshot registry, sebagaimana P2-F1.
P1-F9: fixed. N7 menempatkan kedua verify skill dan parity strict setelah T16 dan T19, sebelum CODE branch review.
P1-F10: not fixed. N4 mencakup pertumbuhan query dan respons list. Bukti tanpa lookup supplier tambahan masih kurang, sebagaimana P2-F6.
P1-F11: fixed. T13 menugaskan tes fokus. T21 menugaskan bukti desktop dan 375 px dengan persetujuan sebelum browser.

Coverage: Delta `0b50d03a8..985fb2600`, P1-F1–P1-F11, dan potongan README, data, flow, API, serta UI modul yang dirujuk. Saya memeriksa amend, approve, submit, helper penomoran, SQL pembentuk registry dan guard lama, serta tes terkait. Saya memeriksa O4, O7, aturan start bundle, testing policy, dan L023 serta L104.
Limitations: Review statis dan baca-saja. Saya tidak menjalankan tes, gate, browser, atau rehearsal database.
```

## Dispositions (author, `claude:claude-opus-5-5`)

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| P2-F1 | medium | Accepted | Confirmed: the clone stops at `20261116043337_sso_provider` (README → Codebase findings). Fix: T25 migrates the restore to the parent commit of T4 first, then snapshots both tables, then applies T4. Also corrected: the clone is the local Docker container `erp-pos-demo-postgres-1`, not a tunnel |
| P2-F2 | medium | Accepted | Fix: N8: T7 and T8 record the built code order per command in the ledger; T11 builds its lists from `flow.md`; the O7 baseline (N7) matches both |
| P2-F3 | medium | Accepted | Fix: N3: the held insert uses another text of the same series value (`POL20261203001-A`), so only the series guard matches it |
| P2-F4 | medium | Accepted | Fix: the ledger row is context only. The start bundle is asked after the PLAN review is `APPROVED`, on the reviewed commit |
| P2-F5 | low | Accepted | Fix: the AC71 column order in T13 is a regression test (`po-list-table.tsx:159-171` already renders the endpoint order) |
| P2-F6 | low | Accepted | Fix: N4 adds the query log check that `number_series` adds no query on `suppliers` |
