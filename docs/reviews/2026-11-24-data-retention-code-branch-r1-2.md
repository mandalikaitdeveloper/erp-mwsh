# CODE review branch r1 slice 2 — data-retention

Reviewed commit: 4b037897f (slice 2 of git diff 59e347b2e..4b037897f, `/tmp/data-retention/review-branch-2.diff`) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: **[Certain]** Bootstrap membersihkan entri `wipe` beserta delayed job, dan job baru menolak `wipe` tanpa menghapus data. Ada satu temuan medium: kegagalan menulis catatan `CLEAN` setelah penghapusan berhasil dapat membuat retry tidak mencatat penghapusan tersebut.

Findings:
- id: F1
  severity: medium
  rule: BR3, J03
  path: apps/api/src/queues/activity-log.processor.ts:79
  evidence: `runRetention` menghapus baris lebih dulu, lalu menulis `CLEAN` pada baris 79–84. Jika penulisan log gagal, retry dapat menemukan nol baris lama dan melewati log; penghapusan berhasil tanpa catatan yang diwajibkan BR3.
  fix: Simpan jumlah penghapusan secara durable per job agar retry dapat menyelesaikan satu catatan `CLEAN` tanpa mengulang atau kehilangan hasil.

Coverage: Berkas yang diperiksa: seluruh berkas slice yang disebutkan, termasuk tes; `AGENTS.md`, `CLAUDE.md`, plan bagian Change brief, Tasks, Ownership, Notes, dan Ledger; dokumen activity-log dan SSO terkait BR31, AC57–AC60, AB18; ADR 0011; aturan backend/frontend, checklist review, OWASP, dan testing policy. BR1–BR5 serta AB1–AB4 diperiksa. Wiring worker: activity-log dan sheet cleanup masing-masing diregistrasikan sekali; kedua bootstrap memiliki `.catch`; handler `completed`/`failed` hanya melepas lock untuk job `clean` memakai `job.id`. Bootstrap menghapus entri `wipe` dan delayed job berikutnya; processor menolak `wipe`; filter penghapusan memakai `created_at < cutoff`. Integritas: idempotency — temuan F1 pada retry setelah penghapusan; race — tidak ditemukan pada lock token Redis dan guard cutoff per batch; N+1 — tidak ditemukan, pembacaan dan penghapusan dilakukan per batch 1.000 baris. OWASP: A01/API1/API5/API7 — tidak ditemukan; route memakai `requirePerm`, tidak ada URL dari input, isolasi tenant n/a (S09). A02/API8 — tidak ditemukan; konfigurasi keamanan tidak berubah. A03 — tidak ada perubahan dependensi; pin Bun berubah dan audit yang dilaporkan menemukan advisory yang sudah ada. A04/API2 — tidak ditemukan; autentikasi dan kredensial tidak berubah. A05 — tidak ditemukan; tidak ada SQL dinamis atau input dalam log mentah. A06/API6 — ditemukan F1 terkait kewajiban audit BR3. A07 — tidak ditemukan; alur autentikasi tidak berubah. A08 — ditemukan F1 terkait integritas catatan penghapusan; tidak ada alur outbox dalam perubahan ini. A09 — F1 menunjukkan catatan aktivitas dapat hilang pada retry; alerting tidak diubah. A10 — tidak ditemukan; error bootstrap ditangkap dan job `wipe` ditolak. API3 — tidak ditemukan; input clean divalidasi dan tidak membawa properti kredensial. API4 — tidak ditemukan; kueri dibatasi 1.000 baris per batch dan nilai manual dibatasi skema. API9 — tidak ada endpoint baru. API10 — tidak ada integrasi pihak ketiga baru.  
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi; saya mengandalkan hasil baseline yang Anda berikan untuk parent tree dengan kode yang sama. Saya tidak memeriksa Redis produksi atau kebijakan rollout worker, jadi keadaan deployment aktual tidak terverifikasi.
## Dispositions

- F1 (medium): REJECTED with evidence, same finding as CODE be r1 a-F1. `apps/api/src/lib/activity-logger.ts:57-60` documents `logActivityFor` as fail-safe; the delete is committed before the CLEAN write; a retry deletes 0 rows and writes no row (BR3), so a throw cannot restore the row; `logger.error` keeps the description with the count. The be r2 reviewer accepted this rejection (`docs/reviews/2026-11-24-data-retention-code-be-r2.md`).
