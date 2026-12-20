# Item S12f — DESIGN review r1

- Reviewed SHA: `493ec9268` (`feature/item-s12f-full-history`)
- Reviewer: `codex:gpt-6-luna`, effort medium (user choice; rule 7 proposes high), `cli` row `codex exec -s read-only`,
  `CODEX_HOME=~/.codex`, detached scratch worktree; `git status --short` empty before and after every run.
- Author: Claude Code `claude-opus-5-5` (orchestrator, doc author).
- Attempt 1 (one slice for the whole S12f design): not a review. The reviewer read part of `AGENTS.md` and the README,
  then hit its turn limit (L557). Its only finding (BR34 readers not listed) is rejected: `flow.md` §6 "Readers after
  S12f" lists each reader, table, and replacement; AC54–AC56 and AC61 test them. The user chose a retry with effort
  medium in three slices.

## Slice A (requirements, ADR 0032) — Verdict: REVISE

Verdict: REVISE  
Summary: [Certain] S12f scope and ADR mostly align. BR34 and AC54 do not cover converted transfer and condition documents, while BR36 omits required migration of the `qc_arrival_sj_document_check` triggers’ names from its ACs.  
Findings:
- id: A1
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:283
  evidence: BR34 requires converted opname **and transfer** screens to read converted documents, and removes LEGACY domain code. AC54 tests only a converted opname route. AC51–AC52 also cover only opnames; no AC tests transfer or condition document conversion/read behavior from BR32.
  fix: Add testable ACs for transfer and condition-document conversion, preserved attachments, and any required screens/read paths. Include LEGACY domain removal and frozen-reader absence in verifiable checks.
- id: A2
  severity: low
  rule: -
  path: docs/modules/item/release/README.md:285
  evidence: BR36 requires renaming `qc_arrival_sj_document_check` **and its triggers**. AC58 checks only `sj_number` data preservation and QC response fields; no AC verifies function or trigger names.
  fix: Add migration AC asserting function and trigger rename, data preservation, and removal of old names.
Coverage: `docs/modules/item/release/README.md`: requested S12f heading, findings heading, Scope row, BR30–BR39, AC48–AC62, AB8–AB10, SOP rows, session assumptions, Ready and SA hand-off; `docs/architecture/0032-item-pre-cutover-history.md` whole; backend rules rows D09, D11–D14, H06, S11.  
Limitations: Read-only review only. Could not verify source code, migrations, or test implementation; not requested in Slice A.
Dispositions:
- A1 (medium): accepted. Added AC63 (transfer conversion), AC64 (condition document and attachments, A7), AC65
  (converted transfer read without frozen-table grants). BR34 LEGACY-code removal and reader absence stay covered by
  AC54, AC55, AC56, AC61 and the arch test of flow.md §6.
- A2 (low): accepted (cheap). Added AC66: no renamed object keeps `sj`, `pj`, or `SURAT_JALAN`; rows equal.

## Slice B (data design against the schema) — Verdict: REVISE

Verdict: REVISE  
Summary: [Certain] Desain belum bisa dibuktikan valid terhadap schema: beberapa tabel dan kolom yang dirujuk pada §9 tidak terbaca di schema slice ini, dan daftar rename §10 melewatkan nama `sj` yang tampak di migration.  
Findings:
- id: B1
  severity: high
  rule: -
  path: docs/modules/item/release/data.md:319
  evidence: §10 menyebut rename `sj_*`, fungsi, dan tiga trigger, tetapi migration juga punya index `qc_incomings_sj_date_idx`, `qc_incomings_sj_number_trgm_idx`, CHECK `qc_incomings_sj_after_receipt_check`, dan trigger `qc_arrival_sj_document_incoming_update`. Daftar rename tidak menyebut semuanya.
  fix: Cantumkan rename index, CHECK, dan trigger tersebut; audit semua hit migration untuk memastikan fungsi dan body trigger memakai nama baru.
- id: B2
  severity: high
  rule: -
  path: docs/modules/item/release/data.md:233
  evidence: §9 menyatakan satu row per `stock_movements` dan menyimpan `condition_document_id` di tabel item baru. Schema yang diminta menunjukkan `ItemStockMovement` mulai di baris 4822, sedangkan `StockMovement` mulai di 1608; sesi review tidak membaca definisi model perintah `sed -n`. Karena itu tipe, nullability, unique, FK, dan CHECK target/source tidak terverifikasi.
  fix: Cocokkan setiap kolom dan constraint §9 dengan definisi model Prisma serta migration S12f; tambahkan aturan konversi bila constraint sumber menolak nilai target.
Coverage: `data.md` §§9–10; hasil `grep -n '^model …'` untuk model yang diminta; hasil `rg -n` untuk CHECK dan seluruh hit `sj_`/`pj_account` pada migrations.  
Limitations: Belum membaca definisi model Prisma satu perintah per model; tidak dapat menilai seluruh tipe, nullability, unique, FK, CHECK, konversi dokumen, control totals, atau kelengkapan rename `pj`.
Dispositions:
- B1 (high): accepted. data.md §10 now lists the indexes `qc_incomings_sj_date_idx`, `qc_incomings_sj_number_trgm_idx`,
  the CHECK `qc_incomings_sj_after_receipt_check`, the PostgreSQL 18 named NOT NULL constraints, the
  `stock_opnames` index and FK, and the Prisma relation `StockOpnamePj` with `Account.stock_opnames_as_pj`. Source: the
  catalog of the `mandalika` clone and `rg` of the migrations. `qc_arrival_sj_document_incoming_update` was already in
  the list; the row now spells each trigger name in full.
- B2 (high): rejected as a design defect; the reviewer states it did not read the model definitions. The author
  checked them (`schema.prisma` `StockMovement`, `FGStock`, `RMStock`) and corrected §9: `source_id` is Int (both
  snapshot tables start at 1), snapshot `qty` and `qty_before` are Decimal (`fg_stocks` Int, `rm_stocks` Decimal),
  `posting_group_id` and the idempotency columns stay nullable as in the source, snapshot `actor` is nullable. Slice B
  runs again in r2 on the new SHA.

## Slice C (flow and readers against the code) — Verdict: BLOCKED (incomplete)

Verdict: BLOCKED
Summary: [Certain] Slice C review incomplete. Batas giliran berhenti sebelum cek semua file dan semua klaim; belum cukup bukti untuk putuskan desain.
Findings:
- id: C1
  severity: medium
  rule: -
  path: docs/modules/item/release/flow.md:1
  evidence: Cek baru mencakup §2, §6, dua fungsi service, dan baru mulai tahap review. Belum dibaca file LEGACY branches, frozen-table allowlist, atau hasil `rg -n "LEGACY"` yang diminta.
  fix: Lanjutkan review seluruh file slice C dan validasi tabel pembaca serta urutan rilis sebelum memberi verdict.
Coverage: `flow.md` §2 dan §6; `stock-document.service.ts` `assertMovementIdsUnused`; `warehouse.service.ts` `assertStockRoleChangeable`.
Limitations: Belum cek opname/transfer branches, allowlist, atau daftar product reader LEGACY. Belum bisa pastikan FK, status/code/message, kelengkapan reader, dan keterbacaan tabel saat migrasi.
Disposition: C1 is not a finding on the design; the reviewer stopped at its turn limit. Slice C runs again in r2,
split into two smaller slices.

## Candidate lessons

- A session keeps the `CODEX_HOME` of its start; after the user changes the Codex account in Orca, the old token
  fails with 401. Launch with the current account home (probe row 2026-12-21).
- Codex `gpt-6-luna` at effort medium stopped before reading its files in 3 of 4 slices (L557 again).
