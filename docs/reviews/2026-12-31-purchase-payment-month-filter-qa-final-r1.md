# QA final review r1 — Purchase Payment month filter

Reviewed commit: `2492b2f1c` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: BLOCKED
Summary: [Certain] Bukti black box tidak tersedia dalam checkout, sehingga klaim PASS belum dapat diverifikasi. Ditemukan klaim cakupan AC44 yang tidak sesuai tes dan baris self-review QA yang belum tercatat.

Findings:

- id: F1
  severity: medium
  rule: AC44; docs/qa/README.md — Black box testing
  path: docs/qa/2026-12-31-purchase-payment-month-filter.md:35
  evidence: '[Certain] BB17 menyatakan kasus kategori dibuktikan tes UI. Namun payment-page.test.tsx:130 memakai currency=USD dan Reset Semua; tes tersebut tidak mengubah kategori. Skenario rentang aktif → ubah kategori dalam draft → pilih November belum dibuktikan sebagaimana AC44.'
  fix: 'Tambahkan bukti untuk skenario kategori AC44. Periksa kategori terapan tetap, panel tertutup, rentang terhapus, dan bulan diterapkan. Koreksi klaim BB17.'

- id: F2
  severity: medium
  rule: .agents/prompt-review.md — Team mode; plan T16
  path: docs/plans/2026-12-31-purchase-payment-month-filter.md:134
  evidence: '[Certain] Ledger berakhir pada T14/T15. Baris self-review SA, ARC, BE, dan FE tersedia dengan commit, tetapi self-review QA tidak ada. Saat laporan diajukan untuk QA final review, pemeriksaan mandiri QA belum memiliki rekaman yang diwajibkan.'
  fix: 'Catat self-review QA pada commit yang jelas. Sertakan hasil checklist dan kegagalan suite backend secara jujur.'

- id: F3
  severity: medium
  rule: .agents/prompt-review.md — rule 8; docs/qa/README.md — L379
  path: docs/qa/2026-12-31-purchase-payment-month-filter.md:13
  evidence: '[Certain] api.ts, ui.ts, api-result.json, dan ui-result.json tidak tersedia pada lokasi yang dirujuk. Pembacaan masing-masing menghasilkan “No such file or directory”. Reviewer tidak dapat mencocokkan Expected BB1–BB25 dengan asersi tersimpan.'
  fix: 'Sediakan salinan bukti gitignored melalui lokasi baca yang tersedia bagi reviewer, misalnya /tmp/<topic>/. Sertakan harness, hasil, dan tangkapan layar yang dirujuk.'

Coverage:

- Memeriksa seluruh `qa-final.diff`, laporan QA, seluruh plan dan ledger.
- Memeriksa README modul BR25–BR29/AC37–AC45 serta perubahan `api.md` dan `ui.md`.
- Membuka seluruh tes bernama WB1–WB16: service API, schema shared, filter UI, page UI, dan parser search.
- Membuka lokasi sumber yang dirujuk: service API, schema shared, filter UI, page UI, dan parser search.
- Memeriksa route API, query factory, seluruh rekaman DESIGN/PLAN/CODE yang disebut, dan kedua security evidence.
- Judul seluruh tes WB tersedia. Asersi mendukung perilaku inti BR25–BR29; pengecualian cakupan kategori AC44 tercatat pada F1.
- Postman kini menyebut pembayaran aktif dan dibatalkan serta filter `paid_month`. Disposisi review dan ledger mencatat perbaikannya.
- Kedua security evidence sesuai perubahan filter baca, validasi bulan, scope kategori, SQL berparameter, dan pemisahan query frontend.
- Bagian “Outside this branch” jujur mengenai suite yang gagal. Tes stock opname:134 memakai tanggal tetap tanpa jam uji. Guard `count.service.ts:86` hanya menolak tanggal sebelum jadwal. Diff tidak mengubah modul tersebut.

### Coverage (owasp.md)

- Idempotency: n/a: perubahan hanya pada pembacaan.
- Race conditions: not found: snapshot RepeatableRead; filter SQL rows dan total identik; query key mencakup bulan.
- N+1: not found: tidak ada query per baris; tes membandingkan statement untuk 3 dan 40 PO.
- A01 Access control / API1 / API5 / API7: not found: guard eksplisit dan scope kategori diperiksa. Tenant isolation n/a, S09.
- A02 Misconfiguration / API8: n/a: konfigurasi keamanan tidak berubah.
- A03 Supply chain: n/a: dependensi tidak berubah.
- A04 Cryptography: n/a: kriptografi dan kredensial tidak berubah.
- A05 Injection: not found: batas bulan memakai `Prisma.sql`; label memakai teks React.
- A06 Insecure design / API6: not found: nominal dihitung server sesuai termin dan kurs tersimpan.
- A07 Authentication / API2: n/a: autentikasi tidak berubah; asersi 401/403 tersedia.
- A08 Data integrity: n/a: tidak ada perubahan data bisnis tersimpan.
- A09 Logging and alerting: n/a: logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found: schema menolak bulan salah; parser frontend membuang nilai tidak valid.
- API3 Object properties: not found: respons tetap; query strict membatasi parameter.
- API4 Resource consumption: not found: batas pagination tetap; perubahan tidak menambah query.
- API9 Inventory: not found: parameter tersedia dalam Postman; deskripsi pembayaran sudah dikoreksi.
- API10 Third-party APIs: n/a: tidak ada perubahan integrasi eksternal.

Limitations: Review statis tanpa git, tes, gate, browser, atau perubahan berkas. Identitas dan urutan commit setelah `e7da85714` tidak diverifikasi secara independen. Kesamaan stock opname dengan staging dan angka hasil suite mengikuti rekaman penulis. Bukti black box tidak tersedia; status PENDING bukan temuan.

## Disposition

- F1: accepted, fixed in `58746f819`. A UI test and the browser case BB17 now change the category in the draft. The report row is corrected.
- F2: accepted. The ledger now has the row `self-review QA`.
- F3: accepted. The reviewer gets a copy of the harness, the results, and the screenshots in a readable folder.
