# DESIGN review r5 — Prodev New Launching

- Reviewed commit: 396b121e
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium (user choice
  2026-11-05; replaces `gpt-6-luna` high from this round), `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/prodev/`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Replay idempotency, lookup Work Order per sumber, batas bulk, dan pemetaan error sebelumnya sudah diperbaiki. Desain masih memiliki celah perhitungan supply, perubahan anggota grup, konkurensi, dan lifecycle Work Order.

Findings:

- id: F1
  severity: high
  rule: BR7
  path: docs/modules/prodev/flow.md:88
  evidence: Desain membaca stok FG untuk `need_produce`, lalu mengurangi seluruh WO approved pada baris 63–64. Misalnya, kebutuhan FG 100, BOM 1:1, dan WO 60 sudah menghasilkan stok FG 60. Setelah run ulang, kebutuhan net menjadi 40, lalu dikurangi WO 60 menjadi 0. Kebutuhan tersisa 40 tidak dipesan. Risiko yang diterima pada README:179 hanya membahas over-buy General akibat stok RM turun.
  fix: Tetapkan satu basis kebutuhan Prodev. Hindari pengurangan ganda melalui stok FG dan WO yang menghasilkan stok tersebut. Tambahkan skenario produksi sebelum finish dan run ulang.

- id: F2
  severity: medium
  rule: BR8, BR16
  path: docs/modules/prodev/flow.md:72
  evidence: Formula General menghilangkan supply “Di QC”. Kode saat ini memasukkannya melalui `rm-planning.read.shared.ts:147–162`. Dengan kebutuhan 100, stok 0, Open PO 0, dan Di QC 100, hasil sekarang 0; formula desain menghasilkan 100, bahkan tanpa Prodev.
  fix: Pertahankan Di QC dalam formula General. Selaraskan definisi pool dan reservasi pada README, flow, serta acceptance criteria.

- id: F3
  severity: medium
  rule: BR16
  path: docs/modules/prodev/flow.md:70
  evidence: Finished supply hanya menghitung WO yang belum dialokasikan. Namun add-to-draft sudah membuat alokasi (`candidates.service.ts:534–543`), sedangkan Open PO hanya menghitung `ORDERED` dan `PARTIALLY_RECEIVED` (`rm-open-po.shared.ts:10`). WO selesai 100 berubah dari supply 100 menjadi supply 0 saat masuk PO DRAFT. General dapat merekomendasikan pembelian 100 lagi.
  fix: Pertahankan supply selama alokasi berada pada tahap sebelum ORDERED. Tetapkan perpindahan antar-bucket supply tanpa celah atau penghitungan ganda.

- id: F4
  severity: medium
  rule: BR16, docs/conventions/discovery.md §1
  path: docs/modules/prodev/README.md:118
  evidence: Finished supply belum diterapkan pada perhitungan coverage anchor. `rm-planning.source.shared.ts:212–258` menggunakan stok, Di QC, dan Open PO untuk menentukan kebutuhan anchor. Pada member aktif dengan kebutuhan 100 dan WO Prodev selesai 100 belum dialokasikan, Recommendation member dapat menjadi 0, tetapi anchor tetap membutuhkan bahan untuk 100. Setelah WO diterbitkan sebagai PO, kebutuhan anchor turun karena Open PO dibaca.
  fix: Tentukan pengaruh finished supply pada coverage member dan kebutuhan anchor. Inventarisasikan caller ini, lalu uji perubahan unallocated → DRAFT → ORDERED.

- id: F5
  severity: medium
  rule: BR1, BR12, D13
  path: docs/modules/prodev/README.md:114
  evidence: BR12 hanya melarang perubahan status, Others, dan delete melalui Inventory. `PATCH /inventory/fg/:slug` juga menerima `forecast_group_change` (`fg.route.ts:125–130`). `applyForecastGroupChange` mengizinkan pelepasan anggota melalui `next: null`, tanpa perubahan status (`fg-group.shared.ts:119–135`). Akibatnya, anggota Projection OPEN dapat kehilangan grup atau berubah role di luar Prodev.
  fix: Lindungi keanggotaan dan role grup Projection OPEN pada seluruh jalur Inventory. Gunakan guard dan lock yang sama dengan perubahan anggota melalui Prodev.

