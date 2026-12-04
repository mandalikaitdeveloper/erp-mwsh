# PLAN review r4 — QC sampling standard

- Reviewed commit: `cc45806a0` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 4 (delta `eb0da94b3..cc45806a0`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_96b90b401d37`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (8 findings: 1 high, 5 medium, 2 low)
- `git status --short` in the review worktree after the review: clean, HEAD `cc45806a0`
- Dispositions: 8 accepted, 0 rejected. No fix changes a BR, AC, or AB row. `ui.md` → States
  changes one line into two (README → Clarifications → PLAN review r4).
- Structure of the fix: task numbers stay, and no task is new. T40 grows: files, cases
  T40.1–T40.6. The records move to ARC PR 4.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Rencana di cc45806a0 masih memungkinkan detail Incoming dari cache lama tampil ketika daftar izin kembali ke nilai sebelumnya. T9.16 juga meminta lot tanpa receipt, padahal skema mewajibkan receipt item. Hand-off terakhir, variasi uji batching, dan beberapa asersi FE masih perlu diperjelas sebelum start bundle.

Findings:
- id: F1
  severity: high
  rule: FS01, FS12, S05, AB4
  path: docs/plans/2026-12-04-qc-sampling-standard.md:342
  evidence: Ronde 3 F1 masih parsial di N16, T40.2, dan T24.22. auth-scope.ts:9–16 membentuk key dari nilai izin dan generasi. Perubahan daftar izin melalui auth.store.ts:98–107 dapat terjadi dalam generasi yang sama. Setelah izin A → B → A, key A identik dengan key yang sudah terisi. N16 tidak menghapus entry tersebut, dan default staleTime 15 menit di lib/query.ts:15 memungkinkan tampil tanpa GET baru. Selain itu, incoming.queries.ts:19–22 dan incoming.service.ts:27–28 tidak mengikat eksekusi GET ke scope key. Pembacaan tertunda untuk key lama dapat mulai setelah scope berganti. Tracking yang dirujuk N16 memakai pembersihan scope dan guard sebelum kirim serta sebelum menerima hasil, di tracking-scope.ts:39–61 dan tracking.queries.ts:371–414. Kasus saat ini hanya pindah ke scope yang belum punya cache.
  fix: T40 harus membatalkan dan membuang detail scope yang ditinggalkan, serta mengikat tiap GET dan hasilnya ke scope yang memulai. Gunakan guard auth yang sudah ada. Tambahkan file service dan file wiring yang perlu ke T40 serta ownership FE. Uji A → B → A dengan key A pernah sukses, GET baru ditahan, dan pembacaan scope lama yang masih tertunda. Di T24.22, buktikan detail dan payload lama absen sampai GET baru mengonfirmasi akses.
  disposition: Accepted. T40 now has three parts (note N16): the scope in the key, a watcher that cancels and removes the detail entries of other scopes on each scope change, and a guard that binds each read and its answer to the scope of its key. The service passes the guard to `apiFetch` as `isCurrent`. T40 lists the service file, the new scope file, and the `router.tsx` line; the fe ownership row has them. Cases T40.2 (the grant list that returns, with the new read held), T40.5 (cleanup and the late read), T40.6 (guard), and T24.22 (four variants, until the new read answers). Lesson L454 extended.

- id: F2
  severity: medium
  rule: D11, T01, L438
  path: docs/plans/2026-12-04-qc-sampling-standard.md:505
  evidence: Ronde 3 F5 tertutup di jalur layanan T15.18, tetapi kontrol T9.16 kini meminta lot fixture tanpa receipt dan menyebut seedCountCorrection sebagai contoh. QCLot.receipt_item_id wajib dengan FK di apps/api/prisma/schema.prisma:3225 dan :3243. seedCountCorrection membaca receipt yang sudah ada dan menyimpan receipt_item_id di qc.fixture.ts:73–87 dan :103–117. Receipt dari receivePhysical akan memakai gudang QC. cleanupTracking menghapus gudang Incoming sebelum receipt di tracking.fixture.ts:83–93, jadi fixture itu juga tidak dapat dipakai begitu saja sebagai kontrol yang harus lulus.
  fix: Gunakan pola tracking.read.test.ts:142–154. Buat legacy receipt pada gudang tujuan PO dan lot fixture di gudang QC terpisah. Tambah keputusan lewat fixture, lalu pertahankan varian dengan dan tanpa FK plan serta asersi rollback.
  disposition: Accepted. T9.16 follows `tracking.read.test.ts:141-154`: a legacy receipt on the destination warehouse of the PO, the lot of `seedCountCorrection` on its own QC warehouse with that receipt item, and a decision row from the fixture. Both variants and the rollback assertion stay. Lesson L438 extended.

- id: F3
  severity: medium
  rule: docs/team.md §Hand-offs, docs/prd/README.md §Status values
  path: docs/plans/2026-12-04-qc-sampling-standard.md:129
  evidence: T39 menutup masalah hand-off pertama dari ronde 3 F2. Hand-off terakhir masih meninggalkan Next pada track yang sudah selesai. T35 menggabungkan track terakhir, tetapi commit ledger dan built masuk ke branch integrasi baru saat ARC PR 3 di T29 membawa T27 dan T28 sekaligus. Selama penyiapan records, branch tetap menampilkan contract-locked dan Next lama. Saat PR 3 masuk, tip langsung menampilkan qa. docs/team.md:382–392 menetapkan built dan ledger saat hand-off terakhir. docs/prd/README.md:27–28 menempatkan built sebelum records.
  fix: Gabungkan commit T35 ke branch integrasi saat hand-off terakhir. Buat merge commit itu sebagai prasyarat T27 dan T28. Tempatkan records di PR ARC berikutnya dan selaraskan Gate order, daftar PR, serta T29.
  disposition: Accepted. The T35 commit goes through its own ARC PR 3, which merges at the last track hand-off. T27 and T28 start from that merge and go into ARC PR 4. T29, `Per position`, `Gate order`, `Commit attribution`, and `Execution Context` agree. Lesson L453 extended.

- id: F4
  severity: medium
  rule: FS12, FQ08, DS-M07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:331
  evidence: Ronde 3 F6 parsial. T20.12, T21.13, T22.16, serta tambahan T24.14 memeriksa 403 saja. N15 dan ui.md:214–220 menyatakan bahwa 401 mempertahankan key, padahal api.ts:281–288 mengakhiri act-as pada 401 dan :317–319 dapat mengakhiri sesi biasa. Auth bridge mengubah scope di auth.bridge.ts:25–29 dan :45–49. use-command-outcome.ts:150–157 lalu melepas attempt milik scope lama. Kasus baru juga dapat lulus bila Periksa Akses hanya tampil dan tidak memeriksa akses.
  fix: Di N15 dan ui.md, bedakan 401 atau 403 dengan scope yang masih sama dari respons yang mengakhiri sesi. Untuk scope tetap, uji aksi Periksa Akses membaca ulang tanpa memicu write. Tambahkan satu varian 401 yang mengubah scope dan membuktikan key, payload, dan aksi Kirim Ulang hilang.
  disposition: Accepted. Note N15 and `ui.md` → States separate the two answers. A 403 keeps the scope, the key, and the payload, and "Periksa Akses" only reads. A 401 ends its session, so the scope changes and the key and the payload go. T20.12, T21.13, T22.16, and T24.14 click "Periksa Akses" and assert one read and no write. T21.13 has the 401 variant. Lesson L448 extended.

- id: F5
  severity: medium
  rule: FQ03, FQ07, FD05
  path: docs/plans/2026-12-04-qc-sampling-standard.md:862
  evidence: T40.3 ditandai fail first, tetapi loader dan hook saat ini sudah memakai satu key tanpa scope. Satu GET untuk pembukaan awal dapat lulus sebelum perubahan. Dengan entry yang masih segar, pembukaan ulang dapat memakai cache tanpa GET, sesuai lib/query.ts:15. Kalimat tentang handover tidak menegaskan bahwa hasil dari scope lain tidak dipakai. Dua file tes di Verification T40 menguji factory dan hook Incoming, dan handover-editor.test.tsx memalsukan useIncomingDetail. Kasus belum mengharuskan loader dan hook handover asli ikut diuji.
  fix: Jalankan loader asli dan hook halaman pada cache yang hanya berisi detail scope lama. Tegaskan satu GET untuk scope aktif dan key persis yang dipakai bersama. Tambahkan pemeriksaan useHandoverLotVersions asli pada cache yang sama. Cantumkan file tes dan perintah yang menjalankan kedua jalur.
  disposition: Accepted. T40.3 runs the real loader and the page hook on a cache that holds only a detail of another scope, and asserts one `GET` and the exact key of the active scope. T40.4 runs the real `useHandoverLotVersions` on such a cache. The T40 row names the test files and the command that runs both paths. Lesson L447 extended.

- id: F6
  severity: medium
  rule: D09, T09
  path: docs/plans/2026-12-04-qc-sampling-standard.md:749
  evidence: Ronde 3 F4 sudah membatasi hitungan per tabel, tetapi bentuk fixture T14.11 belum menjamin perbandingan setara. Hanya data besar memiliki koreksi keputusan. incoming.service.ts:189–195 memuat relasi lot dan sumber koreksi dari baris koreksi yang ada, sehingga source yang hanya ada di fixture besar dapat menambah statement tetap. Lot tunggal di fixture kecil juga boleh sudah habis HOLD. API menempatkan lot tersebut di jalur snapshot, bukan kalkulasi live (api.md:91–98).
  fix: Beri kedua fixture koreksi dari jenis yang sama dan setidaknya satu lot PCS dengan HOLD tersisa. Tegaskan bahwa detail keduanya mengandung rencana live serta snapshot pada riwayat keputusan sebelum membandingkan trace.
  disposition: Accepted. T14.11 gives both inputs a correction of the same kind, a `PCS` lot with HOLD quantity left, and a decided lot with a stored plan. The test asserts one computed plan and one stored plan in each answer before it compares the traces. Lesson L449 extended.

- id: F7
  severity: low
  rule: L230, T11, AB4, AB8
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1165
  evidence: T40.2 membuktikan data kosong selama GET ditahan. Kasus itu tidak memeriksa hasil pembacaan dengan atau tanpa izin kategori yang ditetapkan AB4 dan Matrix: see the plan of a lot. T20.12, T21.13, dan T22.16 memeriksa 403 ketika resend, sementara baris AB8 di README.md:224 menetapkan penolakan sebelum replay untuk generic 404 dan 422 VALIDATION_ERROR serta skenario replay lain. Ketiga kasus 403 membuktikan state akses di ui.md:218–220.
  fix: Tandai T40.2 sebagai bukti tambahan untuk fase loading saat scope berganti. Pertahankan T14.12 dan T24.22 sebagai bukti hasil akses. Simpan kasus 403 di baris UI untuk tiap write, tanpa mencantumkannya sebagai bukti skenario AB8.
  disposition: Accepted. T40.2 says that it proves the loading phase only; the AB4 line and the row "Matrix: see the plan of a lot" cite it as such, with T14.12 and T24.22 for the result of the access check. The AB8 line no longer cites T20.12, T21.13, and T22.16; the UI rows of each write keep them. No lesson: a one-step slip.

- id: F8
  severity: low
  rule: L228, L453, feature-plan §Ownership rules
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1223
  evidence: Baris docs masih tidak menyebut T39 pada jadwal branch ARC. Baris :1230 mengatakan empat commit PRD dan lalu menyebut lima task. T8 sekarang menulis Execution Context pada plan, sementara catatan metadata N14 hanya memberi pengecualian untuk ledger.
  fix: Selaraskan jadwal ownership dengan T39. Nyatakan lima commit PRD dan catat T8 sebagai penulisan metadata oleh sesi ARC. Pertahankan pemilik tunggal untuk tiap bagian plan.
  disposition: Accepted. The docs row names T39 and the T8 record in the schedule of the ARC branches. The text says five PRD commits. `Ownership` and note N14 say that the `ARC` holder's session is the one writer of `Execution Context`. No lesson: a one-step slip.

Coverage: Saya membandingkan eb0da94b3..cc45806a0 dengan 12 disposition, lalu mencocokkan task dan kasus yang berubah dengan README, ui.md, api.md, data.md, dan flow.md. Saya memeriksa Codebase findings dan SOP decisions yang terkait, pemilik path ARC/BE/FE/QA, urutan T8/T39/T35/T29, aturan antrean dan atribusi, serta sumber auth, cache, logging, dan fixture. Status ronde 3: F1 parsial (N16, T40.2, T24.22), F2 tertutup untuk hand-off pertama (T39), F3 tertutup (T13.9), F4 parsial (T14.11), F5 parsial (T9.16, jalur layanan T15.18 tertutup), F6 parsial (N15, T20.12, T21.13, T22.16, T24.14), F7 tertutup (T20.8, T21.12, T22.11, T22.14), F8 tertutup (N11, T16), F9 tertutup (T22.1, T22.7), F10 tertutup (T38.3, T38.4, dan Version: Load), F11 tertutup (T28.1), F12 tertutup (T7 dan T8). Tidak ada temuan di luar delta.

### Coverage (owasp.md)
- Idempotency: found: F4, F7. Memeriksa retensi key dan payload, replay setelah dialog ditutup, penolakan sebelum replay, serta contoh 201/200.
- Race conditions: not found: memeriksa urutan lock PO, Incoming, replay, lalu lot di flow.md serta uji held-lock dan guard yang dirujuk.
- N+1: found: F5, F6. Memeriksa hitungan tabel, bentuk fixture, replay tanpa write, serta deduplikasi GET Incoming.
- A01 Access control / API1 / API5 / API7: found: F1, F4, F7. Memeriksa izin kategori, peralihan akun/act-as/izin, dan respons akses. SSRF n/a karena perubahan tidak menerima URL tujuan. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found: memeriksa batas body dan log tanpa body pada 422 schema validation. CORS dan header berada di luar delta.
- A03 Supply chain: n/a: delta tidak menambah dependency atau lockfile.
- A04 Cryptography: not found: memeriksa kontrak digest dan bahwa authScope tidak membawa token. Kunci, cookie, dan penyimpanan kredensial tidak berubah.
- A05 Injection: not found: memeriksa pembacaan serta batas nilai wire yang dirujuk. CSV, print, dan HTML mentah n/a.
- A06 Insecure design / API6: found: F1, F2, F4. Memeriksa otoritas server, cleanup dengan FK, dan kontrol write selama recovery.
- A07 Authentication / API2: found: F4. Memeriksa dampak 401 pada act-as, refresh, dan reset scope. Login dan rotasi token berada di luar delta.
- A08 Data integrity: found: F2, F3. Memeriksa FK restrict, rollback cleanup, bukti hand-off, dan urutan status. Callback dan outbox n/a.
- A09 Logging and alerting: not found: T13.9 menguji tiga write pada jalur schema 422 dan jalur diterima. T13.8 menguji activity log. Alerting infrastruktur berada di luar delta.
- A10 Exceptional conditions: found: F4, F5, F6. Memeriksa respons akses, recovery, Coba lagi, dan refresh yang gagal setelah commit.
- API3 Object properties: found: F1. Memeriksa paparan lot dan plan saat scope berganti, payload keputusan strict, dan ketiadaan plan_key pada snapshot.
- API4 Resource consumption: found: F5, F6. Memeriksa batas 64 KiB, ukuran matrix, pagination, jumlah statement, dan jumlah GET.
- API9 Inventory: not found: memeriksa consumer dari endpoint yang terkait dan contoh Postman T28.1, termasuk envelope, 201, replay 200, dan 409.
- API10 Third-party APIs: n/a: delta tidak menambah konsumsi API pihak ketiga.

Limitations: Review statis pada HEAD cc45806a0. Saya tidak mengubah berkas atau menjalankan tes, build, gate, migrasi, browser, atau operasi GitHub. team:whoami menjalankan git fetch menurut scripts/team-config.ts:154–166, sehingga tidak dijalankan dalam dispatch baca-saja ini. Bukti runtime dan keadaan branch saat merge menunggu eksekusi.
