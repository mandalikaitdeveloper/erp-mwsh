# PLAN delta review d3 — QC sampling standard

- Reviewed commit: `4bdaf4711` (branch `feature/qc-aql-engine`)
- Stage: PLAN, delta round 3 after the plan approval (delta `ee92d7fcb..4bdaf4711`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_69cf93d5f8ca`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (6 findings: 2 medium, 4 low). F3, F5, and F6 of round 2 are closed
- `git status --short` in the review worktree after the review: clean, HEAD `4bdaf4711`
- Dispositions: 6 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task and no new case ID. Four cases get more rows (T6.5, T9.7,
  T12.1, T13.10). `data.md` and `api.md` get three wording fixes. Every changed path is an `ARC` path.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] F3, F5, dan F6 dari ronde 2 sudah tertutup pada 4bdaf4711. Delta menambah dua celah verifikasi pada batas presisi AQL dan penolakan publikasi dengan isian whitespace. Empat temuan rendah menyangkut redaksi dan cakupan kontrak baru.

Findings:
- id: F7
  severity: medium
  rule: H02, S06
  path: docs/plans/2026-12-04-qc-sampling-standard.md:443
  evidence: T6.5 memakai 0.0001 sebagai satu-satunya nilai empat desimal. Validasi yang hanya membatasi rentang ke 0.001–1000 lulus semua contoh itu. Validasi tersebut masih menerima 1.2345, yang dapat dibulatkan saat disimpan dan melanggar keputusan di data.md:94.
  fix: Pertahankan kontrol 0.001. Tambahkan pasangan nilai di dalam rentang, misalnya angka JSON 1.234 diterima dan 1.2345 ditolak.
  disposition: Accepted. T6.5 adds a pair inside the range: 1,234 passes and 1,2345 fails. Lesson L471 (evidence line of 2026-12-05).

- id: F8
  severity: medium
  rule: BR5, D13, L131
  path: docs/modules/qc/sampling-standard/data.md:95
  evidence: Pola CHECK yang baru memang menolak string kosong dan string yang hanya berisi whitespace. Baris Models di data.md:74 dan kontrak 422 di api.md:137 masih menyebut nilai kosong saja. N1 merujuk Models sebagai sumber CHECK. T9.7 dan T12.1 hanya memakai nilai kosong, sehingga pemeriksaan yang menerima tab atau baris baru sebagai kode dokumen atau revisi masih lulus.
  fix: Sebutkan string berisi whitespace saja pada baris Models dan kontrak 422. Tambahkan varian tab atau baris baru untuk setiap kolom di T9.7 dan T12.1. Pertahankan ekspektasi SQLSTATE 23514 untuk CHECK dan 422 SAMPLING_STANDARD_INCOMPLETE untuk service.
  disposition: Accepted. `data.md` → Models and `api.md` → 422 `SAMPLING_STANDARD_INCOMPLETE` name a blank value (empty, or white space only). T9.7 adds a `document_code` of one tab and a `revision` of one line break (23514). T12.1 adds a document code of spaces only and a revision of one tab (422). BR5 says "filled"; no BR, AC, or AB row changes. Lesson L471.

- id: F9
  severity: low
  rule: D07
  path: docs/modules/qc/sampling-standard/data.md:97
  evidence: Alasan untuk updated_at menyebut empat tabel lain tidak pernah memperbarui baris. Guard di data.md:176–181 mengizinkan update range dan cell ketika induknya DRAFT. T9.5 di plan:515–520 bahkan meminta dua update tersebut berhasil sebagai kontrol.
  fix: Pertahankan keputusan updated_at. Jelaskan bahwa save mengganti matriks dan kedua tabel snapshot bersifat imutabel.
  disposition: Accepted. The reason of the `updated_at` row now says: a save replaces the matrix of a draft; a plan row and an event row never change. No lesson: a wording slip.

- id: F10
  severity: low
  rule: H02
  path: docs/modules/qc/sampling-standard/api.md:65
  evidence: Frasa “a request must send each key” tidak menyebut operasi. Di api.md:15–18, hanya PUT pengganti draft yang membawa empat field itu. POST create hanya mengirim idempotency_key, dan POST publish juga mengirim expected_version.
  fix: Ubah kalimat menjadi “A draft replacement request must send each key.”
  disposition: Accepted. `api.md` → Request bounds says "a draft replacement request (`PUT`) must send each key". No lesson: a wording slip.

- id: F11
  severity: low
  rule: H02, T02
  path: docs/modules/qc/sampling-standard/data.md:95
  evidence: Keputusan baru juga menetapkan bentuk respons. T6.7 hanya memeriksa input. T13.10 di plan:795 memeriksa bahwa respons lolos skema bersama. Mapper yang mengirim null atau menghilangkan field, bersama skema respons yang membolehkannya, masih dapat lulus.
  fix: Tambahkan kontrol di T13.10 yang membaca draft dengan keempat field kosong. Periksa bahwa respons versi memiliki keempat key dengan nilai string kosong.
  disposition: Accepted. T13.10 gets a control: a read of a draft with four empty text fields returns each key with the value `""`. Covered by lesson L471.

- id: F12
  severity: low
  rule: D13
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1435
  evidence: Ledger mengatakan “every Prisma key and index has a map: name”. Keputusan di data.md:101–116 memberi nama map: pada entri tabel, lalu mempertahankan nama default Prisma untuk primary key dan foreign key.
  fix: Sebutkan bahwa map: berlaku untuk key dan indeks dalam tabel Column decisions. Pertahankan pengecualian primary key dan foreign key.
  disposition: Accepted. The ledger row `plan-change T6 gaps` now names the unique keys and indexes of the `data.md` name table and keeps the exception. No lesson: a wording slip.

Coverage: Saya meninjau delta ee92d7fcb..4bdaf4711, disposisi ronde 2, T6 dan T9–T13 yang dirujuk, T16, T19–T20, T22, Coverage, Execution Context, serta ledger. F3 tertutup oleh T13.11 yang meminta 200, take 500, dan tepat 500 item pada fixture T11.20 berisi satu draft dan 499 versi terbit. F5 tertutup oleh T20.13 yang mulai pada page 2 dan take 25, lalu memeriksa page=1 dan take=500 pada URL dan permintaan. F6 tertutup di L489:12–20, indeks pelajaran:499, dan Execution Context:1385. Runner paralel memakai localhost:5432. Guard migrasi juga menerima target CI 127.0.0.1:55439, database purchase_hardening_test, user purchase_test (test-environment.ts:88–93,122–127 dan test-parallel.ts:122–124).

Saya mencocokkan README (BR1, BR2, BR4, BR5, BR15, AC26–AC27, Codebase findings dan SOP decisions), ui.md (Elements, Pager dan Forms), api.md, flow.md dan data.md. Empat field teks memiliki satu bentuk kosong dalam keputusan baru. Saya tidak menemukan baris yang masih membolehkan null atau key opsional pada PUT. lot_max: null di T6.3 dan T13.4 adalah batas rentang terbuka. T10.5 dan T10.6 memakai AQL 4.0 dari template. G1–G18 tidak mengubah presisi AQL atau memakai null untuk empat field teks. Angka empat desimal hanya muncul sebagai input yang harus ditolak di T6.5.

Pada schema.prisma di HEAD, QCAuditEvent.actor_id dan actor_email wajib dan memakai VarChar(36) serta VarChar(100) (:3742–3743). Account.id menghasilkan UUID 36 karakter secara default, dan kolom id bertipe String dengan penyimpanan TEXT. Account.email memiliki batas 100 (:257–258 dan migrasi 20260616071752_add_division_model:21–23). QCLot.accepted_qty benar Decimal(18,2) (:3252). QCDecision.created_at benar tersedia sebagai waktu plan (:3332). Delapan nama indeks dan unique key memiliki panjang 30–54 karakter. Bentuk snake_case dan akhiran _key serta _idx mengikuti indeks QC di migrasi 20261019090000_qc_incoming. Nama lengkap tanpa pemendekan untuk unique key event berjumlah 65 karakter. CHECK ~ '[^[:space:]]' membutuhkan satu karakter di luar kelas whitespace, sehingga string kosong dan string berisi spasi, tab, atau baris baru saja gagal.

Saya mencocokkan ADR 0026 §§1, 3, 4 dengan N11, T11.20, T13.11, T16, T19.2, T20.13 dan Coverage AC27/Pager. Bukti page dan count pada take 500 mencakup semua pilihan filter. Saya memeriksa N1, N13, D07, D11–D14, docs/team.md → Path ownership dan flow §§5, 6.2, 6.4, 7. Kedua commit ARC menyentuh path yang diizinkan. T6 memegang skema, migrasi dan kontrak. T13 dan T20 tetap pada pemilik BE dan FE. L491 dan ledger cocok dengan batas fase A. Saya tidak menemukan temuan high di luar delta.

### Coverage (owasp.md)
- Idempotency: not found: flow.md mengunci scope dan key sebelum baca replay. T11.16–T11.19 dan T12.9–T12.11 mencakup replay, konflik dan penulisan tunggal.
- Race conditions: not found: saya memeriksa partial unique satu draft, urutan lock, dan uji held lock pada T9 serta T12.7.
- N+1: not found: T11.5 membandingkan jumlah kueri. N11 dan T16 meminta EXPLAIN page dan count. T19.2 memeriksa penerusan take dan kueri probe.
- A01 Access control / API1 / API5 / API7: not found: saya memeriksa key baca/kelola, scope kategori PO, dan T13.1–T13.3. SSRF n/a karena delta tidak menerima URL tujuan.
- A02 Misconfiguration / API8: not found: saya mencocokkan guard port, slot database _test dan isolasi Redis. F6 tertutup.
- A03 Supply chain: n/a: delta tidak mengubah dependensi.
- A04 Cryptography: n/a: delta tidak mengubah hash, token atau secret.
- A05 Injection: not found: status dibatasi enum, urutan list tetap, dan CHECK memakai pola tetap.
- A06 Insecure design / API6: found: F8 pada bukti guard publikasi. Izin kelola dan kepemilikan state tetap di server.
- A07 Authentication / API2: not found: T13.1–T13.2 menjaga 401/403. Delta tidak mengubah login atau refresh.
- A08 Data integrity: found: F7 pada bukti pencegahan pembulatan dan F8 pada bukti CHECK. Saya juga memeriksa plan beku, event append-only, dan result replay.
- A09 Logging and alerting: not found: saya memeriksa kontrak tanpa body log dan T13.8–T13.9. Delta tidak mengubah alerting.
- A10 Exceptional conditions: found: F8 pada cakupan 422 untuk input dengan whitespace. Status 422 untuk take 501 dan window di atas 10.000 tercakup.
- API3 Object properties: found: F7, F10 dan F11 pada batas presisi dan bentuk empat field teks. Actor id tetap pada event internal, dan respons versi memakai email.
- API4 Resource consumption: not found: body 64 KiB, matriks 50 × 7, take 500, window 10.000, dan pengukuran page/count tercakup.
- API9 Inventory: not found: saya mencocokkan endpoint list dengan Pager dan tugas Postman.
- API10 Third-party APIs: n/a: delta tidak menambah panggilan pihak ketiga.

Limitations: Review statis pada commit 4bdaf4711. Saya tidak mengubah file atau menjalankan tes, build, dan gate. Implementasi dan bukti runtime menunggu T6 serta CODE review. Contract SHA, reset SHA, nomor PR ARC, reviewer CODE branch dan reviewer akhir QA mengikuti status PENDING di dispatch.
