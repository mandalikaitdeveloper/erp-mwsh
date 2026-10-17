# Code review r1 — stock condition, track FE

- Reviewed commit: `b8df470d` (branch `feature/qc-incoming-po-fe`, diff `248fab61..b8df470d -- apps/web`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Builder: AGY (gemini-3.8-flash-high) via Orca
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Commit b8df470d belum memenuhi seluruh scope FE. Temuan mencakup alur koreksi yang tidak terjangkau, payload attachment tidak lengkap, mirror schema, dan invalidasi cache yang terlewat.

Findings:
- id: F1
  severity: high
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx:31
  evidence: FGRejectDetailDialog tidak memiliki pemanggil di apps/web/src. Kedua layar stok hanya memasang FGRejectDialog. Setelah posting, pengguna tidak dapat membuka histori, mengunduh attachment, atau membalik dokumen. Ini melanggar S08 langkah 3.
  fix: Hubungkan daftar atau histori reject ke detail dokumen. Sediakan akses pembalikan dengan permission yang sesuai.

- id: F2
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx:130
  evidence: FormData hanya memuat file, title, dan idempotency_key. Kontrak §6 dan RequestDocumentAttachmentSchema mewajibkan expected_version. Upload setelah create akan ditolak oleh validasi kontrak.
  fix: Kirim expected_version dari res.version. Tambahkan pengujian payload multipart lengkap.

- id: F3
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx:46
  evidence: RejectFormSchema mendefinisikan ulang request dengan z.object. Batas reason menjadi 255 dan notes menjadi 1000. Shared mengizinkan masing-masing 500 dan 2000. Ini melanggar F005 dan menolak input yang sah.
  fix: Gunakan RequestRejectFGSchema langsung. Gunakan extend hanya jika terdapat field khusus form.

- id: F4
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx:62
  evidence: Form memakai useFGStockLocationOptions, yang memberikan o.code sebagai value outlet pada use.stock.ts:178. Command reject memerlukan location_slug. Outlet dengan code PMS dan slug outlet-pms akan mengirim PMS. Pilihan location_type juga tidak menyaring daftar lokasi.
  fix: Gunakan pilihan lokasi khusus reject dengan slug dan tipe yang sesuai. Kosongkan lokasi ketika tipe berubah.

- id: F5
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/use.reject.ts:51
  evidence: Create dan reverse hanya menginvalidasi inventory.fg.stock, outlet-stock, dan forecast. Summary memakai inventory.fg.stock.summary; Forecast Others memakai forecast-others. Pencocokan key TanStack tidak menganggap string tersebut sebagai awalan yang sama. Cache tersebut tetap lama setelah reject.
  fix: Invalidasi factory key summary dan seluruh consumer forecast yang memakai saldo FG. Uji perubahan cache menggunakan factory aktual.

- id: F6
  severity: medium
  path: apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx:194
  evidence: Selector stock_role baru memakai button mentah. Preview import RM dan FG juga mempertahankan table mentah pada file yang diubah. DS-N01–N02 melarang pola tersebut dan mewajibkan perbaikan ketika file disentuh.
  fix: Gunakan Button untuk selector. Gunakan Table primitives atau DataTable untuk preview import.

- id: F7
  severity: medium
  path: apps/web/src/test/inventory/stock-condition/stock-contract.test.ts:151
  evidence: Test konversi angka mendefinisikan parseRMQty dan parseFGQty di dalam test. Keduanya tidak dipakai aplikasi. Test mengharapkan 42.9 menjadi 42, sedangkan InputForm aktual memakai Number dan menghasilkan 42.9. Bukti ini tidak memverifikasi boundary form S07 langkah 5.
  fix: Uji boundary produksi yang digunakan form. Cakup RM dua desimal, FG pecahan, dan payload numerik yang mencapai service.

- id: F8
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/reject.service.ts:22
  evidence: Service mengembalikan apiFetch<ResponseRejectFGDTO> tanpa parsing schema. apiFetch hanya membuka envelope dan melakukan type assertion. Response seperti {slug:"rej-123"} diterima oleh test service, meskipun tidak memenuhi DTO. Evidence security §5 justru menyatakan validasi Zod telah dilakukan.
  fix: Parse response dengan schema shared dan tangani response invalid sebagai ApiClientError. Perbarui test serta evidence security sesuai implementasi aktual.

- id: F9
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/components/index.tsx:21
  evidence: FGStockList membuang isError dan refetch dari hook. RMStockList melakukan hal yang sama. Jika request filter kondisi gagal, layar menampilkan tabel kosong atau data cache tanpa pesan kegagalan. Ini tidak memenuhi ST-14 dan S08 langkah 4.
  fix: Tampilkan state error dengan aksi coba lagi pada kedua daftar stok.

- id: F10
  severity: medium
  path: apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx:48
  evidence: Summary RM hanya menampilkan total_qty dan G/H/R. Summary FG memakai pola sama tanpa HOLD. Keduanya tidak menampilkan available_qty atau label total fisik. GOOD pada gudang QC dapat berbeda dari stok tersedia. Spec §7 dan §9 mewajibkan pemisahan tersebut.
  fix: Tampilkan total fisik dan tersedia secara eksplisit pada summary RM dan FG.

Coverage: Seluruh 41 file dalam diff dibuka, termasuk tujuh file test dan evidence security. Pemeriksaan mencakup spec penuh, plan termasuk S07/S08/S08R dan A1, kontrak, kedua laporan builder, serta ledger FE 53–56. Bridge UUID pada dialog telah diganti dengan key dari hook. Checklist SOP, DESIGN, type safety, security, RBAC, ST-12, ST-14, dan bagian FE ST-15 diperiksa secara statis. Route terkait, shared schema, apiFetch, form primitives, dan factory cache turut diperiksa.

Limitations: Tidak ada test atau gate yang dijalankan. Verifikasi browser, responsive, keyboard, serta permission runtime belum dilakukan; laporan builder menundanya ke S09. Implementasi BE pada worktree terpisah tidak termasuk review ini. Hasil test builder tidak diverifikasi ulang.
```

## Disposition (coordinator, receiving-code-review)

All ten findings were verified in the code and accepted:
- F1: `FGRejectDetailDialog` has no caller in `apps/web/src`.
- F2: the multipart upload appends file, title, and idempotency_key only; the shared attachment request needs `expected_version`.
- F3: the local `RejectFormSchema` sets reason max 255 and notes max 1000; shared allows 500 and 2000.
- F4: `useFGStockLocationOptions` gives outlets `value: o.code`; the command needs `location_slug`.
- F5: invalidation uses `["inventory.fg.stock"]`; the summary key is `["inventory.fg.stock.summary", …]`, which this does not match.
- F6: raw `<button>` in the stock_role selector and raw `<table>` in the import previews.
- F7: the number-boundary test checks helpers defined in the test.
- F8: the reject service returns `apiFetch<T>` without parsing; the outlet stock service uses `safeParse`.
- F9: both stock lists drop `isError`.
- F10: the summaries do not show physical total and available quantity.
Fix dispatch sent to the FE worker.
