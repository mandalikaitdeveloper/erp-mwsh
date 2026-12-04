# DESIGN review r2 — QC sampling standard

- Reviewed commit: `44ca2b769` (branch `feature/qc-aql-engine`)
- Stage: DESIGN, round 2 (delta `066b4b9f3..44ca2b769` and the round 1 dispositions)
- Reviewer: Codex CLI through Orca (dispatch `ctx_8b436590e714`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `SA` and `ARC`)
- Verdict: REVISE (14 findings: 3 high, 7 medium, 4 low)
- `git status --short` in the review worktree after the review: clean, HEAD `44ca2b769`
- Dispositions: 14 accepted, 0 rejected. F4 changes an approved rule (BR12); the user answered it
  on 2026-12-04 (L022). Fix commit: see the plan ledger row `review-DESIGN r2`.

## Reviewer reply (verbatim) with dispositions

DESIGN r2 REVISE
Verdict: REVISE
Summary: [Certain] Saya memeriksa delta DESIGN 066b4b9f3..44ca2b769 dan seluruh disposisi F1–F23. Angka pada AC27–AC36 cocok dengan aturan dan matriks, tetapi replay paralel, penguncian matriks, dan konfirmasi rencana masih memiliki skenario yang gagal. Selesaikan temuan high dan medium sebelum contract lock.

Findings:
- id: F1
  severity: high
  rule: S11, T08, DS-M07, FS12
  path: docs/modules/qc/sampling-standard/flow.md:36
  evidence: Langkah 4 mengandalkan benturan UNIQUE event, padahal penolakan state bisa terjadi sebelum INSERT event. Dua request Simpan dengan key dan expected_version yang sama dapat sama-sama luput dari replay check awal. Request kedua menunggu lock, lalu mendapat STALE_VERSION tanpa pernah mencapai UNIQUE event. Create dapat lebih dulu mendapat SAMPLING_STANDARD_DRAFT_EXISTS, dan delete dapat lebih dulu mendapat NOT_FOUND. UI menganggap setiap 409 atau 404 pada resend sebagai kegagalan pasti (ui.md:196–199), walau request pertama sudah commit. Scope hanya operasi dan aktor. Tanpa slug dan query mutasi dalam hash, percobaan pada dua slug dengan body yang sama dapat mengembalikan hasil slug pertama.
  fix: Serialkan scope dan key sebelum guard mutasi. Baca replay lagi setelah mendapat lock. Masukkan slug, body, dan query mutasi yang tervalidasi ke hash. Isi postReplayCodes hanya dengan kode yang membuktikan kegagalan setelah replay check tersebut. Uji replay paralel keempat mutasi, payload atau slug berbeda, serta penolakan yang terjadi sebelum replay check.
  disposition: Accepted. A state guard could answer before the event insert, so the unique key did not serialize two sends. L232 and L305 already hold the rule; the author did not apply them. Fix: `flow.md` → Idempotency. Each write takes `pg_advisory_xact_lock` on scope and key (precedent `stock-document.service.ts:152`), then reads the replay, then runs its state guards. The request hash holds the slug, the body, and the delete query. `postReplayCodes` lists only the state codes of step 4. AB8 adds the parallel sends and the other slug. Lesson: L438 extended (L232, L305).

