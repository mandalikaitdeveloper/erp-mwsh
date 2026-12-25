# CODE review r2 — PO cancel allocation unit (D9), track fe

- Reviewed commit: 8680b0b26b (delta c945067f6a..8680b0b26b, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_e99b5f4fd5ff
- Verdict: REVISE (F1: 3 medium; F2: 2 medium). Round 1: 11 fixed, 4 partly fixed, 2 rejections stand
- Round: 2
- Review checkout: detached scratch checkout at 8680b0b26b; `git status --short` empty before and after

## Slice F1

Verdict: REVISE
Summary: [Certain] Delta menerapkan batas alokasi parsial pada pembatalan seluruh sisa. Checkbox juga masih dapat menandai kuantitas negatif sebagai close. Ringkasan setelah muat ulang menghilangkan alokasi yang hasil konversinya dibulatkan ke nol.

Findings:
- id: F1-R2-F1
  severity: medium
  rule: BR5, BR7, BR9
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:47
  evidence: Pada AC8, Open dan room baris adalah 2 ROLL, sedangkan room WO 41 adalah 1 ROLL. Input WO 2 ROLL dan Manual 0 mencentang “Batalkan sisa”, tetapi `cancelRowBlocked` menghentikan submit sebelum converter membentuk split kosong. BR7 memakai batas WO tersebut untuk pembatalan parsial.
  fix: Terapkan batas WO pada pembatalan parsial. Untuk close yang memenuhi batas baris, validasi kuantitas dan kirim split kosong sesuai RA3.

- id: F1-R2-F2
  severity: medium
  rule: AC23, BR4
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:54
  evidence: Pada AC7(2), pembatalan 1 dari 3 unit pada alokasi 0,01 kg menyimpan `cancelled_qty` sebesar 0,00 kg dan menyisakan room 2 unit. Jika respons hilang lalu pengguna memilih “Periksa Data”, filter `cancelled_qty > 0` menyembunyikan hasil alokasi tersebut.
  fix: Tampilkan hasil setiap alokasi dari detail terbaru pada baris yang dikirim, termasuk nilai yang dibulatkan ke nol. Tambahkan skenario AC7(2) pada tes muat ulang.

- id: F1-R2-F3
  severity: medium
  rule: BR9, DS-O04
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog-line.tsx:104
  evidence: Untuk Open dan room baris 2 ROLL, input alokasi 1 ROLL, alokasi lain −0,01 ROLL, dan Manual 1,01 ROLL menghasilkan total 2 ROLL. `rowHasValidDecimals` menerima presisi ketiga nilai dan checkbox tercentang. Skema `.min(0)` menolak nilai negatif saat simpan.
  fix: Gunakan validasi kuantitas skema form untuk menentukan status checkbox. Tampilkan pesan batas bawah dalam bahasa Indonesia pada input yang negatif.

Round 1 status: F1-R1-F1 — partly fixed. Skema dan tes menolak Manual `0.125`. Guard checkbox hanya memeriksa presisi dan masih menerima nilai negatif sebagai bagian dari close.
F1-R1-F2 — fixed. Tes `1.01 ROLL` pada room WO `1 ROLL` memeriksa pesan di input dan memastikan request tertahan dengan `noValidate`. Penerapan batas pada close dicatat di F1-R2-F1.
F1-R1-F3 — partly fixed. Tes AC23 memeriksa ringkasan `1 ROLL` dan `100 PCS` pada baris yang masih terbuka. Hasil alokasi yang dibulatkan ke nol masih tersembunyi.
F1-R1-F4 — fixed. Alokasi, Manual, dan total memakai `InputForm` dalam satu kolom, dengan label di atas input.
F1-R1-F5 — fixed. “Simpan Pembatalan” memakai `variant="success"` sesuai `docs/DESIGN.md:649`.
F1-R1-F6 — fixed. Tes mengirim close `2` dari Open `2` dengan split kosong dan memeriksa detail 422 BR13 pada `poi-b`.
F1-R1-F7 — fixed. Tes room nol menunggu `saveAndSettle()` dalam `act` sebelum memeriksa nol panggilan.
F1-R1-F8 — fixed. Tes hook memeriksa bahwa `reload()` mengembalikan `null` setelah unmount.
F1-R1-F9 — rejection stands. Disposisi menetapkan ledger berada di branch plan dan mencatat bukti T17 serta T18.

Coverage: Delta F1 pada `8680b0b26b`, seluruh disposisi F1 ronde 1, serta dampaknya pada presisi, penjumlahan sen, batas kuantitas, close, payload `LINE`, pesan 422, ringkasan muat ulang, dan kontrol dialog.
Limitations: Review statis berdasarkan delta dan berkas yang diberikan. Tes, gate, browser, dan Git tidak dijalankan sesuai instruksi.

## Slice F2

Verdict: REVISE
Summary: [Certain] GET yang berhasil setelah 409 langsung memperbarui dialog. Jika GET gagal, halaman PO melepas dialog dan cache daftar PO, Kandidat WO, serta Forecast RM belum ditandai usang.

Findings:

- id: F2-R2-F1
  severity: medium
  rule: BR11, AC23, AC34
  path: apps/web/src/features/purchase/po/use.po-command.ts:69
  evidence: Setelah pembatalan 2 ROLL tersimpan, respons hilang, dan kirim ulang mendapat 409, GET berjalan pada query detail yang dipantau halaman. Jika GET gagal, cabang `isError` di `po-detail-page.tsx:74–90` melepas dialog. Pengguna kehilangan aksi “Muat Ulang Data” di dialog untuk melihat hasil 2 ROLL. Tes di `cancel-dialog.test.tsx:403` memakai harness tanpa cabang error halaman.
  fix: Pertahankan dialog dan baris yang dikirim saat GET gagal sementara. Tampilkan aksi “Muat Ulang Data” di dialog, pertahankan penanganan gagal akses, dan uji pemulihan melalui `PurchaseOrderDetailPage`.

- id: F2-R2-F2
  severity: medium
  rule: BR11, FD05
  path: apps/web/src/features/purchase/po/use.po-command.ts:67
  evidence: `markOtherReadsStale()` baru dipanggil setelah GET berhasil. Jika PO versi 3 dengan Open 2 ROLL sudah menjadi `CANCELLED` versi 4, respons pembatalan hilang, lalu kirim ulang mendapat 409 dan GET gagal, cache masih dapat menampilkan `ORDERED` dengan Open 2 ROLL sebagai data segar.
  fix: Tandai cache daftar PO, Kandidat WO, dan Forecast RM usang saat menerima `STALE_PURCHASE_ORDER_VERSION`, terlepas dari hasil GET detail.

Round 1 status:
- F2-R1-F1 — partly fixed. `cancel-dialog.tsx:97–109` menerapkan GET pertama yang berhasil. Halaman melepas dialog jika GET gagal.
- F2-R1-F2 — fixed. `cancel-dialog.test.tsx:424–444` memeriksa hasil `1 ROLL` dan `100 PCS`, sisa `1 ROLL`, serta input Manual.
- F2-R1-F3 — partly fixed. `use.po-command.ts:112–118` menginvalidasi cache saat “Periksa Data” menemukan perubahan. Jalur 409 masih bergantung pada keberhasilan GET.
- F2-R1-F4 — fixed. `po-detail-page.test.tsx:419–458` memeriksa reset catatan, versi terbaru pada pengiriman berikutnya, dan respons lama setelah dialog dibuka kembali.
- F2-R1-F5 — fixed. Tes “Buka Form” di `po-detail-page.test.tsx:390–403` memeriksa bahwa percobaan dan catatannya bertahan saat dialog dilepas. Tes AC34 memeriksa transisi ke ringkasan.
- F2-R1-F6 — fixed. `use.po-command.ts:67–90` memakai `queryClient.query` setelah 409 dan menyerahkan hasilnya sekali ke dialog.
- F2-R1-F7 — fixed. Tipe `body` ditulis langsung di `use.po-command.ts:21`.
- F2-R1-F8 — rejection stands. Disposisi ARC mencatat T17 dan T18 pada branch plan.

Coverage: Delta F2, pemulihan setelah 409, ringkasan pembatalan parsial, invalidasi cache, pemetaan 422, dan asersi pengganti pada halaman PO.

Limitations: Review statis. Tes, gate, dan integrasi backend tidak dijalankan. Saya keliru menjalankan `bun run team:whoami`. Skrip itu memanggil Git secara tidak langsung dan gagal menjangkau `origin/staging`.

## Dispositions (orchestrator, ARC)

All five findings are accepted. The fix owner is the fe track.

- F1-R2-F1 (medium): accepted. The per-allocation room bound applies to a partial cancel only (BR7). A close of the whole remainder that fits the line bound sends the empty split (RA3), even when a bucket input is above its allocation room. Test AC8: WO 2 ROLL, Manual 0, Open 2 ROLL closes and sends `allocation_cancellations: []`.
- F1-R2-F2 (medium): accepted. After a reload, each submitted row shows the result of every allocation from the newest detail, a value rounded to 0.00 included. Add the AC7 (2) case to the reload test.
- F1-R2-F3 (medium): accepted. The close checkbox and the row state use the form quantity schema (the lower bound 0 and two decimals), not only the decimal check. A negative value shows an Indonesian message at its input.
- F2-R2-F1 (medium): accepted. When the GET after a 409 fails for a reason other than access, the page keeps the dialog and the submitted rows, and the dialog shows "Muat Ulang Data". Keep the access-loss handling. Test through `PurchaseOrderDetailPage`.
- F2-R2-F2 (medium): accepted. On `STALE_PURCHASE_ORDER_VERSION`, mark the PO list, Kandidat WO, and Forecast RM reads stale at once, whatever the result of the detail GET.
