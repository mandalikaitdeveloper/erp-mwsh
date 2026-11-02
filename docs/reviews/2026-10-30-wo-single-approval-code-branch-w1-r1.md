# CODE review whole branch, slice w1-contract-db — wo-single-approval

Reviewed commit: 2b5da2cb (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: 21 files (packages/shared, apps/api/prisma, config, lib), diff `69ababa8..2b5da2cb`

Earlier attempts of this slice, kept as history and not counted: `gpt-6-luna` medium ×2, both BLOCKED (output truncated, 9 of 21 files read, context unread; user chose luna, then sol after the second BLOCKED).

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice w1 commit `2b5da2cb`. Seluruh 21 file dibaca penuh; hash blob cocok target diff. Satu temuan low pada tes negatif.

Findings:
- id: F1
  severity: low
  rule: T03, T06
  path: packages/shared/src/purchase/po/po.wo-single-approval.schema.test.ts:117
  evidence: Ketiga assertion memakai `{ ...listItem, ... }` tanpa `newListFields`. Setelah T18, payload kehilangan beberapa field wajib. Tes tetap lulus meskipun validasi `no_additional_charges`, struktur `item_extras`, atau enum `amend_choice_changes.field` dilonggarkan. Penolakan dapat berasal dari field lain yang hilang.
  fix: Gunakan baseline `{ ...listItem, ...newListFields }` yang terbukti valid. Ubah satu field per kasus. Assert path issue yang ditargetkan.

Coverage:

Seluruh file slice, dibaca sampai akhir:

- (apps/api/.env.example: 100 lines)
- (apps/api/prisma/migrations/20261028125042_wo_single_approval/migration.sql: 102 lines)
- (apps/api/prisma/schema.prisma: 2601 lines)
- (apps/api/prisma/seed.ts: 525 lines)
- (apps/api/src/config/env.ts: 127 lines)
- (apps/api/src/lib/locks.ts: 18 lines)
- (packages/shared/src/purchase/approval/approval.schema.test.ts: 212 lines)
- (packages/shared/src/purchase/approval/approval.schema.ts: 142 lines)
- (packages/shared/src/purchase/po/amend/amend.schema.test.ts: 98 lines)
- (packages/shared/src/purchase/po/amend/amend.schema.ts: 59 lines)
- (packages/shared/src/purchase/po/candidates/candidates.schema.test.ts: 244 lines)
- (packages/shared/src/purchase/po/candidates/candidates.schema.ts: 136 lines)
- (packages/shared/src/purchase/po/po.schema.test.ts: 1115 lines)
- (packages/shared/src/purchase/po/po.schema.ts: 653 lines)
- (packages/shared/src/purchase/po/po.wo-single-approval.schema.test.ts: 147 lines)
- (packages/shared/src/purchase/po/settings.schema.test.ts: 14 lines)
- (packages/shared/src/purchase/po/settings.schema.ts: 7 lines)
- (packages/shared/src/rbac/permission-dependencies.ts: 173 lines)
- (packages/shared/src/rbac/permission-levels.ts: 187 lines)
- (packages/shared/src/rbac/permissions.test.ts: 322 lines)
- (packages/shared/src/rbac/permissions.ts: 239 lines)

Konteks dibaca:

- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`: penuh.
- `docs/modules/purchase/wo-single-approval/{README,data,flow,api,ui}.md`: penuh.
- `docs/plans/2026-10-28-wo-single-approval.md`: penuh, termasuk tugas, keputusan, ownership, dan ledger.
- `.agents/skills/backend-dev-flow/references/rules.md` serta seluruh `rules/{api,architecture,data,jobs,owasp,security,testing,typescript-code}.md`: penuh.
- `.agents/skills/frontend-dev-flow/references/rules.md`: penuh.
- Keenam `SKILL.md`: backend/frontend code-review, security-review, dan auth; penuh.
- `.agents/prompt-review.md`, `docs/conventions/testing-policy.md`: penuh.
- Diff tersimpan: seluruh 940 baris.
- Record `code-be-s1-r1`, `code-be-r4`, `code-fe-r4`, BE security, dan FE security tanggal **2026-10-28**: penuh.
- Record `code-be-s3-r1`, `code-be-r2`, `code-be-r3`: bagian finding/disposition terkait melalui pencarian.
- Konfirmasi pendukung: migration test penuh; `decision-request.shared.ts` penuh; bulk service baris 151–300; pencarian assertion idempotensi dan charge race.

Coverage (owasp.md):

- Idempotency: not found — submit/approve mewajibkan UUID; ledger menyimpan scope/action/actor, hash, response, dan unique constraint. Skenario retry setelah amend tetap membaca respons pertama.
- Race conditions: not found — trigger deferred mengunci PO sebelum memeriksa konflik biaya. Skenario flag versus charge paralel diperiksa secara statis; advisory lock memakai scope transaksi.
- N+1: not found pada perubahan slice — grant SQL set-based; lock helper satu statement. Bulk service konfirmasi memakai batch. Loop seed sudah ada sebelum perubahan. Helper T09 tetap gap.
- A01 Access control / API1 / API5 / API7: not found pada slice — enam key baru tetap per kategori; grant hanya mengikuti `order` kategori terkait. Tenant n/a menurut S09. Tidak ada URL fetch baru.
- A02 Misconfiguration / API8: not found — flag envalid default `true`, cocok `.env.example`; CORS/header tidak berubah.
- A03 Supply chain: n/a — tidak ada perubahan dependency dalam slice.
- A04 Cryptography: n/a — perubahan slice tidak menyentuh kriptografi atau credential.
- A05 Injection: not found — advisory SQL memakai parameter terikat; grant memakai konstanta; query sort tetap enum.
- A06 Insecure design / API6: not found pada kontrak — bulk dibatasi 1–100, duplikat ditolak; self-publish merupakan keputusan diterima.
- A07 Authentication / API2: n/a — autentikasi dan session tidak berubah dalam slice.
- A08 Data integrity: not found — unique ledger, FK, trigger charge, dan grant idempoten diperiksa; tidak ada perubahan mutasi history.
- A09 Logging and alerting: n/a — slice tidak menambah jalur logging atau alerting. Truncation bulk merupakan risiko low diterima.
- A10 Exceptional conditions: not found pada slice — trigger memakai `check_violation`; respons bulk membedakan hasil lewat discriminated union.
- API3 Object properties: not found — flags boolean; request baru tidak menerima actor, status keputusan, atau computed totals.
- API4 Resource consumption: not found pada tambahan kontrak — bulk maksimal 100; query list tetap memiliki batas `take`. Gap timeout database tidak diubah.
- API9 Inventory: not found pada kontrak — endpoint baru tercantum dalam `api.md`; pembaruan Postman merupakan T16 yang masih terbuka.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal baru.

Limitations: Review statis hanya untuk slice w1, bukan approval seluruh branch atau kesiapan merge. Tes, gate, browser, dan git tidak dijalankan. Hash cocok diff author; identitas commit mengikuti input author. Lifecycle key frontend, seluruh route/401/403, serta caller lock lintas modul menjadi cakupan slice lain. `RTK.md` tidak ditemukan. Tidak ada file diubah.
## Dispositions (author, checked against the code at 2b5da2cb)

Verdict APPROVED, no high or medium finding. The low finding is accepted and fixed.

- F1 (low, T03, T06) — **accepted, confirmed, fixed in `ba1eb8fc`.** `po.wo-single-approval.schema.test.ts:117-123` built its
  wrong-shape cases from `{ ...listItem, ... }`, which lacks the six fields T18 made required. Each case therefore failed for a
  missing field and passed even when its own rule was loosened. Before the fix, with all three rules loosened the old test still
  passed (1 pass). The cases now start from `{ ...listItem, ...newListFields }`, which parses (own test), change one field, and
  assert the issue path of that field. RED proof, one rule loosened at a time in `po.schema.ts` and restored after each run:
  `no_additional_charges` → `z.any()`, `item_extras` entry → optional `wo_open_qty`, `amend_choice_changes.field` →
  `z.string()`; each run fails exactly the matching case (20 pass, 1 fail) and the real schema passes 21/21.
