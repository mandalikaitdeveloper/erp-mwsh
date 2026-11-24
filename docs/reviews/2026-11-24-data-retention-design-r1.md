# DESIGN review r1 — data-retention

Reviewed commit: db2dc2b0e · Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: Claude Code (claude-opus-5-5) · Raw output: /tmp/data-retention/design-r1-out.md

## Reply

Verdict: REVISE  
Summary: [Certain] Dua temuan medium perlu diperbaiki sebelum desain disetujui: konflik aturan expiry SSO dan celah kepemilikan lock saat job manual tertunda.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/sso/data.md:164
  evidence: Aturan ini menyebut keluarga refresh yang kedaluwarsa dan belum dicabut mempertahankan sesi. Baris 154–156 dan BR31 di `docs/modules/sso/README.md:303` justru mengakhiri sesi saat tidak ada refresh aktif yang belum kedaluwarsa.
  fix: Hapus atau perbarui aturan lama agar konsisten dengan BR31 dan penyebab expiry baru.
- id: F2
  severity: medium
  rule: D12, J01
  path: docs/modules/activity-log/flow.md:10
  evidence: Controller memperoleh lock sebelum enqueue (`activity-log.controller.ts:33–39`), tetapi TTL hanya 600 detik (`activity-log.queue.ts:6–7`). Jika worker tidak tersedia lebih dari 10 menit, lock kedaluwarsa sebelum processor mulai memperbaruinya (`activity-log.processor.ts:39–42`). Job tertunda itu tetap dapat menghapus data setelah job lain memperoleh lock.
  fix: Tetapkan mekanisme kepemilikan yang berlaku selama antrean dan proses. Processor harus memastikan token masih dimiliki sebelum menghapus data.
- id: F3
  severity: low
  rule: Consumer rule (`module-documentation`)
  path: docs/modules/activity-log/api.md:8
  evidence: `GET /` tidak memiliki konsumen yang tercatat. `ui.md:23` hanya mencantumkan layar daftar; tabel Elements hanya menjelaskan dialog. Consumer rule mensyaratkan setiap endpoint memiliki baris Elements, job flow, atau caller eksternal.
  fix: Tambahkan baris Elements untuk daftar dan filter log aktivitas.
- id: F4
  severity: low
  rule: -
  path: docs/modules/activity-log/flow.md:10
  evidence: Baris ini menyebut satu baris `CLEAN` untuk clean manual. Controller juga menulis baris `CLEAN` saat mulai (`activity-log.controller.ts:38–45`), lalu processor menulis baris lain setelah penghapusan (`activity-log.processor.ts:45–49`).
  fix: Jelaskan bahwa baris tersebut hanya merujuk pada catatan penyelesaian, atau dokumentasikan kedua catatan.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; Discovery plan; seluruh dokumen activity-log yang ditargetkan; bagian terkait SSO README, data, dan flow; ADR 0011; kode activity-log, validator, kontrak shared, dialog, refresh dan cleanup auth, act-as, SSO session service, sheet services, worker, queue config, dan model Prisma. SOP backend D11, J01–J10, A-rules, S02, H06; SOP frontend dan `docs/DESIGN.md`; status consumer, permission matrix, serta AC dan status desain. BullMQ 5.81.3 `Repeat.removeRepeatableByKey` dan skrip `removeRepeatable-3.lua` ditinjau; API tersebut menghapus entri repeatable serta job berikutnya selama job itu masih berada di delayed set. Nama/jobId repeat baru menghasilkan entri terpisah. [Sumber BullMQ Repeat](https://github.com/taskforcesh/bullmq/blob/v5.81.3/src/classes/repeat.ts), [skrip removeRepeatable](https://github.com/taskforcesh/bullmq/blob/v5.81.3/src/commands/removeRepeatable-3.lua).
Limitations: Tidak menjalankan test atau gate, sesuai instruksi. Redis tidak diuji langsung dalam sesi ini.
## Dispositions

- F1 (medium): accepted. `docs/modules/sso/data.md:164` kept the old rule; replaced by the BR31 rule.
- F2 (medium): accepted. Verified `activity-log.controller.ts:33-39` and `activity-log.queue.ts:6-7`. Fix: `activity-log/flow.md` → Lock ownership (keep, take with SET NX, or skip), new AC3b in the README. Severity after BR5 is lower (every delete keeps the 365-day guard), but the check is cheap.
- F3 (low): accepted. List Elements table added to `activity-log/ui.md`.
- F4 (low): accepted. `flow.md` names both `CLEAN` rows of a manual clean.

Candidate lessons: none new (F1 is a stale sibling sentence after a rule change; L178 covers the grep-after-rule-change rule).
