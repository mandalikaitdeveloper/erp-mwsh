# CODE review, round 1 — reject test December period

Reviewer: Codex `gpt-6.2-sol`, effort `high` (owner choice at the Plan stop, 2026-12-01). Read-only Orca dispatch
`ctx_5ebec82d625b` (message `msg_b0dddd77179e`) in the detached review worktree `reject-december-review` at
`2999f0f09`. `git status --short` was empty after the review. Diff `b5484b2d5..2999f0f09`.
Builder: Claude Code (claude:opus-5-5). Plan: [`2026-12-01-reject-test-december-period`](../plans/2026-12-01-reject-test-december-period.md).

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: APPROVED
Summary: [Certain] Upsert menghilangkan P2002 pada fixture dan mempertahankan cakupan SEC-BE-05. Temuan bersifat rendah dan menyangkut catatan review serta satu fixture lain yang hanya dapat bertabrakan pada tanggal historis. Verifikasi cabang penuh masih menunggu branch-finish.

Findings:
- id: B1
  severity: low
  rule: T06
  path: apps/api/src/test/inventory/issuance/fg/issuance.export.test.ts:87
  evidence: Baris 89–90 memakai FG dan channel yang sama. Pada Februari 2020 di Jakarta, latestClosedPeriod() dari baris 16 menghasilkan Januari 2020, sama dengan baris tetap. schema.prisma:2433 menetapkan keunikan fg_id, channel_id, year, month. Ini membantah klaim umum plan pada baris 21 dan 61.
  fix: Catat kasus historis itu dalam Related risks. Pada perubahan terpisah, hitung periode pembanding sebagai satu bulan sebelum periode dinamis.
- id: B2
  severity: low
  rule: bug-fix §8
  path: docs/plans/2026-12-01-reject-test-december-period.md:56
  evidence: Baris 20, 50, dan 56 menunjuk baris 402 untuk upsert, tetapi baris 402 berisi komentar. Upsert ada di reject.service.test.ts:404. Assertion ada di baris 407, 409–411. Baris 402 menunjuk create lama pada b5484b2d5.
  fix: Gunakan baris 404 untuk upsert dan baris 407, 409–411 untuk assertion. Sebutkan b5484b2d5 pada rujukan ke create lama.
- id: B3
  severity: low
  rule: bug-fix §8
  path: docs/plans/2026-12-01-reject-test-december-period.md:65
  evidence: Catatan ini dan baris 50 merujuk L183 dan L293 sebagai aturan yang mencakup perbaikan. docs/lessons/README.md:213 menjelaskan vi.setSystemTime untuk frontend. Baris 323 menjelaskan urutan record saat jam dibekukan. Konflik ini timbul dari fixture sebelum jam dibekukan.
  fix: Jelaskan bahwa kasus mempertahankan jam tetap dan bahwa T06 mencakup kemandirian fixture. Hapus rujukan L293.
- id: B4
  severity: low
  rule: Writing standard §Sentences, rules 9 and 12
  path: docs/plans/2026-12-01-reject-test-december-period.md:57
  evidence: “Test: the same test — failed before” tidak menyatakan subjek secara langsung. “Seen in the full API suite” pada baris 15 dan “From a38ce4fad5 and b5f1d3d198” pada baris 19 juga berupa fragmen.
  fix: Gunakan kalimat aktif lengkap untuk hasil RED dan GREEN serta asal kode.
- id: B5
  severity: low
  rule: bug-fix §8
  path: docs/plans/2026-12-01-reject-test-december-period.md:8
  evidence: Brief menyatakan CI merah. Rujukan pada baris 15 mengarah ke dua eksekusi lokal pada ledger RM Model Safety, commit 253534995, baris 251 dan 253. Bukti review tidak memuat hasil CI.
  fix: Sebutkan kegagalan suite lokal. Tambahkan rujukan ke hasil CI jika hasil itu tersedia.

Checks:
1. pass — Di b5484b2d5, reject.service.test.ts:17–18 dan :45–46 menyamai keempat kolom create :402 tepat pada Desember 2026 WIB. Bulan lain memberi period_month berbeda.
2. pass — reject.service.test.ts:404 menyiapkan GOOD Desember dengan qty 10 pada kedua jalur. reject.service.ts:129–134 memilih baris Desember. stock-ledger.ts:300–309 menerapkan 10 → 8 → 10. Baris 407, 409–411 tetap memeriksa tanggal, saldo akhir, dan 400 STOCK_DATE_INVALID untuk esok hari.
3. pass — Ledger mencatat RED P2002 sebelum GREEN. Fixture dibuat ulang per tes dan jam dipulihkan. Diff mempertahankan semua assertion, memakai Prisma asli, dan bebas dari skip.
4. fail — B1 adalah benturan historis di luar stok. anchor-group.routes.test.ts:477–485 juga memasangkan bulan berjalan dengan Oktober 2026 untuk FG yang sama, lalu menghapus periode ganda sebelum create. Pencarian tidak menemukan benturan stok kedua.
5. partial — Struktur plan mini dan Record sesuai. Ledger RM Model Safety dan git blame mendukung diagnosis. B2–B5 mencatat koreksi bukti dan penulisan.

Coverage: Diff b5484b2d5..2999f0f09, fixture reject dan assertion SEC-BE-05, rejectService.create dan reverse, stock ledger, kunci Prisma FGStock dan migrasinya, pencarian fixture periode di apps/api/src/test, plan mini, Record, ledger RM Model Safety, aturan testing, dan Writing Standard.
Limitations: Review lokal hanya-baca. Hasil RED, GREEN, typecheck, dan check:security berasal dari builder. Saya tidak menjalankan tes atau gate dan tidak memeriksa hasil CI secara langsung.
```

## Dispositions

The builder checked B1 at `issuance.export.test.ts:14-18` and `:85-91` and B2 at `reject.service.test.ts:400-412`.
All five findings are accepted and fixed in the plan mini. The `## Record` must also get its `Review:` line, and it sits
below the ledger, so round 2 reviews these plan edits (POLICY manual merge rule, item 3).

| ID | Severity | Disposition |
|---|---|---|
| B1 | low | Fixed. `## Record` → Related risks names `issuance.export.test.ts:87-90`; it collides only in February 2020, a past date. The `## Design` grep claim now covers stock tests only. A fix of that test is not needed |
| B2 | low | Fixed. The plan cites line 404 for the upsert, lines 407 and 409–411 for the assertions, and `b5484b2d5` for the old create at line 402 |
| B3 | low | Fixed. The Lessons line drops L183 and L293; it says that the test keeps its fixed clock and that T06 asks for independent tests and fixtures |
| B4 | low | Fixed. The RED and GREEN result, the symptom source, and the `git blame` origin are full active sentences |
| B5 | low | Fixed. The Brief says that the full API suite fails locally and that CI has not run it yet |
