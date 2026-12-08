# DESIGN review r1 — qc-sampling-standard-simplify

Reviewed SHA: 57cf2ed0e
Reviewer: codex:gpt-6.1-sol, effort high (Orca worker, detached review worktree `cusk-review`)
Author: claude:claude-opus-5-5
Target: docs/modules/qc/sampling-standard-simplify/
Run: run_85b2f10a0210, dispatch ctx_3153ca28d76a

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Desain perlu revisi pada protokol lock, migrasi, dan pemulihan idempotensi. Pilihan versi juga menyisakan konflik dengan pembanding dialog dan aturan histori.

Findings:
- id: F1
  severity: high
  rule: D14, T07
  path: docs/modules/qc/sampling-standard-simplify/flow.md:34
  evidence: Publish mengambil SHARE ROW EXCLUSIVE sebelum mengunci draft; save/delete tetap mengunci baris dahulu. Save dapat memegang baris draft, publish memegang lock tabel sambil menunggu baris, lalu UPDATE save menunggu lock tabel. Jalur sekarang memang mengunci draft sebelum UPDATE (sampling-standard.service.ts:306–309). Siklus kedua juga belum dicegah: keputusan mengunci B lalu A menurut id; default move mengubah default lama A sebelum target B (flow.md:27). Writer dapat memegang A sambil menunggu B, sedangkan keputusan memegang B sambil menunggu A. Tidak mengunci Incoming tidak membuktikan ketiadaan siklus. Konflik lock ini mengikuti [aturan PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html).
  fix: Tetapkan satu protokol untuk semua writer. Ambil lock tabel yang diperlukan sebelum lock baris, termasuk save/delete. Kunci seluruh baris default lama dan target menurut id sebelum UPDATE. Tambahkan skenario held-lock untuk kedua siklus.

