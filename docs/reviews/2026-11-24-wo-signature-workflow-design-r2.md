# Design review workflow r2 — wo-signature

- Reviewed SHA: babb5ccded1d60792c0b9e419b27b611222ac6eb (delta from a36e5cb78b721c90d72354a9a67af0a0e6f08672)
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-24

## Reply

Verdict: REVISE  
Summary: [Certain] F1, F3, F4, and F5 sudah ditangani. F2 masih terbuka karena kontrak API tidak membatasi data unit DRAFT seperti BR24.

Findings:
- id: F2
  severity: high
  rule: S05, BR24
  path: docs/modules/forecast/wo-signature/api.md:74
  evidence: API menyebut `units[]` memuat `all_approved` dan `can_sign`/`can_revoke` untuk setiap unit, tetapi tidak membatasi data unit DRAFT. BR24 menetapkan respons untuk unit DRAFT hanya berisi label, stage, dan jumlah WO; AC50 juga mengharuskan approver WO non-legacy tidak muncul. Ketidaksesuaian ini membiarkan kontrak API membuka data unit DRAFT.
  fix: Selaraskan kontrak `units[]` dengan BR24: tentukan bahwa unit DRAFT hanya mengembalikan label, stage, dan jumlah WO, tanpa data approver atau hint aksi.

Coverage: Membaca delta yang diberikan, review r1, README, data, api, flow, dan ui. Memeriksa perubahan F1–F5 serta urutan lock pada `po.service.ts` dan D14 purchase.  
Limitations: Tidak menjalankan tes sesuai instruksi.

## Dispositions

- F2 (high, still open from r1): accepted. api.md `units[]`: a DRAFT unit carries label, stage, and `wo_count` only; counts, `all_approved`, and the action hints only for DIAJUKAN or DIRILIS units; `approvers[]` limited to DIAJUKAN, DIRILIS, and legacy WOs.
