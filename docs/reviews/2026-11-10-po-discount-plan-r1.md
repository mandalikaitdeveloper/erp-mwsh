# Review: po-discount — PLAN r1

- Reviewed commit: `966b03851fe7e4050ba963fd56efb09d2e9ca596`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/plans/2026-11-10-po-discount-deduction.md` + `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Plan ini mencakup alur hitung utama, pemilik file, dan urutan kontrak sebelum frontend. Ada celah pada skill wajib T3, pemetaan verifikasi BR10, dan verifikasi contoh Postman yang diwajibkan API docs.

Findings:
- id: F1
  severity: medium
  rule: feature-plan — REQUIRED SKILL
  path: docs/plans/2026-11-10-po-discount-deduction.md:30
  evidence: T3 mengubah enum dan schema `@erp/shared`, tetapi menetapkan `backend-module`, yang layer map backend khusus untuk scaffold modul baru. Ini bukan modul baru; T3 juga tidak menetapkan skill testing untuk kontrak.
  fix: Ganti dengan skill yang sesuai untuk perubahan kontrak di modul yang ada dan tambahkan `backend-testing` untuk TDD kontrak.

- id: F2
  severity: medium
  rule: PLAN-coverage
  path: docs/plans/2026-11-10-po-discount-deduction.md:31
  evidence: README BR10 mensyaratkan diskon tetap bertentangan dengan `no_additional_charges = true` (README.md:118). Tidak ada Verification task yang menyebut BR10 atau skenario tersebut, meski BR9 dan BR11 yang berstatus “implemented (kept)” dipetakan ke verifikasi.
  fix: Tambahkan pemeriksaan BR10 ke Verification task yang menguji charge choices, misalnya T5.

- id: F3
  severity: medium
  rule: feature-plan — Verification
  path: docs/plans/2026-11-10-po-discount-deduction.md:40
  evidence: API docs mewajibkan satu contoh request diskon untuk setiap PO writer yang berubah (api.md:33–34). `postman:validate` hanya mem-parse JSON lalu berhenti (`apps/api/scripts/sync-postman.ts:24–28`), sehingga tidak membuktikan contoh tersebut ada.
  fix: Nyatakan pemeriksaan manual atau tambahkan validasi yang memastikan tiap PO writer yang berubah memiliki contoh request diskon.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, prompt review, seluruh plan, module docs README/data/api/ui, testing policy, DESIGN.md, backend dan frontend rule catalogs serta layer maps. Saya memeriksa code path kalkulasi, writer dan lifecycle PO, amend, master charge category, seed, shared schemas, serta pembaca dan preview UI yang dirujuk oleh plan.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan hanya mencakup commit `966b03851fe7e4050ba963fd56efb09d2e9ca596`; perilaku implementasi belum diverifikasi dengan eksekusi.

## Dispositions

- F1: accepted. `.agents/skills/backend-dev-flow/SKILL.md:51-55`: `backend-module` is the new-module
  scaffold; a contract change in an existing module is step B' and D. T3 now names
  `backend-endpoint` and `backend-testing`.
- F2: accepted. T5 Verification names BR10 with its error code.
- F3: accepted. Checked `apps/api/scripts/sync-postman.ts:20-28`: the script only parses JSON. T13
  Verification adds a count of the `(discount)` example requests and a read by the orchestrator.
