# DESIGN review r2 — data-retention

Reviewed commit: b05d2970e (delta db2dc2b0e..b05d2970e) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: [Certain] F1, F3, dan F4 sudah diperbaiki. F2 menutup kasus lock kedaluwarsa sebelum job dimulai, tetapi belum menetapkan tindakan saat processor kehilangan lock selama penghapusan.

Findings:
- id: F2
  severity: medium
  rule: D12, J01
  path: docs/modules/activity-log/flow.md:44-46
  evidence: Dokumen hanya meminta processor memeriksa lock sebelum penghapusan pertama dan memperbaruinya. Di `apps/api/src/queues/activity-log.processor.ts:40-42`, kegagalan refresh diabaikan; `apps/api/src/modules/application/activity-log/activity-log.service.ts:54` menjalankan `deleteMany` tanpa memeriksa kepemilikan lock. Jika refresh gagal atau lock kedaluwarsa saat job berjalan, job lain dapat memperoleh lock sementara job pertama tetap menghapus data. Bagian baru tidak menetapkan bahwa job harus berhenti ketika refresh gagal atau kepemilikan hilang.
  fix: Tetapkan bahwa processor membatalkan penghapusan jika refresh atau pemeriksaan kepemilikan gagal. Pastikan operasi hapus tidak berjalan setelah lock hilang.

Coverage: Delta yang diberikan; disposition F1–F4 pada review r1; F2 terhadap `activity-log.queue.ts`, `activity-log.processor.ts`, `activity-log.controller.ts`, dan handler `completed`/`failed` di `worker.ts`.
Limitations: Tidak membaca ulang target lengkap atau bagian target di luar delta. Tidak menjalankan tes atau gate, sesuai instruksi.
## Dispositions

- F2 (medium): accepted. Verified `activity-log.processor.ts:40-42` (refresh result ignored) and `activity-log.service.ts:54` (one unbatched delete). Fix: `flow.md` → Lock ownership now checks and renews the lock before each batch and stops on a loss (pattern of `sso-session.service.ts:309-316`); new AC3c.
