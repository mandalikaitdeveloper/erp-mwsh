# CODE review r2 — PO cancel allocation unit (D9), track be

- Reviewed commit: ebf0b1e1b3 (delta 2234931bbc..ebf0b1e1b3, apps and packages, branch bugfix/po-cancel-allocation-unit-be)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices (M migration, T the rest), delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_f9f9ceb61a0b
- Verdict: REVISE (M: 1 medium, 2 low; T: APPROVED, 3 low). B3-R1-F1 (high) partly fixed: the replay is right, the audit misses rows
- Round: 2
- Review checkout: detached scratch checkout at ebf0b1e1b3; `git status --short` empty before and after

## Slice M

Verdict: REVISE
Summary: [Certain] Pada commit `ebf0b1e1b3`, replay kasus 200 ROLL menghasilkan reservasi 0 kg sesuai Q-D9-2. Audit dan `NOTICE` hanya mencatat 3 dari 6 alokasi yang berubah pada fixture replay.

Findings:

- id: M-R2-F1  
  severity: medium  
  rule: Q-D9-2, BR12  
  path: apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/migration.sql:275  
  evidence: `UPDATE` mencakup perubahan salah satu kolom pembatalan, tetapi `INSERT` mensyaratkan perubahan `cancelled_qty`. Pada kasus 200 ROLL, `cancelled_line_qty` berubah dari 100 menjadi 200 ROLL sementara `cancelled_qty` tetap 100 kg. Alokasi itu kehilangan audit. Fixture juga kehilangan audit untuk perubahan `0.01 → 0.03` dan `0.01 → 0.00` pada `cancelled_line_qty`. Akibatnya, `ROW_COUNT` melaporkan 3 perubahan untuk 6 alokasi yang diperbarui.  
  fix: Buat satu baris audit untuk setiap hasil `changed`. Simpan nilai lama dan baru `cancelled_line_qty`, lalu cocokkan jumlah audit dan `NOTICE` dengan jumlah alokasi yang diperbarui.

- id: M-R2-F2  
  severity: low  
  rule: RA1, RA2, T13  
  path: apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts:357  
  evidence: G11 memberi semua alokasi sisa pecahan yang sama dan menyusun `created_at` searah dengan `id`. Tes tetap lulus jika pengurutan mengabaikan besar pecahan atau pemecah seri `id`. Pada rasio 10 kg per unit, alokasi `0.01, 0.04, 0.04, 0.11 kg` setara dengan `0.001, 0.004, 0.004, 0.011` unit. Saat `P = 0.01`, tiga alokasi pertama tertutup dan alokasi keempat mendapat fill `0.001`, dengan share tersimpan `0.00`. Satu sen tersisa harus jatuh ke alokasi `0.04 kg` dengan `id` terkecil jika keduanya memiliki `created_at` yang sama.  
  fix: Tambahkan kasus dengan besar pecahan berbeda, `created_at` yang sama pada pecahan terbesar, dan urutan insert yang berlawanan dengan urutan `id`.

- id: M-R2-F3  
  severity: low  
  rule: Q-D9-2, T13  
  path: apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts:266  
  evidence: Fixture hanya memasukkan `RECEIPT` biasa. Menghapus filter receipt fisik `COUNT` tidak mengubah hasil tes. Untuk pesanan 10 unit dengan pembatalan 4 unit dan receipt fisik `COUNT` 6 unit, pembaca produksi memberi `open_qty = 10 − 4 = 6` sebelum QC count. Tanpa filter, SQL memberi `10 − 4 − 6 = 0` dan memilih replay.  
  fix: Tambahkan fixture `COUNT` sebelum dan sesudah count, beserta reversal dan legacy `missing_qty`. Tegaskan pilihan jalur konversi atau replay.

Round 1 status:

