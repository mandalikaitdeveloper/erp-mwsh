# CODE review branch r1 slice 3 — data-retention

Reviewed commit: 4b037897f (slice 3 of git diff 59e347b2e..4b037897f, `/tmp/data-retention/review-branch-3.diff`) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: **[Certain]** Batas reconciler 10 batch menjaga kerja per run, tetapi laju enqueue bisa jauh melebihi kapasitas worker logout. **[Likely]** Tiga prune sheet juga dapat berjalan tanpa batas jumlah batch dalam satu job.

Findings:
- id: F1
  severity: medium
  rule: API4 / S22
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:317
  evidence: Satu run dapat mengakhiri dan enqueue 10.000 sesi, lalu menambah hingga 1.000 job redelivery. Worker logout menjalankan concurrency 5 dengan timeout sampai 5 detik per attempt (`sso-logout.worker.ts:21-24`, `sso-session.service.ts:14`), sedangkan job memakai hingga 5 attempt (`sso-session.queue.ts:83`). Saat banyak URI lambat atau gagal, produsen dapat menambah job jauh lebih cepat daripada worker menyelesaikannya. Backlog awal tidak dibatasi oleh kode selain jumlah sesi yang memenuhi syarat; kapasitas Redis dan jumlah sesi produksi tidak tersedia untuk membuktikan antrean aman.
  fix: Batasi laju enqueue atau jumlah sesi yang diproses per interval sesuai kapasitas worker. Ukur kedalaman antrean dan waktu drain pada volume backlog yang disetujui sebelum deploy.
- id: F2
  severity: low
  rule: API4 / S22
  path: apps/api/src/modules/application/inventory/fg/sheet/sheet.service.ts:221
  evidence: Prune FG, RM, dan supplier memakai `for (;;)` dan terus membaca serta menghapus batch 1.000 sampai habis. Tidak ada batas batch atau durasi per job. Lock diperbarui setiap batch, sehingga backlog besar dapat menahan satu worker cleanup lama dan menunda job RM atau supplier pada queue yang sama. Review be r1c sebelumnya mencatat risiko ini dan menerima operasionalnya.
  fix: Tetapkan batas batch per job dan jadwalkan kelanjutan untuk sisa baris. Pertahankan catatan kapasitas operasional jika desain tetap menguras seluruh backlog dalam satu job.

Coverage: Membaca AGENTS.md, CLAUDE.md, plan bagian Change brief, Tasks, Notes, Ownership, dan Ledger; docs/modules/activity-log/, docs/modules/sso/ termasuk BR31, AC57–AC60, AB18; ADR 0011 aturan 1–5; diff slice 3 dan seluruh file slice pada commit 4b037897f; review FE r1 dan BE r1-a/b/c, r2, r3. Memeriksa backend/frontend rules, checklist backend-code-review, backend-security-review, frontend-code-review, serta testing policy. Integritas: Idempotency—tidak ditemukan masalah; sesi diklaim dengan `ended_at IS NULL`, job logout memakai ID `sid`, dan delete mengulang aman. Race—tidak ditemukan masalah; update sesi bersyarat, lock sheet dibandingkan dengan token, dan delete mengulangi cutoff. N+1—tidak ditemukan; kueri SSO per batch dan sheet memakai satu baca serta satu delete per batch. OWASP: A01/API1/API5/API7—tidak ditemukan; slice tidak menambah route dan validasi tujuan logout yang ada tetap berlaku. A02/API8—tidak ditemukan; queue terdaftar pada worker. A03—n/a, tidak ada dependensi berubah. A04—n/a, tidak ada perubahan kredensial atau kriptografi. A05—tidak ditemukan; SQL bertag dan tidak ada input bebas pada query baru. A06/API6—F1 mencatat risiko beban backlog. A07/API2—n/a, alur autentikasi tidak berubah. A08—tidak ditemukan; update sesi idempoten dan enqueue gagal dipulihkan oleh redelivery. A09—tidak ditemukan; tidak ada data rahasia baru yang dicatat. A10—tidak ditemukan; gagal memperbarui lock menghentikan prune. API3—n/a, tidak ada perubahan API. API4—F1 dan F2. API9—n/a, tidak ada route baru. API10—tidak ditemukan; respons pihak ketiga tidak berubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi; memakai bukti baseline yang diberikan dan catatan ledger. Saya tidak dapat mengukur jumlah sesi yang memenuhi syarat di produksi, kapasitas Redis, atau throughput aktual endpoint satelit.
## Dispositions

- F1 (medium): REJECTED with evidence. Logout jobs use `jobId: sid-<sid>` (`apps/api/src/queues/sso-session.queue.ts:91`), and BullMQ ignores an add while a job with that id exists, so the queue never holds more jobs than ended sessions; redelivery reuses the same id. The backlog is bounded: `sso_sessions` exists since the SSO release (plan 2026-11-16, `docs/modules/sso/README.md:3`), and a family expires only 30 days after its last refresh (`REFRESH_TOKEN_TTL_SEC` 2592000, `apps/api/src/config/env.ts:36`). No SSO family can expire naturally before 2026-12-16, so the first run after deploy ends about 0 sessions [Likely]; afterwards each minute ends only the families that went idle in that minute.
- F2 (low): accepted risk, same as BE security finding 1 (rejected with evidence in `docs/reviews/2026-11-24-data-retention-be-security.md`).
