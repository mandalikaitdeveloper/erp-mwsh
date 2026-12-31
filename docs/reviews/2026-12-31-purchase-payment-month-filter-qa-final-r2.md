# QA final review r2 — Purchase Payment month filter

Reviewed commit: `8f7778f28` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: REVISE

Summary: [Certain] F1 dan F2 putaran pertama tertutup. F3 belum tertutup sepenuhnya: bukti tersedia, tetapi beberapa status PASS belum didukung asersi untuk seluruh klausa Expected. Penjelasan stock opname jujur; kedua bukti keamanan sesuai perubahan.

Findings:

- id: F3
  severity: medium
  rule: docs/qa/README.md — L379
  path: docs/qa/2026-12-31-purchase-payment-month-filter.md:19
  evidence: |
    [Certain] Harness dan hasil tersedia, tetapi pemeriksaan berikut masih parsial:
    - BB1: api.ts:53 memeriksa tanggal `t.items`, tetapi hanya jumlah `inv.total`. Baris invoice dari bulan lain dengan jumlah benar tetap PASS.
    - BB2: api.ts:58 hanya membandingkan nilai dan outstanding per mata uang serta jumlah baris. Total Paid dan ekuivalen IDR tidak dibandingkan dengan oracle.
    - BB3: api.ts:61 memeriksa panjang `total_value.lines`, bukan seluruh nominal kartu. Pemulihan kartu tanpa bulan juga tidak diperiksa.
    - BB12/BB13: ui.ts:45 dan :48 masing-masing membandingkan satu kartu. Perubahan salah pada kartu lainnya tetap PASS.
    - BB14: ui.ts:56 membandingkan seluruh kartu sebelum/sesudah memilih bulan bayar. Namun pembandingan dengan baseline semua bulan hanya mencakup Total Purchase Value.
    - BB16: ui.ts:64 hanya memerlukan `due_from` terisi; nilai tanggal dan `due_to` tidak diperiksa. Rentang 1–31 tetap PASS.
    - BB19/BB25: ui.ts:83 dan :89 hanya memeriksa Total Purchase Value. Kartu lain yang salah atau belum pulih tetap PASS.
    - BB22: ui.ts:106 hanya memeriksa ketiadaan picker. Halaman kosong tanpa “Akses Ditolak” tetap PASS.
    Seluruh hasil terkait menyimpan `ok: true`. Nilai Actual dan screenshot tidak menggantikan asersi setiap klausa Expected.
  fix: |
    Lengkapi asersi tersebut, lalu jalankan ulang harness terkait dan simpan hasilnya.
    Periksa seluruh kartu yang diklaim, tanggal invoice, kedua batas rentang forecast, dan pesan penolakan akses.
    Selaraskan Expected dengan cakupan yang benar-benar diperiksa sebelum mempertahankan PASS.

Coverage:

- Memeriksa delta putaran kedua, daftar perubahan diff gabungan, laporan QA, seluruh plan, ledger, dan disposisi r1.
- F1 tertutup: tes kategori pada `payment-page.test.tsx:137` memeriksa panel, URL, dan query termin. BB17 memeriksa draft Impor melalui browser.
- F2 tertutup: ledger `self-review QA` menyebut commit `58746f819`, checklist, dan kegagalan suite API.
- Membuka seluruh judul tes WB1–WB17 beserta asersinya: service API, schema shared, filter UI, page UI, dan parser search.
- Membuka lokasi implementasi terkait pada service API, schema shared, `payment-filters.tsx`, `payment-page.tsx`, dan `payment-search.ts`.
- BR25–BR29 memiliki baris white box. AC37–AC45 memiliki baris black box; kelengkapan pembuktiannya dibatasi F3.
- Memeriksa README modul, bagian relevan `api.md` dan `ui.md`, seluruh rekaman DESIGN/PLAN/CODE yang disebut, dan kedua security evidence.
- Memeriksa route API, query factory, Postman, kedua harness, kedua JSON hasil, dan keenam PNG.

Pencocokan setiap Expected dengan harness dan hasil tersimpan:

