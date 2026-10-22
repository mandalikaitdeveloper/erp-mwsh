# CODE review r1 — forecast and PO Draft audit fixes (branch bugfix/forecast-guards)

Reviewer: Codex CLI `gpt-6.1-sol`, effort low, `codex exec -s read-only` (user choice 2026-10-22). Builder: Claude Code. Reviewed commit: `3101f15e`. Two slices: backend + shared, frontend + docs.

## Backend slice

Verdict: REVISE
Summary: [Certain] Review `3101f15e` menemukan ketidaksesuaian kandidat dengan server, coverage member keliru, dan pembulatan total belum selesai. Lock baru juga belum memiliki bukti tes concurrency.

Findings:
- id: F1
  severity: medium
  rule: D10
  where: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:176
  evidence: `take: MAX_CANDIDATES` berjalan sebelum filter `remainingOf(row).gt(0)`. Jika 500 Work Order pertama sudah teralokasi penuh, kandidat ke-501 dengan sisa positif tidak pernah tampil; endpoint tidak menyediakan halaman berikutnya.
  fix: Terapkan filter sisa sebelum limit melalui agregasi SQL; tambah regresi kandidat terbuka setelah 500 baris tertutup.

- id: F2
  severity: medium
  rule: D12, S12
  where: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:186
  evidence: Daftar menghitung semua PO selain CANCELLED, termasuk RECEIVED. Namun `po.service.ts:2016` memakai RESERVING_PO_STATUSES yang mengecualikan RECEIVED. Work Order 10 dengan alokasi RECEIVED 4 menampilkan sisa 6, tetapi cap server dapat menerima tambahan 10. Kontrak menyebut remaining_qty sebagai maksimum yang diterima add-to-draft.
  fix: Samakan definisi alokasi terpakai pada daftar dan seluruh cap server; uji RECEIVED serta cancelled_qty.

- id: F3
  severity: medium
  rule: "-"
  where: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:192
  evidence: Work Order 10 dengan PO ORDERED 4 kini tampil dengan sisa 6. Jika PO berada pada bulan pembuatan draft baru, add-to-draft tetap ditolak `assertNoActivePoLineForRm` di `po.service.ts:2365`, tanpa mempertimbangkan sisa. Tes baru hanya memeriksa daftar, bukan penyelesaian pembelian sisanya.
  fix: Selaraskan tindakan kandidat dengan aturan PO aktif; tambah tes list → add-to-draft untuk alokasi parsial ORDERED.

- id: F4
  severity: medium
  rule: BR8
  where: apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:261
  evidence: Coverage member memakai horizon yang sudah dibatasi anchor pada baris 239. Dengan horizon member 4, anchor 2, kebutuhan [100,100,1000,1000], dan stok FG 200, coverage menjadi 2 bulan. README BR8 mensyaratkan mean selama horizon efektif member; response member tetap horizon 4, sehingga coverage seharusnya 0,36 bulan.
  fix: Hitung coverage menggunakan horizon efektif member sendiri; gunakan horizon yang dibatasi anchor untuk alokasi ke anchor.

- id: F5
  severity: low
  rule: "-"
  where: apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:294
  evidence: `.toDecimalPlaces(2)` masih berjalan per bulan sebelum calculateGroupPlanning menjumlahkan kebutuhan. Tiga bulan masing-masing 251 pcs ÷ yield 250 × konversi 1 menghasilkan total kebutuhan 3,00, sementara total sheets baru menjadi 3,01. flow.md mensyaratkan total stock-unit menjumlah bulan tanpa pembulatan, lalu membulatkan sekali.
  fix: Pertahankan nilai stock-unit presisi sampai agregasi total; tambah tes integrasi total sheets, kebutuhan, dan recommendation.

- id: F6
  severity: medium
  rule: T07
  where: apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts:71
  evidence: Tes membuat baris FINALIZED terlebih dahulu, lalu menjalankan save/approve/reset secara serial. Tes member override pada `rm-planning.mutation.test.ts:104` juga serial. Keduanya tidak menguji finalize yang bersamaan dengan writer atau urutan lock baru.
  fix: Tambah tes held-lock dua arah untuk finalize versus Work Order dan member override, termasuk anchor/member dengan urutan id berbeda.

