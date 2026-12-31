# QA final review r3 — Purchase Payment month filter

Reviewed commit: `d3080bbe5` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: APPROVED

Summary: [Certain] F3 putaran kedua tertutup; setiap Expected BB memiliki assertion tersimpan dengan hasil PASS. AC37–AC45 dan BR25–BR29 tercakup, serta judul dan assertion WB1–WB17 sesuai klaimnya. Penjelasan stock opname jujur; koreksi Postman, ledger, rekaman review, laporan QA, dan kedua bukti keamanan konsisten.

Findings: []

Coverage:

Memeriksa seluruh delta r3, disposisi r2, laporan QA, plan dan ledger, README/API/UI modul, serta rekaman DESIGN, PLAN, CODE BE/FE/branch. Setiap posisi memiliki baris self-review pada commit bernama.

Membuka lokasi implementasi dan tes yang disebut laporan:

- API: `payment.service.ts`, `payment.route.ts`, dan `payment.service.test.ts`.
- Shared: `payment.schema.ts` dan `payment.schema.test.ts`.
- Web: `payment-search.ts`, `payment-page.tsx`, `payment-filters.tsx`, `payment.queries.ts`, serta ketiga berkas tes terkait.
- Pendukung: deskripsi Postman, kedua security evidence, kedua harness, kedua JSON hasil, dan enam PNG.

Pencocokan Expected dengan assertion berikut lengkap. Lokasi harness relatif terhadap folder `qa-evidence/` yang diberikan. Hasil berasal dari JSON terkait.

| BB | Assertion tersimpan | Klausa Expected yang diperiksa | Hasil |
|---|---|---|---|
| BB1 | `api.ts:49–57` | Nilai, paid, outstanding per mata uang dan IDR; jumlah serta tanggal kedua daftar | true, open/all |
| BB2 | `api.ts:59–61` | Tiga nominal per mata uang dan IDR; jumlah termin ditambah PO tanpa termin | true, open/all |
| BB3 | `api.ts:64–67` | Daftar kosong, enam kartu kosong; baris dan nilai PO kembali tanpa bulan | true |
| BB4 | `api.ts:72` | Jumlah sesuai SQL; tanggal pembayaran dalam bulan | true |
| BB5 | `api.ts:77` | Delapan respons 400 | true |
| BB6 | `api.ts:79` | Tiga respons 200 pada batas tahun | true |
| BB7 | `api.ts:81` | Respons 401 dan 403 | true |
| BB8 | `api.ts:83` | Seluruh termin dalam scope Lokal | true |
| BB10 | `ui.ts:38` | “Semua bulan”; request tanpa parameter bulan | true |
| BB11 | `ui.ts:44` | Bulan pada URL dan kedua request; perubahan kartu; catatan terlihat | true |
| BB12 | `ui.ts:46` | Bulan tetap; seluruh enam kartu sama setelah reload | true |
| BB13 | `ui.ts:49` | Bulan dan seluruh kartu tetap pada Monitoring Invoice | true |
| BB14 | `ui.ts:57` | Seluruh kartu sama dengan baseline semua bulan; catatan bulan bayar | true |
| BB15 | `ui.ts:59` | Parameter bulan dihapus | true |
| BB16 | `ui.ts:65` | Tab Termin; tanggal 1–7 dalam bulan sama; tanpa status dan bulan | true |
| BB17 | `ui.ts:73` | Panel tertutup; rentang dibuang; draft kategori tidak diterapkan; bulan diterapkan | true |
| BB18 | `ui.ts:82` | “Semua bulan”; request tanpa bulan invalid | true |
| BB19 | `ui.ts:84` | Pesan kosong; seluruh enam kartu Rp0 | true |
| BB20 | `ui.ts:94–95` | Pesan kegagalan terlihat; picker tetap tersedia | true |
| BB21 | `ui.ts:103` | Tanpa overflow kedua viewport; kontrol ponsel minimal 44 px | true |
| BB22 | `ui.ts:107` | “Akses Ditolak”; picker tidak ada | true |
| BB23 | `ui.ts:79` | Bulan dan tahun kembali ke 2026; fokus setelah memilih tetap pada kontrol | true |
| BB24 | `ui.ts:56` | Seluruh tanggal pembayaran yang ditampilkan dalam Oktober 2026 | true |
| BB25 | `ui.ts:87–90` | Skeleton muncul; picker tersedia; seluruh enam kartu November pulih | true |

[Certain] Tes `item-opname.start.test.ts:134` memakai tanggal tetap `2026-12-31` tanpa jam uji. Guard `count.service.ts:86` menolak hanya sebelum jadwal. Daftar perubahan diff tidak menyentuh modul stock opname. Laporan menyatakan suite API gagal secara terbuka.

### Coverage (owasp.md)

- Idempotency: n/a: perubahan produksi hanya membaca data.
- Race conditions: not found: snapshot RepeatableRead, kondisi bulan rows/total identik, dan query key memuat filter.
- N+1: not found: pembacaan dibatch; assertion jumlah statement membandingkan 3 dan 40 PO.
- A01 Access control / API1 / API5 / API7: not found: guard route dan scope kategori diperiksa; tenant n/a sesuai S09; tanpa URL outbound baru.
- A02 Misconfiguration / API8: n/a: konfigurasi keamanan tidak berubah.
- A03 Supply chain: n/a: dependensi tidak berubah.
- A04 Cryptography: n/a: kredensial dan kriptografi tidak berubah.
- A05 Injection: not found: SQL memakai parameter Prisma; label dirender sebagai teks React.
- A06 Insecure design / API6: not found: nominal dihitung server dari termin dan nilai IDR tersimpan.
- A07 Authentication / API2: n/a: autentikasi tidak berubah; bukti 401/403 tersedia.
- A08 Data integrity: n/a: perubahan tidak menulis data bisnis.
- A09 Logging and alerting: n/a: logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found: schema menolak bulan salah; parser membuang nilai invalid; bukti loading/error tersedia.
- API3 Object properties: not found: respons tetap; schema query strict.
- API4 Resource consumption: not found: pagination tetap dibatasi; perubahan tidak menambah query per baris.
- API9 Inventory: not found: parameter bulan tersedia di Postman; deskripsi pembayaran telah diperbaiki.
- API10 Third-party APIs: n/a: integrasi eksternal tidak berubah.

Limitations: Review statis untuk target `d3080bbe5` berdasarkan berkas yang diberikan. Tidak mengubah berkas atau menjalankan git, tes, gate, harness, maupun browser. Identitas dan urutan commit, kesamaan dengan staging, serta angka suite mengikuti rekaman penulis.
