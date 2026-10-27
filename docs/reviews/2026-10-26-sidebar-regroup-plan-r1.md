# Sidebar regroup — PLAN review round 1

- Reviewed commit: `a3867b3a`
- Plan: `docs/plans/2026-10-26-sidebar-regroup.md`
- Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Verifikasi T1 memiliki penghalang dari fixture tes yang sudah ada. Instruksi mengenai permission branch juga menghasilkan dua perilaku berbeda.

Findings:
- id: F1
  severity: medium
  rule: FQ04, FQ05
  path: docs/plans/2026-10-26-sidebar-regroup.md:97
  evidence: N2 membatasi perubahan tes permission pada path. Namun, `apps/web/src/test/layout/sidebar.permissions.test.ts:555` memakai `canFrom([PERMISSIONS.user.read], true)`, lalu mengharapkan Integrasi API tersembunyi. Parameter `true` selalu meloloskan permission (`:20`), sehingga assertion tersebut gagal dengan filter yang dipertahankan. Verifikasi hijau T1 tidak dapat dipenuhi dengan batasan N2.
  fix: Izinkan koreksi fixture Integrasi API dalam T1. Gunakan pengguna tanpa bypass untuk kasus diberikan dan ditolak. Pertahankan assertion, serta uji bypass secara terpisah.

- id: F2
  severity: medium
  rule: FS01
  path: docs/plans/2026-10-26-sidebar-regroup.md:52
  evidence: Rencana mewajibkan setiap item mempertahankan `perm`, sekaligus mewajibkan union permission anak. Keduanya berbeda pada branch FG (`apps/web/src/components/layout/sidebar.config.ts:196`): branch memakai `fgRead` dan `fgStockRead`, sedangkan Import Stok FG memakai `fgStockWrite` (`:218`). Pengguna dengan `fgStockWrite` saja tetap kehilangan menu jika predicate dipertahankan, tetapi mendapat menu jika union diterapkan.
  fix: Tetapkan satu aturan eksplisit untuk branch FG dan RM. Nyatakan apakah predicate lama dipertahankan atau dinormalisasi. Tambahkan verifikasi pengguna stock-write-only sesuai keputusan tersebut.

Coverage: Seluruh plan; `AGENTS.md`, `CLAUDE.md`, dan `docs/product-context.md`; ketiga file implementasi sidebar yang diminta; kelima file tes yang diminta. Diperiksa pula caller settings dan mobile shell, ownership, dependency, REQUIRED SKILL, Verification, permission item berpindah, Rekomendasi, active-path, flyout, dan mobile sheet. Aturan FS01, FQ04, FQ05, FU01; checklist frontend-code-review/frontend-auth; discovery §5; testing-policy; serta bagian sidebar, layout, dan aksesibilitas DESIGN diperiksa.

Limitations: Review statis tahap PLAN pada commit a3867b3a. Tidak ada file diubah atau tes, gate, maupun browser dijalankan. Sumber pendukung Cleverence tidak dapat diakses.

## Dispositions

- F1 — **rejected.** The `true` on `sidebar.permissions.test.ts:555` is the third argument of
  `filterSidebarGroups`, not of `canFrom`. The call is
  `filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.user.read]), true)`: `canFrom` gets
  its default `isSuperAdmin = false` (`:17`), and `true` is `fgForecastActive`
  (`apps/web/src/components/layout/sidebar.config.ts:748-751`). The user without
  `system:integration:read` is not a bypass user, so the assertion holds and N2 does not block T1.
- F2 — **accepted.** N1 described a union rule that the current tree does not follow: the FG
  branch gates on `inventory:fg:read` / `inventory:fg-stock:read` (`sidebar.config.ts:196`)
  while its child Import Stok FG needs `inventory:fg-stock:write` (`:218`). Fix: every branch
  keeps its current `perm` list unchanged (the only edit is the Issuance branch dropping
  `inventory:issuance-channel:manage`, which no remaining child needs). T1 adds a
  `inventory:fg-stock:write`-only check: the user sees the same items as before the regroup
  (no Inventory group).
- Author addition (not a reviewer finding): the "Affected" findings line listed only part of the
  placement tests. It now also names the Outlet, Jenis Biaya PO, and Stok Outlet placement tests.
