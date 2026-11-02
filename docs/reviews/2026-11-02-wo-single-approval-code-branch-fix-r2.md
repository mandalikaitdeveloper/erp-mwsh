# CODE review whole branch, round 2 fix-only — wo-single-approval

Reviewed commit: ba1eb8fc (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: fix diff `2b5da2cb..ba1eb8fc`, 15 files (round 1 reviewed 2b5da2cb in 9 slices)

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Delapan finding fixed; w6b F1 partly, tersisa low pada pesan setelah pengguna memperbaiki pilihan. Tidak ditemukan high/medium terbuka atau regresi baru. Seluruh 15 file dibaca penuh; hash blob cocok supplied diff.

Round-1 status:
- w1 F1: fixed — `packages/shared/src/purchase/po/po.wo-single-approval.schema.test.ts:120–144`: baseline valid, satu perubahan per kasus, assertion path issue spesifik.
- w4 F1: fixed — `apps/api/src/test/purchase/po/po.charge-choices.test.ts:176–212`: kedua pasangan konflik diuji; satu commit, alasan kegagalan, dan invariant DB diperiksa.
- w4 F2: fixed — `apps/api/src/test/purchase/po/po.completeness-gate.test.ts:121–126`: alasan dikosongkan setelah fixture, diverifikasi null, kemudian submit berhasil.
- w4 F3: fixed — `apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:378–417`: error barrier disimpan; holder dilepas dan kedua operasi ditunggu sebelum error diteruskan.
- w5 F1: fixed — `apps/api/src/test/purchase/po/po.publish-races.test.ts:103–129` dan `apps/api/src/test/suppliers/supplier-category-lock.fixture.ts:59–74`: writer ditunggu sebelum error barrier keluar.
- w5 F2: fixed — `apps/api/src/test/purchase/po/po.decision.routes.test.ts:378–391`: akun berbeda, Role sama, code `PURCHASE_APPROVAL_HIERARCHY` diperiksa; cleanup akun memakai `finally`.
- w6b F1: partly — `apps/web/src/features/purchase/po/components/form/po-editor.tsx:287–292`: daftar prop kosong membersihkan notes; perubahan switch lokal belum membersihkannya. Lihat F1.
- w6b F2: fixed — alias dipakai pada `po-form-payload.ts:5`, `po-charges-editor.tsx:12`, dan `po-editor.tsx:28`, dalam folder `apps/web/src/features/purchase/po/components/form/`.
- w8 F1: fixed — kedua tes komponen mock hooks. Dua file `.integration.test.tsx` mempertahankan lifecycle AC18, alasan AC36, pemetaan AC35, serta error BR5/BR11.

Findings:
- id: F1
  severity: low
  rule: FF06, FU04
  path: apps/web/src/features/purchase/po/components/form/po-editor.tsx:287
  evidence: [Certain] Effect bergantung pada `missingKey` dari `initial`, bukan nilai switch. Buka editor dengan `completeness_missing: ["vat", "charges"]`, tanpa charge; aktifkan kedua switch. Pesan kekurangan tetap tampil karena `POChargesEditor` hanya memanggil `setValue` pada flags (`po-charges-editor.tsx:30–32`). Tes baru baris 110–128 mengganti prop; tidak menguji perbaikan pilihan pengguna. Klaim disposition bahwa save membangun ulang notes juga tidak berlaku pada respons sukses: handler langsung menjalankan notifikasi dan `onSaved`.
  fix: Bersihkan pesan terkait ketika pilihan lokal memenuhi kekurangan tersebut. Tambahkan tes klik kedua switch dengan prop tetap. Pertahankan pemetaan error server berikutnya.

Coverage:

- (apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts: 574 lines)
- (apps/api/src/test/purchase/po/po.charge-choices.test.ts: 537 lines)
- (apps/api/src/test/purchase/po/po.completeness-gate.test.ts: 229 lines)
- (apps/api/src/test/purchase/po/po.decision.routes.test.ts: 414 lines)
- (apps/api/src/test/purchase/po/po.publish-races.test.ts: 263 lines)
- (apps/api/src/test/suppliers/supplier-category-lock.fixture.ts: 77 lines)
- (apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx: 78 lines)
- (apps/web/src/features/purchase/po/components/form/po-editor.tsx: 380 lines)
- (apps/web/src/features/purchase/po/components/form/po-form-payload.ts: 83 lines)
- (apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.integration.test.tsx: 122 lines)
- (apps/web/src/test/purchase/po/components/po-editor.wo-single-approval.test.tsx: 147 lines)
- (apps/web/src/test/purchase/po/components/submit-dialog.integration.test.tsx: 127 lines)
- (apps/web/src/test/purchase/po/components/submit-dialog.test.tsx: 133 lines)
- (apps/web/src/test/purchase/po/fixtures.ts: 141 lines)
- (packages/shared/src/purchase/po/po.wo-single-approval.schema.test.ts: 166 lines)

Konteks dibaca:

- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`.
- Seluruh `docs/modules/purchase/wo-single-approval/{README,data,flow,api,ui}.md`.
- Seluruh `docs/plans/2026-10-28-wo-single-approval.md`.
- Keenam record `docs/reviews/2026-10-30-wo-single-approval-code-branch-{w1,w4,w5,w6,w6b,w8}-r1.md`, termasuk dispositions.
- `docs/conventions/testing-policy.md`, `.agents/prompt-review.md`.
- `.agents/skills/backend-dev-flow/references/rules.md`, `rules/testing.md`, `rules/data.md`.
- `.agents/skills/frontend-dev-flow/references/rules.md`.
- `.agents/skills/{backend-code-review,frontend-code-review}/SKILL.md`.
- Kedua review input: manifest 15 file dan seluruh diff 1.011 baris.
- Konfirmasi pendukung: migration `20261028125042_wo_single_approval/migration.sql`; `po-editor-drawer.tsx`; `charge-flag-switches.tsx`; `submit-dialog.tsx`; `use.po-decision-key.test.tsx`; `vitest.ui.config.ts`.
- Konfirmasi terarah: `po-detail.tsx:60–145,300–334`; `use.po.ts:35–80,380–410`.

Limitations: Review statis fix-only untuk `ba1eb8fc`; identitas commit mengikuti input author. Tes, gates, browser, dan git tidak dijalankan. RED/GREEN mengikuti record author. `RTK.md` tidak ditemukan. Tidak ada file diubah. Verdict bukan bukti kesiapan merge atau deploy.
## Dispositions (author, checked against the code at ba1eb8fc)

Verdict APPROVED: no high or medium finding open. Eight round-1 findings fixed; w6b F1 partly, closed by F1 below.

- F1 (low, FF06, FU04) — **accepted, confirmed, fixed (committed together with this record).**
  `po-editor.tsx` built the incomplete-form messages only from the server list, so turning on "Non-PPN" or "Tanpa biaya
  tambahan" left the matching message on screen; the switches only `setValue` the flags (`po-charges-editor.tsx:30-32`). The
  reviewer also showed that the round-1 disposition of w6b F1 was wrong to say that save rebuilds the notes; that text is
  corrected in the w6b record.
  Fix: the editor keeps the raw gate keys that have no field of their own and derives the messages at render, dropping a key
  the current choices answer (`answeredByChoice` in `po-incomplete.ts`: `charges` by the flag or any charge row, `vat` by the
  flag or an `INPUT_VAT` charge; any other key stays until the server answers). Turning a switch off again brings the message
  back, because the PO is incomplete again.
  Tests first: "turning on the matching switch removes only the message of that key" and "turning the switch off again brings the
  message back" failed (the `<li>` stayed), then passed. RED proof of the rule: with `answeredByChoice` never answering `vat`,
  both tests fail (2 fail, 8 pass); restored, 10/10. Unit tests for `answeredByChoice` in `po-incomplete.test.ts` (3 cases).
  Verification: web gate 0 error, logic 2078/2078; `test:ui` 1300/1300 (175 files).
