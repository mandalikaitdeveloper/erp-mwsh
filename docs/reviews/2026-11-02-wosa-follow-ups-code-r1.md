# CODE review chore/wosa-follow-ups, round 1 — wosa follow-ups

Reviewed commit: b87f189c (main checkout, branch chore/wosa-follow-ups) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol (`gpt-6-luna` medium answered BLOCKED first: its batched reads were truncated; the user decided earlier to use sol then) · Effort: medium · Mode: read-only · Scope: `origin/main...b87f189c`, 20 files plus the Postman and lockfile diffs

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Override dependency melintasi major konsumennya; tes regresi dapat lolos meski form menolak quantity berbeda. Guard palet dan dokumentasi UI juga perlu diperbaiki.

Findings:

- id: F1
  severity: medium
  rule: "-"
  path: package.json:23
  evidence: Override memaksa `deepmerge-ts: 8.0.2`. Konsumen `@prisma/config@7.9.1` meminta tepat `7.1.5` dalam bun.lock:420. Lockfile menggantinya dengan major 8. Pin Prisma belum mempertahankan dependency config yang sama.
  fix: Hapus override lintas major. Tangani advisory melalui versi kompatibel atau upgrade konsumen terpisah dengan bukti kompatibilitas.

- id: F2
  severity: medium
  rule: T07, FQ05
  path: apps/web/src/test/purchase/po/po-form-wo-reason.test.ts:21
  evidence: Tes hanya memeriksa ketiadaan issue `override_reason`, tanpa memeriksa `success`. Penolakan quantity berbeda melalui issue `ordered_qty` tetap membuat tes lolos. Pola sama terdapat pada po-editor.test.tsx:265.
  fix: Pada kedua kasus quantity berbeda yang valid, assert `result.success === true`. Pertahankan pemeriksaan issue untuk kasus harga berbeda.

- id: F3
  severity: low
  rule: FU02
  path: apps/web/src/test/arch/palette.arch.test.ts:14
  evidence: Regex melewatkan `text-warning-foreground bg-warning/10` karena mengharuskan background muncul dahulu. Regex juga menandai pasangan valid `bg-warning/10 text-warning hover:bg-warning hover:text-warning-foreground`, meski foreground putih hanya aktif pada background solid.
  fix: Periksa pasangan background dan foreground tanpa bergantung urutan kelas. Bedakan variant seperti `hover:`. Tambahkan kasus positif dan negatif untuk guard.

- id: F4
  severity: low
  rule: "-"
  path: docs/modules/purchase/wo-single-approval/ui.md:32
  evidence: Dokumen menyatakan `"Alasan Override Harga" shows only for a price that differs`. Kode po-line-editor.tsx:338 menampilkan field setiap `isPriceEditing`, termasuk saat harga masih sama. Server juga meminta alasan ketika master price tidak tersedia.
  fix: Jelaskan bahwa field muncul saat edit harga atau terdapat error override. Bedakan kondisi field tampil dari kondisi alasan wajib.

Coverage:

(.github/workflows/sop-gate.yml: 212 lines)  
(apps/api/package.json: 72 lines)  
(apps/web/package.json: 95 lines)  
(apps/web/src/features/forecast/rm/components/work-order-dialog.tsx: 200 lines)  
(apps/web/src/features/purchase/po/components/form/po-line-editor.tsx: 354 lines)  
(apps/web/src/features/purchase/po/components/form/po.form.schema.ts: 91 lines)  
(apps/web/src/features/purchase/po/components/po-detail.tsx: 334 lines)  
(apps/web/src/test/arch/palette.arch.test.ts: 57 lines)  
(apps/web/src/test/purchase/po/components/po-editor.test.tsx: 1962 lines)  
(apps/web/src/test/purchase/po/components/request-correction-dialog.test.tsx: 76 lines)  
(apps/web/src/test/purchase/po/po-form-wo-reason.test.ts: 27 lines)  
(apps/web/src/test/qc/handover/handover-receive-dialog.test.tsx: 134 lines)  
(docs/lessons/L066-prisma-minor-changes-error-meta.md: 29 lines)  
(docs/lessons/README.md: 85 lines)  
(docs/modules/purchase/wo-single-approval/README.md: 199 lines)  
(docs/modules/purchase/wo-single-approval/ui.md: 71 lines)  
(docs/reviews/2026-11-02-wosa-follow-ups-fe-security.md: 46 lines)  
(docs/testing/purchase-wo-single-approval-fe-uit.md: 106 lines)  
(package.json: 47 lines)  
(packages/shared/package.json: 19 lines)

Konteks dibaca: AGENTS.md; .agents/prompt-review.md; .agents/skills/frontend-dev-flow/references/rules.md; .agents/skills/frontend-code-review/SKILL.md; .agents/skills/frontend-security-review/SKILL.md:1–150; .agents/skills/backend-dev-flow/references/rules/owasp.md; docs/conventions/testing-policy.md; docs/DESIGN.md:1–100,190–275; po.service.ts:960–1000; completeness.utils.ts; prisma-errors.ts; po-corrections.ts; po-corrections.test.ts; handover-receive-dialog.tsx; request-correction-dialog.tsx; bagian bun.lock untuk dependency dan konsumen.

Kelima input dibaca penuh: spec.md, files.txt, review.diff, postman.diff, lock.diff.

Cakupan keamanan: idempotency, race, N+1, akses, konfigurasi, kriptografi, injection, desain, autentikasi, integritas, logging, exceptional conditions, properti objek, konsumsi resource, dan API eksternal: tidak ada perubahan terkait ditemukan pada diff. Supply chain: F1. Inventory API: penghapusan item Postman ditinjau. Tenant isolation: n/a.

Limitations: Tanpa git, identitas checkout dan origin/main mengikuti input penulis. Tanpa tes, gate, browser, atau audit ulang sesuai instruksi. Metadata action dan advisory eksternal tidak diverifikasi karena batas sumber. RTK.md tidak ditemukan.
## Disposition (author)

- F1 (medium): accepted. The `deepmerge-ts` 8.0.2 override is removed. `deepmerge-ts` is back at the 7.1.5 that
  `@prisma/config` 7.9.1 pins; the whole Prisma chain in `bun.lock` equals `origin/main`. Every other override stays
  inside the range of each consumer (`seroval` ~1.5.4 for `solid-js` is a devtools-only path: `@tanstack/devtools`,
  `@tanstack/query-devtools`). `bun audit` is 80 → 14 (critical 0, high 7, moderate 7, low 0), not the 13 the commit
  message of 7eac66eb states; the evidence file and L066 carry 14.
- F2 (medium, T07): accepted. `po-form-wo-reason.test.ts` asserts that the whole form parses (`success` and no issue);
  `po-editor.test.tsx` asserts no issue on any `items.0.*` path. Both green.
- F3 (low): accepted. The tint guard reads each class string as a set (order-independent) and compares one variant at a
  time, with six positive and negative cases. RED: with the old classes restored, it names exactly
  `work-order-dialog.tsx` and `po-detail.tsx`; restored after (diff empty). GREEN 10/10.
- F4 (low): accepted. `ui.md` says when the field shows (price edit, or a server override error) and, apart from it,
  when the server and the form ask the reason.

Verification after the fixes: frozen install ✓; `prisma validate` ✓; API gate ✓ (arch 23); API 4367/4367;
migration 172/0 twice (one earlier run timed out the 60 s `beforeAll` of `purchase-index-plans` during GIN
maintenance right after the full API suite, load 16; the file passes alone in 39 s; this branch did not change it
after 9cf714da); web gate ✓ (arch 10, logic 2082); changed UI files 75/75.
