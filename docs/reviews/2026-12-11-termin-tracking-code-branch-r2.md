# CODE review r2 (delta) — whole branch — termin-tracking S1

- Reviewed SHA: 6459d00d6 (delta from d4fe55b89)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium

```text
Verdict: REVISE
Summary: [Certain] Temuan w2 F1 dan w4 F1 sudah diperbaiki. Temuan w3 F1 masih berlaku: batas angka masih menerima nilai di ambang yang dapat kehilangan satu sen sebelum validasi.

Findings:
- id: F1
  severity: medium
  rule: S12
  path: packages/shared/src/purchase/po/po.schema.ts:322
  evidence: Batas `MAX_SAFE_INTEGER / 100` dan pemeriksaan `Number.isSafeInteger(Math.round(value * 100))` tidak memastikan angka asli tetap utuh. Nilai `90071992547409.91` dapat dibulatkan JavaScript menjadi `90071992547409.9`, lalu lolos batas dan pemeriksaan sen aman; tes baru mengharapkan nilai itu diterima.
  fix: Tolak jalur angka pada rentang yang tidak dapat membedakan input sen sebelum parsing, atau wajibkan nominal string untuk rentang tersebut. Ubah tes agar nilai yang kehilangan presisi ditolak.

Coverage: Membuka `packages/shared/src/purchase/po/payment/payment-allocation.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`, `apps/web/src/features/purchase/po/use.po.ts`, `apps/web/src/test/purchase/po/use.po.test.tsx`, `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/web/src/features/purchase/po/payment-preview.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, `docs/reviews/2026-12-11-termin-tracking-code-branch-r1.md`, aturan D07/S12/FS12, dan `/tmp/purchase-termin-tracking/code-branch-r2/delta.diff`.

Limitations: Tidak menjalankan tes, sesuai instruksi. `team:whoami` gagal karena `origin/main` tidak terjangkau; beberapa perintah Git berikutnya juga tidak dapat membuat cache sistem di sandbox.```

## Dispositions

- F1 (medium, S12) — accepted. A JSON number is already rounded before the schema sees it, so the number path needs a bound where every cent is a distinct double: below 1e13 the spacing of doubles is under 0.002. Bound the number path to values below 1e13 (exclusive) with whole cents; larger amounts come as a decimal string. Tests: 90071992547409.91 and 10000000000000 as numbers are refused; 9999999999999.99 as a number and 90071992547409.91 as a string are accepted.
