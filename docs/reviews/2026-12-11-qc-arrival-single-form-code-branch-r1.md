# CODE review branch r1 — qc-arrival-single-form

Reviewed commit: b9a3fb302 (feature/qc-arrival-single-form, base acc7bc61d) · Reviewer: codex gpt-6-luna, effort medium · cli reviewer row, 4 slices (W1 contract lock, W2 shared, W3 post-merge delta, W4 integration + OWASP)

## Slice W1

```text
Verdict: REVISE  
Summary: [Certain] Ada satu masalah pada urutan migrasi: pre-check gagal setelah DDL sudah dijalankan. [Certain] Definisi data juga menyebut satu migrasi, sementara implementasi memakai dua.

Findings:
- id: F1
  severity: medium
  rule: D01
  path: apps/api/prisma/migrations/20261211090000_shipment_arrival_note_po_remark/migration.sql:6
  evidence: Migrasi menambahkan kolom, tabel, FK, dan CHECK pada baris 6–25 sebelum pre-check pada baris 28 dan seterusnya. Jika pre-check menemukan tanggal penerimaan sebelum tanggal kirim, migrasi berhenti setelah DDL dijalankan. Pada deploy ulang, DDL tersebut dapat gagal karena objeknya sudah ada.
  fix: Jalankan pre-check sebelum DDL, atau bungkus seluruh migrasi dalam transaksi yang memastikan kegagalan pre-check membatalkan DDL.
- id: F2
  severity: low
  rule: D01
  path: docs/modules/purchase/shipment-arrival/data.md:35
  evidence: Dokumen menyatakan “one SQL migration”, tetapi implementasi memakai migrasi `20261211090000` dan `20261211090100`. Rencana T4 juga mensyaratkan data SQL steps 1–4 dalam migrasi yang sama.
  fix: Satukan perubahan target CHECK ke migrasi pertama, atau perbarui dokumen dan rencana agar sesuai dengan dua migrasi.

Coverage: AGENTS.md; .agents/skills/backend-dev-flow/references/rules.md; .agents/skills/frontend-dev-flow/references/rules.md; .agents/skills/backend-dev-flow/references/rules/owasp.md; apps/api/prisma/schema.prisma; apps/api/prisma/migrations/20261211090000_shipment_arrival_note_po_remark/migration.sql; apps/api/prisma/migrations/20261211090100_tracking_change_target_remark/migration.sql; apps/api/src/test/migration/shipment-arrival.migration.test.ts; docs/modules/purchase/shipment-arrival/data.md; docs/plans/2026-12-11-qc-arrival-single-form.md.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak memeriksa isi basis data produksi atau menjalankan migrasi pada klon produksi.
```

## Slice W2

```text
Verdict: APPROVED
Summary: [Certain] Kontrak bersama yang ditinjau selaras dengan `api.md`: field, batas input, objek strict, remark, dan penghapusan skema arrival sesuai. Field response yang dipakai web berasal dari skema `@erp/shared`; tidak ditemukan salinan skema wire lokal.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `docs/modules/purchase/shipment-arrival/api.md`; `packages/shared/src/purchase/tracking/tracking.schema.ts`; `packages/shared/src/purchase/tracking/tracking.schema.test.ts`; `packages/shared/src/qc/incoming/incoming.schema.ts`; `packages/shared/src/qc/incoming/incoming.schema.test.ts`; pencarian pemakaian kontrak di `apps/web/src/features/purchase/tracking` dan `apps/web/src/features/qc`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa OWASP karena berlaku untuk slice W4.
```

## Slice W3

```text
Verdict: APPROVED
Summary: [Certain] HEAD cocok dengan `b9a3fb302`. Delta menghapus `reason` dari payload shipment; `note` menggantikannya, sedangkan `reason` produksi tetap digunakan.

Findings:
- Tidak ada.

Coverage: AGENTS.md; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/owasp.md`; diff post-merge yang ditentukan; `packages/shared/src/purchase/tracking/tracking.schema.ts`; `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`; `apps/web/src/features/purchase/tracking/use.tracking.ts`; `apps/web/src/features/purchase/tracking/components/tracking-change-item.tsx`; `apps/web/src/features/purchase/tracking/components/tracking-production-dialog.tsx`; hasil pencarian `reason` pada modul tracking dan schema bersama. Integritas: idempotensi, race, dan N+1 tidak terdampak oleh delta ini.
Limitations: Tidak membaca seluruh branch atau dokumen modul dan rencana. Tidak menjalankan tes atau gate, sesuai instruksi.
```

## Slice W4

```text
Verdict: REVISE  
Summary: [Certain] Web dan API cocok pada nama part multipart, field payload, permission checks, replay, dan error handling yang diperiksa. Dokumentasi API menyebut kode konflik `STALE_REVISION`, tetapi server mengembalikan `STALE_VERSION`.

Findings:
- id: F1
  severity: low
  rule: H06
  path: docs/modules/purchase/shipment-arrival/api.md:48
  evidence: Bagian “Conflicts” menyebut `STALE_REVISION`; API melempar `PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION` di `tracking.service.ts:410`, dan caller web mengenali `STALE_VERSION`.
  fix: Ganti `STALE_REVISION` menjadi `STALE_VERSION` di dokumentasi API.

