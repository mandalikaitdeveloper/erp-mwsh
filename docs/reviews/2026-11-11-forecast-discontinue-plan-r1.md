# PLAN review r1 — forecast discontinue

- Reviewed commit: `6bbbae65`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reply

Verdict: REVISE  
Summary: [Certain] Daftar pembaca General yang memakai `prodev_projection_id IS NULL` sudah tercakup oleh T2, dan T11 mencakup label PO Candidate. BR9 belum menetapkan perilaku saat Work Order DRAFT sudah memiliki alokasi PO.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-11-forecast-discontinue.md:98
  evidence: BR9 meminta pembaruan Work Order DRAFT sesuai rekomendasi, tetapi hanya menjelaskan alokasi PO untuk penghapusan ketika rekomendasi nol. General menolak perubahan Work Order beralokasi PO di `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:249-251`. T7 menguji alokasi saat rekomendasi nol, tetapi tidak saat rekomendasi positif berubah.
  fix: Tetapkan apakah pembaruan DRAFT beralokasi PO ditolak atau direkonsiliasi. Tambahkan verifikasi untuk rekomendasi positif yang berubah ketika alokasi ada.

- id: F2
  severity: low
  rule: BR11
  path: docs/plans/2026-11-11-forecast-discontinue.md:117
  evidence: Verifikasi T11 meminta label untuk pasangan General dan Discontinue, tetapi tidak untuk Discontinue saja. Saat ini `candidateRowSourceLabel` menyembunyikan label jika RM tidak ada di set Prodev (`apps/web/src/features/purchase/po/candidates/candidates.source.ts:24-27`). Work Order Discontinue tanpa bucket Prodev dapat tampil tanpa label sumber.
  fix: Tambahkan kasus verifikasi untuk RM yang hanya memiliki bucket Discontinue, dan pastikan label sumber muncul.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, Forecast README, seluruh plan dan N1–N7; katalog backend/frontend, checklist security/auth/code-review, testing policy, discovery, serta DESIGN.md; pencarian pembaca dan penulis `prodev_projection_id`; kode General, Prodev, Candidate, stok, Open PO, schema Candidate, UI Candidate, fixture terkait, dan delapan file legacy.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. File implementasi baru yang direncanakan belum tersedia untuk dibaca.
## Dispositions

- F1 (medium): **accepted.** The General save refuses a Work Order with a PO allocation (`apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:249-251`). BR9 now skips every Discontinue Work Order that has a PO allocation, whatever the new recommendation, and reports it with the code `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS`. T7 verifies a positive changed recommendation and a zero recommendation with an allocation.
- F2 (low): **accepted.** `candidateRowSourceLabel` shows a label only for an RM in the Prodev set (`apps/web/src/features/purchase/po/candidates/candidates.source.ts:24-27`). T11 now builds the set from every non-General bucket and verifies a Discontinue-only RM.
