# DESIGN+PLAN review r1 — warehouse access scope revision 2026-11-21

- Reviewed commit: `ebf7f75e1`
- Reviewer: Codex CLI 0.169.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only` (user choice 2026-11-21)
- Author: Claude Code (`claude:opus-5-5`)

## Reply

Verdict: REVISE

Summary: [Certain] Revisi membuat panel Gudang memakai pilihan Cakupan dan Level, tetapi rencana masih memetakan AC24 yang mengharuskan pemilihan `warehouse:update` secara langsung. Verifikasi T28 juga menguji skenario berbeda dari AC24.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-20-warehouse-access-scope.md:185
  evidence: T28 memetakan AC24, tetapi verifikasinya menguji `missingPrerequisites("warehouse:update", ["warehouse:read:gfg-sby"])`. AC24 di README:224 justru meminta kasus tanpa kunci baca. UI baru menyatakan pilihan Cakupan dan Level membangun kunci Gudang (`docs/modules/warehouse/access-scope/ui.md:126`); panel itu tidak menyediakan pemilihan `warehouse:update` secara langsung.
  fix: Selaraskan AC24 dan pemetaan T28/T36 dengan panel baru, atau jelaskan jalur UI yang masih memungkinkan pemilihan langsung. Tambahkan verifikasi untuk skenario yang dipilih.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh dokumen modul warehouse access-scope; seluruh plan dan delta revisi, termasuk T25–T44, N9–N13, ownership, Execution Context, serta dua baris ledger terakhir; kode backend, shared RBAC, frontend RBAC dan Warehouse, katalog aturan backend/frontend, DESIGN.md, testing policy, konfigurasi Vitest, dan deklarasi tes yang disebut dalam rencana.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. CodeGraph tidak tersedia karena repositori tidak memiliki indeks; verifikasi UI dan QA langsung tidak dilakukan.
## Dispositions (author)

- F1: accepted. AC24 now uses the path that the panel "Gudang" keeps: Cakupan "Tidak ada akses" plus `purchase:po:local:write` adds `warehouse:read` and shows "Semua gudang". T28 tests AC23, AC24, and the revised BR14 case for the master keys as three cases; T36 names the editor side of AC24; N11 maps BR14 revised to T28. Lesson: no lesson (an AC left on a removed control after a UI change; L178 already asks for a grep of the module README after a rule change).
- Same batch, author: the revision Environment line now records that `flamboyan_whscope_be_test` and `apps/api/.env.test` are missing, with the setup steps before T31.
