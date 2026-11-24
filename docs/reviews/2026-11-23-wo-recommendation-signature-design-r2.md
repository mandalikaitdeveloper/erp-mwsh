# Design review r2 — wo-signature

- Reviewed SHA: f3a9528c3ed83317036ba0060814ff4292f6a059 (delta from 6a1116ad13bbef149fc3af3230c63a057b74c684)
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-23

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan F1 putaran pertama sudah diperbaiki: reason masuk ke fingerprint dan AC35 menguji perubahan reason. Namun format baru masih memungkinkan dua isi berbeda menghasilkan fingerprint yang sama.

Findings:
- id: F1
  severity: medium
  rule: BR9
  path: docs/modules/forecast/wo-signature/flow.md:41
  evidence: Format `corr|<rm_id>|<quantity or null>|<reason or null>` tidak membedakan reason `null` dari reason teks `"null"`. Skema menerima keduanya (`packages/shared/src/forecast/rm/work-order.schema.ts:9`). Jika reason berubah dari kosong menjadi teks `"null"`, baris fingerprint tetap sama dan sign-off dapat tetap valid meski isi Recommendation berubah.
  fix: Gunakan serialisasi kanonis yang membedakan nilai null dari teks dan meng-escape delimiter sebelum menghitung fingerprint.

Coverage: Memeriksa delta saja, memverifikasi disposition F1 putaran pertama pada BR9, format fingerprint, dan AC35; memeriksa skema reason sebagai bukti batas input.
Limitations: Implementasi fingerprint belum tersedia untuk diperiksa. Tidak menjalankan tes atau gate sesuai instruksi.

## Dispositions

- F1: accepted. The reason is free text (`packages/shared/src/forecast/rm/work-order.schema.ts:9`), so a text delimiter format is ambiguous. Fix: flow.md uses `JSON.stringify` of sorted tuples, which keeps null apart from text and escapes delimiters.
