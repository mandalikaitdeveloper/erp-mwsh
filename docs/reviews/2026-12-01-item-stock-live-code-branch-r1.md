# CODE branch review r1 — item stock live (records delta)

Reviewed SHA: bccd194a4 (feature/live-stock) · Delta: a8585777c..bccd194a4 (the T19 records commit: 5 skill and reference files, 5 lessons, module docs, the parent README, ADR 0023, the ADR index, product-context, PRD, Postman) · Reviewer: codex:gpt-6-luna, effort high (Orca workers, 2 slices, detached review worktree) · Author: claude:opus-5-5 · Round: 1
Scope note: the contract, be, and fe code were reviewed per track and approved (code-be-r2 at 30d6487c3, code-fe-r3 at f4abd2566); both tracks merged without conflict, so this branch round covers the records delta only.
Review worktree `git status --short` before and after: clean.

| Slice | Dispatch | Files | Verdict |
|---|---|---|---|
| a | ctx_4064d745cd0f | `.agents/` skills and references, lessons L388–L392 | REVISE |
| b | ctx_83a32c866acb | module docs, parent README, ADR 0023, ADR index, product-context, PRD, Postman | REVISE |

## Findings

- id: Bb-F1
  severity: high
  path: docs/modules/warehouse/item-stock-live/README.md:45-51
  evidence: Bagian Exists menyebut period_month pada balance dan movement, indeks bulanan, algoritme membuka bulan, exact-month reads, serta request adjust dengan period_month. Bertentangan dengan ADR 0023.
  fix: Ganti bagian Exists dengan skema, pembacaan, dan writer live dari kode pada commit ini.
  disposition: accepted with a clarification. The section is the discovery record of the code before the change (`Discovery on feature/live-stock at 1b53ef7c9`); rewriting it would lose the history the design cites. The heading is now "Exists (before this change)" with a note, and an "After the change" paragraph names the live schema, ledger, reads, and adjust with links to data.md, api.md, and flow.md.

- id: Bb-F2
  severity: medium
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:3475,3866
  evidence: Deskripsi adjust FG dan RM masih menyatakan period_month adalah bulan ini atau enam bulan sebelumnya dan STOCK_INSUFFICIENT terjadi ketika saldo bulanan turun di bawah nol.
  fix: Hapus klaim batas bulan dan jelaskan STOCK_INSUFFICIENT berdasarkan saldo live.
  disposition: accepted. Both descriptions now say "400 STOCK_INSUFFICIENT when the live GOOD balance would go below 0" and keep "A `period_month` field answers 422".

- id: Ba-F1
  severity: medium
  path: .agents/skills/orchestrator/references/worker-spec.md:11
  evidence: The line asks every fe spec with UI work to quote the frontend-design checklist and name reference files, without saying whether the whole checklist is quoted or which references are named.
  fix: State that the spec quotes the checklist and names only the reference files that apply to the UI being built.
  disposition: accepted. The line reads "quote the whole `frontend-design` Checklist and name the reference sections that its screens use (L390)".

- id: Ba-F2
  severity: low
  path: .agents/skills/backend-database/SKILL.md:136
  evidence: The rule names a REPEATABLE READ read-only transaction but no Prisma pattern for the isolation level or read-only mode.
  fix: Add a pointer to the approved Prisma pattern.
  disposition: accepted. A second line names `isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead`, `SET TRANSACTION READ ONLY` first, and the examples `ITEM_STOCK_READ_TX` and `beginItemStockRead`.

Candidate lessons: Bb-F1 — a records task that sets a discovery-based README to implemented must label its "before" findings; L360 and the module-documentation records rules hold the nearest rule. No new lesson.
