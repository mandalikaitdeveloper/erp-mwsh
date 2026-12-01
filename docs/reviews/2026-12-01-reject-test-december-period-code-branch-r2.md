# CODE review, round 2 — reject test December period

Reviewer: Codex `gpt-6.2-sol`, effort `high`, the same reviewer as [round 1](2026-12-01-reject-test-december-period-code-branch-r1.md).
Read-only Orca dispatch `ctx_8e03ac2aa6a9` (message `msg_49498c7de2c3`) in the detached review worktree
`reject-december-review` at `04f4c19a1`. `git status --short` was empty after the review. Delta `2999f0f09..04f4c19a1`:
the plan mini and the round 1 record. No file under `apps/` changed.

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: APPROVED
Summary: [Certain] Delta 2999f0f09..04f4c19a1 hanya mengubah plan mini dan catatan review. Baris security dan review-CODE berada di dalam tabel ledger, dan kutipan putaran 1 cocok karakter demi karakter dengan pesan Orca asli. Semua temuan terbuka bersifat rendah.

Findings:
- id: B6
  severity: low
  rule: bug-fix §8
  path: docs/plans/2026-12-01-reject-test-december-period.md:59
  evidence: Kolom `Test:` menyebut “the fixed test” dan memuat hitungan seluruh file. Nama tes ada di baris 56 dan ledger T1 RED. Kolom ini juga belum menunjuk bukti RED dan GREEN yang diminta §8.
  fix: Cantumkan nama tes atau rujukan eksplisit ke baris 56. Rujuk baris ledger T1 RED dan T1 GREEN, lalu tautkan output eksekusi jika tersimpan.
- id: B7
  severity: low
  rule: bug-fix §8
  path: docs/plans/2026-12-01-reject-test-december-period.md:8
  evidence: “CI has not run it yet” menyatakan status CI. Bukti pada baris 15 hanya menunjukkan eksekusi lokal. Plan RM Model Safety yang dirujuk tidak ada di tree 04f4c19a1. Kedua baris ledger tersedia di 253534995, baris 251 dan 253.
  fix: Laporkan hasil lokal dan hapus klaim CI sampai ada bukti CI. Cantumkan commit 253534995 dan baris 251 serta 253 pada rujukan ledger.
- id: B8
  severity: low
  rule: Writing standard §Words, rules 2 and 5
  path: docs/plans/2026-12-01-reject-test-december-period.md:20
  evidence: “In December it overwrites the fixture row” juga dapat dibaca sebagai setiap Desember atau penggantian seluruh row. Pada reject.service.test.ts:403–404, kunci memakai Desember 2026 dan jalur update hanya menetapkan qty.
  fix: Tulis bahwa upsert menetapkan qty 10 pada row yang sudah ada jika bulan eksekusi adalah Desember 2026 di Jakarta. Untuk bulan lain, upsert membuat row Desember 2026.
- id: B9
  severity: low
  rule: Writing standard §Sentences, rule 7
  path: docs/reviews/2026-12-01-reject-test-december-period-code-branch-r1.md:62
  evidence: Kalimat dari “The `## Record` must also get” sampai “item 3” memiliki 28 kata. Batas kalimat deskriptif adalah 25 kata.
  fix: Pisahkan perubahan baris Review dari alasan POLICY meminta review delta.

Fixed from round 1:
B1 fixed. Plan baris 21 membatasi klaim pada tes stok. Baris 63 mencatat kasus Februari 2020. issuance.export.test.ts:16 dan :87–90 serta schema.prisma:2433 mendukung kasus ini.
B2 fixed. Plan baris 19–21, 50, dan 57–58 menunjuk create lama pada b5484b2d5:402, upsert pada baris 404, dan assertion pada baris 407 serta 409–411.
B3 fixed. Plan baris 50 menunjuk Lessons. Baris 67 menghapus L183 dan L293 serta menyebut kemandirian fixture sesuai T06. reject.service.test.ts:405 tetap menetapkan jam.
B4 fixed. Plan baris 15, 19, dan 59 mengganti tiga fragmen yang dilaporkan dengan kalimat aktif lengkap.
B5 partly fixed. Plan baris 8 dan 15 mencatat kegagalan suite lokal, sesuai ledger RM Model Safety pada 253534995:251 dan :253. Baris 8 masih memuat klaim CI tanpa bukti yang dirujuk, lihat B7.
Coverage: Kedua file pada delta, B1–B5, rujukan baris kode dan riwayatnya, ledger RM Model Safety, tabel ledger plan mini, Record terhadap bug-fix §8, Writing standard, dan kutipan putaran 1 terhadap pesan Orca msg_b0dddd77179e.
Limitations: Review lokal baca-saja. Bukti RED, GREEN, typecheck, dan keamanan berasal dari ledger builder. Tes dan gate tidak dijalankan. Status CI tidak diverifikasi langsung.
```

## Dispositions

The loop ends at this `APPROVED`. A plan edit outside the ledger, or an edit of an earlier review record, needs a new
review round (POLICY manual merge rule, item 3). So the four low findings stay open here, accepted, with these notes.

| ID | Severity | Disposition |
|---|---|---|
| B6 | low | Accepted. The test name is in the `Bug:` line of `## Record`. The ledger rows `task T1 RED` and `task T1 GREEN` hold the RED and GREEN evidence |
| B7 | low | Accepted. "CI has not run it yet" means no CI result exists for this branch at the review. The ledger rows cited in `## Design` are in plan `2026-11-30-rm-model-safety` at `253534995`, rows `verify backend test run 2` and `verify backend final` |
| B8 | low | Accepted. Exact behavior: when the run month is December 2026 in Jakarta, the upsert sets qty 10 on the existing row. In any other month it creates the December 2026 row |
| B9 | low | Accepted. The round 1 record stays as written |
