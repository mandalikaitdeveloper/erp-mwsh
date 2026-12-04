# PLAN delta review d4 — QC sampling standard

- Reviewed commit: `d52f04a48` (branch `feature/qc-aql-engine`)
- Stage: PLAN, delta round 4 after the plan approval (delta `4bdaf4711..d52f04a48`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_aed99fe4b1f6`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (2 findings: 1 medium, 1 low). F7 and F9 to F12 of round 3 are closed; F8 stays open in T12.1
- `git status --short` in the review worktree after the review: clean, HEAD `d52f04a48`
- Dispositions: 2 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task and no new case ID. T12.1 changes two rows. Every changed path is an `ARC` path.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] F8 masih terbuka di T12.1 karena jalur service belum menguji kode dokumen yang hanya berisi tab atau baris baru. F7 dan F9–F12 sudah tertutup. Saya menemukan satu masalah redaksi pada L447.

Findings:
- id: F8
  severity: medium
  rule: BR5, D13, L131
  path: docs/plans/2026-12-04-qc-sampling-standard.md:724
  evidence: T12.1 menguji kode dokumen kosong dan berisi spasi, lalu menguji tab hanya pada revisi. Pemeriksaan kode dokumen yang membuang spasi biasa saja masih lulus. Jika kode dokumen berisi satu tab dan revisi valid, service seperti itu tetap mencoba publikasi. CHECK menolaknya dengan 23514, sehingga kontrak 422 dengan rincian penyebab belum teruji pada jalur ini. T9.7 menguji tab pada kode dokumen langsung di database. `data.md:74` dan `api.md:137` sudah benar.
  fix: Di T12.1, ganti varian kode dokumen berisi spasi dengan satu tab atau satu baris baru. Pertahankan revisi dan seluruh prasyarat publikasi lain valid. Periksa 422 `SAMPLING_STANDARD_INCOMPLETE`, penyebab kode dokumen di `details`, serta baris, `version`, dan event yang tetap sama.
  disposition: Accepted. T12.1 sends a document code of one tab with a valid revision, and a revision of one line break with a valid document code. Every other publish condition holds, and `details` names the blank field. Lesson L447 (evidence line of d4).

- id: F13
  severity: low
  rule: BR5
  path: docs/lessons/L447-plan-named-case-per-clause.md:32
  evidence: Frasa “no blank text” memberi larangan umum. T6.7 justru menerima string kosong untuk empat field teks saat menyimpan draft. Larangan BR5 berlaku pada kode dokumen dan revisi saat publikasi. Frasa “three decimals” juga mengaburkan bahwa tiga adalah batas atas.
  fix: Tulis “at most three decimal places for AQL” dan “nonblank document code and revision on publish”. Pertahankan contoh yang mengisolasi setiap aturan.
  disposition: Accepted. The L447 evidence line says "at most three decimal places for AQL" and "a nonblank document code and revision on publish". No lesson: a wording slip in a lesson.

Coverage: Saya meninjau delta `4bdaf4711..d52f04a48`, disposisi F7–F12, kasus yang berubah, Coverage, Ledger, dan bukti L447. F7 tertutup di T6.5 karena 1.234 dan 1.2345 sama-sama berada dalam rentang tetapi menghasilkan keputusan berbeda. F9 tertutup di `data.md:97` karena alasannya sekarang membedakan penggantian matriks draft dan sifat tetap baris plan serta event. F10 tertutup di `api.md:65` karena kewajiban mengirim keempat key menyebut `PUT` pengganti draft. F11 tertutup di T13.10 karena kontrol membaca keempat key dan memeriksa `""` pada masing-masing key. F12 tertutup di Ledger karena `map:` terbatas pada unique key dan indeks dalam tabel nama. Primary key dan foreign key memakai nama bawaan Prisma.

Saya mencocokkan README BR1, BR5, BR15, AC7–AC9, AC26–AC27, Codebase findings dan SOP decisions dengan `api.md` → Request bounds, Version response dan Error cases, `data.md` → Models, Column decisions dan Data rules, `flow.md` → Status lifecycle dan Idempotency, serta `ui.md` → Elements, Forms, States dan Pager. BR5 sudah mengharuskan kode dokumen dan revisi terisi saat publikasi. Contoh AC26 dengan kode kosong tetap ada di T12.1. Varian whitespace memperluas uji aturan yang sama. T9.7 memakai matriks valid dan memeriksa SQLSTATE serta nama CHECK. T6.7 tetap mengizinkan `""` pada draft dan menolak `null` atau key yang hilang. T12.3 dan T22.15 tetap membuktikan jalur publikasi berhasil. AC27 dan Pager tetap merujuk kasus yang memeriksa `take=500` dan pengembalian `page` ke 1. N11 dan T16 meminta bukti page serta count untuk setiap pilihan filter sesuai ADR 0026 §§1, 3, dan 4.

Saya memeriksa Path ownership (`docs/team.md`), aturan alur §§5, 6.2, dan 7, catatan N1 dan N13, serta dependensi T6 → T8 → T9 → T11 → T12 → T13 yang relevan. T6 menguji kontrak shared di path ARC. T9, T12, dan T13 memakai file uji serta fixture yang tersedia di track BE. Ledger mencatat checkpoint skema sebelum commit T6 dan penghapusan tiga `DROP INDEX` yang tidak terkait pada fase B sesuai O4/L085. Kelima path pada commit sesuai kepemilikan ARC. Saya menerapkan butir katalog BE/FE dan kebijakan uji yang relevan dengan delta. Tidak ada temuan high di luar delta.

### Coverage (owasp.md)
- Idempotency: not found. `flow.md` mengunci scope dan key sebelum membaca replay. T11.16–T11.18 dan T12.9–T12.11 memeriksa replay, konflik, dan satu efek.
- Race conditions: not found. Saya memeriksa partial unique satu draft, urutan lock, T9.18–T9.21, serta T12.6 dan T12.7.
- N+1: not found. T11.5 membandingkan jumlah pernyataan. N11 dan T16 meminta telaah D09 serta EXPLAIN page dan count. T19.2 memeriksa penerusan `take` dan probe draft.
- A01 Access control / API1 / API5 / API7: not found. Saya memeriksa izin baca dan kelola, T13.1–T13.3, dan scope kategori PO pada lot. API7 n/a karena delta tidak menerima URL tujuan. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: not found. Saya memeriksa batas 64 KiB, target database `_test`, dan pemisahan slot Redis yang dicatat di Execution Context.
- A03 Supply chain: n/a. Delta tidak mengubah dependensi.
- A04 Cryptography: n/a. Delta tidak mengubah token, secret, atau hash.
- A05 Injection: not found. Search status dibatasi enum, urutan list tetap, dan pola CHECK tidak berasal dari input.
- A06 Insecure design / API6: found. F8 menyisakan variasi input yang belum membuktikan penolakan pada service.
- A07 Authentication / API2: not found. T13.1–T13.2 mempertahankan 401 dan 403. Delta tidak menyentuh login atau refresh.
- A08 Data integrity: found. F8 pada bukti pemeriksaan awal service. CHECK database pada T9.7 mencakup kedua field. T6.5 menguji batas presisi di dalam rentang. Guard plan beku dan event append-only tetap tercakup.
- A09 Logging and alerting: not found. T13.8–T13.9 memeriksa satu log aktivitas per mutasi yang diterima dan ketiadaan body pada log request. Delta tidak mengubah alerting.
- A10 Exceptional conditions: found. F8 menyisakan kemungkinan 23514 mencapai jalur error umum alih-alih 422 domain dengan penyebab yang benar.
- API3 Object properties: not found. T6.5 membedakan batas presisi, T6.7 menetapkan bentuk input, dan T13.10 memeriksa nilai empat key. Respons versi mengekspos email aktor sesuai kontrak.
- API4 Resource consumption: not found. Saya memeriksa batas body, matriks 50 × 7, panjang teks, `take` 500, window 10.000, dan rencana EXPLAIN.
- API9 Inventory: not found. Saya mencocokkan enam endpoint standar dengan cakupan route dan tugas Postman T28.
- API10 Third-party APIs: n/a. Delta tidak menambah panggilan pihak ketiga.

Limitations: Review statis pada commit `d52f04a48`. Saya tidak mengubah file atau menjalankan tes, build, dan gate. Edit Prisma dan SQL yang belum dikomit, hasil runtime, dan bukti fase B berada di luar target PLAN ini. Contract SHA, reset SHA, dan nomor PR ARC menunggu T6–T8. Penunjukan reviewer CODE branch dan reviewer akhir ada pada pemegang QA.