| BB | Asersi tersimpan | Hasil | Kecocokan Expected |
|---|---|---|---|
| 1 | api.ts:49–56 | true, open/all | Parsial: tanggal baris invoice |
| 2 | api.ts:58 | true, open/all | Parsial: kartu dan isi daftar |
| 3 | api.ts:61–63 | true | Parsial: nominal dan pemulihan kartu |
| 4 | api.ts:68 | true | Jumlah SQL dan bulan pembayaran diperiksa |
| 5 | api.ts:73 | true | Delapan respons 400 diperiksa |
| 6 | api.ts:75 | true | Tiga respons 200 diperiksa |
| 7 | api.ts:77 | true | 401/403 diperiksa |
| 8 | api.ts:79 | true | Scope Lokal diperiksa |
| 10 | ui.ts:37 | true | Placeholder dan parameter bulan diperiksa |
| 11 | ui.ts:43 | true | URL, request, perubahan nilai, dan catatan diperiksa |
| 12 | ui.ts:45 | true | Parsial: satu kartu |
| 13 | ui.ts:48 | true | Parsial: satu kartu |
| 14 | ui.ts:56 | true | Parsial: baseline semua bulan |
| 15 | ui.ts:58 | true | Penghapusan bulan diperiksa |
| 16 | ui.ts:64 | true | Parsial: batas rentang |
| 17 | ui.ts:72 | true | Panel, rentang, draft kategori, dan bulan diperiksa |
| 18 | ui.ts:81 | true | Placeholder dan request tanpa bulan diperiksa |
| 19 | ui.ts:83 | true | Parsial: satu kartu |
| 20 | ui.ts:93–94 | true | Pesan error dan picker diperiksa |
| 21 | ui.ts:102 | true | Overflow kedua viewport dan tinggi kontrol diperiksa |
| 22 | ui.ts:106 | true | Parsial: pesan penolakan |
| 23 | ui.ts:78 | true | Bulan, tahun, dan fokus diperiksa |
| 24 | ui.ts:55 | true | Tanggal pembayaran Oktober diperiksa |
| 25 | ui.ts:87–89 | true | Parsial: pemulihan satu kartu |

Bagian “Outside this branch” sesuai kode. `item-opname.start.test.ts:134` memakai `2026-12-31` tanpa jam uji. Guard `count.service.ts:86` menolak hanya sebelum jadwal. Diff tidak menyentuh modul tersebut.

Perubahan setelah persetujuan branch yang tercermin dalam bukti mencakup koreksi Postman, rekaman review, ledger, laporan QA, dan tes kategori tambahan. Deskripsi Postman kini menyebut pembayaran aktif dan dibatalkan serta `paid_month`.

### Coverage (owasp.md)

- Idempotency: n/a: perubahan produksi hanya membaca data.
- Race conditions: not found: snapshot RepeatableRead, kondisi rows/total identik, dan query key mencakup bulan.
- N+1: not found: pembacaan dibatch; tes membandingkan statement untuk 3 dan 40 PO.
- A01 Access control / API1 / API5 / API7: not found: guard dan scope kategori diperiksa; tenant n/a, S09.
- A02 Misconfiguration / API8: n/a: konfigurasi keamanan tidak berubah.
- A03 Supply chain: n/a: dependensi tidak berubah.
- A04 Cryptography: n/a: kredensial dan kriptografi tidak berubah.
- A05 Injection: not found: SQL berparameter Prisma; label menggunakan teks React.
- A06 Insecure design / API6: not found: nominal dihitung server sesuai termin dan nilai IDR tersimpan.
- A07 Authentication / API2: n/a: autentikasi tidak berubah; tes 401/403 tersedia.
- A08 Data integrity: n/a: perubahan tidak menulis data bisnis.
- A09 Logging and alerting: n/a: logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found: schema menolak bulan salah; parser membuang bulan tidak valid.
- API3 Object properties: not found: respons tetap; schema query strict.
- API4 Resource consumption: not found: batas pagination tetap; tidak ada query tambahan.
- API9 Inventory: not found: parameter tersedia dalam Postman; deskripsi pembayaran sudah diperbaiki.
- API10 Third-party APIs: n/a: integrasi eksternal tidak berubah.

Limitations: Review statis untuk target `8f7778f28` berdasarkan berkas yang diberikan. Tidak menjalankan git, tes, gate, harness, atau browser; tidak mengubah berkas. Identitas dan urutan commit, kesamaan dengan staging, serta angka suite mengikuti rekaman penulis. Status PENDING bukan temuan.

## Disposition

- F3: accepted, fixed in the harness (gitignored). BB1, BB2, BB3, BB12, BB13, BB14, BB16, BB19, BB22, and BB25 now assert each
  clause. Both harnesses ran again: 26 of 26 checks pass. The Expected cells name what the assertions check.
