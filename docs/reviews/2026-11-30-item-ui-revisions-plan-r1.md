# Review r1 — item UI revisions (DESIGN+PLAN, Standard)

Reviewed commit: 3bd17da37 · Reviewer: codex gpt-6-luna, effort medium, `codex exec -s read-only` (user roster, start-feature step 4) · Author: claude-opus-5-5 · Slices: w1 (README, ui.md), w2 (api.md, plan)

## Slice w1

Verdict: REVISE
Summary: **[Certain]** Dua keputusan desain mengandalkan pengecualian terhadap DS-G01 dan DS-F04, tetapi pengecualian itu belum tercatat di `docs/DESIGN.md`. Wireframe Catat juga menampilkan tanda bintang yang dilarang DS-O01.

Findings:
- id: F1
  severity: medium
  rule: DS-G01, DS-F04, DS-B02
  path: docs/modules/item/ui-revisions/ui.md:25,30–31,39
  evidence: Dokumen menyebut tiga keputusan sebagai pengecualian yang akan dicatat dalam `docs/DESIGN.md` pada perubahan yang sama. DS-G01 saat ini mewajibkan filter langsung diterapkan; DS-F04 mengarahkan formulir dengan line items ke object page; DS-B02 menetapkan urutan grup toolbar. Aturan yang berlaku saat ini tidak memuat pengecualian tersebut.
  fix: Sertakan perubahan `docs/DESIGN.md` dalam cakupan agar pengecualian dan perilaku toolbar tercatat, atau revisi desain agar mengikuti aturan yang berlaku.
- id: F2
  severity: low
  rule: DS-O01
  path: docs/modules/item/ui-revisions/ui.md:86–87
  evidence: Wireframe menulis `Item *` dan `Periode *`. DS-O01 menyatakan wrapper formulir menampilkan tanda wajib; jangan mengetik tanda bintang.
  fix: Hapus tanda bintang dari label wireframe dan nyatakan bahwa wrapper menampilkan penanda wajib.

Coverage: AGENTS.md bagian awal; seluruh `README.md` dan `ui.md`; aturan backend-dev-flow untuk ID yang dikutip; DS-G01, DS-F04, DS-O01, DS-O05, DS-B02 di `docs/DESIGN.md`; sumber yang diminta: filter item, toolbar bersama, halaman Catat, service import issuance, dan service import item.
Limitations: Tidak memeriksa `api.md`, dokumen rencana terpisah, atau route/permission implementasi di luar sumber yang diminta. Tidak menjalankan tes atau gate.

### Dispositions w1

- F1 (medium): rejected. The DESIGN.md changes for DS-G01, DS-F04, and DS-B02 are plan task T5 with note N2 (`docs/plans/2026-11-30-item-ui-revisions.md`); the slice did not include the plan. ui.md now links T5 and N2 (209c269cd).
- F2 (low): accepted. Asterisks removed from the Catat wireframe; the wrapper renders the marks (209c269cd).

## Slice w2

Verdict: REVISE  
Summary: [Certain] Endpoint template membutuhkan pembatasan laju, tetapi kontrak dan task belum menetapkan cara membatasi hasil agar sesuai AB3. Verifikasi T8 juga tidak membuktikan bahwa AC20 menghapus kolom DESCRIPTION dari ekspor **dan** cetak.

Findings:
- id: F1
  severity: high
  rule: S18
  path: docs/modules/item/ui-revisions/api.md:28
  evidence: Kontrak menyebut “A larger item list returns 422,” sedangkan AB3 mensyaratkan template “streams no more rows than the cap.” Task T9 hanya menguji 422 dengan cap yang diturunkan; ia tidak memastikan hasil tidak pernah memuat lebih dari 50.000 baris. Membaca semuanya lalu menolak masih bisa melanggar syarat AB3.
  fix: Tetapkan strategi yang membuktikan batas maksimum baris yang dihasilkan, lalu tambahkan verifikasi T9 untuk hasil pada batas dan daftar yang melampaui batas.
- id: F2
  severity: medium
  rule: S15
  path: docs/modules/item/ui-revisions/api.md:29
  evidence: Endpoint memakai “issuance report limiters,” dan sumber menunjukkan limiter bernamespace `item-issuance-report` serta `item-issuance-report-ip` di `issuance.route.ts:34-35`. Namun T9 hanya menyebut “limiter reuse, see N3”; tidak mencantumkan pengujian batas per akun dan IP untuk route template.
  fix: Tambahkan skenario uji yang membuktikan template memakai kedua limiter dengan namespace yang sama.
- id: F3
  severity: medium
  rule: -
  path: docs/plans/2026-11-30-item-ui-revisions.md:48
  evidence: T8 menyebut AC20 pada daftar verifikasi, tetapi command diarahkan ke tes impor, laporan item, dan laporan purchase. Kriteria AC20 memerlukan pemeriksaan bahwa ekspor CSV **dan** print tidak memiliki kolom description; deskripsi T8 tidak menyebut verifikasi print.
  fix: Cantumkan secara eksplisit tes atau pemeriksaan hasil print dan CSV tanpa kolom description dalam Verifikasi T8.
- id: F4
  severity: low
  rule: -
  path: docs/plans/2026-11-30-item-ui-revisions.md:57
  evidence: T14 memiliki file `apps/web/src/test/item/ui/`, dan T15 juga mengklaim direktori yang sama. Bagian Ownership mengizinkan FE menulis direktori tes item secara luas, sehingga kepemilikan file baru di direktori itu tumpang tindih antar-task.
  fix: Bagi kepemilikan tes UI berdasarkan file atau subdirektori, atau tetapkan satu task sebagai pemilik direktori bersama.

Coverage: AGENTS.md (baris 1–150); `api.md` dan plan penuh; README bagian BR, AC, abuse cases; rule katalog backend/frontend untuk ID yang dikutip; DESIGN.md untuk DS yang dikutip; potongan sumber kontrak item dan route serta report issuance yang relevan.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa file lain di luar daftar target dan sumber yang ditentukan.

### Dispositions w2

- F1 (high): accepted. AB3, api.md Limit, N3, and T9 now say: the query takes cap + 1 rows; up to the cap the file is sent; above the cap 422 and no file; T9 tests both cases (209c269cd). AB3 is clarified, not changed (README Clarifications).
- F2 (medium): accepted. api.md names both limiters and namespaces; T9 adds a route wiring test; the 429 is a QA black box case because the limiter skips NODE_ENV=test (L190) (209c269cd).
- F3 (medium): accepted. T8 Verification states AC20 for the CSV and the print response, FG and RM (209c269cd).
- F4 (low): accepted. T14 and T15 name their own UI test files; the list test files of N5 belong to T13 (209c269cd).

Candidate lessons: a plan slice and a design slice of one round should each name the other file when a design claim depends on a plan task (w1-F1).
