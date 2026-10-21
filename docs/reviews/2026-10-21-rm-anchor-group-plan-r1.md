# PLAN review r1 — forecast anchor groups

- Reviewed commit: `1157870170e4a1b7753b98d5d8a5e9d97cb886fc`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5
- Note: superseded by a scope change (user, 2026-10-21 11:30 WIB: anchor groups also in `RM_ENGINE` mode). Findings stay valid input for the revised plan.

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Plan pada `1157870170e4a1b7753b98d5d8a5e9d97cb886fc` masih memiliki celah integrasi demand, contract lock, wiring UI, ownership, dan verifikasi. Urutan kontrak → FE benar; plan belum siap dieksekusi.

Findings:
- id: P1
  severity: high
  rule: BR7, L007
  path: docs/plans/2026-10-21-rm-anchor-group.md:47
  evidence: N3 menempatkan langkah baru setelah `loadBomProjection`. Namun `recipe-bom.shared.ts:92` sudah mengalokasikan stok FG; hasilnya hanya menyimpan demand net pada baris 96–109. Tidak ada task untuk menyediakan penggantian gross demand sebelum alokasi. Contoh: forecast 0, OUTLET_USAGE 100, stok FG 40, multiplier resep 1 harus menghasilkan kebutuhan member 60.
  fix: Tetapkan hook atau helper untuk memasukkan OUTLET_USAGE sebelum alokasi stok. Daftarkan file, owner, dan tes integrasi skenario tersebut; tes perkalian AC2 saja belum membuktikan BR7.

- id: P2
  severity: medium
  rule: BR9, BR11, AC6
  path: docs/plans/2026-10-21-rm-anchor-group.md:47
  evidence: Langkah “after loadBomProjection” tidak menjangkau anchor tanpa resep. `rm-planning.source.shared.ts:44–56` hanya mengambil resep untuk `rmIds`, lalu langsung return bila kosong. Pada detail atau pencarian yang hanya memilih anchor tanpa resep, member FG tidak masuk projection.
  fix: Rencanakan perluasan dependency anchor → seluruh member sebelum early return dan projection. Tambahkan verifikasi anchor-only untuk detail, pencarian, pagination, dan report; hasil harus sama dengan pembacaan seluruh grup.

- id: P3
  severity: medium
  rule: H07, FU07, flow §6.2
  path: docs/plans/2026-10-21-rm-anchor-group.md:27
  evidence: T2 menambah `TESTER`, tetapi `use.recommendation-settings.ts:13–17` memiliki `Record<RmPlanningGroupDTO, string>` yang hanya berisi tiga grup. File tersebut tidak tercantum pada task FE. Perluasan enum membuat pemetaan tidak lengkap sebelum contract lock; Verification T2 juga tidak mencantumkan typecheck kedua aplikasi yang diwajibkan flow §6.2.
  fix: Tambahkan prasyarat kompatibilitas pemetaan label dengan satu owner. Pastikan API dan web typecheck lulus sebelum mencatat contract SHA, tanpa memulai konsumen fitur sebelum kontrak tersedia.

- id: P4
  severity: medium
  rule: FA01, feature-plan task rules
  path: docs/plans/2026-10-21-rm-anchor-group.md:36
  evidence: T11 membuat section dan memperbarui sidebar serta section state, tetapi tidak memasukkan `settings-page.tsx`. File tersebut memilih panel secara eksplisit pada baris 35–50; section baru akan menghasilkan `null` pada kedua cabang engine.
  fix: Tambahkan `apps/web/src/features/forecast/settings/components/settings-page.tsx` ke T11. Verifikasi panel anchor terpasang pada engine MODEL dan PERCENTAGE, termasuk deep link.