Coverage: Kedua diff dibaca penuh; plan, tiga dokumen modul, empat security evidence, kontrak, serta caller terkait ditelusuri. Clamp forecast negatif, normalisasi output kecil, preview gross, dan penambahan uom tidak menunjukkan masalah tambahan. Tidak menjalankan git, tes, gate, atau perubahan file.

- Idempotency: tidak ada mekanisme baru; replay add-to-draft tidak dibuktikan oleh tes baru.
- Race conditions: found F6; urutan lock dibandingkan dengan finalize dan RM run.
- N+1: tidak ditemukan pada agregasi kandidat dan pembacaan grup; lock override maksimal dua RM.
- A01 Access control / API1 / API5 / API7: tidak ditemukan celah baru; permission kategori dan supplier scope diperiksa; tenant n/a.
- A02 Misconfiguration / API8: n/a; konfigurasi tidak berubah.
- A03 Supply chain: n/a; dependensi tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: tidak ditemukan; SQL baru memakai parameter bertag.
- A06 Insecure design / API6: found F2–F4.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: found F2; tidak ada perubahan jalur history.
- A09 Logging and alerting: n/a; konfigurasi logging tidak berubah.
- A10 Exceptional conditions: pemeriksaan FINALIZED memakai ConflictError; concurrency belum terbukti.
- API3 Object properties: tidak ditemukan field sensitif baru; field tambahan dihitung server.
- API4 Resource consumption: found F1; query tetap dibatasi dan dibatch.
- API9 Inventory: n/a; endpoint tidak bertambah.
- API10 Third-party APIs: n/a; tidak ada konsumsi API eksternal baru.
## Frontend and docs slice

Verdict: REVISE
Summary: [Certain] Commit `3101f15e` punya bug pembulatan pack dan ketidaksesuaian `remaining_qty` dengan cap server. Tiga masalah dokumentasi/pesan juga perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: FQ01
  where: apps/web/src/features/forecast/rm/recommendation-state.ts:41
  evidence: Dengan `stockPerPack=35.714285714`, input 50 menghasilkan 2 pack = 71.43. Setelah tombol diklik, fungsi menghitung `71.43 / stockPerPack ≈ 2.00004`, lalu menawarkan 3 pack = 107.14. Pembulatan menambah pack lagi saat hasilnya dihitung ulang. Test hanya memakai 22 pack, yang kebetulan dibulatkan turun.
  fix: Kenali kelipatan pack pada presisi quantity WO; tambah regression test pembulatan berulang dan pembukaan ulang WO.

- id: F2
  severity: medium
  rule: S12, FF05
  where: apps/api/docs/application/purchase/po/README.md:197
  evidence: Docs menjanjikan penambahan di atas `remaining_qty` menghasilkan 409. Kandidat menghitung semua PO non-CANCELLED, tetapi `po.service.ts:89` dan `fetchReservedByWorkOrder` mengecualikan RECEIVED. WO 100 dengan alokasi RECEIVED 60 menghasilkan sisa/UI cap 40; cap server masih mengizinkan alokasi baru 100. Klaim pengamanan pada security evidence juga tidak sesuai.
  fix: Samakan predicate alokasi kandidat dan cap server sesuai aturan yang disetujui; uji skenario RECEIVED melalui mutation langsung.

- id: F3
  severity: low
  rule: FD03
  where: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:171
  evidence: Pesan menyarankan “minta PPIC menaikkan Work Order”. Pada WO yang sudah dialokasikan sebagian, `rm-forecast.service.ts:250` menolak perubahan quantity jika ada allocation dengan `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS`. Pengguna diarahkan ke tindakan yang pasti ditolak. Pesan inline pada baris 270 mengulang arahan tersebut.
  fix: Bedakan pemulihan WO tanpa alokasi dari WO teralokasi; jelaskan penyesuaian alokasi draft sebelum perubahan WO bila diizinkan.

- id: F4
  severity: low
  rule: -
  where: docs/modules/forecast/anchor-group/flow.md:45
  evidence: Docs menyatakan total stock-unit need menjumlahkan bulan tanpa pembulatan lalu membulatkan sekali. `rm-planning.source.shared.ts:294` membulatkan setiap bulan sebelum `calculatePlanning` menjumlahkannya. Tiga bulan masing-masing 0.335 menghasilkan total 1.02, sedangkan aturan tertulis menghasilkan 1.01.
  fix: Nyatakan batas pembulatan sebenarnya; jika aturan tertulis memang target, ubah perhitungan dan tambah test lintas bulan.

