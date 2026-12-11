# CODE review r2 (delta) — track fe — termin-tracking S1

- Reviewed SHA: ac07eae01 (delta from e468a8b5a)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium; slices fe1, fe2

## Slice fe1

```text
Verdict: REVISE
Summary: [Certain] Temuan fe1 F1 dan F2 serta fe2a F1 dan F2 sudah diperbaiki. Tes pratinjau AC1–AC4 sudah ditambahkan, tetapi tes perubahan payload sebelum pengiriman pertama belum benar-benar mengubah payload dalam dialog yang sama.

Findings:
- id: F1
  severity: medium
  rule: FS10
  path: apps/web/src/test/purchase/po/components/record-payment-dialog.key.test.tsx:66
  evidence: Tes mengirim payload `2.000`, melepas dialog, lalu membuka dialog baru dengan payload `1.500`. Ini membuktikan kunci baru per dialog, bukan perubahan payload sebelum pengiriman pertama dalam dialog yang sama.
  fix: Ubah payload pada dialog yang sama sebelum pengiriman pertama, lalu tegaskan kunci yang dikirim sesuai payload akhir. Pertahankan tes perubahan payload setelah kegagalan pasti.

Coverage: `apps/web/src/features/purchase/po/use.po.ts`; `apps/web/src/test/purchase/po/use.po.test.tsx`; `apps/web/src/features/purchase/po/components/payment/payment-document-fields.tsx`; `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`; `apps/web/src/features/purchase/po/components/term-documents/term-document-dropzone.tsx`; `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx`; `apps/web/src/test/purchase/po/components/record-payment-dialog.key.test.tsx`; delta `/tmp/purchase-termin-tracking/code-fe-r2/fe1.diff`; review r1 dan aturan frontend.

Limitations: Tes tidak dijalankan sesuai instruksi. Pemeriksaan dibatasi pada delta fe1 dan berkas terkait temuan fe2 yang tercantum pada review sebelumnya.```

## Slice fe2

```text
Verdict: APPROVED  
Summary: [Certain] Temuan fe2a F1–F2 dan fe2b F1–F2 sudah diperbaiki. Delta tidak menambah defect berdasarkan file yang diperiksa.

Findings:
- None.

Coverage: `apps/web/src/features/purchase/po/components/payment/payment-document-fields.tsx`; `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`; `apps/web/src/features/purchase/po/components/term-documents/term-document-dropzone.tsx`; `apps/web/src/features/purchase/po/use.po.ts`; `apps/web/src/test/purchase/po/use.po.test.tsx`; `apps/web/src/test/purchase/po/components/record-payment-dialog.key.test.tsx`; `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx`; `.agents/skills/frontend-dev-flow/references/rules.md`; catatan review putaran pertama di worktree Purchase-Flow.

Limitations: Tes tidak dijalankan sesuai instruksi. Tidak memeriksa perilaku runtime atau menjalankan gate.```

## Dispositions

- fe1 F1 (medium, FS10) — accepted. Same-mount test: edit the amount before the first send; the sent key belongs to the final payload, and a second edit after a definite failure gets a new key.
- fe2 — APPROVED.
