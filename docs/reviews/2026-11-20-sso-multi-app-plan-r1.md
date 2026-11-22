# PLAN review r1 — sso-multi-app

Reviewed commit: 361fa2f4b · Reviewer: codex (codex-cli 0.169.0) · Model: gpt-6-luna · Effort: high · Transport: cli read-only

```text
Verdict: REVISE  
Summary: [Certain] Ada tiga temuan medium: perubahan kontrak setelah lock oleh track BE, satu perintah migrasi yang tidak tersedia dari root, dan belum ada verifikasi API untuk mencegah pemberian izin katalog oleh aktor yang tidak berwenang.

Findings:
- id: F1
  severity: medium
  rule: flow §6.2, §6.3
  path: docs/plans/2026-11-20-sso-multi-app.md:48
  evidence: T9 memberi track BE perubahan pada `packages/shared/src/rbac/` dan `client.schema.ts` setelah T1 menjadi contract lock; T9 bergantung pada T4–T8. Flow §6.2 menyatakan perubahan kontrak setelah lock hanya dilakukan pemilik kontrak dengan SHA baru. Frontend mulai dari SHA T1.
  fix: Pindahkan perubahan kontrak ke tugas ARC sebelum lock, atau rencanakan lock kontrak baru oleh ARC dan jeda FE sampai rebase serta typecheck lolos.

- id: F2
  severity: medium
  rule: feature-plan, Verification
  path: docs/plans/2026-11-20-sso-multi-app.md:40
  evidence: T1 menjalankan `bun run test:migration` tanpa `--cwd apps/api`. Script itu tersedia di `apps/api/package.json`, sedangkan `package.json` root tidak mendefinisikannya.
  fix: Gunakan `bun run --cwd apps/api test:migration` atau jalankan perintah dari direktori `apps/api`.

- id: F3
  severity: medium
  rule: S14, T01, T11
  path: docs/plans/2026-11-20-sso-multi-app.md:47
  evidence: Verifikasi T8 menguji penerimaan key aktif dan penolakan key tidak dikenal atau retired baru; T14 hanya menguji pemblokiran di editor. Tidak ada skenario API yang mengirim key katalog baru ketika aktor tidak memegang izin itu. Pemanggil dapat melewati UI dan mengirim PUT langsung, sementara BR29 mensyaratkan backend menerapkan delegasi.
  fix: Tambahkan verifikasi route/service untuk PUT langsung oleh aktor tanpa izin katalog yang diminta, dan pastikan backend menolaknya.

Coverage: Plan penuh; module README bagian BR6, BR18, BR21–BR30, AC9b, AC25, AC36–AC55, AB11–AB17, SOP decisions, dan klarifikasi 2026-11-20; SSO `api.md`, `data.md`, `flow.md`, `ui.md`; RBAC `ui.md` dan `api.md`; ADR 0006 addendum; flow §5–§6; skill `feature-plan`; katalog aturan backend dan frontend; source parser akses, registry, schema shared, role service, token service, RBAC controller, integration client service/route, fixtures, setup tests, konfigurasi Vitest, serta package scripts.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Review dibatasi pada bukti dokumen, source, dan konfigurasi yang dibaca.```

## Dispositions (author: claude:opus-5.5)

- F1 (medium) — accepted. Checked: flow §6.2 ("After the lock, a contract change goes through the contract owner only … The frontend track pauses until it rebases"); old T9 was a `be` task after the lock. Fix: T9 moves to the `contract` track (Owner ARC, Main executor), runs on the plan branch after the `-be` and `-fe` merges, and records a new contract SHA (N8). T14 must build its rbac test items as fixtures, so T9 breaks no web test (grep: `apps/web/src/test/rbac/permission-scopes.test.ts:72-99`, `permission-scope-panel.test.tsx:71` are the only web hits). T10 and T17 dependencies updated.
- F2 (medium) — accepted. `test:migration` exists only in `apps/api/package.json:28`. Fix: `bun run --cwd apps/api test:migration`.
- F3 (medium) — accepted. `assertPermissionsDelegable` (`apps/api/src/lib/rbac/role-assignment.ts:115-127`) is generic and throws 403; no plan test covered a direct `PUT` with a catalog key. Fix: T8 Verification adds that case.

Candidate lessons: F2 is a known rule (L120: check the package script of each Verification path); missed here for the cwd. No new lesson; recorded here. F1: the plan rule "contract owns the registry until the lock; after that, be owns it" (feature-plan → Ownership rules) conflicts with flow §6.2 when a removal must wait for be code; noted for the next lessons fold.
