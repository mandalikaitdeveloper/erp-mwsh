# Back-merge QC Incoming and special test — DESIGN+PLAN review r3

- Reviewed SHA: `84e6747e7`, delta `be46527fa..84e6747e7`. Reviewer: `codex:gpt-6-luna` medium, one slice.
- Result: **REVISE**, one finding.

## Dispositions

| Finding | Disposition |
|---|---|
| medium T2: `tail -6` does not prove that the old main folder names are gone | Accepted. T2 now checks that no folder has an old main name (with a positive control on `63743280d`) and that the last 6 folders are exactly S12f and the 5 new ones in N1 order. |

## Reviewer reply

Verdict: REVISE

Summary: **[Certain]** Perbaikan r2 menambahkan pemeriksaan urutan, tetapi cacat baru membuat pemeriksaan itu menerima urutan yang tidak sesuai dengan fakta yang dicantumkan.

Findings:
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md:177` Syarat `tail -6` hanya memeriksa bahwa migrasi baru mengikuti migrasi S12f, padahal urutan sort yang tercantum menempatkan `20261221152205` sesudah `20261221150100` dan sebelum `20261222090000`. Tambahkan pemeriksaan eksplisit bahwa kelima migrasi yang diganti sudah tidak ada dan semua lima nama baru muncul setelah migrasi terbaru yang tersisa.