- id: F6
  severity: high
  rule: D12–D14, T07
  path: docs/modules/prodev/README.md:120
  evidence: Lock Projection tidak melindungi create karena barisnya belum ada. Skenario: create membaca FG sebagai NEW_LAUNCHING; perubahan status Inventory membaca belum ada Projection OPEN; keduanya kemudian commit. Projection OPEN akhirnya mempunyai anggota ACTIVE. Unique `fg_id` dan `name_key` tidak mencegah race ini.
  fix: Tetapkan protokol lock bersama untuk FG, grup, dan Projection. Validasi ulang eligibility setelah lock. Terapkan pada create, penambahan anggota, status, Others, import, dan delete.

- id: F7
  severity: medium
  rule: BR13, BR17
  path: docs/modules/prodev/api.md:26
  evidence: Tidak ada aksi untuk membuang WO DRAFT Prodev. Finish ditolak selama ada DRAFT; delete Projection ditolak selama ada WO; reset General dilarang menyentuh Prodev. Draft yang dibuat keliru hanya dapat dilewati dengan approval dokumen yang tidak diperlukan.
  fix: Sediakan discard/reset DRAFT Prodev dengan versi, lock, izin, dan audit. Tetapkan perilaku saat anggota atau BOM berubah sehingga RM draft tidak lagi diperlukan.

- id: F8
  severity: medium
  rule: BR7
  path: docs/modules/prodev/README.md:109
  evidence: Koreksi menggantikan Recommendation setelah pengurangan ordered, tetapi tidak mempunyai aturan konsumsi atau invalidasi. Koreksi 100 tetap menghasilkan Recommendation 100 setelah WO 100 disetujui. Memilih periode WO berikutnya dapat membuat 100 lagi, walaupun kebutuhan Projection sudah terpenuhi.
  fix: Tentukan apakah koreksi mengubah target total atau sisa yang harus dipesan. Terapkan pengurangan WO atau konsumsi koreksi secara konsisten.

- id: F9
  severity: medium
  rule: D12, D14
  path: docs/modules/prodev/ui.md:83
  evidence: Form koreksi bulk tidak membawa versi. Model koreksi juga tidak mencantumkan versi (`data.md:68`). Lock Projection hanya mengurutkan request. Dua pengguna yang membaca koreksi lama tetap dapat saling menimpa tanpa konflik, berbeda dari helper General yang memeriksa `expected_version` (`rm-work-order.shared.ts:170–172`).
  fix: Tetapkan optimistic concurrency untuk koreksi dan forecast adjustment. Kirim versi yang dibaca, naikkan versi saat perubahan, dan tolak request stale.

- id: F10
  severity: medium
  rule: BR4, BR7
  path: docs/modules/prodev/flow.md:59
  evidence: Formula membutuhkan `need_produce` per bulan dan safety, tetapi pembentukannya belum didefinisikan. `runForecastEngine` menghasilkan forecast dan metrik, bukan kedua nilai tersebut (`forecast.engine.ts:343–370`). Klaim “as in forecasts” pada `data.md:91` juga ambigu: General menyimpan `need_produce` hanya pada M1, sementara bulan berikutnya 0 (`forecast.run.shared.ts:479–487`).
  fix: Definisikan kebutuhan bulanan, safety, parameter model, pembulatan, dan perhitungan ulang setelah adjustment. Tambahkan contoh horizon beberapa bulan yang dapat diuji.

- id: F11
  severity: medium
  rule: BR15, FA03, FS01
  path: docs/modules/prodev/ui.md:91
  evidence: UI menjanjikan tautan ke editor Recipe, tetapi editor sekarang berupa dialog dari baris daftar (`recipe/components/index.tsx:22,48–55`). Route Recipe tidak menerima target FG untuk membuka dialog. BR15 tetap mengecualikan NEW_LAUNCHING dari daftar tersebut. Membuka API detail saja tidak membuat editor dapat dijangkau.
  fix: Tetapkan deep link Recipe yang membuka dialog berdasarkan FG, atau gunakan ulang dialog Recipe dari tab BOM. Nyatakan izin read/write yang diperlukan dan fallback tanpa izin.

