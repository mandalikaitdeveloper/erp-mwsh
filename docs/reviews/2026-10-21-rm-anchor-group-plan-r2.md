# PLAN review r2 — forecast anchor groups

- Reviewed commit: `96eba116bcf9d8feac4060cff1903df3dc0332cd`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Plan pada `96eba116bcf9d8feac4060cff1903df3dc0332cd` masih memiliki empat temuan medium dan satu low. P1 gugur karena perubahan scope; P2–P4 dan P6–P9 tertangani pada level plan, sedangkan P5 masih bermasalah pada urutan verifikasi.

Findings:
- id: P5
  severity: medium
  rule: feature-plan — Verification dan Depends
  path: docs/plans/2026-10-21-rm-anchor-group.md:31
  evidence: T5 menjalankan `anchor-group.service.test.ts`, tetapi file tersebut baru dibuat T6. T6 bergantung pada T5. Verifikasi cleanup tidak dapat dijalankan sesuai urutan task.
  fix: Gabungkan cleanup dengan T6, atau buat tes cleanup mandiri pada T5. Tes harus menyimpan grup, menjalankan reset, lalu membuktikan seluruh grup/items terhapus.

- id: P10
  severity: medium
  rule: T02, H06
  path: docs/plans/2026-10-21-rm-anchor-group.md:36
  evidence: Tidak ada task yang menamai pembaruan `apps/api/src/test/forecast/rm/rm-recommendation-settings.routes.test.ts`. File tersebut mengunci `.length(3)` pada baris 14 dan tiga grup pada baris 65–66 serta 88–89. Setelah TESTER masuk `RmPlanningGroupSchema.options`, endpoint settings menghasilkan empat grup; tes lama gagal.
  fix: Tambahkan file tersebut ke task BE. Perbarui ekspektasi empat grup dan uji GET/PUT TESTER, permission, serta penerapan horizon TESTER pada list dan report.

- id: P11
  severity: medium
  rule: T01, T02
  path: docs/plans/2026-10-21-rm-anchor-group.md:37
  evidence: Verification T11 hanya menyebut status preview. `docs/modules/forecast/anchor-group/flow.md:91` mewajibkan preview mengabaikan override dan tidak menulis. Sementara itu, helper read T9 justru menerapkan override BR10. Preview dapat mengembalikan 200 dengan angka yang salah tanpa menggagalkan verifikasi.
  fix: Tambahkan kasus preview dengan override member dan anchor tersimpan. Buktikan angka preview tetap mengikuti sumber tanpa override, dalam kedua mode, serta tidak mengubah data.

- id: P12
  severity: medium
  rule: flow §6.4, T04
  path: docs/plans/2026-10-21-rm-anchor-group.md:93
  evidence: Environment hanya mencantumkan satu `REDIS_DB` yaitu 3 untuk contract/BE, tanpa membedakan development dan test. `apps/api/src/test/test-environment.ts:28–30` menolak indeks test yang sama dengan development melalui error `Destructive tests require an isolated Redis database`.
  fix: Catat indeks Redis development dan test secara terpisah. Tetapkan satu runner untuk pasangan test DB/Redis, termasuk handoff contract → BE.

- id: P13
  severity: low
  rule: feature-plan — Task rules 1; flow §6.2
  path: docs/plans/2026-10-21-rm-anchor-group.md:30
  evidence: T4 menggabungkan perubahan BE dan FE dengan dua layer skill dalam satu task contract. Skill mensyaratkan satu task per layer/track; flow §6.2 juga menyatakan contract lock tidak menulis `apps/api/src/`.
  fix: Pisahkan kompatibilitas BE dan FE menjadi task prasyarat sebelum perubahan enum. Pertahankan handoff ownership eksplisit dan typecheck kedua aplikasi sebelum contract SHA dicatat.

Coverage: Seluruh plan T1–T16, lima module docs, dan dispositions P1–P9 diperiksa. Cakupan mencakup BR1–BR13, BR5b/BR6a, AC1–AC11 beserta variannya, AB1–AB6, ownership, dependency, contract lock, dan Execution Context. Referensi diperiksa: AGENTS.md, CLAUDE.md, product context, flow §2/§6/§7, feature-plan, katalog BE/FE, dan testing policy. Kode diperiksa meliputi `rm-planning.*`, `recipe-bom.*`, RM read/route/report, Recommendation Settings, shared RM contracts, settings workspace, RM components/navigation/report, sidebar, permission scopes, cleanup, dan environment guard.

Limitations: Tidak menjalankan tes, gate, browser, atau perubahan file sesuai instruksi. Temuan berupa evaluasi plan dan kode saat ini; perilaku implementasi mendatang belum diverifikasi. `RTK.md` tidak ditemukan.
## Dispositions

- P5 accepted: T5 writes its own reset test (`apps/api/src/test/setup.reset.test.ts`): save a group, call `resetDatabase()`, prove no group or item is left.
- P10 accepted: new BE task updates `apps/api/src/test/forecast/rm/rm-recommendation-settings.routes.test.ts` to four groups and tests GET/PUT `TESTER`.
- P11 accepted: T11 adds a preview case with saved member and anchor overrides in both modes; the preview equals the source without overrides and writes nothing.
- P12 accepted: dev `REDIS_DB` 3, test `REDIS_DB` 4. The contract worker and then the be worker use the same slot in turns; the be launch starts only after the contract track settles.
- P13 accepted: T4 splits into T4a (fe compat, contract track writes web lines) and T4b (be compat). Both run before the contract SHA, with both typechecks. The contract track owns these lines until the SHA (flow §6.2 exception recorded in the plan).
