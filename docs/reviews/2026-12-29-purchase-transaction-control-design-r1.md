# DESIGN review r1 — Purchase transaction control (PU3)

- Reviewed commit: c57958d20c
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/purchase/transaction-control/` (README, ui, api, data, flow) and the module index row
- Slices: d1-s1, d1-s2a, d1-s2b, d1-s3
- Result: REVISE: d1-s2a BLOCKED with zero findings (scope too wide; L004 author-side fix: split into s2a1 and s2a2); 2 medium accepted and fixed in 314be4fa38 (d1-s2b-F1 stale-version row, d1-s3-F1 split field mapping)

## Slice d1-s1

Verdict: APPROVED  
Summary: [Certain] Dokumen desain yang diperiksa konsisten pada aturan utama dan layar PU3. Saya tidak menemukan temuan medium atau high yang terbuka.

Findings:
- Tidak ada.

Coverage: `README.md` (tujuan, Codebase findings, izin, BR/AC, abuse cases, coverage); `ui.md` (keputusan layar, alur, permission, field, pesan); bagian terkait di `api.md`, `data.md`, dan `flow.md` untuk sumber field, kontrak, aturan integritas, serta konsistensi. Saya juga memeriksa instruksi review, konteks produk, dan ketentuan desain UI yang disebut dalam slice.

Limitations: Saya tidak memeriksa implementasi PU2 atau komponen kode referensi secara langsung. Review ini terbatas pada desain dan dokumen yang tersedia; tes dan gate tidak dijalankan sesuai instruksi.

## Slice d1-s2a

Verdict: BLOCKED  
Summary: [Certain] Saya belum memeriksa seluruh berkas target dan sumber implementasi yang diwajibkan. Bukti yang tersedia belum cukup untuk menyimpulkan bahwa desain tidak memiliki temuan.

Findings:
- none

Coverage: AGENTS.md, docs/product-context.md, docs/modules/purchase/transaction-control/data.md, docs/modules/purchase/transaction-control/flow.md, .agents/prompt-review.md, dan sebagian backend-dev-flow/references/rules.md serta amend.service.ts.
Limitations: Belum membaca README.md, ui.md, api.md, frontend rule catalog, schema.prisma, migrations, layanan approval/cancel/deleted-draft, kode Recommendation dan purchase-coverage, maupun berkas PU2 yang disebut. Belum dapat memverifikasi klaim constraints, lock order, idempotency, split numbering, dan draft adjustment terhadap sumber tersebut.

## Slice d1-s2b

Verdict: REVISE  
Summary: **[Certain]** Kontrak sudah menetapkan multipart, idempotency, activity log, dan paging worklist. Tabel error mencantumkan stale version untuk operasi return, tetapi kontrak return revisi tidak menerima `expected_version`.

Findings:
- id: d1-s2b-F1
  severity: medium
  rule: H03
  path: docs/modules/purchase/transaction-control/api.md:294
  evidence: Tabel error menyatakan `STALE_PURCHASE_ORDER_VERSION` berlaku untuk “approve, submit, amend, cancel, return”. Namun `POST /:slug/revisions/:revision_slug/return` hanya menerima `reason` dan `idempotency_key` (baris 147); tidak ada `expected_version` yang dapat memicu stale-version error untuk return revisi.
  fix: Sebutkan endpoint return yang dimaksud, atau hapus `return` dari daftar stale-version bila yang dimaksud adalah return revisi.

Coverage: Membaca AGENTS.md, docs/product-context.md, prompt review, backend rule catalog, `api.md` lengkap, serta `data.md`, `ui.md`, dan `docs/modules/purchase/api.md`. Memeriksa kategori permission, act-as, separation of duties, error cases, upload limits, idempotency dan replay, activity log, response compatibility, consumer mapping, serta paging worklist. Membaca route PO untuk pola validasi dan permission worklist.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa seluruh implementasi route, service, shared schema, middleware, atau file PU2; penilaian ini terbatas pada bukti yang dibutuhkan untuk temuan desain.

## Slice d1-s3

Verdict: REVISE  
Summary: [Certain] The split request uses two different line identifier names across the API and data designs. Align the contract before implementation.

Findings:
- id: d1-s3-F1
  severity: medium
  rule: S10
  path: docs/modules/purchase/transaction-control/api.md
  evidence: The Revision classification section defines `split_lines` rows as `{ item_slug, quantity }`, while `docs/modules/purchase/transaction-control/data.md` defines the stored `SPLIT` request as `{ line_slug, quantity }`. The docs do not say the server maps one name to the other.
  fix: Use one field name in both docs, or explicitly document the validated API-to-storage mapping.

Coverage: Read the review prompt’s DESIGN checks and the transaction-control README, flow, API, data, and UI materials available in this session. Checked the split contract, lifecycle and lock descriptions, and stated PU2 dependency.  
Limitations: Some long command output was truncated. I did not independently verify every cited neighboring-module rule or implementation source. No tests, gates, or Git commands were run.