- id: F2
  severity: high
  rule: D12, D14
  path: docs/modules/qc/sampling-standard-simplify/flow.md:38
  evidence: FOR SHARE pada default belum menjamin pembacaan default baru setelah menunggu. Misalnya default move sedang mengubah A menjadi non-default dan B menjadi default. SELECT WHERE is_default FOR SHARE dapat menemukan A, menunggu commit, lalu membuang A setelah predikat diperiksa ulang. B tidak masuk hasil snapshot awal. Ini mengikuti [perilaku READ COMMITTED](https://www.postgresql.org/docs/current/transaction-iso.html). Permintaan tanpa sampling_plan_key tetap diizinkan oleh baseline BR12; jalur tersebut dapat menyimpan keputusan tanpa rencana meskipun B tersedia.
  fix: Serialisasikan pemilihan default dengan perpindahannya melalui lock bersama yang stabil, atau tentukan pembacaan ulang setelah lock menunggu. Jangan tafsirkan hasil kosong akibat perpindahan sebagai ketiadaan standar. Tambahkan kasus paralel dengan sampling_plan_key tidak dikirim.

- id: F3
  severity: high
  rule: S11, H06, FS12
  path: docs/modules/qc/sampling-standard-simplify/api.md:77
  evidence: Kontrak baru membutuhkan name saat create/save, tetapi desain mempertahankan replay lama tanpa kebijakan kompatibilitas. Create lama yang sudah commit dan kehilangan jawaban akan ditolak validasi sebelum replay. Publish lama memakai body yang tetap valid, tetapi result tersimpan tidak mempunyai name/is_default/ISO fields. Decoder sekarang memakai schema respons terkini (sampling-standard.service.ts:92). Replay Incoming juga mem-parse result lama dengan ResponseQCIncomingSchema (incoming.service.ts:558). Menjaga request hash keputusan saja tidak menyelesaikan kompatibilitas result. Event lama juga append-only.
  fix: Tetapkan kontrak replay lintas versi untuk request dan result tersimpan. Izinkan retry lama mencapai replay dan gunakan decoder versi lama yang sesuai. Alternatifnya, tentukan prosedur deploy yang memastikan seluruh attempt lama selesai terlebih dahulu. Jangan mengubah event append-only diam-diam. Tambahkan kasus kehilangan jawaban sebelum deploy dan resend setelah deploy.

- id: F4
  severity: high
  rule: D01, D13
  path: docs/modules/qc/sampling-standard-simplify/data.md:61
  evidence: Urutan migrasi memasang kolom required, constraint, dan guard baru sebelum backfill. Baris PUBLISHED kemudian harus mendapat name pada langkah 2. Guard baru di baris 54 melarang perubahan name pada baris tersebut; guard lama juga membekukan seluruh update PUBLISHED. Menambah name required dan mengaktifkan default-exists sebelum backfill juga memerlukan tahap transisi yang belum ditentukan. Urutan tertulis tidak dapat diterapkan langsung pada database berisi versi terbit.
  fix: Rinci urutan expand, backfill terkontrol, validasi, lalu aktivasi constraint dan guard. Tentukan perlakuan guard immutable selama backfill. Jaga perubahan tersebut dalam batas migrasi yang mencegah writer aplikasi melihat keadaan antara.

- id: F5
  severity: medium
  rule: H06, D11
  path: docs/modules/qc/sampling-standard-simplify/data.md:62
  evidence: Migrasi hanya memberi nama dan default, tanpa kebijakan untuk AQL atau rentang lama. Kontrak saat ini menerima AQL 3,0 dan 1–50 rentang (packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts:59–72). Guard publish juga menerima rentang kustom yang bersambung (migration 20261206125745_qc_sampling_standard:262–292). Versi tersebut sah sebelum deploy, tetapi API baru selalu menyediakan nilai pembanding ISO dari enam AQL dan UI menetapkan 15 rentang. Pembanding untuk AQL 3,0 atau rentang yang melintasi beberapa rentang ISO tidak terdefinisi.
  fix: Tetapkan jalur legacy untuk versi dan draft lama. Pertahankan matriks terbit serta snapshot. Definisikan tampilan dan respons ketika pembanding ISO tidak tersedia, serta proses konversi draft dengan persetujuan sebelum koreksi lama hilang.

- id: F6
  severity: medium
  rule: D13
  path: docs/modules/qc/sampling-standard-simplify/data.md:51
  evidence: Guard yang disebutkan belum menegakkan larangan mengarsipkan default untuk semua writer. Dengan satu versi PUBLISHED A, UPDATE yang sekaligus menetapkan is_default=false dan status=ARCHIVED melewati CHECK default-only-published. Perubahan itu termasuk whitelist state_guard. Pada commit, default-exists juga lolos karena tidak ada PUBLISHED lagi. Ini melanggar BR10 meskipun service archive menolaknya.
  fix: Tambahkan guard transisi database yang menolak archive tanpa default pengganti yang sah. Cakup perubahan beberapa kolom dan beberapa statement dalam satu transaksi. Tentukan serialisasi pemeriksaan default untuk writer di luar service juga.

- id: F7
  severity: medium
  rule: D13
  path: docs/modules/qc/sampling-standard-simplify/data.md:39
  evidence: Dokumen secara eksplisit menyerahkan 15 rentang ISO kepada service dan mempertahankan publish guard lama. Guard tersebut hanya memeriksa 1–50 rentang, kontinuitas, dan tujuh sel. Database masih dapat menerbitkan versi baru dengan dua rentang atau batas non-ISO. AQL CHECK lama juga menerima 3,0. BR3/BR4 versi baru dengan demikian tidak memiliki guard database yang setara.
  fix: Tentukan constraint atau guard untuk enam AQL dan batas 15 rentang pada versi baru. Bedakan versi legacy secara eksplisit agar pemeriksaan baru tidak merusak data historis yang sah.

- id: F8
  severity: medium
  rule: DS-M01, FU10
  path: docs/modules/qc/sampling-standard-simplify/ui.md:65
  evidence: Pilihan B dijadikan confirmed plan, tetapi aturan warning lama dipertahankan. Detail Incoming tetap mengirim default A menurut api.md:25. Pembanding lama membandingkan confirmed plan dengan live detail (incoming-decision-dialog.tsx:82–91; baseline ui.md, confirmed plan). Karena key A dan B berbeda, pilihan B dapat langsung memicu warning dan memblokir Simpan. Tampilkan Rencana Terbaru lama juga mengganti rencana dari detail default.
  fix: Definisikan pembanding dan refresh per versi yang dipilih setiap lot. Gunakan detail untuk perubahan lot, bukan sebagai pembanding rencana default bagi pilihan non-default. Pertahankan pilihan yang masih sah; gunakan fallback default hanya pada keadaan yang ditentukan.

- id: F9
  severity: medium
  rule: DS-O02, BR12
  path: docs/modules/qc/sampling-standard-simplify/ui.md:142
  evidence: Select hanya mengambil halaman pertama dengan take=500, sementara BR12 mengizinkan setiap versi PUBLISHED. Tidak ada batas total 500 versi. Jika terdapat 501 versi terbit, setidaknya satu tidak dapat dipilih. Select biasa juga tidak sesuai DS-O02 ketika opsi melebihi 12.
  fix: Gunakan combobox dengan pencarian server dan pagination yang dapat menjangkau seluruh versi PUBLISHED. Dokumentasikan query dan consumer-nya. Jangan menjadikan batas ukuran halaman sebagai batas pilihan bisnis.

- id: F10
  severity: medium
  rule: S10, H01
  path: docs/modules/qc/sampling-standard-simplify/ui.md:146
  evidence: Pilihan dialog berlaku untuk setiap lot yang diputuskan, termasuk lot ML atau lot PCS pecahan. Baseline BR7/BR13 tetap berlaku: lot tersebut tidak menyimpan QCDecisionSamplingPlan. Namun slug dan alasan pilihan hanya mempunyai tempat penyimpanan melalui plan tersebut (data.md:35). Pilihan non-default dapat diterima bersama alasan, lalu tidak memiliki rekaman pilihan atau alasan.
  fix: Putuskan perilaku pilihan pada NOT_APPLICABLE. Batasi pilihan dan payload hanya untuk lot yang memiliki rencana, atau sediakan metadata keputusan terpisah. Tambahkan AC untuk dialog berisi campuran lot applicable dan non-applicable.

- id: F11
  severity: medium
  rule: S13, D13
  path: docs/modules/qc/sampling-standard-simplify/api.md:25
  evidence: Respons rencana menambahkan is_default, tetapi data.md hanya menambahkan chosen_reason pada snapshot keputusan. is_default pada standar dapat berubah. Reader histori saat ini mengambil metadata standar melalui JOIN (sampling-standard.shared.ts:133–139). Jika flag baru mengikuti JOIN itu, histori keputusan berubah setelah Jadikan Default. Sebaliknya, sumber flag historis belum ditentukan jika harus tetap seperti saat keputusan.
  fix: Definisikan apakah flag pada histori menyatakan keadaan saat keputusan atau keadaan sekarang. Untuk mempertahankan janji snapshot immutable, simpan keadaan saat keputusan secara eksplisit. Tentukan nilai legacy tanpa mengarang histori default.

- id: F12
  severity: medium
  rule: FS12, DS-M07
  path: docs/modules/qc/sampling-standard-simplify/flow.md:5
  evidence: Pemulihan tiga write baru diwariskan tanpa memperbarui klasifikasi penolakan resend. Baseline flow.md:64–70 menyatakan hanya daftar postReplayCodes lama yang mengakhiri keadaan uncertain. Kode baru SAMPLING_STANDARD_IS_DEFAULT, SAMPLING_STANDARD_NOT_PUBLISHED, dan SAMPLING_STANDARD_NOT_ARCHIVED tidak tercantum. Jika jawaban penolakan pertama hilang, resend dapat terus uncertain meskipun service sudah membuktikan tidak ada efek.
  fix: Tetapkan postReplayCodes setiap command baru. Masukkan hanya kode yang pasti diperiksa setelah replay. Tambahkan kasus jawaban penolakan hilang, resend, lalu form kembali dapat digunakan.

- id: F13
  severity: low
  rule: H01, FD01
  path: docs/modules/qc/sampling-standard-simplify/ui.md:141
  evidence: Riwayat meminta field sampling_reason, sedangkan api.md:25 mengirim chosen_reason dan data.md:35 menyimpan chosen_reason. sampling_reason hanya didefinisikan sebagai field request keputusan. Sumber field respons yang diminta layar tidak konsisten.
  fix: Gunakan chosen_reason pada Elements Riwayat, atau tetapkan pemetaan respons yang konsisten dalam api.md.

- id: F14
  severity: low
  rule: -
  path: docs/modules/qc/sampling-standard-simplify/README.md:90
  evidence: Daftar aturan baseline yang diganti tidak mencakup BR2, BR4, dan BR9. BR2 lama hanya mengizinkan DRAFT/PUBLISHED dan melarang seluruh perubahan versi terbit (baseline README.md:151). BR4 mengizinkan setiap field draft berubah; BR9 selalu memakai versi aktif. Ketiganya berubah oleh archive/default, rentang tetap, dan pilihan versi. BR7 baru juga memakai frasa never changes meskipun lifecycle mengubah status dan default.
  fix: Lengkapi peta penggantian aturan baseline. Bedakan konten dan matriks immutable dari status/default yang boleh berubah.

Coverage: Commit 57cf2ed0e diperiksa pada awal dan akhir; working tree tetap bersih. Seluruh README.md, ui.md, api.md, data.md, dan flow.md pada kedua folder modul dibaca. Pemeriksaan mencakup Codebase findings, BR1–BR18, AC1–AC28, AB1–AB10, SOP decisions, lifecycle, Locks, Migration, Contract changes, endpoint consumers, sumber field, dan permission matrix. Sumber yang diperiksa mencakup ketiga berkas RBAC, enam model Prisma yang diminta, kedua migration SQL, route/service sampling-standard, ketiga helper internal, jalur plan/replay/decision Incoming, seluruh folder FE sampling-standard, dialog keputusan, serta sidebar. Nilai AC1/AC13 cocok dengan template; pola code-letter dan AQL AC2/AC14 dibandingkan dengan referensi publik [GCU Annex 3](https://gcubureau.org/wp-content/uploads/Contract/2024/20240101_A09_EN.pdf) dan konteks [NIST](https://itl.nist.gov/div898/handbook/pmc/section2/pmc231.htm). Katalog backend/frontend, aturan DS terkait, serta checklist backend-auth, backend-security-review, dan frontend-auth diterapkan.
- Idempotency: found, F3 dan F12; tiga write baru mewarisi scope/key/hash/event/replay.
- Race conditions: found, F1, F2, F6; diperiksa secara analitis.
- N+1: not found pada desain batch pembacaan versi, lot, dan stored plans; belum ada implementasi baru.
- A01 Access control / API1 / API5 / API7: not found pada permission endpoint, choice per item, dan PO category scope; tenant isolation n/a.
- A02 Misconfiguration / API8: not found pada rancangan batas request yang diwariskan; konfigurasi deployment tidak diaudit.
- A03 Supply chain: n/a, tidak ada perubahan dependency.
- A04 Cryptography: n/a, tidak ada perubahan kriptografi.
- A05 Injection: not found pada jalur SQL sumber yang diperiksa; tidak ada export atau HTML baru.
- A06 Insecure design / API6: found, F5–F10; aturan dan abuse cases diperiksa.
- A07 Authentication / API2: perubahan permission diperiksa; transport autentikasi tidak berubah.
- A08 Data integrity: found, F4, F6, F7, F10, F11.
- A09 Logging and alerting: activity log dan event tercantum pada semua transisi; alerting operasional tidak diaudit.
- A10 Exceptional conditions: found, F3 dan F12.
- API3 Object properties: found, F10; rencana tetap dihitung server dan choice diperiksa per item.
- API4 Resource consumption: batas body, take, dan batch diperiksa; tidak dilakukan pengukuran runtime.
- API9 Inventory: semua endpoint rancangan mempunyai consumer Elements; tidak ada integrasi atau public route baru.
- API10 Third-party APIs: n/a, rancangan tidak menambah panggilan API eksternal saat runtime.

Limitations: Tidak menjalankan test, gate, browser, atau transaksi database sesuai instruksi. Skenario lock merupakan analisis terhadap protokol tertulis, bukan hasil reproduksi. Teks ISO berlisensi lengkap dan seluruh 630 sel belum diaudit independen; pemeriksaan menggunakan template serta referensi publik. Halaman eksternal SAP Wizard tidak dapat diakses; aturan DS lokal tersedia.

## Dispositions (author, 2026-12-09)

Every finding was checked against the docs and the cited code. All are accepted. Fixes are in
commit a44ca1abb.

| ID | Disposition | Fix |
|---|---|---|
| F1 | Accepted. `sampling-standard.service.ts:306-309` locks the draft row before its update; a table lock taken only by publish forms the cycle | `flow.md` → Locks: every standard write takes the table lock first; two-row writes lock in `id` order |
| F2 | Accepted. A row `FOR SHARE` on the old default does not make the new default visible | The decision takes the table lock in `SHARE` mode, then reads the default in a new statement (`flow.md` → Locks steps 4–5); AB12 added |
| F3 | Accepted. Rule change asked to the user (L022): no replay of a pre-change event | BR20, AC32; `result_version` on events (`data.md`); `IDEMPOTENCY_REPLAY_UNAVAILABLE` (`api.md`); new Incoming plan fields optional (`api.md`) |
| F4 | Accepted | `data.md` → Migration: enum folder, then expand, guard replacement, backfill, validate, in one transaction |
| F5 | Accepted. Rule change asked to the user: legacy versions stay valid without an ISO comparison | BR19, AC30; `iso_based` (`data.md`, `api.md`, `ui.md`) |
| F6 | Accepted | State guard refuses `ARCHIVED` when the old row is the default; the deferred default check covers `ARCHIVED` rows too (`data.md`); AB7 widened |
| F7 | Accepted | `qc_sampling_standards_iso_check` and the ISO range part of the publish guard for `iso_based` rows (`data.md`); AB11 |
| F8 | Accepted | `ui.md` → "Keputusan Kualitas: comparison": per-version comparison and refresh |
| F9 | Accepted | Server-searched combobox; `search` on the list (`api.md`, `ui.md`) |
| F10 | Accepted. Rule change asked to the user: only lots with a plan carry a version | BR12, AC29; decision item rule (`api.md`, `flow.md`) |
| F11 | Accepted. Rule change asked to the user: the default at the decision | BR13, AC17, AC31; `was_default` (`data.md`, `api.md`, `ui.md`) |
| F12 | Accepted | `flow.md` → Post-replay codes |
| F13 | Accepted | `ui.md` Riwayat row uses `chosen_reason` |
| F14 | Accepted | README → Scope lists BR1–BR6, BR9, BR14, BR15 of the baseline; BR7 wording |

Candidate lessons: a design that adds a table lock to one writer must apply it to every writer
of that table (F1); a status change on a row that a trigger reads `FOR KEY SHARE` needs
`FOR SHARE` (F2, L457 extended).
