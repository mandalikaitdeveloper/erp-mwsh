# PLAN review r3 — forecast anchor groups

- Reviewed commit: `ac74c254540cbc6eb527eba01b4fb2968cf5b995`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Commit `ac74c254540cbc6eb527eba01b4fb2968cf5b995` masih memiliki tiga temuan medium dan satu low. P11–P12 tertangani; P5, P10, dan P13 belum sepenuhnya tertutup.

Findings:
- id: P5
  severity: medium
  rule: feature-plan — Ownership rules; flow §6.5
  path: docs/plans/2026-10-21-rm-anchor-group.md:68
  evidence: T5 kini membuat tes mandiri `apps/api/src/test/setup.reset.test.ts` (baris 32), sehingga dependency lama teratasi. Namun file tersebut tidak masuk `May write` BE ataupun track lain. Worker tidak dapat menyelesaikan T5 dalam batas ownership.
  fix: Tambahkan file tes reset ke `May write` BE dan prompt dispatch T5.

- id: P10
  severity: medium
  rule: T02; L007
  path: docs/plans/2026-10-21-rm-anchor-group.md:31
  evidence: T4b menambahkan empat grup serta GET/PUT TESTER, tetapi belum menamai verifikasi penerapan horizon TESTER pada list/report. Tes horizon saat ini masih memakai FFO dan FP_LOCAL (`apps/api/src/test/forecast/rm/rm-recommendation-settings.routes.test.ts:110`). T10 juga belum menyebut skenario horizon TESTER tersimpan mengalahkan query.
  fix: Tambahkan kasus menyimpan horizon TESTER berbeda dari query. Buktikan list dan report memakai `need_horizon` serta `open_po_months` tersimpan, dalam kedua mode.

- id: P13
  severity: low
  rule: feature-plan — Task rules 1; flow §6.2
  path: docs/plans/2026-10-21-rm-anchor-group.md:72
  evidence: T4a/T4b sudah dipisah, tetapi keduanya tetap track `contract`. T4b menulis `apps/api/src/`, sedangkan flow §6.2 menyatakan “The lock writes nothing under apps/api/src/”. Plan mencatat pengecualian tanpa mencatat keputusan user yang mengesahkannya.
  fix: Jadikan kompatibilitas task prasyarat track BE/FE sebelum perluasan enum, dengan handoff ownership eksplisit; atau catat persetujuan user atas pengecualian tersebut.

- id: P14
  severity: medium
  rule: feature-plan — Verification dan Depends
  path: docs/plans/2026-10-21-rm-anchor-group.md:38
  evidence: T11 menguji preview melalui route, tetapi hanya bergantung pada T10. Controller, route, dan mount `/anchor-groups` baru tersedia melalui T7. Dependency T10→T9→T6 tidak mencakup T7; urutan yang sah menurut tabel dapat menjalankan T11 sebelum mount tersedia, menghasilkan 404 untuk kasus preview 200.
  fix: Tambahkan T7 sebagai dependency T11.

Coverage: AGENTS.md, CLAUDE.md, product context, flow §2/§6/§7, feature-plan, katalog BE/FE, testing policy, dan L007 diperiksa. Seluruh lima module docs, plan, serta review r1/r2 dibaca. Pemetaan BR1–BR13, AC1–AC11 beserta varian, AB1–AB6, dependency, ownership, kontrak, dan environment diperiksa. Kode terkait mencakup RM planning source/scope/read/report/mutation/snapshot, recipe BOM, RM route/read, Recommendation Settings dan tesnya, shared RM schemas, settings workspace, komponen Recommendation, navigation, sidebar, permission scopes, dan cleanup.


## Dispositions

- P5 accepted: `apps/api/src/test/setup.reset.test.ts` added to the be `May write` row.
- P10 accepted: T10 adds a case: a saved `TESTER` horizon and open-PO months that differ from the query win in the list and the report, in both modes.
- P13 low, accepted risk: the T4a/T4b compat edits stay in the contract track, so both typechecks pass at the contract SHA (an enum value breaks the exhaustive label map otherwise). The exception is recorded in the plan; no behavior or route is added under `apps/api/src/`.
- P14 accepted: T11 depends on T7 and T10.