- id: F12
  severity: medium
  rule: A02
  path: docs/modules/prodev/flow.md:97
  evidence: Pernyataan bahwa modul boleh memanggil shared helper milik modul lain bertentangan dengan katalog. `rules/architecture.md:38–39` melarang service mengimpor file apa pun dari top-level feature lain. Prodev dirancang memakai engine, helper BOM, dan helper stok yang masih berada dalam feature Forecast.
  fix: Tetapkan lokasi shared primitive yang memenuhi batas arsitektur sebelum implementasi. Jangan menyelesaikannya hanya dengan mengganti suffix menjadi `.shared.ts`.

- id: F13
  severity: medium
  rule: S14
  path: docs/modules/prodev/README.md:77
  evidence: Desain menetapkan permission approval, tetapi tidak menetapkan larangan self-approval atau pengecualiannya. Actor dengan `prodev:manage` dan candidate-approve dapat membuat lalu menyetujui WO sendiri. Helper approval yang digunakan ulang tidak memeriksa pembuat (`rm-work-order.shared.ts:75–109`). Pengecualian S14 pada dokumen purchase membahas publish PO tanpa approver kedua, bukan self-approval WO.
  fix: Tetapkan guard self-approval WO beserta pengujiannya, atau catat pengecualian S14 yang disetujui pengguna dengan kontrol pengganti.

- id: F14
  severity: low
  rule: J02
  path: docs/modules/prodev/README.md:168
  evidence: SOP mengaitkan pilihan direct run dengan J02. J02 mengatur enqueue setelah commit dan ketiadaan outbox; aturan tersebut tidak menentukan pekerjaan boleh berjalan sinkron.
  fix: Kaitkan keputusan sinkron dengan C01 dan batas biaya S22. Catat batas anggota, history, dan horizon sebagai dasar keputusan.

- id: F15
  severity: low
  rule: DS-L06
  path: docs/modules/prodev/ui.md:14
  evidence: UI menambah grup sidebar “Prodev”, sedangkan DS-L06 menetapkan urutan grup dan meminta menu baru masuk ke langkah workflow yang sesuai (`docs/DESIGN.md:301–310`). Desain tidak mencatat perubahan aturan atau pengecualian.
  fix: Tempatkan menu pada grup workflow yang sesuai, atau dokumentasikan persetujuan perubahan struktur sidebar dan pemeriksaannya.

- id: F16
  severity: low
  rule: D02
  path: docs/modules/prodev/data.md:64
  evidence: Tabel indeks tidak mencakup FK `reference_group_id`. Baris member pada `data.md:65` juga tidak mengindeks `reference_fg_id`; unique `fg_id` tidak mencakup FK tersebut.
  fix: Tambahkan indeks kedua FK pada rancangan data dan migrasi.

Coverage: AGENTS.md, CLAUDE.md, product context, seluruh lima dokumen Prodev, indeks modul, Forecast README, dan review beserta disposisi r1–r4. Saya memeriksa BR1–BR18, acceptance criteria, abuse cases, SOP decisions, ERD, delete strategy, formula, API, dan UI. Pemeriksaan kode mencakup seluruh model Prisma yang diminta; Settings, forecast engine/run, BOM, stok, RM planning/read/reset, Open PO, Work Order, PO Candidate, kontrak Candidate, FG route/service/import, helper grouping Inventory, serta jalur editor Recipe. Pencarian tambahan mencakup pembaca Work Order/Open PO, penulis FG, dan penggunaan ForecastGroup.

### Coverage (owasp.md)

