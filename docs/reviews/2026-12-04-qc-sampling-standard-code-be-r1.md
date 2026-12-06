# CODE review be r1 — QC sampling standard

- Reviewed commit: `dd0674750` (branch `feature/qc-aql-engine-be`, the `be` track)
- Stage: CODE track `be`, round 1 (the whole track: `git diff a0b848780..dd0674750 -- apps/api/`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_c0e825c4fead`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: medium
- Builder: Claude Code `opus`; the orchestrator claude:fable wrote the ledger rows and the disposition lines of the security evidence
- Verdict: REVISE (1 medium, 8 low)
- `git status --short` in the review worktree and in `moonfish-be` after the review: clean, HEAD `dd0674750`
- Dispositions: 5 accepted (F1, F2, F5, F6 as an `ARC` document fix, F7), 3 rejected (F3, F4, F9), 1 open for `ARC` (F8, low)
- No fix changes a BR, AC, or AB row
- The reviewer wrote its reply in Indonesian; the reply is kept as sent

## Reviewer reply (complete), with one `disposition:` line under each finding

Verdict: REVISE
Summary: [Certain] Saya meninjau track BE pada dd0674750. Pembacaan standar dapat menggabungkan header dan matriks dari dua snapshot saat draft berubah. Transaksi tulis, replay, serta proyeksi keputusan berasal dari data server. Pemeriksaan statis juga menemukan celah tes dan perbedaan dengan kontrak.

Findings:
- id: F1
  severity: medium
  rule: BR1, BR4, BR6, D12
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:333
  evidence: Detail membaca header, rentang, dan sel melalui pernyataan terpisah tanpa snapshot yang sama (T16 D09, sampling-standard.shared.ts:11). Jika PUT berkomit setelah GET membaca rentang lama tetapi sebelum GET membaca sel, PUT telah menghapus ID rentang dan sel lama (service:388–404). GET dapat mengembalikan 200 dengan rentang lama tanpa sel, atau header lama dengan matriks baru. Jika DELETE berkomit setelah baca header, GET dapat mengembalikan draft dengan matriks kosong. List juga membaca page, count, dan active ID secara terpisah (service:324–328), sehingga publish dapat membuat page dan tanda Aktif tidak konsisten. Pengaman expected_version menolak write dengan versi lama tetapi tidak memperbaiki isi GET.
  fix: Baca satu DTO dalam satu snapshot, misalnya transaksi baca REPEATABLE READ dengan query berurutan, atau satu statement. Pertahankan READ COMMITTED untuk write. Tambah tes GET yang menginterleaving save atau delete dengan pembacaan matriks dan menuntut DTO lama atau baru yang utuh.
  disposition: accepted (medium). `detail` and `list` send their statements outside one snapshot (`sampling-standard.service.ts:324-338`), and a save replaces the range rows of a draft. Fix dispatch 1: each read runs in one `RepeatableRead` read transaction with its statements in sequence, as `forecast/recipe/recipe.service.ts:147` does. New tests interleave a save and a delete between the statements of a detail read. The writes keep `READ COMMITTED`. A published matrix never changes, so the plan reads of the Incoming paths need no change.

- id: F2
  severity: low
  rule: T09, D09, T15.17
  path: apps/api/src/test/qc/incoming/incoming.sampling-decision.test.ts:495
  evidence: Kedua fixture menghabiskan semua HOLD. Lot riwayat sudah memiliki HOLD nol (incoming.sampling-plan.fixture.ts:135–154). Menghapus { active } di incoming.service.ts:1665 tetap menghasilkan satu baca standar pada tes karena samplingPlanSourceFor melewati baca ulang saat semua HOLD nol (:443). Assertion jumlah query sah tetapi kasus ini tidak membuktikan penerusan versi ke proyeksi jawaban.
  fix: Sisakan HOLD pada set kecil dan besar. Assert rencana live pada jawaban dan tepat satu pembacaan standar, termasuk saat versi yang sudah dibaca adalah null.
  disposition: accepted (low). Fix dispatch 1 leaves HOLD quantity in both inputs of T15.17, so the answer build needs the passed version; the case asserts the live plans of the answer and exactly one read of the version.

- id: F3
  severity: low
  rule: D13, BR5
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:265
  evidence: U+FEFF dianggap spasi tepi oleh JavaScript trim() tetapi bukan anggota POSIX [:space:] pada PostgreSQL dengan kolasi lazim. Draft dengan document_code yang hanya berisi U+FEFF mendapat 422 SAMPLING_STANDARD_INCOMPLETE dengan path document_code dari API. CHECK di migration.sql:150–153 dapat menerima nilai itu dari jalur DB, termasuk seed, jika syarat publish lain lengkap. T12.1 hanya menguji karakter ASCII yang disepakati kedua lapisan.
  fix: Sepakati himpunan whitespace yang eksplisit dengan ARC, terapkan di validasi service dan CHECK, lalu tambah pasangan kasus API dan DB untuk karakter pembeda.
  disposition: rejected (accepted risk, low). The service is the stricter side for U+FEFF: it answers 422 with the field path, and nothing is stored. For a character that only the CHECK counts as blank, the guard map answers 422 with an empty path (ledger row `task` T12). No API path stores a blank document code. The seed step takes its header from code (N6).

- id: F4
  severity: low
  rule: E02, E03, T01
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:299
  evidence: Penolakan trigger rentang diperiksa dengan SQLSTATE 23514 dan prefix nama rule, sehingga guard lain di migrasi ini tetap lolos dari pemetaan. Cabang CHECK kolom memakai substring pesan bahasa Inggris dari Error apa pun tanpa SQLSTATE. Nama CHECK lain dalam migrasi ini berbeda dan tidak ada tabrakan pada jalur normal. Pemetaan dapat meleset bila pesan dilokalkan atau fragmen itu muncul di bagian diagnostik yang bukan pesan utama. Tes T12.1 menguji penolakan sebelum UPDATE, sehingga tidak membuktikan mapper adaptor itu.
  fix: Perluas helper generik src/lib/prisma-errors.ts untuk memeriksa SQLSTATE dan identitas constraint pada cause adaptor, lalu uji constraint target dan error lain. Pertahankan nama QC serta keputusan status 422 di service. Jika adaptor memang membuang identitas CHECK, gunakan guard bernama dengan prefix yang sudah didukung.
  disposition: rejected for this track (accepted risk, low). The predicate has one caller, and its two constraint names are unique in the migration. A miss gives the generic 500, not a wrong code. The helper moves to `src/lib/prisma-errors.ts` at its second use (A08); the orchestrator reports it as a follow-up.

- id: F5
  severity: low
  rule: AGENTS.md Coding guidelines 3, A02
  path: apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:57
  evidence: Seed menduplikasi konversi tanggal zona UTC dan algoritma ID rentang, createMany rentang, createMany sel dari sampling-standard.service.ts:185–194,217. Pembaca aktif juga mengulang konversi tanggal di sampling-standard.shared.ts:19. Perubahan format tanggal atau bentuk insert harus diterapkan di beberapa jalur.
  fix: Tempatkan insert matrix bersama dalam qc/internal/ dan gunakan konversi tanggal yang sama dari jalur API, seed, dan pembaca aktif. Biarkan transaksi, aturan tanggal historis seed, dan audit pada caller masing-masing.
  disposition: accepted (low). `AGENTS.md` → Coding guidelines 3: the second use moves to the shared place. Fix dispatch 1 moves the matrix insert and the business date conversion to `qc/internal/sampling-standard.shared.ts`; the service, the seed step, and the active read use them. No behavior change.

- id: F6
  severity: low
  rule: BR12, H01
  path: apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts:56
  evidence: api.md:108–117 mendokumentasikan slug standar sebagai elemen versi. Implementasi memakai tuple bersarang yang turut berisi version_number, document_code, dan revision. Ketiga nilai tambahan terlihat pada DTO, tetapi masing-masing sudah ditentukan oleh slug dari satu versi yang immutable. T10.1 menguji sensitivitas tiap nilai, bukan digest untuk tuple API yang tertulis. Semua nilai yang benar-benar dikirim dalam plan tercakup. Perubahan input yang tetap menghasilkan reason atau output yang sama, seperti Pcs ke PCS atau perubahan kuantitas yang tetap QTY_NOT_WHOLE, memang tidak mengubah key.
  fix: Selaraskan spesifikasi serialisasi dengan tuple aktual atau gunakan tuple yang sudah disetujui. Jika bentuk digest tetap menjadi kontrak terdokumentasi, tambah satu vektor digest independen dan pertahankan kompatibilitas key yang sudah dipakai.
  disposition: accepted as a document fix for `ARC` (low); no code change. `ARC` aligns `api.md` → Plan key with the hashed tuple in T28 (already a follow-up in the main ledger). The digest vector is rejected: the server builds and compares the key, the client treats it as opaque, and a key from older code only refuses with 409.

- id: F7
  severity: low
  rule: BR3, BR15, T11.2–T11.3
  path: docs/modules/qc/sampling-standard/flow.md:19
  evidence: README:147 memasukkan effective date ke dalam setting standar dan AC3 mengatakan draft menyalin settings aktif. README:247–249 menetapkan hari ini untuk template. Flow dan README:316 menyebut fallback latest published tanpa mendefinisikan urutannya. Service:196–200,357–363 memilih version_number terbesar untuk fallback dan selalu menggunakan hari ini untuk effective_from. T11.3 membedakan urutan nomor dari urutan tanggal. Ledger BE mencatat kedua pilihan.
  fix: Minta owner dokumentasi menyatakan secara eksplisit bahwa effective_from draft selalu hari ini di WIB dan fallback memakai version_number tertinggi. Assert tanggal itu juga pada kedua jalur salin.
  disposition: accepted (low). Fix dispatch 1 asserts today in Asia/Jakarta as the effective date on both copy paths. `ARC` states the date and the fallback order in `flow.md` (T28). The wording of README AC3 is `SA` text: the orchestrator asks the user (boundary question, L485).

- id: F8
  severity: low
  rule: D13, BR6, BR12
  path: apps/api/prisma/migrations/20261205063921_qc_sampling_standard/migration.sql:136
  evidence: ARC. FK standard_id memeriksa keberadaan row saja dan frozen guard memeriksa update/delete. Insert plan yang bentuknya valid dapat menunjuk ke draft melalui SQL. Draft seperti itu tidak dapat dihapus karena FK Restrict. Incoming yang memuat plan itu gagal 500 karena publishedNumber menolak version_number null (sampling-standard.shared.ts:37–38,79). Jalur keputusan BE hanya menulis dengan versi aktif PUBLISHED.
  fix: ARC menegakkan referensi ke PUBLISHED pada insert plan di DB, dengan tes yang menolak draft dan menerima versi terbit.
  disposition: for `ARC`, open (low); not a `be` path. No API path stores a plan for a draft: the decision takes its version from `readActiveSamplingStandard`, which reads `PUBLISHED` rows only. A guard needs a migration after the contract lock. The orchestrator reports it to the user with the `ARC` hand-off.

- id: F9
  severity: low
  rule: H02, E04, T02
  path: packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts:27
  evidence: ARC. Keempat field teks melalui z.string().max() saja. JSON valid dengan Catatan berisi U+0000 lolos schema dan sanitizer query, lalu service:388–399 mengirimkannya ke kolom teks PostgreSQL. PostgreSQL menolak NUL dan jalur itu dapat memberi 500 alih-alih kesalahan field 422.
  fix: ARC menolak U+0000 pada keempat field sebelum persist. Tambah tes PUT untuk 422 dengan path field dan bukti draft serta event tidak berubah.
  disposition: rejected for this change (low); `ARC` path. No text field of an existing `@erp/shared` schema refuses U+0000, so the gap is older than the track. The answer is the generic 500 and nothing is stored. A fix belongs to the shared boundary helpers for every schema; the orchestrator reports it as a follow-up.

Coverage:
- Membuka 34 file dalam diff a0b848780..dd0674750, termasuk app dan mount QC, service dan router standar, helper QC, Incoming, fixture, tes migrasi, golden, reset, database, service, idempotency, publish, seed, route, dan held-lock. Mencocokkan Tasks T9–T17 dan T37, N2/N3/N4/N5/N6/N8/N11, kasus verifikasi, Ownership, ledger BE, README/API/data/flow/UI, serta T16. Scope ARC dan FE dipakai sebagai referensi kontrak.
- Template BR15: checked, no issue. Basis di sampling-template.shared.ts:48 dan AQL 4 cocok dengan BR15 dan literal T10.5. Fixture JSON N8 mengunci hasil per lot serta input versi seed III/3. Fixture JSON tidak mengulang literal basis atau AQL. Tes template memeriksa defaults dan semua 105 sel dari pemetaan tabel independen. Kode produk menyimpan document_code dan revision kosong. Seed step menerima header deployment dari caller.
- Hapus T11: checked, no issue. api.md:19,51–52 menyatakan 200 dengan detail dan replayed. remove menyimpan deleted draft sebagai result dan lockKeyAndReplay mendahului pencarian row. T11.17 menguji replay setelah row hilang dan setelah draft lain dibuat.
- Route T13: checked, no issue pada enam route baru. requirePerm mendahului batas body 64 KiB, lalu validate. DELETE memakai param dan query. Act-as BR7 dan ADR 0007 mewajibkan guard pada approval, awal alur approval, dan signature. QC Handover menggunakan guard itu pada alurnya. Keempat operasi konfigurasi standar tidak melakukan tindakan tersebut. Aktor efektif berada pada data bisnis, dan log mencatat aktor sebenarnya sesuai ADR. Tes 401, 403 non-system, sukses, dan jalur error utama tersedia. Incoming GET dan keputusan juga memiliki kontrol positif dengan grant kategori.
- T14 proyeksi mutasi: checked, no issue D09. Receive, count, dan correction menambah paling banyak tiga SELECT matriks bila masih ada HOLD, serta satu SELECT batch untuk plan historis bila ada ID keputusan. Tidak ada SELECT per lot atau per keputusan. Tidak ditemukan assertion jumlah statement untuk ketiga write tersebut. T16 mendokumentasikan query individual dan hasil 31 statement untuk detail.
- T15 keputusan: checked, no issue pada S10 dan urutan N5. PO → Incoming → replay atau stale check → lot → baca sumber dan cek key → gudang dan posting. Key klien hanya dapat menolak. Kuantitas, satuan, versi aktif, dan baris plan berasal dari server. Argumen known membedakan versi yang sudah dibaca dan bernilai null dari belum dibaca. Teks 409 di qc.shared.ts:35–36 mengarahkan operator ke rencana terbaru. UI.md:234 menetapkan teks Alert tersendiri dan tombol “Tampilkan Rencana Terbaru”, sehingga sesuai bila FE memetakan kode ke Alert tersebut.
- Kesetaraan unit: checked, no issue. lot-unit.shared.ts:26 memakai rm_id Incoming item. FK gabungan qc_incoming_items_po_item_fkey terhadap (po_item_id, po_id, rm_id) menjamin RM sama dengan PO item yang dipakai detail (migration 20261019090000_qc_incoming:750). Kedua jalur memakai satu resolver.
- Peringatan pg: [Likely] mekanismenya sudah ada pada fork. bun.lock:1439 sudah mengunci pg 8.23.0, dan fork sudah mengirim beberapa query tx secara paralel ke satu koneksi, misalnya purchase/po/approval/approval.service.ts:229–233. Query baru dalam transaction BE di-await berurutan. Promise.all baru di list/detail memakai client pool, dan spy driver meneruskan query. Stack dari run asli diperlukan untuk mengikat satu kemunculan warning ke caller tertentu.
- Kualitas tes: spy baru mengamati driver atau logger, bukan mengganti unit yang diuji. Golden memakai literal dan benar-benar membandingkan output. Held-lock cases menunggu pg_locks/pg_blocking_pids. Jeda 10 ms di helper ada di antara polling. F2 mengidentifikasi assertion yang tidak sensitif terhadap penghapusan known. Doc cleanup lama di data.md:283 sudah dicatat sebagai tindak lanjut ARC pada ledger T9, sejalan dengan L494.
- Pemeriksaan aturan: tidak ditemukan explicit any, z.coerce, c.json di controller baru, raw SQL unsafe, atau await di loop baris produksi baru. Semua kelompok write berada dalam transaksi yang sama dan meneruskan tx. Setiap handler write baru memanggil logActivity untuk keberhasilan pertama. Schema BE mengekspor ulang @erp/shared. T16 menunjukkan gate penulis dan menyimpan disposition batas body lama pada Incoming.

### Coverage (owasp.md)
- Idempotency: not found. Memeriksa scope per operasi dan aktor, normalisasi UUID pada standar, hash request, kunci unik, replay sebelum state guard, hash lama tanpa field opsional, dan tes replay paralel.
- Race conditions: found F1. Memeriksa juga lock draft, seed/create, publish/save, keputusan dan replay, dan menemukan write guard tersebut konsisten dengan N3/N5.
- N+1: found F2 pada pembuktian tes. Query baru memakai include, ANY atau createMany. Memeriksa trace T11.5, T14.11, T15.17 dan kutipan EXPLAIN T16.
- A01 Access control / API1 / API5 / API7: not found. Permission eksplisit dan scope kategori dijalankan sebelum proyeksi atau keputusan, termasuk replay. Standar global sesuai desain. Tidak ada outbound URL. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: found, batas body Incoming lama yang dicatat T16 dan diputuskan sebagai tindak lanjut. CORS serta secureHeaders tidak berubah. Tiga route konfigurasi berbadan memiliki batas.
- A03 Supply chain: n/a. Tidak ada perubahan manifest atau lockfile.
- A04 Cryptography: n/a. SHA-256 digunakan untuk identitas plan dan hash replay. Tidak ada perubahan kredensial, enkripsi atau TLS.
- A05 Injection: not found. Memeriksa bind parameter pada SQL, fixed sort, dan teks log yang dibangun dari slug atau nomor server.
- A06 Insecure design / API6: found F3 dan F8 pada invariant DB. Memeriksa AB1–AB15, data server, satu key manage, dan rate limiter yang diwarisi.
- A07 Authentication / API2: not found. Mount berada dalam authenticate dan requireActive. Tes 401 mencakup endpoint baru. Tidak ada perubahan login atau refresh.
- A08 Data integrity: found F1 dan F8. Guard published, frozen, dan append-only serta audit per command ada. Outbox n/a karena fitur tidak menambah job.
- A09 Logging and alerting: not found pada scope perubahan. Memeriksa OMIT_BODY pada standar, request ID, teks activity dari server, dan log act-as. F9 dapat mencapai log exception generik. Alerting tidak berubah.
- A10 Exceptional conditions: found F4 dan F9. Mapper domain menggunakan AppError dan errorHandler mengembalikan respons 500 generik untuk error yang tidak terpetakan.
- API3 Object properties: not found. Schema write strict, mapper DTO, plan server, serta penolakan field buatan diuji.
- API4 Resource consumption: found, batas body Incoming lama dari T16. Daftar dibatasi 500 dan window 10.000, standar 50 × 7, batch keputusan 100, dan jalur gather memiliki query batch.
- API9 Inventory: not found. Enam endpoint di mount terautentikasi. Tidak ada endpoint publik/integrasi baru. Postman adalah T28.
- API10 Third-party APIs: n/a. Tidak ada panggilan pihak ketiga.

Limitations: Review statis pada dd0674750. Saya tidak menjalankan tes, build, gate, atau query database. Bukti runtime berasal dari ledger dan laporan T16. Stack peringatan pg dan perilaku locale PostgreSQL di lingkungan target tidak dieksekusi ulang. Integrasi FE dan wiring seed/Postman ARC berada di luar target review ini.
