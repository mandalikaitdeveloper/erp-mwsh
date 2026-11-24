# Design review workflow r3 — wo-signature

- Reviewed SHA: 311865618cddb796d9c0ba54d863744ce3f56dc8 (delta from babb5ccded1d60792c0b9e419b27b611222ac6eb)
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-24

## Reply

Verdict: REVISE  
Summary: [Certain] F2 sudah diperbaiki di kontrak API. Masih ada dua ketidaksesuaian medium: UI meminta data yang ditiadakan untuk unit DRAFT, dan urutan lock draft PO belum sesuai urutan yang ditetapkan flow.

Findings:
- id: F1
  severity: medium
  rule: BR24
  path: docs/modules/forecast/wo-signature/ui.md:213
  evidence: UI meminta “x dari y WO disetujui” untuk setiap baris status unit. API hanya menyediakan `label`, `stage`, dan `wo_count` untuk unit DRAFT, sehingga jumlah WO yang disetujui tidak tersedia.
  fix: Batasi jumlah persetujuan dan aksi approver ke unit DIAJUKAN atau DIRILIS. Nyatakan bahwa baris DRAFT hanya menampilkan label, stage, jumlah WO, dan pesan belum diajukan.
- id: F2
  severity: medium
  rule: D14
  path: docs/modules/forecast/wo-signature/flow.md:28
  evidence: Flow menetapkan unit lock sebelum row lock, tetapi draft create saat ini memanggil `lockDraftResources` di `po.service.ts:1444-1445` sebelum lock WO di `1451`. Helper tersebut mengunci baris Supplier (`1041-1073`) dan Raw Material (`1087-1093`). Catatan flow hanya menyebut memindahkan unit lock sebelum lock WO, yang masih menempatkan lock Supplier dan Raw Material sebelumnya.
  fix: Tetapkan urutan draft create secara eksplisit. Baca unit key tanpa lock, ambil unit lock, lalu ambil lock Supplier, RM, dan WO sesuai urutan global.

Coverage: Meninjau delta yang diberikan, disposisi F2 pada review r2, serta BR24 dan bagian terkait pada README, data, api, flow, dan ui. Memeriksa jalur `createDraft` dan `lockDraftResources` yang dirujuk F3.  
Limitations: Tidak menjalankan tes sesuai instruksi. Implementasi perubahan workflow masih direncanakan, jadi peninjauan lock membandingkan desain dengan jalur kode saat ini.

## Dispositions

- F1 (medium): accepted. ui.md: a DRAFT status row shows label, stage, WO count, and the "belum diajukan" text only; counts and actions only for DIAJUKAN or DIRILIS rows.
- F2 (medium): accepted. flow.md names the draft create order: SUPPLIER_CATEGORY shared, unit keys read, unit locks, lockDraftResources (Supplier, RM), WO rows, stage check; replace and add-to-draft follow it.
