# CODE review r1 — track be (T7–T11)

Reviewed SHA: f7b6adb21 on `bugfix/csv-excel-sheets-compat-be` (diff `2026a8d07..f7b6adb21`, 20 code files in 4 slices of 5)
Reviewer: codex:gpt-6-luna, effort medium, Orca workers in the detached review worktree, a new session per slice
Builder: claude:haiku
`git status --short` of the review worktree before and after: clean.

Slice runs:
- S1 (csv.ts, csv.test.ts, get.file.ts, get.file.test.ts, import-parse.shared.ts): `ctx_6dff8e081012` → REVISE.
- S2 (four import.route.ts, count-csv.utils.ts): `ctx_145e03110ce5` returned the template line "Verdict: APPROVED | REVISE | BLOCKED" (no verdict, not an approval); retry with a smaller reading list `ctx_bcf0c075c0a3` → REVISE.
- S3 (recipe preview and routes tests, FG tests, RM issuance compat test): `ctx_293570e41188` → BLOCKED (out of context, nothing read); retry with a smaller reading list `ctx_722dec189dd4` → APPROVED.
- S4 (RM tests, fragrance and supplier tests, count service test): `ctx_e72a88a995e7` → BLOCKED with no reason; retry `ctx_537f9d172dcd` → APPROVED.

## S1 — reply (verbatim)

Verdict: REVISE
Summary: [Certain] Review found a source-row regression in forecast recipe imports with blank lines; the recipe parser derives row numbers from filtered records. Other requested CSV compatibility checks were inspected.

Findings:
- id: F1
  severity: medium
  rule: E01
  path: apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts:50
  evidence: Input header on physical line 1, blank line 2, and data on line 3 → skip_empty_lines removes the blank record and flatMap assigns row_number 2; downstream validation reports the wrong source line.
  fix: Preserve physical source line numbers while parsing recipe records, including skipped blank lines and quoted multiline records.

Coverage: Read AGENTS.md, ADR 0024, plan T7–T11 and amendment, rule catalog, backend review/security skills, testing policy, full requested source and test files, and slice diff. Checked A08, delimiter/encoding/BOM behavior, source row tracking, upload MIME/signature/error codes, and existing parser callers.
Limitations: Did not run tests as instructed; no other findings identified.

## S2 (retry) — reply (verbatim)

Verdict: REVISE
Summary: [Certain] Empat route menambahkan bodyLimit konsisten dengan batas upload dan error terstruktur. [Likely] Stock opname menghitung baris dan mengambil header melalui delimiter/default ParseCSV, sehingga validasi CSV Excel dengan titik koma dapat menolak file yang sesuai desain.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/src/modules/application/warehouse/stock-opname/count/count-csv.utils.ts:53
  evidence: parseCountCsv tetap memakai ParseCSV tanpa delimiter keluaran decoder/detector. Skenario: pengguna mengunggah CSV stock-opname hasil Excel dengan pemisah titik koma; seluruh baris terbaca sebagai satu sel dan header ditolak walau desain mensyaratkan deteksi delimiter.
  fix: Pakai helper decode/delimiter CSV bersama untuk ParseCSV pada count parser.

Coverage: Meninjau ADR 0024 §1–§5, rule S06/S19/S22/E01/E04/A08/T01/T02, diff dan isi kelima file slice.
Limitations: Tidak memeriksa test, file di luar slice, atau menjalankan test sesuai instruksi.

## S3 (retry) — reply (verbatim)

Verdict: APPROVED
Summary: Saya meninjau lima file tes pada commit f7b6adb21 dan tidak menemukan temuan dalam cakupan slice ini.
Findings: none
Coverage: ADR 0024 §§1–5, rule rows S06/S19/S22/E01/E04/A08/T01/T02, dan diff semua file tes yang ditugaskan.
Limitations: Tidak menjalankan tes sesuai instruksi; peninjauan dibatasi pada test slice.

## S4 (retry) — reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Slice S4 contains focused route and service regression coverage; I found no actionable issue in the changed tests. Findings: none.
Coverage: Reviewed AGENTS.md, ADR 0024, plan context and changed files.
Limitations: No tests run as instructed.

## Dispositions

- S1-F1 — accepted (medium), fixed on this branch. It is not a regression of this branch: the same `skip_empty_lines: true` and `row_number: index + 2` exist at `7e39c6787` (`import-parse.shared.ts:29`, `:51`). The function is in this change, the fix is small, and the repo practice is no deferred follow-up. Fix: the recipe parser reports the physical line of each record start (blank lines, CRLF, and quoted multiline cells counted), with tests.
- S2-F1 — rejected. `parseCountCsv` calls `ParseCSV`, and `ParseCSV` itself decodes and detects the delimiter: `apps/api/src/lib/csv.ts:50` (`DecodeCsv(buffer)`) and `:57` (`delimiter: DetectCsvDelimiter(text)`). The test `apps/api/src/test/warehouse/stock-opname/count.service.test.ts:278` ("2,5 in a semicolon file is 2.5 (AC13)") uploads a `;` file with the header `code;name;entity_type;counted_qty` and passes (T9: 213 pass; orchestrator rerun).

Candidate lessons: an Orca CODE reviewer with the full reading list ran out of context on a 5-file test slice, and another returned the template verdict line; a short reading list (ADR sections and rule rows by grep) fixed both. Check against L333 before writing a new lesson.
