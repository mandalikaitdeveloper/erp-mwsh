# Item slice 1 — DESIGN review r1

- Reviewed SHA: 72d5b84e4 (`docs/modules/item/`)
- Reviewer: Codex (Orca 1.4.277 worker, agent `codex`), model `gpt-6-luna`, effort `high`
- Transport: orca, detached review worktree `../items-fg-rm-review`; `git status --short` empty before and after
- Run / dispatch: `run_ab7b984bf050` / `ctx_b5c034397a9c`
- Author: Claude Code (claude-opus-5-5)
- Verdict: **REVISE** (7 medium, 1 low)
- Fix commit: 4f9d03b3c

## Reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Desain memuat konflik dengan D12 dan kekurangan aturan database, izin, serta batas resource yang perlu diperjelas sebelum plan. Saya menemukan delapan temuan pada ketentuan backend dan UI; tidak ada file yang diubah.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/item/data.md:45-46
  evidence: BR6 menyatakan FG memiliki size, tetapi CHECK `items_type_fields_check` hanya mewajibkan `gender IS NOT NULL`; `size_id` tetap nullable dan tidak ada CHECK yang mewajibkannya. Penulisan langsung ke database dapat menyimpan FG tanpa size.
  fix: Tambahkan `size_id IS NOT NULL` pada cabang FG CHECK dan selaraskan kolom/model.
  **Disposition: accepted.** BR6 says an FG item has a size; the FG create schema also requires it (`packages/shared/src/inventory/fg/fg.schema.ts:34`). The FG branch of the CHECK now requires `size_id IS NOT NULL`; the ER label says "required for FG".
- id: F2
  severity: medium
  rule: D12
  path: docs/modules/item/flow.md:20,26
  evidence: Dua editor membaca status ACTIVE, lalu masing-masing mengubahnya menjadi DISCONTINUE dan NEW_LAUNCHING. Guard yang direncanakan hanya memeriksa `deleted_at` dan `type`, sehingga kedua update lolos dan update terakhir menghapus perubahan pertama. Alur juga menyebut count 0 → 404, sedangkan D12 menetapkan state yang salah → 409.
  fix: Nyatakan `expected_version` atau status lama pada conditional write, naikkan version secara atomik, dan gunakan 409 untuk versi/state yang kedaluwarsa.
  **Disposition: accepted.** `items.version` added; edit sends the expected version (409 `STALE_VERSION`); Trash and restore answer 409 `CONFLICT` on a wrong state and 404 only for a missing row; bulk status uses the D14 locked alternative (set-to-value, rows locked in id order). New AC20a and AB6.
- id: F3
  severity: medium
  rule: D09
  path: docs/modules/item/flow.md:53
  evidence: Worker "re-reads each SKU under a row lock" berarti query per baris. Untuk CSV berisi 500 SKU, alur ini dapat menghasilkan 500 pembacaan baris, melanggar larangan query dalam loop.
  fix: Kunci baris yang sudah ada dalam satu query batch dengan urutan stabil, lalu proses batch tanpa query per baris; jelaskan penanganan SKU baru memakai unique constraint.
  **Disposition: accepted.** The worker now runs per batch of 500: one locking select by `sku = ANY(...)` in id order, one find-or-create of categories, one `INSERT … ON CONFLICT (sku) DO NOTHING RETURNING`, one `UPDATE … FROM unnest`. A SKU lost to a parallel writer becomes a row error.
- id: F4
  severity: medium
  rule: S01
  path: docs/modules/item/README.md:153; docs/modules/item/api.md:20
  evidence: Kategori dikecualikan dari `requirePerm` sebagai global lookup. S01 hanya mengizinkan pengecualian untuk route yang terdaftar di `GLOBAL_LOOKUP_READ_ROUTES`; desain tidak meminta penambahan route item-category ke allowlist atau tes 401/200 tanpa permission.
  fix: Masukkan route lookup kategori item ke allowlist dan nyatakan tes S01, atau tetapkan permission untuk route tersebut.
  **Disposition: accepted.** `GLOBAL_LOOKUP_READ_ROUTES` is in `scripts/check-security-quality.ts` (`.agents/skills/backend-dev-flow/references/rules/security.md:40-46`). api.md and README A3 now name the allowlist entry `item/category`, the owner decision (A3 accepted at Ready), and the tests (401; 200 without a permission).
