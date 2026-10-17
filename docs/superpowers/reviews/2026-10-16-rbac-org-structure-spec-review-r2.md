# RBAC org structure — spec review round 2

Reviewed commit: 7502fbc3 (spec content from 82cf0018)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Aturan delegasi membatasi permission biasa, tetapi belum jelas mencegah aktor non-system menetapkan Jabatan system. Karena Jabatan system punya daftar permission kosong dan melewati pemeriksaan key, aturan ini dapat memberi akses penuh.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:267
  evidence: Endpoint `/accounts/:id/role` hanya merujuk “Aturan hasil #108” dan aturan delegasi di §8 mensyaratkan semua permission Jabatan tujuan dimiliki aktor (baris 274–277). Jabatan system memiliki `permissions: []` (§4 baris 159; §5 baris 196), sedangkan `is_system` memberi akses penuh tanpa pemeriksaan key (§8 baris 295–296; `apps/api/src/middleware/permission.ts:10-18`). Maka aktor non-system dengan `system:account:assign` dapat lolos pemeriksaan daftar permission kosong dan menetapkan Account ke Jabatan system, kecuali aturan #108 melarang kasus itu; larangan tersebut tidak dinyatakan di spec.
  fix: Nyatakan bahwa hanya aktor system yang boleh menetapkan Account ke Jabatan system, atau tulis guard ekuivalen dari #108 secara eksplisit. Tambahkan uji 403 untuk aktor non-system yang menetapkan Jabatan system dan uji 200 untuk aktor system.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`, SOP backend/frontend, testing policy, `docs/DESIGN.md`, checklist skill review/security/type-safety/RBAC yang relevan, spec §§1–14, dan disposisi ronde 1. Memeriksa kode auth dan middleware permission yang relevan. Commit `7502fbc3` hanya menambahkan catatan review ronde 1; versi spec yang diperiksa berasal dari perubahan pada `82cf0018`.
Limitations: Tahap SPEC tidak memiliki plan. Saya tidak memeriksa dump production atau isi issue GitHub #108; konteks yang tersedia hanya ringkasan pengguna dan rujukan spec. Saya tidak menjalankan test atau gate.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 high — delegation subset check passes for a system Role (empty permissions) | Accepted | Verified: spec §5 seeds system Roles with `permissions: []`, and `requirePerm` bypasses on `is_system` (`apps/api/src/middleware/permission.ts`). Spec §8 now states the assign protection rules from #108 explicitly and orders them before the delegation check; §10 adds the tests. Commit 03bb9735. |
