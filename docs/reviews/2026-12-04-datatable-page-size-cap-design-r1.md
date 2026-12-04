# DESIGN review r1 — paged list take 500 (#694)

Reviewed commit: 939cc0dff
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, `codex exec -s read-only`

Verdict: REVISE
Summary: [Certain] Desain belum mencakup seluruh ringkasan QC issue yang wajib dipertahankan. Aturan indeksnya juga lebih lemah daripada BR5.

Findings:
- id: F1
  severity: medium
  rule: H06
  path: docs/architecture/0026-paged-list-take-500.md:56
  evidence: ADR hanya menyebut `item_count` dan `total_qty` untuk QC issue. Mapper saat ini mengembalikan `issued_qty`, `returned_qty`, `settled_qty`, `outstanding_qty`, dan `item_count` di [issue.service.ts:122](apps/api/src/modules/application/qc/issue/issue.service.ts:122); keempat kuantitas itu dihitung dari item.
  fix: Nyatakan bahwa query ringkas menghitung seluruh agregat QC issue, termasuk `outstanding_qty` sesuai status dan tipe issue, sambil mempertahankan respons yang ada.
- id: F2
  severity: medium
  rule: D02 / BR5
  path: docs/architecture/0026-paged-list-take-500.md:63
  evidence: BR5 meminta query count dan page memakai indeks untuk setiap filter ([plan:62](docs/plans/2026-12-04-datatable-page-size-cap.md:62)). ADR hanya mensyaratkan indeks saat EXPLAIN menunjukkan sequential scan plus sort pada tabel yang berkembang; ini melewatkan sequential scan pada count atau filter tanpa sort.
  fix: Selaraskan aturan indeks dengan BR5, termasuk evaluasi query count dan filter, bukan hanya sequential scan plus sort.

Coverage: Saya membaca AGENTS.md, ADR, Discovery dan Clarifications, seluruh diff tersimpan, rentang kode yang diminta, serta katalog aturan backend dan frontend.
Limitations: Saya tidak menjalankan tes atau EXPLAIN sesuai instruksi review read-only.

## Dispositions

- F1: accepted. ADR §3 now has a QC issue row with every list aggregate of the current mapper.
- F2: accepted. ADR §3 index rule covers page and count queries for each filter, search, and sort; BR5 aligned.

Candidate lessons: none (design wording).
