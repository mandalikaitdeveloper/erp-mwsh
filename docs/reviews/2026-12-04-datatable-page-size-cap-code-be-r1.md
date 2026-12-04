# CODE review be + contract r1 — paged list take 500 (#694)

Reviewed commit: 24b86f60b (contract 6359b23eb)
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`, 5 parallel slices (≤5 files each; s4 and s5 read the diff plus named files)

## Slice 1

Verdict: REVISE
Summary: Select handover dan issue mempertahankan field, filter, scope, dan rumus output mapper lama; detail tetap memakai include lama. [Certain] Tes karakterisasi membandingkan list dengan detail yang kini memakai mapper bersama, jadi perubahan yang sama pada keduanya tetap lolos.

Findings:
- id: F1
  severity: medium
  rule: T4 (plan)
  path: apps/api/src/test/qc/issue/issue.service.test.ts:381
  evidence: Tes membandingkan setiap baris list dengan detail, tetapi detail kini memakai `mapIssueListRow` yang sama. Nilai agregat eksplisit membantu, tetapi tes tidak mengunci seluruh output mapper lama. Tes handover memiliki pola sama di `handover.service.test.ts:225`.
  fix: Tegaskan output list dengan objek harapan literal yang disusun dari perilaku mapper sebelum perubahan, termasuk semua field, agregat, status, dan kasus koreksi; jangan hanya membandingkan dengan detail yang memakai mapper baru.

Coverage: Membaca AGENTS.md, aturan backend termasuk D02, D04, D09, D10, H06, S01, S05, S22 dan T-rules, checklist backend-code-review, ADR §1–§3, plan T4 dan N1–N5, bukti keamanan, seluruh diff slice, serta berkas service dan tes yang berubah. Memeriksa kesetaraan proyeksi, agregat, detail, filter, scope, status, tipe, idempotency, race, dan N+1 secara statis.
Limitations: Tidak menjalankan Git atau tes sesuai instruksi. Verdict hanya mencakup slice 1 dari 5.
## Slice 2

Verdict: APPROVED
Summary: [Certain] Slice 2 preserves QC Incoming list output while reducing loaded relations. The `ANY(text[])` bind matches the text ID column, handles empty input, and retains caller behavior; Prodev grouping preserves row order.

Findings:
- None.

Coverage: Read AGENTS.md backend rules, ADR 0026, plan rows T1 and T3–T7 with notes N1–N5, BE security evidence, slice diff, and each changed file in full. Checked QC Incoming summary fields, scope and batched coverage reads; all `loadSupplierCoverageForItems` callers; empty and large ID arrays; Prodev append behavior; applicable D02, D04, D09, D10, H06, S01, S05, S22, and T-rules; idempotency, race, and N+1 relevance.
Limitations: Did not run git or tests, as instructed.
## Slice 3

Verdict: REVISE
Summary: [Certain] Migrasi bersifat add-only, indeks cocok dengan deklarasi Prisma, dan tes route mencakup batas 500, penolakan 501, serta default 25. Bukti EXPLAIN yang diwajibkan untuk membenarkan indeks belum tercatat.

Findings:
- id: F1
  severity: medium
  rule: D02
  path: docs/plans/2026-12-04-datatable-page-size-cap.md:44
  evidence: T7 mensyaratkan EXPLAIN (ANALYZE, BUFFERS) untuk query halaman dan hitung setiap daftar, tetapi ledger yang tersedia hanya mencatat T1–T2. Tanpa hasil EXPLAIN, kebutuhan empat indeks baru tidak dapat diverifikasi terhadap ADR §3.
  fix: Catat hasil EXPLAIN untuk query terkait dan alasan tiap indeks baru, atau hapus indeks yang tidak didukung hasil tersebut.

Coverage: Membaca AGENTS.md, ADR §1–§3, baris rencana T1 dan T3–T7 serta N1–N5, diff slice, bukti keamanan, file migrasi, bagian model Prisma yang berubah, dan ketiga file tes route secara lengkap. Meninjau D02, D04, D09, D10, H06, S01, S05, S22, dan T-rules yang relevan. Tidak menemukan perubahan risiko idempotensi, race, atau N+1 pada slice ini.

Limitations: Tidak menjalankan Git atau tes sesuai instruksi. Tidak menjalankan Prisma validate atau migration; penilaian migrasi berdasarkan SQL, schema.prisma, dan bukti tertulis.
## Slice 4

Verdict: APPROVED
Summary: [Certain] Semua sembilan tes memeriksa `take=500` dengan status 200 dan nilai respons 500, serta `take=501` dengan status dan kode validasi yang sesuai. Tes memakai helper autentikasi yang ada dan mengirim permintaan ke rute daftar yang benar.

Findings:
- None.

Coverage: Membaca AGENTS.md, ADR 0026 §1–§3, baris rencana T1 dan T3–T7 serta N1–N5, bukti keamanan, diff, dan sembilan berkas tes lengkap. Meninjau auth, status, nilai `take`, validitas setup tes, serta relevansi idempotensi, race, dan N+1.
Limitations: Tidak menjalankan tes sesuai instruksi. Review dibatasi pada slice 4; tidak menilai implementasi layanan atau kontrak di luar konteks yang diperlukan untuk memeriksa tes.
## Slice 5

Verdict: APPROVED
Summary: Tidak ada temuan terbuka. [Certain] `zListTake` menerapkan batas 1–500 dan default 25; schema opsi yang diperiksa tetap memakai batas 100.

Findings:
- Tidak ada.

Coverage: Membaca AGENTS.md, aturan D02/D04/D09/D10/H06/S01/S05/S22 dan T-rules, checklist backend-code-review, ADR §1–§3, baris plan yang relevan, bukti keamanan, dan seluruh diff slice. Memeriksa `boundary.ts`, `prodev.fields.ts`, `list-take.contract.test.ts`, serta schema warehouse stock dan integration client. Meninjau batas opsi Prodev dan Stock Opname, `withListWindow`, batas respons, default, dan bukti idempotency, race, serta N+1.
Limitations: Tidak menjalankan Git atau test sesuai instruksi. Tidak membuka setiap schema yang berubah secara penuh; meninjau perubahan lainnya melalui diff.
## Dispositions

- S1 F1 (medium): accepted. Tests now pin the pre-T4 list and detail output literally (captured from f226fcf88); bite check failed at `issue.service.test.ts:391`. Fixed in 209b3abd0.
- S3 F1 (medium): accepted. EXPLAIN evidence and the reason per index are in the plan ledger (rows `explain T7`, `build T7`, commit c4d3d3c5a).
- S2, S4, S5: APPROVED, no findings.

Candidate lessons: a characterization test that compares two outputs of one shared mapper proves nothing; pin literal output captured from the old code.
