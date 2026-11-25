# PLAN review r1 — rounding primitives guard (#435)

- Reviewed commit: `fc489e93c`
- Reviewer: Codex CLI via Orca worker (`codex:gpt-6-luna`, effort `high`), detached review worktree `rounding-guard-review`; `git status --short` empty before and after
- Stage: PLAN (Standard: combined DESIGN+PLAN), round 1
- Dispatch: `ctx_03b6da756f53` (run `run_ddd0798453de`)

## Reply

Verdict: REVISE
Summary: [Certain] Satu celah cakupan BR10 membuat migrasi validator dan verifikasi T9 belum lengkap. Pemeriksaan yang diwajibkan selesai; tidak ada file yang diubah.

Findings:
- id: F1
  severity: medium
  rule: BR10 / AGENTS.md §Coding guidelines 3 (DRY)
  path: docs/plans/2026-11-25-rounding-primitives-guard.md:56
  evidence: T9 hanya menamai enam schema, tetapi validator aktif masih memakai helper lokal di `packages/shared/src/qc/incoming/incoming.schema.ts:31,38`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:50,121`, dan `packages/shared/src/purchase/po/po.schema.ts:55-65`. N5 memerintahkan penggantian setiap helper lokal, tetapi task T9 tidak mengubah file-file tersebut. Verifikasi `rg ... toFixed ...` menyatakan hasil hanya `lib/decimal.ts`, padahal saat ini hasil juga mencakup validator tersebut dan snapshot kompatibilitas `packages/shared/src/purchase/po/compat-*/`; klaim itu tidak membuktikan BR10 kecuali inventarisasi cakupan serta pengecualian snapshot dijelaskan.
  fix: Tambahkan validator aktif yang tertinggal ke T9 dan pertahankan batas desimal serta pesan masing-masing. Tentukan secara eksplisit apakah snapshot `compat-*` termasuk BR10, lalu ubah verifikasi agar menguji validator yang diwajibkan, bukan mengklaim semua `.toFixed()` hanya berada di satu file.

  Disposition: **accepted**. `rg -n "hasTwoDecimals" packages/shared/src` confirms the three active files. T9 now lists nine schema files; N5 names each helper with `path:line`; BR10 and ADR 0016 §8 exclude the frozen `compat-*` snapshots ("Never edit", `compat-main/po.schema.frozen.ts:1-2`); the T9 Verification excludes `compat-*` and checks that those folders have no diff.

Coverage: Saya membaca AGENTS.md, CLAUDE.md, product-context, ADR 0016, seluruh plan, rules D07 dan rules umum, serta testing-policy. Saya memeriksa file sumber yang ditentukan, keenam schema T9 beserta percentage.schema, aturan konvensi dan tes R012; pencarian `Math.`/`.toFixed()` pada purchase menunjukkan satu site yang perlu exempt: `purchase/tracking/tracking.shared.ts:48`. `test-parallel.ts` menerima path sebagai scoped serial run, sesuai perintah verifikasi.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi review. Isi langsung GitHub #435 tidak dibuka; batasan issue yang diberikan dalam task digunakan sebagai sumber.

## Candidate lessons

- An inventory of copied helpers from one `grep` term (`hasMaxDecimals`) missed the variant name (`hasTwoDecimals`). Grep every variant name and the body pattern (`toFixed(`) before a plan lists the files of a DRY move.
