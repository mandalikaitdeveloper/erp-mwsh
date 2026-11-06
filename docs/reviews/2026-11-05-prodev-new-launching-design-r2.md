# DESIGN review r2 — Prodev New Launching

- Reviewed commit: 84c1ea88
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/prodev/`

## Reviewer reply

Verdict: REVISE

Summary: [Certain] F1, F3, dan F4 dari r1 sudah ditangani, termasuk alasan F4 tetap memakai 422 untuk aturan domain. Namun desain masih menyisakan risiko pada approval Work Order per sumber, alokasi Open PO setelah Projection selesai, dan konkurensi finish dengan upsert.

Findings:
- id: F1
  severity: medium
  rule: BR10, D14
  path: docs/modules/prodev/README.md:105
  evidence: BR10 menyatakan helper approval mencari Work Order berdasarkan id. Namun `rm-work-order.shared.ts:83-89` mengunci baris hanya dengan RM dan periode, lalu mengambil `rows[0]`. Setelah indeks mengizinkan dua sumber pada periode yang sama, approval kandidat untuk salah satunya dapat gagal dengan konflik meskipun id-nya valid.
  fix: Ubah desain agar approval mengunci baris berdasarkan id Work Order dan RM, lalu tetapkan cakupan sumbernya. Tambahkan acceptance untuk approval General dan Prodev saat keduanya berbagi RM dan periode.

- id: F2
  severity: medium
  rule: BR8, BR16
  path: docs/modules/prodev/README.md:103
  evidence: BR8 menghitung share Prodev hanya dari Work Order Projection `OPEN`, lalu menetapkan sisa Open PO sebagai General. BR16 juga meminta General Recommendation mengurangi Open PO Work Order Projection `FINISHED`. Pada AC12, 40 dari 100 sudah dialokasikan ke PO; aturan sekarang dapat menghitung 40 itu sebagai General Open PO sekaligus pengurang BR16.
  fix: Tetapkan satu klasifikasi untuk alokasi Work Order Prodev yang sudah selesai. Pastikan kuantitas Open PO tersebut dikurangi tepat sekali dalam General Recommendation.

- id: F3
  severity: medium
  rule: D12–D14
  path: docs/modules/prodev/README.md:108
  evidence: BR13 mengizinkan finish jika tidak ada Work Order `DRAFT`; BR18 hanya menjelaskan lock baris Work Order. Saat upsert membuat baris baru, `SELECT … FOR UPDATE` pada baris yang belum ada tidak mengunci apa pun. Finish dapat melihat tidak ada draft, lalu upsert membuat draft untuk Projection yang sudah `FINISHED`.
  fix: Buat finish dan upsert memakai guard status serta lock Projection yang sama dalam transaksi. Tolak upsert jika Projection bukan `OPEN`; tambahkan uji paralel finish dengan pembuatan Work Order baru.

- id: F4
  severity: medium
  rule: D13, BR3
  path: docs/modules/prodev/README.md:98
  evidence: BR3 hanya menyebut salin ulang saat grup referensi atau launch month berubah. Projection juga dapat mengubah anggota dan override FG referensi per anggota (README.md:80; ui.md:79). Mengubah mapping atau menghapus anggota dapat meninggalkan `ProdevSalesCopy` lama, lalu mencemari forecast atau seed setelah finish.
  fix: Tentukan perilaku salin ulang dan pembersihan untuk perubahan anggota, override referensi, serta periode launch lengkap. Tambahkan acceptance untuk perubahan mapping dan penghapusan anggota.

- id: F5
  severity: medium
  rule: D12–D14
  path: docs/modules/prodev/README.md:101
  evidence: BR6 membagi stok eksklusif antar-Projection, tetapi BR7 menghitung rekomendasi untuk bulan terpilih dengan horizon H. Jika rekomendasi dibuka untuk dua bulan berbeda, rumus dapat mengurangi stok fisik yang sama pada kedua horizon; aturan alokasi antarbulan tidak ditentukan. Urutan Projection tertua juga masih tercatat sebagai asumsi terbuka di README.md:164.
  fix: Tentukan bagaimana stok fisik dialokasikan ke bulan dan Projection, serta konfirmasi urutan prioritas. Tambahkan skenario beberapa bulan yang membuktikan stok tidak dihitung dua kali.

- id: F6
  severity: medium
  rule: BR8
  path: docs/modules/prodev/README.md:49
  evidence: Temuan kode hanya menunjuk agregat `rm-open-po.shared.ts`, tetapi `rm-forecast.read.shared.ts:68-107` memiliki agregasi Open PO bulanan langsung tanpa split alokasi Work Order. API.md:60 mencakup Forecast RM list, detail, dan reports, tetapi tidak menjelaskan apakah pembacaan bulanan ini harus tetap menampilkan total PO atau hanya porsi General.
  fix: Tetapkan arti data Open PO bulanan pada Forecast RM. Jika harus mengikuti sumber General, gunakan split yang sama; jika tetap total, dokumentasikan pengecualian itu dan uji perilakunya.

- id: F7
  severity: medium
  rule: S11
  path: docs/modules/prodev/README.md:159
  evidence: SOP decisions menolak `idempotency_key` untuk upsert Work Order. Endpoint itu membuat atau mengubah dokumen `RMWorkOrder` (README.md:113); pengulangan setelah respons hilang hanya mendapat 409 dari versi atau id yang stale, bukan hasil pertama seperti pola S11.
  fix: Tambahkan idempotency key, scope, hash request, dan replay hasil pertama untuk upsert Work Order. Jika draft Work Order dikecualikan dari S11, dokumentasikan alasan dan batas pengecualiannya.

Coverage: AGENTS.md, CLAUDE.md, product-context.md; lima dokumen Prodev; indeks modul dan Forecast README; catatan review r1; tabel SOP decisions; aturan backend dan frontend yang relevan; `docs/DESIGN.md` dan `design.rules.json`; model Prisma yang diminta; Settings, Forecast run, RM planning/Open PO/Work Order, PO Candidate, kontrak Candidate, FG route, Recipe service, dan pembacaan tambahan untuk Work Order serta Open PO. Tidak menjalankan tes atau gate.

### Coverage (owasp.md)
- Idempotency: found: F7; S11 replay belum didefinisikan untuk upsert Work Order.
- Race conditions: found: F1 dan F3; approval berdasarkan RM/periode dan finish dengan upsert baru belum aman menurut desain.
- N+1: not found: desain memilih helper BOM yang dapat digunakan ulang dan daftar berpaginasi; belum ada query-per-baris yang ditentukan.
- A01 Access control / API1 / API5 / API7: not found: endpoint memiliki permission; tidak ada URL yang diambil dari input pengguna. Tenant scope n/a menurut S09.
- A02 Misconfiguration / API8: n/a: desain tidak mengubah middleware, CORS, atau konfigurasi keamanan.
- A03 Supply chain: n/a: desain tidak menambah dependency.
- A04 Cryptography: n/a: desain tidak mengubah secret, token, password, atau enkripsi.
- A05 Injection: not found: sort key dibatasi; kontrak SQL dan escaping belum diimplementasikan.
- A06 Insecure design / API6: found: F2, F4, dan F5; alokasi Open PO, salinan sales, dan stok belum konsisten atau lengkap.
- A07 Authentication / API2: n/a: desain tidak mengubah autentikasi atau rate limit.
- A08 Data integrity: found: F1, F3, F4, dan F7; cakupan sumber, transisi bersamaan, salinan, dan replay perlu ditetapkan.
- A09 Logging and alerting: not found: activity log disebut untuk mutasi, tetapi request ID, redaksi log, dan alerting tidak dibahas.
- A10 Exceptional conditions: not found: daftar error tersedia, tetapi kegagalan transaksi dan batas penanganan error belum dijelaskan.
- API3 Object properties: not found: AB5 menyebut schema strict dan hitungan server, tetapi DTO belum tersedia pada tahap desain.
- API4 Resource consumption: not found: pagination dan horizon dibatasi; batas ukuran batch koreksi dan Work Order belum disebut.
- API9 Inventory: n/a: desain tidak menambah route publik atau integration API.
- API10 Third-party APIs: n/a: desain tidak menambah konsumsi API pihak ketiga.

Limitations: [Certain] `git show --stat` untuk commit tersebut tidak mencantumkan `docs/modules/README.md`, `docs/modules/forecast/README.md`, atau `docs/product-context.md`; saya membaca isi saat ini, tetapi tidak dapat meninjau perubahan commit untuk berkas itu. Implementasi dan perilaku runtime belum tersedia untuk diverifikasi.
## Dispositions (author)

User decisions 2026-11-05 during this round: (1) Prodev does not read stock; stock belongs to
the PPIC Forecast and Recommendation. (2) A PO line is one line and cannot tell PPIC from Prodev;
a Prodev part only gets a label. (3) The user approved the "Prodev reservation" model: stock and
PO stay one pool; Prodev subtracts its own approved Work Orders; PPIC subtracts the Prodev
quantity in the pool. This removes the exclusive stock rule, the Open PO split, and the receipt
order rule.

- F1 — accepted. Confirmed at `rm-work-order.shared.ts:83-89`. Fix: BR10 says the approve helper
  changes to lock by id and RM; AC13.
- F2 — accepted; resolved by the new model. The PO quantity of a finished Projection counts once as
  Open PO; the reservation is released; only the unallocated approved quantity is added as supply
  (BR8, BR16, AC12, `flow.md` table).
- F3 — accepted. Fix: BR18 locks the Projection row first on every Prodev write and refuses a
  non-`OPEN` Projection; BR13 uses the same lock; AB10.
- F4 — accepted. Fix: BR3 rebuilds the copy and deletes forecast rows for removed or re-referenced
  members, and on a launch change; AC14.
- F5 — resolved by the new model. Prodev reads no stock (BR6). The Prodev Recommendation covers the
  whole Projection and subtracts every approved Prodev Work Order, so two months cannot use one
  quantity twice (BR7, AC4).
- F6 — resolved by the new model. No Open PO reader changes; the reservation is one term in the
  General formula (BR8). Readers listed in Codebase findings.
- F7 — accepted as a documented exception. The General Work Order save has no key and uses the
  same version guard (`rm-forecast.service.ts:245`); no Prodev endpoint posts stock or money. SOP
  decision S11 now states the reason and the limit.