Coverage: AGENTS.md; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/owasp.md`; `apps/web/src/features/purchase/tracking/tracking.service.ts`; `apps/web/src/features/purchase/tracking/use.tracking.ts`; `apps/web/src/features/purchase/tracking/tracking-access.ts`; `apps/api/src/modules/application/purchase/tracking/tracking.route.ts`; `tracking.controller.ts`; `tracking.shared.ts`; `tracking.service.ts`; `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`; `incoming-receive-dialog.tsx`; `apps/web/src/features/qc/incoming/use.incoming.ts`; `apps/api/src/modules/application/qc/incoming/incoming.service.ts`; `incoming-arrival.shared.ts`; `apps/web/src/features/purchase/tracking/tracking-form-errors.ts`; `tracking-document-delete-dialog.tsx`; `docs/modules/purchase/shipment-arrival/api.md`; `docs/reviews/2026-12-11-qc-arrival-single-form-be-security.md`; `docs/reviews/2026-12-11-qc-arrival-single-form-fe-security.md`.

OWASP report block:

- Idempotency: not found; checked shipment payload and file hashing, replay lookup, keys, and web resend behavior.
- Race conditions: not found; checked PO → shipment → incoming locks, conditional version checks, and transaction placement.
- N+1: not found; hand-reviewed the selected read/write paths; no per-row API or database call found.
- A01 Access control / API1 / API5 / API7: found; reviewed route and service grants plus UI gates. Prior BE security review records accepted attachment risks.
- A02 Misconfiguration / API8: not found; prior BE security review found no configuration changes.
- A03 Supply chain: n/a; no dependency changes.
- A04 Cryptography: n/a; no credential or cryptographic configuration changes.
- A05 Injection: not found; no user-supplied URL, raw SQL, or HTML rendering path found in reviewed changes.
- A06 Insecure design / API6: not found; checked upload limits, state checks, and replay flow.
- A07 Authentication / API2: not found; routes use authenticated request identity; no authentication flow changes.
- A08 Data integrity: found; prior BE security review records accepted attachment changes that do not increment shipment revision.
- A09 Logging and alerting: not found; checked mutation handlers and prior BE review. No alerting rule exists to assess.
- A10 Exceptional conditions: not found; checked mapped field errors and documented stable API error codes.
- API3 Object properties: not found; web uses shared request DTOs; server maps response DTOs.
- API4 Resource consumption: not found; multipart and payload limits are present. Prior BE review records accepted object-storage orphan risk after a crash.
- API9 Inventory: not found; no debug or documentation route changes were identified.
- API10 Third-party APIs: n/a; reviewed paths add no third-party API consumption.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. OWASP untuk cakupan branch merujuk bukti security review yang sudah ada; saya tidak mengulang audit seluruh subsistem di luar slice W4.
```

## Dispositions

- W1-F1 medium: accepted; the pre-check moves before the DDL (migration not deployed beyond track DBs); fix dispatch to ARC.
- W1-F2 low: accepted; data.md names the two migrations (6b5ee1b61).
- W2, W3: APPROVED.
- W4-F1 low: accepted; api.md says `STALE_VERSION` (6b5ee1b61).

# Round 2 — reviewed commit bd9c67590 (delta b9a3fb302..bd9c67590)

```text
Verdict: APPROVED  
Summary: [Certain] Commit cocok dengan `bd9c67590`. W1-F1, W1-F2, dan W4-F1 sudah diperbaiki; delta tidak menunjukkan defect baru. Pada migrasi, blok pre-check dipindahkan sebelum DDL; pernyataan SQL lainnya tetap sama.

Findings:
- Tidak ada.

Coverage: `docs/reviews/2026-12-11-qc-arrival-single-form-code-branch-r1.md`; delta `apps/api/prisma/migrations/20261211090000_shipment_arrival_note_po_remark/migration.sql`; delta `apps/api/src/test/migration/shipment-arrival.migration.test.ts`; delta `docs/modules/purchase/shipment-arrival/data.md`; delta `docs/modules/purchase/shipment-arrival/api.md`.

Limitations: Tes dan gate tidak dijalankan, sesuai instruksi.
```

CODE branch loop closed: APPROVED at bd9c67590 (2 rounds, cap 5).

## Round 3 — reviewed commit f396b3e98 (delta bd9c67590..f396b3e98, QA fixes Q5, Q4, Q2)

```text
Verdict: APPROVED

Summary: [Certain] Ketiga perbaikan sesuai dengan temuannya. Perbaikan Q5 mempertahankan “Periksa Data” untuk membaca shipment, dan mencegah pembacaan lama ditampilkan saat sheet dibuka lagi.

Findings:
- Tidak ada.

Coverage: `apps/api/src/lib/s3.ts`; `apps/api/src/test/lib/s3.test.ts`; `apps/api/src/test/me/signature/signature.service.test.ts`; `apps/api/src/test/migration/shipment-arrival.migration.test.ts`; `apps/web/src/features/purchase/tracking/tracking.queries.ts`; `apps/web/src/features/purchase/tracking/use.tracking.ts`; `apps/web/src/test/purchase/tracking/use.tracking.test.tsx`; `.agents/skills/frontend-dev-flow/references/rules.md`; `docs/modules/purchase/tracking/ui.md`.

Limitations: Saya tidak menjalankan tes, sesuai instruksi.
```