- id: F2
  severity: medium
  rule: D14, T07, AB10
  path: docs/modules/qc/sampling-standard/data.md:140
  evidence: Trigger per baris mengambil FOR SHARE pada standar setelah PostgreSQL mengunci tuple target untuk UPDATE atau DELETE. A menjalankan Simpan dan memegang lock standar. B menjalankan UPDATE langsung atas satu cell, memegang lock cell, lalu menunggu standar di trigger. A mengganti matriks dan menunggu cell B. Urutan standar–rentang–sel dalam flow.md:26–29 berlaku untuk service. Trigger sendiri tidak menjamin urutan tersebut. [PostgreSQL trigger executor](https://raw.githubusercontent.com/postgres/postgres/REL_18_STABLE/src/backend/commands/trigger.c), [PostgreSQL row locks and deadlocks](https://www.postgresql.org/docs/18/explicit-locking.html)
  fix: Wajibkan lock standar sebelum DML anak melalui jalur tulis yang dapat diberlakukan. Alternatifnya, buat trigger gagal tanpa menunggu saat lock induk bertabrakan. Uji Simpan atau cascade Hapus melawan UPDATE langsung pada cell dengan dua koneksi.
  disposition: Accepted. PostgreSQL locks the target row before a row trigger runs, so a wait for the parent inside the trigger can deadlock with a save. Fix: the matrix triggers lock the parent `FOR SHARE NOWAIT` and fail at once on a conflict (`data.md` → Data rules, lock protocol). The service holds the parent lock first, so it never meets that failure. AB10 adds the two-connection case. Lesson: L443.

- id: F4
  severity: high
  rule: BR7, BR11, BR12, S10, T07
  path: docs/modules/qc/sampling-standard/ui.md:135
  evidence: Submit memakai slug dari detail yang sedang tersedia. Dialog saat ini menyelaraskan baris ketika detail berubah dan mempertahankan input (incoming-decision-dialog.tsx:74–98). Operator memeriksa 315 pcs untuk versi 1. Refetch saat dialog terbuka mengganti detail dengan versi 2. Submit dapat mengirim slug versi 2 tanpa operator memeriksa 200 pcs. Ada celah dengan slug yang sama pula. Saat uom_snapshot null, flow.md:67–69 memakai nama unit master saat ini. Ganti PCS menjadi ROLL setelah operator memeriksa lot. Perubahan nama unit tersedia di unit.service.ts:125–140 dan tidak menaikkan versi Incoming atau lot. POST dapat berhasil tanpa snapshot meski operator melihat rencana PCS.
  fix: Ikat submit pada rencana yang ditampilkan untuk konfirmasi. Wajibkan pemeriksaan ulang saat detail mengganti rencana, termasuk saat slug tetap sama dan status applicable berubah. Bandingkan identitas rencana yang dikonfirmasi dengan hasil server pada lot yang dikunci. Perluas AC35 dengan background refetch dan perubahan unit fallback.
  disposition: Accepted. The dialog follows each reload of the detail (`incoming-decision-dialog.tsx:74-91`), and a unit rename raises no lot version (`unit.service.ts:125-140`, fallback at `incoming.service.ts:337`). The fix changes BR12, so the user decided it first (L022): refuse when the plan of a lot differs, for any cause (user, 2026-12-04). Fix: each lot plan carries a server-built `plan_key`; the decision item sends it as `sampling_plan_key`; the server compares it with the plan on the locked lot and answers 409 `SAMPLING_PLAN_CHANGED` (`api.md` → Plan key, `flow.md`). The dialog keeps the plans of its open and replaces them only on "Tampilkan Rencana Terbaru" (`ui.md`). The request-level `sampling_standard_slug` and the detail field `sampling_standard` are removed. BR12, AB13, and AC35 changed; AC37 added. Lesson: L444.

- id: F6
  severity: low
  rule: H01, BR10, BR12
  path: docs/modules/qc/sampling-standard/api.md:75
  evidence: AC31, tipe Decimal(18,2), dan CHECK menutup konflik batas snapshot. Tipe wire lot_qty masih tidak disebut. API bisa mengirim string Decimal atau bilangan JSON. UI dan shared schema perlu satu bentuk yang sama.
  fix: Nyatakan lot_qty sebagai bilangan bulat JSON dalam batas yang ditetapkan. Uji bentuk wire dan penyimpanan pada batas yang dipilih.
  disposition: Accepted. `api.md` → Sampling plan states `lot_qty` as a JSON whole number from 1 to 999,999,999,999, below 2^53. The wire and storage test at the bound is a plan task. No lesson: a one-step clarification.

- id: F7
  severity: medium
  rule: D11, BR12, AB12
  path: docs/modules/qc/sampling-standard/data.md:160
  evidence: Restrict dan frozen trigger menutup F7 untuk data aplikasi. Instruksi agar seluruh fixture yang menghapus QCDecision juga melakukan TRUNCATE lima tabel merusak batas cleanupTracking. Fixture itu menghapus hanya data PO yang didaftarkan pemanggil (tracking.fixture.ts:42–75). TRUNCATE ikut menghapus standar dan snapshot dari PO lain pada database worker yang sama.
  fix: Batasi TRUNCATE lima tabel pada reset global test DB. Tetapkan cleanup yang mencakup hanya data milik fixture. Jika fixture Tracking tidak membuat snapshot, jaga prasyarat tersebut secara eksplisit.
  disposition: Accepted. `cleanupTracking` removes only the rows of its own POs (`tracking.fixture.ts:42-75`). Fix: only the global reset (`setup.ts:22`) and `cleanupQcRows` (`qc.fixture.ts:9`, which already removes every QC row) truncate the five tables. A scoped cleanup never truncates; the precondition for the Tracking fixture is stated, and the `Restrict` FK fails loudly when a test breaks it (`data.md` → Data rules). Lesson: L445.

- id: F14
  severity: low
  rule: S03, S06, S22
  path: docs/modules/qc/sampling-standard/api.md:61
  evidence: Body, array, dan teks memiliki batas. Keputusan logging menyatakan body tervalidasi selalu dicatat. Middleware juga bisa membaca ulang body JSON kecil yang ditolak (request.logger.ts:35–47). Catatan adalah teks bebas dan tidak disamarkan oleh filter nama field (logger.ts:6–29). Klaim bahwa Catatan tidak memuat data pribadi tidak dijamin oleh kontrak.
  fix: Jelaskan perilaku logging pada input diterima dan ditolak. Tetapkan pembatasan Catatan di metadata melalui konfigurasi request logger yang sudah ada jika Catatan boleh membawa data pribadi.
  disposition: Accepted. The logger keeps a validated body and reads a refused small JSON body again (`request.logger.ts:38-47`); "Catatan" is free text. Fix: one `omitBody` row for `/api/app/qc/sampling-standard` in `OMIT_BODY` (`app.ts:77`), for accepted and refused requests. The event row keeps the content (`api.md` → Request bounds). No lesson: L170 covers a wrong claim about a neighbor code path.

- id: F16
  severity: low
  rule: H01, H04, module-documentation rule 2
  path: docs/modules/qc/sampling-standard/api.md:42
  evidence: is_active, waktu, dan field aktor sudah tersedia secara desain. Analogi yang dipilih untuk created_by memakai email aktor (incoming.service.ts:1519–1522), sedangkan README.md:265 menyatakan tidak ada data pribadi. Bentuk label yang dibagikan kepada seluruh reader Incoming belum diputuskan.
  fix: Nyatakan label aktor publik dan sumbernya. Selaraskan klaim privasi dengan label yang dipakai.
  disposition: Accepted. The actor label is the account email, as the Incoming response shows it today (`incoming.service.ts:1521`). `api.md` → Version response states the label and its readers. The README privacy line (Coverage C10) now names it as the only personal data. No lesson: a one-step clarification.

- id: F20
  severity: medium
  rule: BR3, BR15, D13, D14
  path: docs/modules/qc/sampling-standard/data.md:154
  evidence: Seed menyatakan insert bila belum ada PUBLISHED, tetapi database yang hanya memiliki DRAFT sudah memenuhi syarat ini dan menolak INSERT lewat indeks parsial. Jika bootstrap berjalan bersama penerbitan draf, cek awal juga bisa usang sebelum penomoran. Tanggal fixture 2026-07-13 lebih lama dari tanggal review. Jika seed memanggil jalur publish API, guard tanggal flow.md:23 menolaknya.
  fix: Tetapkan hasil seed saat ada draf yang dikelola pengguna. Serialkan keputusan bootstrap dengan create dan publish, atau tentukan penyelesaian konflik lalu baca ulang. Nyatakan bahwa seed memakai transisi database dengan guard matriks untuk tanggal historis. Tambahkan contoh database kosong, draf saja, versi terbit, dan bootstrap paralel.
  disposition: Accepted. Fix: `data.md` → Data rules. The seed runs one transaction under a `SHARE ROW EXCLUSIVE` table lock, so a create, a publish, and a second seed wait. It does nothing when any version exists, a draft too. It uses the database transition with the insert, matrix, and publish guards; the service date rule does not apply to the historical date. A table gives the four start states. Lesson: L446.

- id: F24
  severity: high
  rule: BR2, BR5, D13, D14, AB10
  path: docs/modules/qc/sampling-standard/data.md:143
  evidence: Desain menjanjikan guard database selalu memeriksa matriks yang telah commit. Di REPEATABLE READ, transaksi A mengambil snapshot berisi tujuh cell. B menghapus satu cell draf dan hanya mengambil FOR SHARE pada standar. Setelah B commit, A dapat mengunci dan mengubah baris standar yang versi tuple-nya tetap sama. Guard A masih melihat tujuh cell dari snapshot lamanya, lalu menerbitkan matriks dengan enam cell. Pembaca berikutnya tidak menemukan rencana untuk level yang hilang. [PostgreSQL transaction isolation](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-REPEATABLE-READ)
  fix: Tetapkan dan berlakukan isolasi serta visibilitas yang dipakai guard database. Alternatifnya, buat perubahan matriks menaikkan revisi induk sehingga snapshot lama gagal. Uji penghapusan cell dan publish dari snapshot lama melalui SQL langsung.
  disposition: Accepted. A guard query sees committed rows only at `read committed`. Fix: the insert, published, publish, and matrix guards refuse a transaction with another isolation level (`data.md` → Data rules, isolation). The QC services already run at `READ COMMITTED` (`incoming.service.ts:145`). AB10 adds the publish from a `REPEATABLE READ` snapshot. Lesson: L443.

- id: F25
  severity: medium
  rule: H06, S11, T08
  path: docs/modules/qc/sampling-standard/api.md:114
  evidence: sampling_standard_slug yang kosong karena absen melewati guard. Nilai null menyatakan operator melihat bahwa belum ada standar. Hash keputusan saat ini hanya memuat slug Incoming, versi Incoming, dan items (incoming.service.ts:1469–1475). Jika hash tetap, key yang sama dapat menerima replay meski slug standar berubah. Jika field baru selalu dimasukkan, qcRequestHash menyamakan properti undefined dengan null dan hash lama berubah untuk retry lama setelah deploy (qc.shared.ts:148–159).
  fix: Pertahankan bentuk hash lama bila field benar-benar absen. Untuk request baru, sertakan field dan bedakan null dari slug. Uji replay melintasi deploy, replay null, dan konflik saat key dipakai dengan slug atau kehadiran field yang berbeda.
  disposition: Accepted, on the new field of F4. The hash of a decision item gets `sampling_plan_key` only when the item has the field; an item without it keeps the present shape (`incoming.service.ts:1455-1463`). One key with another plan key, or with another presence, answers 409 `IDEMPOTENCY_CONFLICT` (`flow.md` → Main flow). The field is a text and never null, so the null case is gone. New AB15. Lesson: L447.

- id: F26
  severity: medium
  rule: S14, S17
  path: docs/modules/qc/sampling-standard/data.md:76
  evidence: Event dipakai sebagai sejarah perubahan dan bukti idempotensi, tetapi model hanya menetapkan hasil pertama dan UNIQUE. Untuk UPDATE, hasil detail adalah keadaan sesudah. Tidak ada jaminan keadaan sebelum tersimpan dari transaksi yang sama. Strategi never pada event juga belum menyebut larangan UPDATE, padahal mengubah request_hash atau result dapat mengubah jawaban replay.
  fix: Tetapkan event sebagai append-only dan tentukan sebelum/sesudah untuk setiap jenis perubahan atau dokumentasikan keputusan SOP yang disetujui. Pastikan hasil replay tetap terpisah secara semantik dari rekaman audit. Uji bahwa operasi ulang membaca hasil pertama yang sama.
  disposition: Accepted. Fix: `qc_sampling_standard_events` is append-only by a trigger (S17). It stores `before_state` and `after_state` per event type as the audit record, apart from `result`, the first answer for a replay (`data.md` → Models, Data rules). New AB14. S14 also names a required reason: the design keeps none and records that as an ASSUMPTION for the start bundle. No new lesson: L226 already says to read each clause of a cited rule row.

- id: F27
  severity: low
  rule: BR10, BR11
  path: docs/modules/qc/sampling-standard/api.md:75
  evidence: API membawa satu pemicu full_inspection. Untuk lot 2 pada AC36, limit versi 1 adalah 3 dan n cell contoh adalah 5. LIMIT dan LOT_NOT_ABOVE_SAMPLE sama-sama benar. Nilai sampel tetap benar, tetapi pesan Langkah Hitung belum deterministik.
  fix: Tetapkan prioritas kedua pemicu. Tambahkan hasil pemicu pada AC36 dan contoh yang hanya melewati syarat ukuran sampel.
  disposition: Accepted. `LIMIT` wins when both conditions hold (`api.md` → Sampling plan). AC36 names the limit 3 and the one cause; AC17 is the example that meets only the sample-size condition. No lesson: a one-step clarification.

- id: F28
  severity: medium
  rule: BR2, DS-M07, FS12
  path: docs/modules/qc/sampling-standard/ui.md:82
  evidence: AC29 secara sengaja mengembalikan respons create pertama setelah sesi lain menerbitkan draf. Respons tersimpan masih berstatus DRAFT, sedangkan UI menetapkan create membuka edit mode. Hasil yang sama dapat menunjuk ke slug yang sudah dihapus. Mapping respons pertama ke mode saat ini bertentangan dengan layar terbit atau not-found pada ui.md:186–189.
  fix: Pakai replay sebagai bukti keberhasilan percobaan. Muat keadaan slug terkini sebelum menentukan mode halaman. Uji create replay setelah draft terbit dan setelah draft dihapus. Tangani refresh gagal dengan status keberhasilan yang sudah dikonfirmasi.
  disposition: Accepted. The page opens the version route after a create and takes its mode from the loaded `status`, never from the answer of the create. `ui.md` → States covers the replay after a publish, after a delete, and a failed load. AC29 extended. Lesson: L448.

- id: F29
  severity: medium
  rule: C01, S22, D13, AB6
  path: docs/modules/qc/sampling-standard/data.md:136
  evidence: Guard publikasi langsung hanya mensyaratkan setidaknya satu rentang. Sebanyak 51 rentang berurutan dengan tujuh cell per rentang lolos guard yang ditulis. GET dapat membaca versi terbit itu, tetapi Buat Versi Baru dapat menyalinnya menjadi draf yang ditolak oleh PUT (api.md:53). Batas biaya baca di flow.md:105 juga kehilangan dasar.
  fix: Berlakukan batas 50 pada semua versi yang dapat diterbitkan atau disalin. Tambahkan kasus SQL langsung dengan 51 rentang valid secara struktur dan kasus batas 50.
  disposition: Accepted. The publish guard now needs 1 to 50 ranges (`data.md` → Data rules). AB10 adds the direct write with 51 ranges and the bound 50. Lesson: L449.

Coverage: Saya memeriksa hunks kelima file pada commit 44ca2b769, catatan r1 dan empat jawaban pengguna, SOP decisions, Codebase findings yang berubah, kontrak dan consumer, permission matrix, serta contoh BR/AC/AB yang bersinggungan dengan delta. Saya mencocokkan schema dan route Incoming, hash dan replay QC, hook outcome, logger dan seed ERP, fixture cleanup, serta aturan matriks IQC. Semua delapan endpoint memiliki consumer, semua sel izin terisi, dan AC baru memiliki rujukan layar.

Disposisi r1: F1, F2, F4, F6, F7, F14, F16, dan F20 masih memiliki residu yang dijelaskan di atas. F3 sudah memiliki insert guard dan guard publikasi. Jaminan terhadap writer langsung masih terbuka di F24 dan F29. Perbaikan F8, F9, F10, F11, F12, F13, F15, F17, F18, F19, F21, F22, dan F23 dapat ditelusuri pada delta. Tugas PLAN yang disebut oleh disposisi F12, F22, dan F23 tetap menjadi bagian tahap berikutnya.

Pemeriksaan contoh: AC27 memberi 20 baris pada halaman 1 dan satu pada halaman 2. 101 × 100 = 10.100, melewati 10.000. AC28 sesuai BR14. AC29 cocok untuk replay berurutan di server, dengan celah UI dan paralel di F1 dan F28. AC30 menghasilkan rentang terbuka 9 ke atas setelah penghapusan terakhir, atau 2–15 dan 16 ke atas setelah penghapusan pertama. AC31 memakai cell Level III 315/21 pada rentang 500.001 ke atas. Limit 1.000.000 menghasilkan n 1.000.000 dan Ac/Re 21/22. AC32 cocok dengan urutan alasan dan saldo nol. AC33 cocok dengan transisi pada slug yang sama. AC34 menyisakan HOLD 50. AC35 cocok dengan cell versi 1 315/21/22 dan cell contoh versi 2 200/14/15. AC36 menolak Ac = n dan menghasilkan 2/1/2 serta 1/0/1 setelah pembatasan Ac.

### Coverage (owasp.md)
- Idempotency: found: F1, F25, F26, F28. Pemeriksaan scope, hash, UNIQUE event, replay dan outcome UI mencakup perubahan status serta retry paralel.
- Race conditions: found: F1, F2, F4, F20, F24. Saya menelusuri urutan lock induk dan anak, stale save/delete, waktu pembacaan versi, dan bootstrap.
- N+1: not found: detail memuat standar dan histori secara batch. Write memuat unit lot dan versi aktif per batch. Statement count dan exact apiFetch calls menunggu CODE.
- A01 Access control / API1 / API5 / API7: not found: draft memakai izin baca Incoming. Empat mutasi memakai izin manage dan keputusan tetap memeriksa scope PO. SSRF dan tenant n/a. Desain tidak menambah URL keluar atau tenant.
- A02 Misconfiguration / API8: not found: bodyLimit ditetapkan untuk tiga route JSON. Delta tidak mengubah CORS, secure headers, atau kelompok route.
- A03 Supply chain: n/a: delta desain tidak menambah dependensi runtime.
- A04 Cryptography: n/a: delta tidak mengubah secret, PASETO, cookie, atau TLS.
- A05 Injection: not found: urutan list tetap, catatan berada pada metadata JSON, dan delta tidak menambah CSV, print, atau HTML mentah.
- A06 Insecure design / API6: found: F1, F2, F4, F20, F24, F26, F29. Route tetap berada di bawah pembatas laju aplikasi. Publish memakai izin khusus dan guard.
- A07 Authentication / API2: not found: jalur bearer dan penjagaan route aplikasi tetap berlaku. Delta tidak menambah login atau refresh.
- A08 Data integrity: found: F1, F4, F7, F20, F24, F25, F26, F29. Saya memeriksa snapshot frozen, indeks draft tunggal, transaksi keputusan, event, dan cleanup.
- A09 Logging and alerting: found: F14, F26. Desain menetapkan activity log mutasi. Middleware membawa request ID dan menyamarkan key. Delta tidak menambah alert keamanan.
- A10 Exceptional conditions: found: F1, F2, F4, F6, F20, F27, F28. Saya memeriksa error kontrak, lost response, refresh, dan tampilan setelah konflik.
- API3 Object properties: found: F4, F16, F25. Request strict menolak nilai rencana dari klien. Field baru dan label aktor perlu kontrak yang eksplisit.
- API4 Resource consumption: found: F29. Window pagination, bodyLimit, array dan panjang teks ada di kontrak. Jalur publikasi langsung masih dapat melampaui batas rentang.
- API9 Inventory: not found: seluruh endpoint punya consumer dan berada dalam kelompok aplikasi QC. Postman dan route aktual menunggu tahap implementasi.
- API10 Third-party APIs: n/a: kalkulasi tidak mengonsumsi API eksternal saat runtime.

Limitations: Saya tidak membaca ulang bagian target di luar delta, dan tidak melaporkan temuan di luar delta. Tidak ada plan atau implementasi baru pada tahap DESIGN. Saya tidak mengakses database produksi, menjalankan tes, build, atau gate, maupun mengubah file. team:whoami tidak dapat memverifikasi origin/staging di worktree review ini. Pemeriksaan tetap bersifat read-only sesuai dispatch.
