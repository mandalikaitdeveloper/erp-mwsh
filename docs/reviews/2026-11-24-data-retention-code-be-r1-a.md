# CODE review be r1 slice a — data-retention

Reviewed commit: 4b6c80b60 (slice a of git diff 93084acf0..4b6c80b60, `/tmp/data-retention/review-be-a.diff`) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: **[Certain]** Satu temuan medium melanggar BR3: kegagalan penulisan log dapat ditelan, sehingga penghapusan berhasil tanpa baris `CLEAN`. Satu temuan low: nilai `days` yang sangat besar lolos validasi, lalu menghasilkan tanggal invalid.

Findings:
- id: F1
  severity: medium
  rule: BR3 / A09
  path: apps/api/src/queues/activity-log.processor.ts:78
  evidence: `runRetention` memanggil `logActivityFor`, tetapi helper tersebut menelan kegagalan `create` dan hanya mencatat error ke logger. Setelah penghapusan berhasil, kegagalan ini tetap membuat processor selesai tanpa baris `CLEAN`.
  fix: Gunakan jalur pencatatan yang melaporkan kegagalan kepada processor dan sediakan mekanisme agar retry tetap mencatat jumlah yang sudah dihapus. Tambahkan cakupan untuk kegagalan penulisan audit.
- id: F2
  severity: low
  rule: S22 / API4
  path: apps/api/src/queues/activity-log.processor.ts:22
  evidence: Validasi `days` hanya memiliki batas minimum. Nilai seperti `100020000` lolos schema, tetapi perhitungan cutoff di `activity-log.service.ts:81` menghasilkan `Invalid Date`; permintaan mendapat 202, lalu job gagal saat query.
  fix: Batasi nilai maksimum ke rentang yang didukung dan uji bahwa nilai di luar rentang ditolak sebelum enqueue.

Coverage: Berkas yang diperiksa: `activity-log.service.ts`, `activity-log.processor.ts`, `activity-log.queue.ts`, blok activity-log `worker.ts`, serta `bootstrap.test.ts`, `cleanup-lock.test.ts`, `processor.test.ts`, `route.test.ts`, `service.test.ts`, dan `activity-logger.act-as.test.ts`. Persyaratan: plan T7–T9 dan N1–N2; module README BR1–BR5, AC1–AC10, AB1–AB4; flow Jobs, Lock ownership, Worker bootstrap; data D11. Aturan: backend rules, checklist CODE/security, dan testing policy. Security evidence diperiksa. Tes route masih memeriksa nama job serta payload enqueue. Bootstrap menghapus entri `wipe` memakai key dan menambahkan jadwal `retention` dengan ID tetap; tes mengasert penghapusan delayed `wipe` dan bootstrap kedua. BullMQ mendeskripsikan repeatable job v5 sebagai konfigurasi dan delayed job yang dihasilkan, serta menyediakan penghapusan berdasarkan key ([dokumentasi BullMQ](https://docs.bullmq.io/guide/jobs/repeatable)).
- Idempotency: tidak ditemukan masalah pada jadwal repeatable; ID tetap dan tes bootstrap kedua diperiksa.
- Race conditions: tidak ditemukan masalah lock pada skenario yang diminta; claim, pembaruan per batch, pelepasan token, dan tes terkait diperiksa.
- N+1: tidak ditemukan; penghapusan membaca ID per batch, tanpa query per baris.
- A01 Access control / API1 / API5 / API7: tidak ditemukan celah pada rute activity-log yang diperiksa; tidak ada URL masukan pengguna atau batas tenant baru.
- A02 Misconfiguration / API8: tidak ditemukan perubahan CORS, header, atau rute debug.
- A03 Supply chain: n/a, tidak ada dependensi baru.
- A04 Cryptography: n/a, tidak ada perubahan kriptografi.
- A05 Injection: tidak ditemukan SQL mentah atau interpolasi berbahaya pada slice.
- A06 Insecure design / API6: temuan F1 terkait jaminan pencatatan audit setelah penghapusan.
- A07 Authentication / API2: n/a, alur autentikasi tidak berubah.
- A08 Data integrity: temuan F1; penghapusan dapat selesai tanpa jejak `CLEAN`.
- A09 Logging and alerting: temuan F1; kegagalan tulis audit tidak menggagalkan atau mengulang pencatatan.
- A10 Exceptional conditions: temuan F2; input hari ekstrem lolos validasi lalu gagal pada query.
- API3 Object properties: tidak ditemukan data sensitif baru pada payload atau respons yang diperiksa.
- API4 Resource consumption: temuan F2; nilai hari ekstrem dapat menghasilkan job gagal.
- API9 Inventory: tidak ditemukan rute baru; registrasi activity-log worker diperiksa.
- API10 Third-party APIs: n/a, tidak ada pemanggilan pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Karena itu, klaim runtime dari tes BullMQ dan Redis tidak diverifikasi dalam sesi ini.
## Dispositions

- F1 (medium): REJECTED with evidence. `apps/api/src/lib/activity-logger.ts:57-60` documents `logActivityFor` as fail-safe; the existing manual clean path uses the same contract. The delete is committed before the CLEAN write; a throw would make BullMQ retry, the retry deletes 0 rows and writes no row (BR3), so a throw cannot restore the missing row. The failure stays visible: `logger.error` records the activity and the description with the deleted count.
- F2 (low): ACCEPTED. Fix dispatch: `days` max 36500 in `RequestActivityLogSchema` and in the job payload schema, with tests.
