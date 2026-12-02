# DESIGN review r1 — CSV import from Excel and Google Sheets

Reviewed SHA: 493f501f4
Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch `ctx_7b5467165564`, run `run_8397f6d26352`), detached review worktree
Author: claude:claude-opus-5-5
Targets: `docs/architecture/0024-csv-import-excel-sheets.md`, `docs/plans/2026-12-02-csv-excel-sheets-compat.md` → `## Discovery`, `docs/modules/warehouse/stock-opname/api.md` → Count CSV
`git status --short` before and after the review: clean in both worktrees.

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Saya memeriksa discovery, ADR, API delta, aturan backend/frontend, dan callers pada commit yang diminta. Ada dua temuan desain: batas record setelah transcoding tidak didefinisikan cukup presisi, dan delimiter dipilih dari baris fisik pertama.

Findings:
- id: F1
  severity: medium
  rule: S keamanan upload / batas ukuran
  path: docs/architecture/0024-csv-import-excel-sheets.md:37-38; docs/plans/2026-12-02-csv-excel-sheets-compat.md: AB4
  evidence: AB4 menyebut record 100 KiB after transcoding. csv.ts saat ini menetapkan MAX_CSV_RECORD_BYTES = 100 * 1024 dan csv-parse membatasi buffer byte. Transcoding Windows-1252 ke UTF-8 dapat memperbesar jumlah byte. Dokumen tidak menjelaskan apakah ambang mengukur byte hasil transcoding atau karakter.
  fix: Definisikan unit batas dan tegakkan setelah decode pada buffer UTF-8; tambahkan contoh Windows-1252 yang membesar saat transcoding.
- id: F2
  severity: medium
  rule: -
  path: docs/architecture/0024-csv-import-excel-sheets.md:42-44
  evidence: Pemilihan delimiter menghitung header line pertama. CSV mengizinkan quoted field multiline, sementara parser kini menghitung physical line. Header quoted multiline atau baris kosong sebelum header dapat membuat pemilih delimiter memeriksa baris yang bukan header logis dan memilih separator salah.
  fix: Definisikan header sebagai record CSV pertama dan deteksi delimiter secara quote-aware lintas baris; atau nyatakan dan validasi syarat header satu baris.

Coverage: SHA 493f501f4; AGENTS.md, CLAUDE.md, docs/product-context.md; ADR 0024; Discovery BR1–BR9, AC1–AC17, AB1–AB4, Coverage, Clarifications; Count CSV; parser, upload helper, sanitizer dan ambiguous helper, schema yang disebut, recipe/opname parsing, controllers GetUploadedFile, ParseCSV services, delapan UI paths; backend/frontend rules dan DESIGN DS-M01/DS-N01–N04.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Rekomendasi UI alert, MIME acceptance, dan ZIP guard belum diterapkan sehingga implementasinya belum dapat diperiksa.

## Dispositions

- F1 — accepted. `apps/api/src/lib/csv.ts:4` sets the limit, and the ADR did not name the unit. Fix: ADR §1 "Record limit" states that the limit applies to the re-encoded UTF-8 buffer, with the `€` example (40,000 bytes in Windows-1252 → 120,000 bytes in UTF-8 → 400). No business rule changes; AB4 keeps its wording.
- F2 — accepted. The draft read "the first non-empty line". A quoted header cell with a line break would split the header. Fix: ADR §2 defines the header as the first CSV record, with a quote-aware scan across line breaks. BR1 is unchanged.

Candidate lessons: none. Both findings are design gaps that the review caught before code.