- id: P5
  severity: medium
  rule: flow §6.3, T04
  path: docs/plans/2026-10-21-rm-anchor-group.md:58
  evidence: Ownership BE tidak mencakup `apps/api/src/test/setup.ts`. Model item memakai FK RM `onDelete: Restrict`, sedangkan `resetDatabase()` langsung menghapus `rawMaterial` pada `setup.ts:66`. Residu grup dapat menggagalkan preload/cleanup suite; tidak ada task untuk urutan delete baru.
  fix: Tetapkan BE sebagai satu owner `setup.ts`. Tambahkan penghapusan grup/items sebelum RM, lalu verifikasi reset dengan grup yang masih tersimpan.

- id: P6
  severity: medium
  rule: L007, T01
  path: docs/plans/2026-10-21-rm-anchor-group.md:31
  evidence: T6 menyebut BR9 dan BR13 pada Rules, tetapi Verification hanya menyebut AC3, AC5a, dan AC7. Tidak ada pemeriksaan eksplisit untuk kontribusi anchor dari FG nonmember, maupun perubahan konfigurasi yang langsung berlaku sambil mempertahankan saved overrides dan Work Orders.
  fix: Tambahkan pemetaan BR → tes. Untuk BR9, uji kontribusi member dan nonmember bersamaan. Untuk BR13, ubah konfigurasi lalu buktikan hasil read berubah, sementara override dan Work Order tetap bernilai sama.

- id: P7
  severity: medium
  rule: FQ01, feature-plan Verification
  path: docs/plans/2026-10-21-rm-anchor-group.md:35
  evidence: Filter T10 `src/test/forecast/settings/anchor-group` tidak cocok dengan file hook `src/test/forecast/settings/use.anchor-group.test.tsx`. Jadi command tersebut tidak memverifikasi invalidation hook yang dijanjikan. T10–T11 juga belum menamai verifikasi query factory serta form schema/converter baru.
  fix: Cantumkan path hook secara eksplisit pada command. Tambahkan verifikasi query keys, form-boundary conversion, dan validasi schema, beserta file tes yang dimiliki FE.

- id: P8
  severity: medium
  rule: D13, testing-policy — Prisma migrations
  path: docs/plans/2026-10-21-rm-anchor-group.md:26
  evidence: T1 menjalankan `test:migration`, tetapi seluruh plan tidak menambahkan tes migration untuk CHECK baru, partial unique anchor, unique RM, cascade, atau Restrict. Suite yang ada membaca migration tertentu, misalnya `rm-recommendation-settings.test.ts:9–12`; suite tidak otomatis menguji constraint migration baru.
  fix: Tambahkan task tes migration khusus dan owner yang boleh menulis `apps/api/src/test/migration/`. Buktikan constraint melalui SQL yang melewati validasi service, serta perilaku cascade/Restrict.

- id: P9
  severity: low
  rule: feature-plan — Rules column
  path: docs/plans/2026-10-21-rm-anchor-group.md:31
  evidence: T6 mencantumkan `N1–N3` sebagai Rules, padahal N3 tidak ada dalam katalog; N1/N2 juga merupakan checker arsitektur. T12 memakai placeholder `DS-xxx`, bukan ID aturan tertentu.
  fix: Pisahkan referensi catatan menjadi “see N1–N3”. Ganti placeholder dengan ID katalog yang berlaku.

Coverage: Seluruh plan, lima dokumen anchor-group, index Forecast, dan review DESIGN r5 dibaca. Diperiksa BR1–BR13 termasuk BR5b/BR6a, AC1–AC11, AB1–AB6, dependency, ownership, contract lock, dan Execution Context. Referensi mencakup AGENTS.md, CLAUDE.md, product context, flow §2/§6/§7, feature-plan, L007, katalog backend/frontend, serta checklist review/security/auth. Kode terkait diperiksa: `rm-planning.*`, kedua `recipe-bom.*`, RM route/read, recommendation-settings, shared RM schemas, settings workspace, Recommendation components/navigation, sidebar, permission scopes, dan test setup.


## Dispositions

P1–P9 accepted. Fixes go into the plan revision after the RM_ENGINE scope decision.
