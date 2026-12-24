# CODE review r1 — PO cancel allocation unit (D9), track fe

- Reviewed commit: c945067f6a (range fb904f107c..c945067f6a, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices (F1 dialog rules, F2 wiring)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose
- Author: Claude Code (claude-opus-5-5, finished by claude-sonnet-5-5), Orca workers of T17 and T18
- Verdict: REVISE (F1: 1 medium, 8 low; F2: 3 medium, 5 low)
- Round: 1
- Review checkout: detached scratch checkout at c945067f6a; `git status --short` empty before and after

## Slice F1

Verdict: REVISE
Summary: [Certain] Dialog membulatkan input Manual `0.125` menjadi `0.13` dan menandai seluruh sisa untuk dibatalkan. Skema form menerima nilai itu, sehingga validasi presisi bergantung pada browser.

Findings:

- id: F1-R1-F1
  severity: medium
  rule: BR9, DS-O04
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.schema.ts:21
  evidence: `FormQuantitySchema` membatasi total dan alokasi hingga dua desimal. `manual_cancel_qty` mewarisi skema shared tanpa batas presisi. Pada baris dengan Open dan room `0.13 ROLL`, input Manual `0.125` menghasilkan `Math.round(0.125 × 100) = 13` sen, menampilkan total `0.13`, dan mencentang “Batalkan sisa”. Browser biasa menahan submit lewat `step="0.01"`. Jika handler submit menerima nilai tersebut, converter mengirim close `0.13` dengan split kosong.
  fix: Terapkan `FormQuantitySchema` pada `manual_cancel_qty`. Tampilkan pesan pada input dan tahan status close sampai semua nilai valid. Tambahkan tes untuk kasus `0.125`.

- id: F1-R1-F2
  severity: low
  rule: DS-N02, DS-O04
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:95
  evidence: Pada AC8, alokasi WO 41 punya room `1 ROLL`. Input `1.01 ROLL` dengan Manual `0` menghasilkan total `1.01 ROLL`, masih di bawah room baris `2 ROLL`. Handler hanya memeriksa batas baris. Atribut `max` memblokir submit lewat validasi browser, dan dialog tidak merender pesan pada input alokasi.
  fix: Validasi setiap bucket terhadap room WO dari `cancel_capacity`. Render pesan di input terkait dan gunakan `noValidate` setelah validasi form lengkap.

- id: F1-R1-F3
  severity: low
  rule: AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:62
  evidence: Setelah jawaban pembatalan parsial AC8 sebesar `1 ROLL` hilang dan data dimuat ulang, Open menjadi `2 − 1 = 1 ROLL`. Alokasi yang dibatalkan menjadi `1 × 100 = 100 PCS`. Dialog merender kuantitas yang sudah dibatalkan hanya saat Open `0`, sehingga hasil parsial itu tidak terlihat pada baris yang dikirim.
  fix: Tampilkan ringkasan kuantitas yang sudah dibatalkan pada setiap baris yang dikirim setelah reload. Pertahankan input untuk sisa yang masih terbuka.

- id: F1-R1-F4
  severity: low
  rule: DS-O01, FF01
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:90
  evidence: Input kuantitas memakai `Input` langsung. Label alokasi, Manual, dan total berada di samping input pada semua lebar layar. DS-O01 meminta label di atas field dan satu kolom pada ponsel.
  fix: Gunakan wrapper field form untuk kuantitas dan susun label di atas nilai pada ponsel.

- id: F1-R1-F5
  severity: low
  rule: DS-B01
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:214
  evidence: “Simpan Pembatalan” memakai varian `default` dari `Button`. DS-B01 menetapkan varian `success` untuk aksi simpan.
  fix: Tetapkan `variant="success"` pada “Simpan Pembatalan”.

- id: F1-R1-F6
  severity: low
  rule: FQ02, BR13
  path: apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:289
  evidence: Tes bernama “the close message of the server shows at the line total” mengirim Manual `1` pada Open `2`. Karena `1 < 2`, request itu parsial. Tes membuktikan pemetaan indeks ke `poi-b`, tetapi tidak menguji kasus close yang disebut.
  fix: Kirim close `2` pada baris kedua dan gunakan detail 422 BR13 yang didokumentasikan. Pertahankan asersi bahwa pesan muncul pada `poi-b`.

- id: F1-R1-F7
  severity: low
  rule: FQ02
  path: apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:228
  evidence: Setelah mencoba menyimpan `1 PCS` dengan room `0`, tes menunggu tombol berstatus `disabled=false`. Kondisi itu sudah benar sebelum submit. Asersi nol panggilan dapat selesai sebelum resolver asinkron menuntaskan submit.
  fix: Tunggu submit selesai dalam `act`, lalu periksa bahwa mock belum menerima panggilan.

- id: F1-R1-F8
  severity: low
  rule: FQ02
  path: apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:365
  evidence: Tes reload setelah unmount hanya memeriksa `console.error`. Jika guard unmount dihapus dan hasil reload tetap diteruskan ke dialog, tes tidak mengamati apakah hasil itu diterapkan.
  fix: Uji hasil reload yang dibatalkan pada `useConflictReload`. Pastikan pemanggil menerima `null` setelah unmount.

- id: F1-R1-F9
  severity: low
  rule: T18, N18
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:666
  evidence: Ledger FE pada salinan yang tersedia hanya berisi header. Hasil M17, `self-review FE`, dan `checkpoint fe` belum tercatat di sana.
  fix: Catat hasil M17 dan checkpoint T18 di ledger FE dengan referensi ke bukti pelaksanaannya.

Coverage: Slice F1 pada diff `fb904f107c..c945067f6a`, tiga file dialog, kedua suite F1, dan tes pemetaan 422. Saya memeriksa sumber room, penjumlahan `10 + 20 = 30` sen, split close dan parsial, penghapusan entri nol, marker `LINE`, teks Indonesia, dan aksi utama dialog. BR6 menetapkan batas bawah nol untuk sisa Manual di server karena detail PO tidak membawa nilai tersebut.

Limitations: Review statis. Tes, gate, browser, dan Git tidak dijalankan sesuai instruksi. Bukti keamanan mencatat PASS pada `20379ef8e4`. Kesetaraan cakupannya dengan `c945067f6a` dan perilaku backend setelah integrasi belum diverifikasi dalam slice ini.

## Slice F2

Verdict: REVISE
Summary: [Certain] Pada commit `c945067f6a`, dialog belum langsung menampilkan hasil pembatalan setelah 409 dan tidak menunjukkan kuantitas yang sudah dibatalkan pada baris yang masih terbuka. Jika server menyimpan pembatalan tetapi responsnya hilang, pemeriksaan detail juga tidak menyegarkan cache daftar PO, Kandidat WO, dan Forecast RM.

Findings:

- id: F2-R1-F1
  severity: medium
  rule: BR11, AC23, AC34
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:97
  evidence: Setelah pembatalan 2 ROLL, GET otomatis dari `use.po-command.ts:68–70` dapat mengembalikan `open_qty: 0` dan `cancelled_qty: 2`. Dialog tetap menampilkan `Open 2 ROLL` karena 409 hanya memanggil `markStale()`. Tes pengganti di `cancel-dialog.test.tsx:321–329` mengharuskan klik “Muat Ulang Data” dan GET kedua sebelum menampilkan “Dibatalkan 2 ROLL”.
  fix: Terapkan hasil GET pertama ke dialog sambil mempertahankan baris yang dikirim. Pakai tombol “Muat Ulang Data” untuk mencoba lagi jika GET gagal.

- id: F2-R1-F2
  severity: medium
  rule: AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:65
  evidence: Dengan skenario parsial AC8, pembatalan 1 dari 2 ROLL menyisakan 1 ROLL terbuka dan membatalkan 1 × 100 = 100 PCS pada alokasi. Setelah “Periksa Data”, cabang `open_qty > 0` menampilkan sisa dan mereset total input ke 0. Dialog tidak menampilkan hasil tersimpan sebesar 1 ROLL dan 100 PCS untuk baris yang dikirim.
  fix: Tampilkan kuantitas yang sudah dibatalkan pada setiap baris yang dikirim. Pertahankan input baru pada baris yang masih terbuka.

- id: F2-R1-F3
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-command.ts:68
  evidence: Invalidasi daftar PO, Kandidat WO, dan Forecast RM hanya berjalan melalui `onCommit`. Jika pembatalan penuh 2 ROLL tersimpan, respons hilang, lalu resend mendapat 409, hanya detail yang dimuat ulang. Daftar PO yang masih dianggap segar dapat tetap menampilkan `ORDERED` dengan Open 2 ROLL ketika detail sudah menunjukkan `CANCELLED` dengan Open 0.
  fix: Tandai cache terkait sebagai usang saat pemeriksaan setelah respons hilang menemukan perubahan versi atau kuantitas. Pertahankan status hasil yang sesuai dengan bukti dari server.

- id: F2-R1-F4
  severity: low
  rule: FQ05, FQ07
  path: apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx:303
  evidence: Pengganti tes `po-actions.test.tsx` memeriksa baris tertutup setelah 409. Asersi untuk reset catatan dan pengiriman ulang dengan versi terbaru pada baris yang masih terbuka hilang. Asersi bahwa respons reload lama tidak menimpa dialog yang baru dibuka juga hilang. Tes `:365–382` hanya memeriksa `console.error` setelah unmount.
  fix: Pulihkan tes pada halaman nyata untuk reset dan submit dengan versi terbaru serta untuk respons reload lama yang selesai setelah dialog dibuka kembali.

- id: F2-R1-F5
  severity: low
  rule: M17-7
  path: apps/web/src/test/purchase/po/components/po-detail-page.test.tsx:355
  evidence: Asersi AC34 untuk dialog yang bertahan saat PO menjadi `CANCELLED` tidak membuktikan bahwa dialog mengklaim slot halaman. Kondisi `activeEditor !== "cancel"` di `po-detail.tsx:361` mempertahankan dialog walaupun prop `slot` dihapus. Tes “Buka Form” di `:390` baru membedakan perilaku itu melalui pemulihan akses.
  fix: Gunakan tes “Buka Form” sebagai asersi untuk mutasi pelepasan slot. Pertahankan tes AC34 untuk transisi ke ringkasan.

- id: F2-R1-F6
  severity: low
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-command.ts:60
  evidence: Jalur refresh baru memakai `fetchQuery`, yang dilarang katalog FD05 dan ditandai oleh pemeriksaan 6d.
  fix: Gunakan mekanisme refresh TanStack Query yang sesuai FD05 dan pastikan pembacaan dimulai setelah 409.

- id: F2-R1-F7
  severity: low
  rule: FD01
  path: apps/web/src/features/purchase/po/use.po-command.ts:16
  evidence: `PurchaseOrderCancelBody` mengekspor alias turunan DTO yang hanya dipakai di file tersebut. FD01 meminta tipe turunan ditulis inline.
  fix: Tulis `Required<Pick<...>>` langsung pada `body` untuk command `cancel`.

- id: F2-R1-F8
  severity: low
  rule: T18
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:666
  evidence: Ledger `fe` kosong. Bukti keamanan baris 7 mencatat PASS hingga `20379ef8e4`, tetapi ledger belum mencatat hasil M17, self-review FE, atau checkpoint untuk cakupan yang diajukan.
  fix: Catat hasil M17, self-review, dan checkpoint FE. Cantumkan bukti yang mengaitkan PASS dengan cakupan kode yang direview.

Coverage: Diff F2 dan tes pengganti, parse `cancel_capacity` di tingkat PO, skema item strict, serta `cancel_unit: "LINE"`. Saya memeriksa slot halaman, izin `order`, pengiriman ulang dengan body dan `expected_version` yang sama sesuai A30, invalidasi setelah 200, pemulihan setelah 409, dan pemetaan pesan BR16 422 ke `root`.

Limitations: Review dilakukan secara statis tanpa tes atau gate dan tanpa perubahan file. Urutan aktual 409 sebelum 422 status bergantung pada integrasi track BE. Pengecekan awal `team:whoami` memanggil Git secara tidak langsung dan gagal membaca `origin/staging`.

## Dispositions (orchestrator, ARC)

The fix owner is the fe track. Lows are fixed on this branch too. Two process lows are rejected with evidence.

- F1-R1-F1 (medium): accepted. `manual_cancel_qty` uses `FormQuantitySchema` (at most two decimals). The close state ("Batalkan sisa") holds only when every value is valid. Test the `0.125` case: a field message, no close, no submit.
- F2-R1-F1 (medium): accepted. After a 409, the dialog applies the result of the first automatic GET at once, and keeps the submitted rows. "Muat Ulang Data" stays as the retry when that GET fails.
- F2-R1-F2, F1-R1-F3 (medium, one defect): accepted. Every submitted row shows its saved cancelled quantity after a reload (line unit, and the allocation in the item unit when the row had allocations), also when the line is still open. The input for the open remainder stays.
- F2-R1-F3 (medium): accepted. When the check after a lost answer finds that the PO changed (a new version or new quantities), mark the PO list, Kandidat WO, and Forecast RM reads stale, as `onCommit` does.
- F1-R1-F2 (low): accepted. Validate every bucket against its room from `cancel_capacity` in the form, show the message at the input, and use `noValidate` once the form validates fully.
- F1-R1-F4 (low): accepted. Use the form field wrapper; labels above the fields, one column on a phone (DS-O01).
- F1-R1-F5 (low): accepted if DS-B01 names `success` for a save action in a dialog; otherwise report the DS line that says so.
- F1-R1-F6, F1-R1-F7, F1-R1-F8 (low): accepted. Test a real close (2 of 2) with the documented BR13 422 detail at `poi-b`; await the submit in `act` before the zero-call assertion; test that `useConflictReload` gives `null` after unmount.
- F2-R1-F4, F2-R1-F5 (low): accepted. Restore the page-level tests for the note reset and the resend with the newest version, and for an old reload answer that ends after the dialog opened again; use the "Buka Form" test as the slot-release assertion of M17-7.
- F2-R1-F6 (low): accepted. Replace `fetchQuery` with a refresh that FD05 allows (`refetchQueries` or `invalidateQueries` on the detail key, then read the cache), and keep the read after the 409.
- F2-R1-F7 (low): accepted. Write the body type inline.
- F1-R1-F9, F2-R1-F8 (low): rejected. The ledger is on the plan branch `bugfix/po-cancel-allocation-unit`, not on the track branch the reviewer read. Rows: T17 (`41549aaddc`, with the M17 results) and T18 self-review FE (`806ff7ff41`, with the PASS scan and the M17 log note).
