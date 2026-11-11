# PLAN review r5 — forecast discontinue

- Reviewed commit: `8d0cd763`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Previous rounds: r1-r4 (F1-F8, F10, F11 confirmed closed; F9 rejection confirmed)
- Cap: round 5 of 5

## Reply

Verdict: REVISE  
Summary: [Certain] F1–F8 dan F10–F11 sudah ditutup. Bukti penolakan F9 berlaku: guard legacy memakai snapshot lock periode Recommendation, sedangkan `FINALIZED` saat ini berlaku per RM; BR4 menyatakan perbedaan itu. Saya menemukan satu celah baru pada konkurensi anchor dan penyimpanan Work Order.

Findings:
- id: F12
  severity: medium
  rule: D14
  path: docs/plans/2026-11-11-forecast-discontinue.md:93, 98, 146–149
  evidence: BR4 mengizinkan anchor diubah lewat upsert tanpa guard periode. N3 menyebut penyimpanan Work Order mengunci baris RM, lalu membaca ulang anchor, tetapi tidak menetapkan lock bersama pada anchor. Jika save membaca anchor lama, lalu anchor diperbarui sebelum save commit, Work Order tersimpan dari rekomendasi lama sementara tampilan memakai anchor baru.
  fix: Tetapkan lock anchor dengan urutan tetap yang dipakai oleh save Work Order dan anchor save, atau gunakan versi anchor untuk menolak save stale. Tambahkan tes untuk update anchor paralel dengan save Work Order.

Coverage: AGENTS.md, CLAUDE.md, product context, Forecast README, seluruh plan dan catatan N1–N7, review r1–r4 beserta disposisi F1–F11, discovery, testing policy, aturan backend dan frontend, checklist backend/frontend code review, security dan auth, serta DESIGN.md. Saya memeriksa kontrak API, tugas, dependensi, cakupan pembaca `prodev_projection_id IS NULL`, dan kode General Work Order, PO Candidate, Prodev Work Order, fixtures Prodev, helper idempotensi, serta kode legacy terkait anchor.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak membaca setiap file yang tercantum di seluruh tugas, terutama file tes dalam direktori luas; fitur yang direncanakan juga belum tersedia untuk diperiksa.
## Dispositions

- F12 (medium): **accepted.** N3 locked RM rows only; an anchor upsert of the same month could commit between the anchor read and the Work Order commit. N3 now takes one month-scoped advisory transaction lock first in the anchor save, the anchor reset, and the Work Order save (pattern `integration/stock-document/stock-document.service.ts:152`; `src/lib/locks.ts` unchanged). T4 and T7 verify it with held-lock races (D14, T07).

The cap is reached with every finding fixed, so the next round is the scope-limited final verification on the fix diff only (`orchestrator/references/review-loop.md` step 7).