- id: F5
  severity: medium
  rule: S06
  path: docs/modules/item/api.md:16; docs/modules/item/flow.md:51
  evidence: Preview menerima CSV dan mengurai file, tetapi kontrak hanya mencantumkan kemungkinan 413 tanpa batas byte/baris atau pemeriksaan ukuran sebelum parsing. Ini belum menetapkan body limit untuk endpoint upload.
  fix: Tentukan batas ukuran file dan jumlah baris, lalu wajibkan route memeriksa ukuran sebelum parsing.
  **Disposition: accepted.** Preview: `bodyLimit` 5 MiB before parsing, at most 10,000 data rows (as `inventory/rm/import/import.service.ts:26`); 413 `PAYLOAD_TOO_LARGE` in the error table; README SOP row S06. Note: the RM import preview route has no `bodyLimit` today (`inventory/rm/import/import.route.ts:15-20`); out of scope here (BR18).
- id: F6
  severity: medium
  rule: FD02
  path: docs/modules/item/ui.md:129; docs/modules/item/api.md:19
  evidence: UI menampilkan `processed`, `created`, `updated`, `restored`, dan `failed`, sedangkan API hanya menyebut "Job progress and counts" tanpa bentuk atau nama field. Implementasi FE dan BE dapat menghasilkan kontrak yang berbeda.
  fix: Cantumkan skema DTO status import beserta nama field, tipe, dan status job di api.md.
  **Disposition: accepted.** api.md → Import status lists every field and the `state` values.
- id: F7
  severity: medium
  rule: FS01
  path: docs/modules/item/ui.md:29,68; docs/modules/item/api.md:8
  evidence: Baris screen menetapkan permission baca FG Builder sebagai `item:fg:write`, sedangkan pemuatan item edit memanggil GET detail yang memerlukan `item:fg:read`. Pengguna dengan write tanpa read dapat membuka builder tetapi gagal memuat item.
  fix: Tentukan guard builder untuk create dan edit secara terpisah; pastikan edit memiliki read serta write, atau ubah kontrak endpoint agar konsisten dengan keputusan akses.
  **Disposition: accepted.** Builder guard: create needs `item:fg:write`; edit (with `id`) needs `item:fg:read` and `item:fg:write`.
- id: F8
  severity: low
  rule: DS-W05
  path: docs/modules/item/ui.md:64
  evidence: Empty state hanya memberi headline. DS-W05 juga meminta deskripsi singkat dan tindakan saat pengguna dapat bertindak; daftar kosong dapat menawarkan Tambah.
  fix: Tambahkan deskripsi dan tindakan Tambah untuk empty state yang dapat ditindaklanjuti.
  **Disposition: accepted (cheap).** Empty state now has a description and the Tambah action for a user with write.

Extra (from Coverage): the reviewer read `docs/architecture/0013-list-offset-window.md`; the docs named `0013-list-window.md`. **Accepted:** every reference now names the real file.

Coverage and OWASP block: see the reviewer reply in Orca run `run_ab7b984bf050` (Coverage listed AGENTS.md, CLAUDE.md, product-context, all five module docs, both rule catalogs, DESIGN.md, OWASP catalog, and every named source file; OWASP rows: found F2 (races), F3 (N+1), F4 (A01), F5 (API4); the rest not found or n/a with reasons).

Limitations (reviewer): docs and named sources only; no tests run; local database counts not re-verified.

## Candidate lessons

- A design that adds an S01 global lookup must name the `GLOBAL_LOOKUP_READ_ROUTES` entry and the owner decision, not only "global lookup". (Check whether an existing lesson covers it before adding one.)
- A design that adds an upload endpoint names the byte and row limits (S06) in api.md.

## Round 2 (reviewed SHA 8be66abeb, delta `git diff 72d5b84e4..8be66abeb -- docs/modules/item`)

- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `high`; dispatch `ctx_b36bcfea5102`; review worktree clean before and after
- Verdict: **REVISE** (2 medium, 1 low). F1–F3, F5–F8, and the ADR file name: fixed (reviewer).
- F4 (medium, S01, `api.md:20`): the owner decision for the allowlist entry must be recorded in a plan (`rules/security.md:43-44`). **Disposition: accepted.** No plan exists at the DESIGN stage; api.md now says plan 1 records it in its task row and Execution Context, and the PLAN review checks it.
- F9 (medium, D14, `flow.md:29,57-60`): lock, check, and write must run in one transaction. **Disposition: accepted.** Bulk status: one transaction; import: one transaction per batch, a failed batch rolls back as a whole.
- F10 (low, D09, `flow.md:59-61`): category step ordered after the insert. **Disposition: accepted.** Steps renumbered: categories before the insert and update.

## Round 3 (reviewed SHA 81b606a51, delta `git diff 8be66abeb..81b606a51 -- docs/modules/item`)

- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `high`; dispatch `ctx_b3a713ef5b1d`; review worktree clean before and after
- Verdict: **APPROVED**, no findings. F4 (design names plan 1 as the record of the S01 owner decision), F9, F10: fixed.
- DESIGN loop closed at round 3 of 5. Open for PLAN review: plan 1 must record the `item/category` allowlist decision (S01).
