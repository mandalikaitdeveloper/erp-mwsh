# PLAN review r5 — QC sampling standard

- Reviewed commit: `5863af2b9` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 5 (delta `cc45806a0..5863af2b9`), the last round of the review cap
- Reviewer: Codex CLI through Orca (dispatch `ctx_ce3339ad3939`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (6 findings: 4 medium, 2 low)
- `git status --short` in the review worktree after the review: clean, HEAD `5863af2b9`
- Dispositions: 6 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task. The plan fixes are in the `ARC` commit after this review.
  The text fixes of `ui.md` → States and README → Clarifications are `SA` work (F6) and wait
  for the `SA` follow-up commit.
- Cap: the review cap of 5 is reached with medium findings open. The pipeline stops, and the
  user decides the next step (`orchestrator` → Stop rules). No reviewer has seen these fixes.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Tiga perbaikan ronde 4 masih parsial. Guard T40 belum terbukti menolak 401 dari pembacaan lama setelah grant kembali ke nilai awal, klasifikasi respons akses masih bertentangan dengan API client, dan T14.11 belum memastikan jumlah lot yang memakai jalur perhitungan bertambah.

Findings:
- id: F1
  severity: medium
  rule: FS01, S05, AB4
  path: docs/plans/2026-12-04-qc-sampling-standard.md:374
  evidence: Ronde 4 F1 parsial di T40.5–T40.6. T40.2 menguji A → B → A setelah pembacaan A selesai. T40.5–T40.6 belum menahan pembacaan A sampai setelah grant kembali ke A. auth-scope.ts:9–16 menghasilkan scope yang sama, dan auth.store.ts:98–107 memungkinkan urutan itu dalam satu generasi. Guard yang hanya membandingkan scope dapat lulus semua kasus saat ini. Saat 401 lama tiba setelah A kembali, pembatalan cache saja tidak mencegah api.ts:278–319 memulai refresh atau mengakhiri sesi act-as.
  fix: Perjelas di N16 bahwa pembatalan read membuat isCurrent tetap false untuk request itu. Tambahkan varian T40.6 dengan GET A tertahan, A → B → A, lalu 401 lama. Tegaskan bahwa guard tetap false, sesi aktif tetap hidup, dan tidak ada refresh atau replay.
  disposition: Accepted. Note N16 says that the guard belongs to one read: it is false for good once the cleanup cancelled that read, also when the same scope comes back. T40.6 has the variant with a held `GET` of scope A, grants A → B → A, and a late 401: the guard stays false, no refresh and no replay go out, and the session stays. Lesson L461 extended.

- id: F2
  severity: medium
  rule: D09, T09
  path: docs/plans/2026-12-04-qc-sampling-standard.md:785
  evidence: Ronde 4 F6 parsial di T14.11. Koreksi keputusan kini sejenis dan kedua fixture memuat plan live serta snapshot. Namun fixture besar tetap dapat berisi hanya satu RM tanpa uom_snapshot, satu lot yang memenuhi api.md:98, dan satu snapshot tersimpan. Lima RM dan sepuluh lot tidak memastikan ketiga jumlah itu bertambah. Pembacaan versi per lot yang memenuhi syarat atau pembacaan unit per RM tanpa snapshot dapat lolos, meski N11 pada baris 299–301 dan flow.md:95–97 menetapkan batching.
  fix: Pada fixture besar, wajibkan beberapa lot PCS dengan HOLD tersisa dari RM berbeda tanpa snapshot, serta beberapa keputusan dengan plan tersimpan. Tegaskan jumlah plan live dan snapshot masing-masing sebelum membandingkan trace.
  disposition: Accepted. T14.11 fixes the counts of the large input: five RMs with an empty unit snapshot, five `PCS` lots with HOLD quantity left (one of each RM), and three decided lots with stored plans. The test asserts one computed and one stored plan for the small input, and five and three for the large one, before it compares the traces. Lesson L456 extended.

- id: F3
  severity: medium
  rule: FS12, FQ08, DS-M07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:341
  evidence: Ronde 4 F4 parsial. T20.12, T21.13, T22.16, dan T24.14 sudah membuktikan Periksa Akses hanya membaca pada 403 dengan scope tetap. N15 masih menyatakan bahwa 403 selalu menjaga scope. api.ts:105–111 dan auth.bridge.ts:47–54 justru menghapus sesi pada 403 Account is not active. N15 juga menganggap setiap 401 mengakhiri sesi, padahal api.ts:291–319 dapat memulihkan token akun dan menyelesaikan resend. ui.md:202–205 masih menjanjikan retensi key dan payload untuk 401, sedangkan baris 221–223 menyatakan keduanya dihapus. README.md:412–413 juga merangkum aturan sebagai status HTTP mutlak.
  fix: Selaraskan N15, ui.md States, dan klarifikasi README. Terapkan Periksa Akses dan retensi pada penolakan akses dengan scope tetap. Hapus key dan payload saat scope berubah, termasuk 401 terminal dan 403 akun nonaktif. Pertahankan varian act-as di T21.13 dan jadikan efek sesi sebagai pembeda eksplisit.
  disposition: Accepted. Note N15 classifies an access refusal by its effect on the session, with the three cases in which the API client ends the session, and the 401 that the refresh repairs. The cases T20.12, T21.13, T22.16, and T24.14 already name the unchanged scope; T21.13 keeps the act-as variant. The text of `ui.md` → States and of README → Clarifications is `SA` work (F6): it goes into the `SA` follow-up commit. Lesson L455 extended.

- id: F4
  severity: medium
  rule: FS01, FS12, FQ03
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1166
  evidence: T24.21 meminta 401 terminal dari GET detail dengan scope tetap. GET detail memakai bearer sesi biasa tanpa header Authorization eksplisit. Pada jalur aplikasi, 401 act-as mengakhiri act-as, dan 401 akun yang tetap 401 setelah alur refresh mengakhiri sesi akun (api.ts:281–319). Mock yang menyuntikkan 401 dengan scope tetap dapat memenuhi T24.21 tanpa membuktikan alur itu. T24.21 merujuk T24.22 untuk 401 yang mengakhiri sesi, tetapi empat varian T24.22 tidak memicu 401.
  fix: Gunakan 403 dengan scope tetap dan 404 di T24.21. Tambahkan 401 saat reload dalam sesi act-as di T24.22. Tegaskan bahwa slot dan detail lama hilang saat sesi berakhir serta tidak muncul selama GET scope baru tertahan. Beri syarat scope tetap pada notice terminal di ui.md:244–246.
  disposition: Accepted. T24.21 uses a 403 and a 404 with the session scope unchanged. T24.22 has a fifth variant: a reload answered 401 in an act-as session. Note N10 says that a reload answered 401, and a 403 of an inactive account, are scope changes. The condition in `ui.md` → States goes into the `SA` follow-up commit (F6). Lesson L455 extended.

- id: F5
  severity: low
  rule: T01, L445
  path: docs/plans/2026-12-04-qc-sampling-standard.md:545
  evidence: T9.16 kini memakai receipt legacy dan gudang QC terpisah, sehingga kontrol FK dapat berjalan. Setelah refusal, cleanupQcRows menghapus Incoming (qc.fixture.ts:25–30). cleanupTracking mencari gudang QC dari Incoming yang masih ada (tracking.fixture.ts:66, :83–85). Urutan itu dapat lulus sambil meninggalkan gudang dari seedCountCorrection.
  fix: Setelah kedua cleanup di varian berplan, panggil cleanupQcCoverageWarehouses yang sudah ada. Tegaskan gudang fixture ikut hilang.
  disposition: Accepted. In the variant with a plan row, T9.16 calls `cleanupQcCoverageWarehouses()` after the two cleanups and asserts that no warehouse of the fixture stays. Lesson L445 extended.

- id: F6
  severity: low
  rule: docs/team.md §Path ownership dan §Position boundary
  path: docs/modules/qc/sampling-standard/ui.md:218
  evidence: Delta ronde PLAN mengubah States di ui.md dan Clarifications di README.md:406–413 di kelompok dokumen ARC. Plan hanya mencatat hand-off SA lama di T3. docs/team.md:357–372 membatasi edit ARC pada kedua file itu ke sel status dalam langkah records. Kujangga juga memegang SA, tetapi atribusi login tidak merekam perpindahan posisi.
  fix: Tempatkan perbaikan teks di kedua file dalam tindak lanjut SA dan catat hand-off kembali ke ARC. Pertahankan pembaruan plan di ARC.
  disposition: Accepted. The `ui.md` and README text fixes of this round are not in the `ARC` commit. They go into one `SA` follow-up commit with a ledger row and a hand-off back to `ARC`, after the boundary question to the user. Note N14 has the rule. The earlier review fix commits (`86c933edb`, `eb0da94b3`, `cc45806a0`, `5863af2b9`) changed those two files inside `ARC` commits; the ledger row of the follow-up names them. Lesson L468.

Coverage: Saya membandingkan cc45806a0..5863af2b9 dengan delapan disposition ronde 4, lalu mencocokkan baris yang berubah dengan README, ui.md, api.md, data.md, dan flow.md. Saya memeriksa Codebase findings, SOP decisions terkait, kepemilikan file T40, glob Vitest, dependensi task, N10/N11/N14–N16, dan bukti hand-off menurut docs/team.md, flow §5–§7, aturan atribusi, dan status PRD. Status ronde 4: F1 parsial (T40.5–T40.6), F2 tertutup (T9.16, dengan temuan teardown baru), F3 tertutup (T35 dan ARC PR 3 sebelum T27/T28, lalu T29 dan ARC PR 4), F4 parsial (N15 dan States), F5 tertutup (T40.3–T40.4 serta Verification T40), F6 parsial (T14.11), F7 tertutup (AB4, AB8, dan matriks UI), F8 tertutup (Ownership, lima commit PRD, dan penulis Execution Context). Tidak ada temuan di luar delta.

### Coverage (owasp.md)
- Idempotency: found: F3–F4. Memeriksa retensi key, payload, replay, pemisahan penolakan sebelum replay, dan perubahan scope.
- Race conditions: found: F1. Memeriksa respons baca tertunda saat grant kembali, serta urutan lock dan uji held-lock yang dirujuk.
- N+1: found: F2. Memeriksa bentuk fixture, trace per tabel, deduplikasi loader dan hook, serta panggilan Handover.
- A01 Access control / API1 / API5 / API7: found: F1, F3, F4. Memeriksa grant kategori, izin aksi, cache detail, dan respons akses. SSRF n/a karena delta tidak menerima URL. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found: memeriksa batas body yang dirujuk dan penghilangan body dari log. CORS dan header berada di luar delta.
- A03 Supply chain: n/a: delta tidak menambah dependensi atau lockfile.
- A04 Cryptography: not found: memeriksa bentuk digest plan_key dan komponen authScope. Kredensial dan cookie berada di luar delta.
- A05 Injection: not found: memeriksa validasi plan_key dan batas data masukan yang dirujuk. CSV dan print n/a.
- A06 Insecure design / API6: found: F1, F3, F4. Memeriksa otoritas server, scope baca, dan aksi yang tersedia saat recovery.
- A07 Authentication / API2: found: F1, F3, F4. Memeriksa refresh, berakhirnya act-as, dan 403 akun nonaktif.
- A08 Data integrity: found: F5. Memeriksa FK RESTRICT, rollback cleanup, peralihan built ke qa, dan jejak commit hand-off. Callback dan outbox n/a.
- A09 Logging and alerting: not found: memeriksa rujukan T13.8 dan T13.9 untuk activity log dan penghilangan body. Alerting infrastruktur berada di luar delta.
- A10 Exceptional conditions: found: F1, F3, F4. Memeriksa jawaban terlambat, refusal terminal, dan status recovery.
- API3 Object properties: not found: memeriksa kontrak plan_key, payload keputusan strict, serta perbedaan plan live dan snapshot.
- API4 Resource consumption: found: F2. Memeriksa batas matrix, jumlah statement, dan jumlah GET loader serta hook.
- API9 Inventory: not found: memeriksa consumer, urutan records, dan pemeriksaan contoh respons Postman di T28.1.
- API10 Third-party APIs: n/a: delta tidak menambah konsumsi API pihak ketiga.

Limitations: Review statis pada HEAD 5863af2b9 dengan worktree bersih. Tes, build, gate, migrasi, browser, dan operasi GitHub berada di luar dispatch ini. team:whoami memicu git fetch menurut scripts/team-config.ts:154–166, sehingga saya membaca kebijakan posisi secara lokal. Bukti runtime dan hasil merge aktual menunggu eksekusi.