- B3-R1-F1 — partly fixed. `P = min(200, 100 ÷ 0.5) = 200 ROLL`. Replay menyimpan pembatalan 100 kg, sehingga reservasi `100 − 100 = 0 kg`. Audit masih melewatkan perubahan `cancelled_line_qty`.
- B3-R1-F2 — fixed. Pembagian bulat menghasilkan `24,999,999,999` sen dengan sisa `199,999,999,993` dari penyebut `199,999,999,994`. Nilai tersimpan `249,999,999.99` dan reservasi tersisa `0.01`. Tes menegaskan nilai tersimpan. [Dokumentasi `div` PostgreSQL](https://www.postgresql.org/docs/16/functions-math.html)
- B1-R1-F1 — fixed. Pembagian bulat menghasilkan `2,000,000` sen dengan sisa `24,000,000,001` dari penyebut `24,000,000,002`. Nilai tersimpan `20,000.00` dan reservasi tersisa `0.01`. Tes menegaskan nilai tersimpan.
- B3-R1-F3 — fixed. Kedua `INSERT` memakai `NOW() AT TIME ZONE 'UTC'`. Tes memeriksa timestamp dengan sesi `Asia/Jakarta`.
- B3-R1-F6 — fixed. Helper menambahkan kegagalan di akhir SQL ketika `COMMIT;` dihapus. Jalur tes mencapai Prisma dan membaca status migrasi serta keadaan database dari koneksi baru.

Coverage: Review statis delta Slice M. Pada kasus receipt, `open_qty = 0.20 − 0.09 − 0.11 = 0` dan `P = 0.09`. Alokasi pertama memakai `0.025` unit. Alokasi kedua mendapat fill `0.065`, menyimpan `0.06` unit dan `0.02 kg`. Satu sen tersisa membuat share pertama `0.03` unit, dan kedua kolom alokasi ketiga menjadi `0`. Pada G11, tiga alokasi masing-masing setara dengan `1/150` unit. Ketiganya tertutup dan dua sen dibagi `0.01, 0.01, 0.00` menurut urutan stabil. Baris terbuka `3 − 1 = 2 ROLL` tetap mengonversi `1 ROLL × 100 = 100 PCS`. Refusal 3.2 melewati baris tertutup dan tetap menolak nilai eksak yang melampaui alokasi pada baris terbuka. Rumus SQL cocok dengan pembaca produksi untuk pembatalan baris, receipt dan reversal, legacy missing, serta koreksi QC. Incoming aktif hanya mengurangi `arrivalRoomQty`. Backfill, replay, audit, dan pemeriksaan akhir berada dalam satu transaksi. Replay tidak menulis `manual_qty`.

Limitations: Tes, gate, dan rehearsal produksi tidak dijalankan sesuai instruksi. SHA diambil dari delta yang diberikan. Saya menjalankan pemeriksaan awal `team:whoami`, yang memanggil Git secara tidak langsung dan gagal membaca `origin/staging`.

## Slice T

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium. Ekstraksi validasi BR6 diperlukan agar G9 memakai pemeriksaan produksi yang sama dan mempertahankan batas, pesan 422, serta urutan validasi.

Findings:
- id: T-R2-F1
  severity: low
  rule: BR6, T13, M14-9
  path: apps/api/src/test/golden/po-cancel-allocation-unit.golden.test.ts:58
  evidence: G12 memeriksa batas manual dan pembatalan parsial 100 PCS dalam dua langkah terpisah. Jika floor dihapus, kapasitas menjadi `0 − (50 − 0) = −50`. Langkah manual menolak `0 > −50`, tetapi langkah parsial tetap melaporkan diterima dan menghasilkan pasangan `(100, 100)` karena langsung memanggil `applyPartialAllocationCancel`. Tes service AC11 sudah menguji keduanya dalam satu permintaan.
  fix: Jalankan validasi manual dan pembatalan alokasi 100 PCS dalam satu langkah G12. Pertahankan close 150 PCS sebagai kontrol.
- id: T-R2-F2
  severity: low
  rule: RA2, RB1, T01
  path: apps/api/src/test/purchase/po/po.cancel-close.test.ts:265
  evidence: Fixture mengandalkan urutan insert, sedangkan service mengurutkan berdasarkan `created_at, id`. Jika kedua timestamp sama pada presisi milidetik dan ID alokasi 0,03 kg lebih kecil, alokasi itu berjalan dulu dan menyisakan `0,09 − 0,075 = 0,015`. Share parsial menjadi `0,01`, yang dikonversi ke `0,004 kg` dan disimpan sebagai `0,00 kg`. Pasangan dalam urutan fixture menjadi `[[0,01; 0,00], [0,08; 0,03]]`, sehingga tes gagal meski service mengikuti RA2 dan RB1.
  fix: Tetapkan `createdAt` yang berbeda untuk kedua alokasi agar 0,01 kg selalu diproses lebih dulu.
- id: T-R2-F3
  severity: low
  rule: BR1, T01
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts:323
  evidence: Tes menyebut `1 ROLL → 100 PCS`, tetapi fixture membuat item dengan unit bawaan `RMWO-KG` dan menyalin ID unit tersebut ke baris PO. Pasangan `(1, 100)` menguji aritmetika rasio, sementara fixture memakai satu ID unit untuk kedua kuantitas.
  fix: Gunakan item berbasis PCS dan baris PO berunit ROLL dengan rasio beku 100/1 pada kasus tersebut.

Round 1 status:
- B1-R1-F2: fixed. Setelah cancel pertama AC1, batas manual `1 − (1 − 1) = 1 ROLL`. Tes mengharapkan 422 untuk `1,01 ROLL` dan membandingkan kondisi tersimpan.
- B1-R1-F3: fixed. Tes memeriksa kedua kolom dan reservasi `0,03 − 0,02 = 0,01 kg`. Urutan fixture masih perlu dikunci sesuai T-R2-F2.
- B1-R1-F4: fixed. R3 memeriksa status 409 dan kode `STALE_PURCHASE_ORDER_VERSION` pada respons cancel yang kalah.
- B1-R1-F5: fixed. AC28 memeriksa keempat pasangan segera setelah amend, termasuk `(0,00; 0,01)` pada alokasi ketiga.
- B1-R1-F6: rejection stands. Disposisi menempatkan ledger pada branch plan.
- B2-R1-F1: fixed. Cancel produksi menyimpan pasangan `(1, 100)`. Kasus pembaca terpisah mengharapkan `0,01 − 0,01 = 0`, sedangkan penghitungan ulang dari total baris menghasilkan `0,01 − 0 × 3/2 = 0,01`.
- B2-R1-F2: fixed. Tes memeriksa `items[0].allocations[0]` langsung. Snapshot tersimpan memuat `"1"` dan `"100"`, dan respons publik tetap memuat `"100"`.
- B2-R1-F3: rejection stands. Disposisi menempatkan ledger pada branch plan.
- B3-R1-F4: fixed. G9 memanggil guard produksi. Jika perbandingan di guard dihapus, hasil berubah dari `refused: true` menjadi `false` untuk `50 > 0`.
- B3-R1-F5: partly fixed. G12 kini memeriksa kedua hasil 100 PCS dari fungsi produksi. Langkah tersebut masih melewati guard manual yang menentukan penerimaan permintaan parsial.
- B3-R1-F7: rejection stands. Disposisi menempatkan ledger pada branch plan.

Coverage: Delta Slice T pada `ebf0b1e1b3`, termasuk perubahan guard BR6, runner dan fixture G9/G12, kelima berkas tes, disposisi putaran 1, Q-D9-2, dan aturan close RA1/RB1.

Limitations: Pemeriksaan statis berdasarkan delta dan sumber yang tersedia. Git, tes, dan gate tidak dijalankan sesuai instruksi. Eksekusi migrasi berada di luar Slice T.

## Dispositions (orchestrator, ARC)

All findings are accepted. The fix owner is the be track. After the fix commit the orchestrator recreates the track databases again (the migration checksum changes).

- M-R2-F1 (medium): accepted. One audit row per updated allocation (every row of `changed`), also when only `cancelled_line_qty` changes. The audit table gains `old_cancelled_line_qty` and `new_cancelled_line_qty` (same migration; it is not deployed anywhere). The NOTICE count and the audit count equal the number of updated allocations. Test the 200 ROLL case and the fixture case: 6 updated, 6 audit rows.
- M-R2-F2 (low): accepted. Add the replay case with different fractional parts, an equal `created_at` on the largest ones, and an insert order against the id order (the finding numbers).
- M-R2-F3 (low): accepted. Add `COUNT` receipts before and after the count, a reversal, and a legacy `missing_qty`; assert the conversion or the replay path for each.
- T-R2-F1 (low): accepted. Run the manual validation and the 100 PCS allocation cancel in one G12 step; keep the 150 PCS close as the control.
- T-R2-F2 (low): accepted. Set distinct `createdAt` values in the fixture so 0.01 kg always walks first.
- T-R2-F3 (low): accepted. Use a PCS item and a ROLL PO line with the frozen ratio 100/1.