- Idempotency: not found: perbaikan scope actor/operasi, hash, unique key, replay sebelum guard, dan key dialog sudah ditetapkan.
- Race conditions: found: F5, F6, F9; lock Projection belum mencakup invariant lintas jalur dan stale correction.
- N+1: not found: desain menggunakan helper batch dan paged lists; implementasi Prodev belum tersedia untuk pemeriksaan query aktual.
- A01 Access control / API1 / API5 / API7: found: F13; permission endpoint tersedia, tetapi self-approval belum diputuskan. Tenant n/a menurut S09; tidak ada URL input pengguna.
- A02 Misconfiguration / API8: not found: batas bulk dan body ditetapkan; desain tidak memperluas CORS, transport, atau route publik.
- A03 Supply chain: n/a: tidak ada dependency baru.
- A04 Cryptography: n/a: tidak ada perubahan credential, secret, atau enkripsi.
- A05 Injection: not found: sort dibatasi; tidak ada rancangan SQL berbasis string, HTML mentah, atau ekspor baru.
- A06 Insecure design / API6: found: F1–F8, F10, F13; perhitungan dan beberapa transisi belum menjaga invariant.
- A07 Authentication / API2: n/a: autentikasi menggunakan grup aplikasi yang ada; tidak ada perubahan login atau refresh.
- A08 Data integrity: found: F1–F10; supply, membership, concurrency, dan koreksi masih mempunyai celah.
- A09 Logging and alerting: not found: activity log tercantum pada lifecycle; alerting baru tidak dirancang. Audit implementasi belum dapat diperiksa.
- A10 Exceptional conditions: not found: status error dan rollback transaksi dirancang; tidak ada kebutuhan fire-and-forget baru.
- API3 Object properties: not found: schema strict dan penolakan field hitungan klien tercantum pada AB5.
- API4 Resource consumption: not found: horizon, anggota, batch, string, body, dan pagination dibatasi. Timeout database tetap merupakan gap platform yang sudah dicatat katalog.
- API9 Inventory: not found: endpoint baru diinventarisasi dalam api.md; tidak ada permukaan publik atau integration API baru.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga baru.

Limitations: Review terikat pada commit `396b121e6fde5cc9c51160ecdca5cbdd83970e5e`. Ini tahap DESIGN; implementasi Prodev, migrasi aktual, dan perilaku runtime belum diverifikasi. Tidak ada file yang diubah, serta tidak ada tes atau gate yang dijalankan.
## Dispositions (author)

User decision 2026-11-05 in this round: Prodev stays a top-level module (not a Forecast
sub-feature). Consequence: the pure planning helpers move to `apps/api/src/lib/planning/`.

- F1 (high) — accepted. Prodev need is gross `final_forecast`; it never subtracts FG stock (BR5).
- F2 — accepted. "Di QC" is part of the General supply (BR8, `flow.md`, AC5).
- F3 — accepted. Finished supply subtracts only allocations on lines counted in Open PO or
  received, so a `DRAFT` PO allocation stays supply (BR16, AC12, `flow.md` table).
- F4 — accepted. The anchor-group member coverage uses the same supply (BR8, AC12).
- F5 — accepted. BR12 covers group and role changes through `forecast_group_change`; AC7, AB3.
- F6 (high) — accepted. BR19 lock protocol on the FG row for both sides; AB12.
- F7 — accepted. BR20 discard endpoint; AC16.
- F8 — accepted. A correction sets the target; the result always subtracts approved Work Orders (BR7, AC4).
- F9 — accepted. BR22 versions on corrections and forecast adjustments; AB6.
- F10 — accepted. BR4 defines the run output, safety, rounding, and adjustment; BR5 the need; AC3.
- F11 — accepted. BR15 Recipe `?edit=<fg_slug>` deep link; read-only fallback (`ui.md`).
- F12 — accepted. With the user decision above: helpers move to `src/lib/planning/` (A02, A08);
  other modules read Prodev tables through Prisma (`flow.md` → Cross-module calls).
- F13 — accepted. BR21 no self-approval (S14); AB13.
- F14 (low) — accepted. SOP row now cites C01 and S22 with the bounds.
- F15 (low) — accepted. Menu in the PPIC group (DS-L06).
- F16 (low) — accepted. Indexes on `reference_group_id` and `reference_fg_id` (D02).