- id: F5
  severity: low
  rule: -
  where: docs/plans/2026-10-22-forecast-po-audit-fixes.md:16
  evidence: Task A–D hanya memetakan 17 nomor audit. Item #8 dan #18 tidak memiliki deskripsi, disposition, commit, atau verification. Penyelesaian seluruh #1–#19 belum dapat ditelusuri dari plan yang diberikan.
  fix: Tambahkan disposition dan bukti untuk #8 serta #18, termasuk alasan bila tidak membutuhkan perubahan.

Coverage: Kedua diff dibaca; plan, module docs, empat security evidence, aturan frontend, DESIGN, testing policy, dan konteks caller diperiksa. Perubahan label, tampilan desimal, note kurs, escaping print, serta pemindahan `apiErrorCode` tidak menunjukkan masalah tambahan. Coverage/horizon dan urutan lock ditelusuri sebagai konteks docs; audit backend menyeluruh tetap milik reviewer slice lain. Git, tests, gates, dan browser tidak dijalankan; tidak ada file diubah.

- Idempotency: F1 menemukan pembulatan UI tidak stabil; tidak ada perubahan lifecycle request key.
- Race conditions: urutan lock periode ditelusuri statis; concurrency tidak dieksekusi.
- N+1: tidak ditemukan panggilan API per baris pada perubahan.
- A01 Access control / API1 / API5 / API7: tidak ditemukan pelemahan permission pada diff; tenant n/a.
- A02 Misconfiguration / API8: n/a, konfigurasi transport tidak berubah.
- A03 Supply chain: n/a, dependency tidak berubah.
- A04 Cryptography: n/a, kriptografi tidak berubah.
- A05 Injection: note print di-escape; suffix unit dirender sebagai teks React.
- A06 Insecure design / API6: F2, invariant alokasi berbeda antara UI dan server.
- A07 Authentication / API2: n/a, autentikasi tidak berubah.
- A08 Data integrity: F2; pengamanan alokasi belum sesuai klaim.
- A09 Logging and alerting: tidak ada logging sensitif baru.
- A10 Exceptional conditions: F3, arahan pemulihan tidak berlaku untuk WO teralokasi.
- API3 Object properties: field tambahan berasal dari shared contract.
- API4 Resource consumption: tidak ada request loop baru.
- API9 Inventory: F2, dokumentasi cap tidak sesuai implementasi.
- API10 Third-party APIs: n/a, konsumsi API eksternal tidak berubah.
## Dispositions

| Finding | Disposition | Fix |
|---|---|---|
| BE F1 limit before filter | fixed | SQL filter on the remainder before `take: 500`; test with 500 full Work Orders (RED on `3101f15e`) |
| BE F2 / FE F2 RECEIVED not in the cap | fixed | `fetchReservedByWorkOrder` counts every PO except CANCELLED and is shared by the cap and the list; test RECEIVED 60 + new 50 → 409 (RED) |
| BE F3 BR-1 blocks add-to-draft | fixed | `active_po` on the row (shared BR-1 predicate `activePoLineWhere`); the dialog allows Add to PO only into that supplier's DRAFT and explains the rule |
| BE F4 member coverage horizon | fixed | coverage uses the member's own horizon; cover order keeps the anchor cap; test 0.36 (RED) |
| BE F5 / FE F4 per-month rounding | fixed | `calculateGroupPlanning` sums `monthlyExact` and rounds once; months keep 2 decimals; test 6.02 (RED) |
| BE F6 no race test | fixed | held-lock tests: member override vs anchor finalize (RED without the anchor lock), Work Order save vs finalize |
| FE F1 repeat pack rounding | fixed | a quantity already N packs at 2 decimals stays N packs; test 71.43 → 2 packs (RED) |
| FE F3 message suggests a blocked action | fixed | the message says "Kurangi qty sampai sisa Work Order" |
| FE F5 items #8, #18 untraced | fixed | plan table "Audit items without a code change" |
