# PLAN delta review d2 — QC sampling standard

- Reviewed commit: `ee92d7fcb` (branch `feature/qc-aql-engine`)
- Stage: PLAN, delta round 2 after the plan approval (delta `c346d640e..ee92d7fcb`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_7e50f9aa3386`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `ARC` and `SA`)
- Verdict: REVISE (3 findings: 1 medium, 2 low). F1, F2, and F4 of round 1 are closed
- `git status --short` in the review worktree after the review: clean, HEAD `ee92d7fcb`
- Dispositions: 3 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task and no new case. Two cases get their start state.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Saya meninjau delta PLAN c346d640e..ee92d7fcb. F1, F2, dan F4 selesai, sedangkan F3 masih terbuka pada T13.11. Tetapkan fixture 500 versi pada tes route sebelum menutup F3.

Findings:
- id: F3
  severity: medium
  rule: ADR 0026 §1 dan §3, D10, S22, T02
  path: docs/plans/2026-12-04-qc-sampling-standard.md:794
  evidence: T13.11 meminta respons 200, take 500, dan semua baris dari fixture yang ukurannya bebas. Route yang mengembalikan maksimal 100 baris sambil melaporkan take 500 masih lulus jika fixture berisi paling banyak 100 baris. T11.20 mengunci 500 baris pada service, sehingga tes itu juga dapat lulus saat pembatasan terjadi di route. T19.2, T20.13, dan baris Pager sudah menutup bagian FE dari F3.
  fix: Pakai fixture T11.20 di T13.11. Tegaskan bahwa GET tanpa filter dengan take=500 harus memberi 200, data.take=500, dan tepat 500 item.
  disposition: Accepted. T13.11 runs on the fixture of T11.20: `GET` without a filter and with `take=500` returns 200, `take` 500, and exactly 500 items. Covered by lesson L466.
- id: F5
  severity: low
  rule: FD04, FQ03
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1059
  evidence: T20.13 tidak menentukan halaman awal. Dari page=1, pemeriksaan page=1 tetap lulus jika handler hanya mengganti take. Baris Pager di docs/modules/qc/sampling-standard/ui.md:82 mensyaratkan reset.
  fix: Mulai T20.13 dari page=2 dengan take=25 dan data yang memiliki halaman kedua. Setelah memilih 500, periksa URL dan permintaan dengan page=1 dan take=500.
  disposition: Accepted. T20.13 starts on `page` 2 with `take` 25 and a second page; after the choice of 500 it checks `page=1` and `take=500` in the URL and the request. No lesson: a one-step slip.
- id: F6
  severity: low
  rule: -
  path: docs/lessons/L465-track-test-database-on-5432.md:16
  evidence: L465, indeks pelajaran, dan Execution Context menyebut bahwa tes migrasi menolak semua port selain 5432. apps/api/src/test/test-environment.ts:122–126 juga menerima target CI purchase_hardening_test di 127.0.0.1:55439 dengan user purchase_test. Guard suite paralel tetap mewajibkan 5432.
  fix: Batasi pernyataan pada slot lokal di L465, indeks pelajaran, dan Execution Context. Sebutkan pengecualian tes migrasi CI dan rujuk isMigrationTestDatabaseUrl.
  disposition: Accepted. L465, its index row, and `Execution Context` limit the claim to a local target and name the CI target of `isMigrationTestDatabaseUrl`. No lesson: a wording slip in a lesson.

Coverage: F1 selesai untuk T6, T9, dan T36. Saya mencocokkan kedua nama database _test pada 5432, slot Redis, scope perintah, dan default empat clone dengan test-environment.ts, test-parallel.ts, dan flow §6.4. F2 selesai pada T11.20, N11, dan T16. Fixture dapat dibangun dalam READ COMMITTED dengan membuat satu draft, mengisi matriks valid, lalu menerbitkannya sebelum membuat draft berikutnya. Ulangi untuk 499 nomor versi unik dan buat draft terakhir setelah publikasi ke-499. Ini mengikuti data.md:133–169 dan flow.md:19–29. N11 meminta EXPLAIN (ANALYZE, BUFFERS) untuk page dan count dari fixture tersebut, tanpa filter serta dengan DRAFT dan PUBLISHED. T16 bergantung pada pekerjaan BE yang sudah menyediakan fixture dan route. Jika bukti memerlukan indeks, N11 menugaskan migrasi ke ARC sesuai Path ownership dan O4. F4 selesai di api.md:30. Saya cocokkan zListTake di boundary.ts:75, MAX_LIST_WINDOW di :90, dan withListWindow di :117.

Saya mencocokkan README AC27 dan SOP, baris Pager dan default di ui.md, status 200 dan 422 serta urutan tetap di api.md, dan ADR 0026. Opsi ukuran di data-table-pagination.tsx:30 cocok. T20.4 membuktikan pergantian halaman default. T20.13 membuktikan pilihan 500 dan masih perlu kondisi awal F5. Saya memeriksa pemetaan AC27 dan Pager, ledger d1, L465–L466, serta pembagian path pada docs/team.md di basis a997d53ae. Perubahan README dan ui.md dilakukan SA. Perubahan api.md dan rencana dilakukan ARC. Path tes tetap pada track BE dan FE. Saya tidak menemukan temuan high di luar delta.

### Coverage (owasp.md)
- Idempotency: not found: saya memeriksa kontrak replay, urutan lock per key, dan kasus replay write. Delta menambah bukti GET.
- Race conditions: not found: saya mencocokkan guard satu draft, transisi publikasi, dan kasus held lock yang dirujuk.
- N+1: not found: saya memeriksa perbandingan jumlah query, spy driver yang dirujuk, dan bukti EXPLAIN page dan count pada 500.
- A01 Access control / API1 / API5 / API7: not found: saya mencocokkan key read dan manage, scope Incoming, serta kasus 401/403. SSRF n/a karena tidak ada URL keluar. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: found: F6 pada klaim dokumentasi guard port. Slot lokal dan isolasi Redis cocok dengan rencana.
- A03 Supply chain: n/a: delta tanpa perubahan dependensi.
- A04 Cryptography: n/a: delta tanpa perubahan hash, token, atau secret.
- A05 Injection: not found: saya memeriksa enum status, urutan tetap, dan batas parameter list.
- A06 Insecure design / API6: not found: saya memeriksa guard publikasi, sumber status dari server, dan izin baca maupun kelola.
- A07 Authentication / API2: not found: saya mencocokkan kasus 401/403 di T13 dengan kontrak. Delta tidak menyentuh login atau refresh.
- A08 Data integrity: not found: saya mencocokkan fixture dengan transisi draft, matriks valid, dan guard imutabilitas. Callback dan outbox n/a.
- A09 Logging and alerting: not found: saya memeriksa aturan log tanpa body dan aktivitas mutasi di bagian yang dirujuk.
- A10 Exceptional conditions: not found: saya memeriksa respons 422 untuk take=501 dan window di atas 10.000.
- API3 Object properties: not found: saya mencocokkan bentuk respons list dengan kontrak dan batas input query.
- API4 Resource consumption: found: F3 pada bukti kapasitas route. Batas skema, window, dan pengukuran page dan count sudah tercakup.
- API9 Inventory: not found: saya mencocokkan GET list dengan konsumen Pager dan tugas Postman.
- API10 Third-party APIs: n/a: delta tanpa panggilan pihak ketiga.

Limitations: Review statis pada ee92d7fcb. Saya sempat memanggil team:whoami sesuai boot repo. Perintah itu mencoba fetch dan gagal menjangkau origin/staging. Saya tidak mengulangi fetch, dan status worktree bersih. Saya tidak menjalankan tes, build, atau gate sesuai dispatch. Bukti runtime menunggu eksekusi. Field PENDING yang disebut dispatch tetap menunggu tahap pemiliknya.
