# CODE review r4 (Amendment S3-B) — branch S3, slice f

- Reviewed SHA: 7fef9ba97
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s3-r4/spec-f.txt

## Reply

```text
Verdict: REVISE  
Summary: Formulir pengiriman masih mengizinkan perubahan Lama Pengiriman pada baris legacy tanpa Tanggal Kirim. Alur BR35 menyatakan perubahan itu harus ditolak, sehingga pengguna dapat mengirim permintaan yang pasti gagal.

Findings:
- id: F1
  severity: medium
  rule: BR35, DS-O03
  path: apps/web/src/features/purchase/tracking/tracking-form.schema.ts:228
  evidence: Validasi hanya memeriksa format transit days; input tetap aktif untuk shipment tersimpan yang `shipped_on`-nya kosong. Flow BR35 menyatakan `transit_days` tetap ditolak pada baris tersebut (`docs/modules/purchase/termin-tracking/flow.md:194`).
  fix: Tolak perubahan `transit_days` ketika shipment tersimpan tidak memiliki `shipped_on`, dan tampilkan alasannya sebelum submit.

Coverage: `/tmp/purchase-termin-tracking-s2s4/code/branch-s3-r4/f.diff`; `docs/modules/purchase/termin-tracking/{README.md,api.md,flow.md,ui.md}`; `docs/plans/2026-12-11-termin-tracking-s2-s3.md`; `docs/conventions/testing-policy.md`; `.agents/skills/frontend-code-review/SKILL.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `docs/DESIGN.md`; `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`; `apps/web/src/features/purchase/tracking/components/{tracking-production-dialog.tsx,tracking-shipment-form-body.tsx}`; `apps/web/src/test/purchase/tracking/{tracking-form.test.ts,tracking-production-dialog.test.tsx,tracking-real-date-picker.test.tsx,tracking-shipment-sheet.test.tsx,tracking.service.test.ts}`
```

## Dispositions

- F1 (medium) accepted: a saved legacy shipment without ship date shows a text instead of the Lama Pengiriman input and never sends transit_days.
