# DESIGN review r1 — sso-multi-app

Reviewed commit: f650ce5ab · Reviewer: codex (codex-cli 0.169.0) · Model: gpt-6-luna · Effort: high · Transport: cli read-only (`codex exec -s read-only`)

```text
Verdict: REVISE  
Summary: [Certain] Ada satu temuan high yang menghalangi pemberian izin katalog melalui editor Jabatan. Tiga temuan medium lain menyangkut format kode client, race saat izin dipensiunkan, dan daftar key pensiun yang tidak dibatasi.

Findings:
- id: F1
  severity: high
  rule: -
  path: apps/web/src/features/rbac/role/components/permissions-dialog.tsx:41
  evidence: [Certain] Key katalog baru tidak ada di registry statis, sehingga `isValidPermissionKey(key)` membuat `delegable` selalu `false`. `permission-selection.ts:1-2,34,62,74` juga mengambil level dan dependensi dari registry statis. Akibatnya, editor dapat memblokir pemberian key baru dan tidak mengikuti metadata katalog dari API (SSO `api.md:86-87`).
  fix: Tentukan bahwa editor memakai metadata katalog API untuk scope, level, dependensi, dan pemeriksaan delegasi. Tambahkan AC untuk memberi key aktif, auto-add dependensi, serta mencabut key yang menjadi dependensi.
- id: F2
  severity: medium
  rule: -
  path: packages/shared/src/integration/client/client.schema.ts:18-19
  evidence: [Certain] Format kode client mengizinkan underscore. Namun `packages/shared/src/rbac/satellite.ts:3` menolak underscore pada `sso:<code>:access`. Untuk client seperti `my_app`, `appPrefixOf` menghasilkan `null`; token tidak mengirim key katalog dan deteksi sesi BR21 gagal mengenali key tersebut.
  fix: Selaraskan parser key dengan format kode client, atau larang underscore sebelum kode dipakai untuk SSO. Tambahkan AC dengan kode client yang mengandung underscore.
- id: F3
  severity: medium
  rule: D12, D14
  path: docs/modules/sso/data.md:111-113
  evidence: Desain mengunci apply katalog pada baris client, tetapi tidak menetapkan sinkronisasi dengan validasi dan penyimpanan `Role.permissions` (SSO `api.md:87`). Jika role save membaca key saat aktif, lalu apply memensiunkannya sebelum role disimpan, key baru dapat tersimpan meski aturan BR29 hanya mengizinkan key pensiun yang sudah dimiliki Jabatan.
  fix: Tetapkan mekanisme serialisasi atau pemeriksaan versi yang mencakup role save dan catalog apply. Tambahkan AC untuk race saat role save dan retire berjalan bersamaan.
- id: F4
  severity: medium
  rule: D10
  path: docs/modules/sso/ui.md:132,213-214
  evidence: Desain membatasi 200 key aktif, tetapi menyimpan key pensiun selamanya (SSO `data.md:101`) dan memuat semuanya tanpa paging. Upload berulang dengan key berbeda dapat membuat respons katalog dan editor Jabatan tumbuh tanpa batas.
  fix: Batasi jumlah key historis atau rancang paging untuk katalog dan editor. Tambahkan AC untuk mencapai batas tersebut.

Coverage: Diff desain; AGENTS.md, CLAUDE.md, product-context; SSO README, UI, API, data, flow; RBAC UI/API; ADR 0006; PRD row; backend dan frontend rule catalogs serta checklist auth/security; kode registry, skema client, parser satellite, token, role save, permission list, SSO service/dialog, Prisma, editor izin, dan permission scopes.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa jumlah client produksi dengan `sso:drp:access`, jadi prasyarat migrasi A-8 belum dapat diverifikasi.```

## Dispositions (author: claude:opus-5.5)

- F1 (high) — accepted. Checked: `apps/web/src/features/rbac/role/components/permissions-dialog.tsx:41` uses `isValidPermissionKey`; `permission-selection.ts` reads the static levels and dependencies. Fix: BR29 says the editor takes level, dependencies, and the delegation check from the API list; AC52; `ui.md`, `rbac/ui.md`, `flow.md` updated. Lesson L202.
- F2 (medium) — accepted. Checked: `packages/shared/src/integration/client/client.schema.ts:18-19` allows `_`; `packages/shared/src/rbac/satellite.ts:3` allows `[a-z0-9-]`. Fix: BR6 says every access key parser accepts the client code format; AC53; `api.md` manifest section. Lesson L202.
- F3 (medium) — accepted. Checked: the Jabatan save takes `RBAC_GRANT` (`apps/api/src/modules/application/rbac/role/role.service.ts:161`); the design gave the apply only a client row lock. Fix: the apply takes `RBAC_GRANT` first; the save reads the catalog after it (BR28, SOP D14 row, AC54, `data.md`, `flow.md`). Existing lesson L168 covers the rule; no new lesson.
- F4 (medium) — accepted with a rule change. The user decided Q35 (2026-11-20): an upload removes a retired key that no Jabatan holds. BR26, BR28 counts, SOP D11 row, AC55, `data.md`, `ui.md` (preview list "Dihapus"), ADR addendum updated. No lesson: the bound was a business decision, now made.

Candidate lessons: L202 (written). Limitation noted by the reviewer (A-8 production check) stays a Rollout check in `data.md`.
