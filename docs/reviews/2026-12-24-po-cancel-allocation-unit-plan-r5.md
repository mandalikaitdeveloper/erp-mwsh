# PLAN review r5 — PO cancel allocation unit fix

- Reviewed SHA: e8a9f73a5d (delta from 57ed383500)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** PLAN P1 pada `e8a9f73a5d` masih perlu memperbaiki syarat berhenti pemeriksaan keamanan, verifikasi setelah penggantian nama migrasi, dan bukti kompatibilitas dialog lama. T5 kini memasangkan kedua ekspor schema dengan DTO, dan aturan RB1 menghasilkan nilai tersimpan yang sesuai untuk ketiga kasus penutupan dari Recommendation R25.

Findings:

- id: P1-R5-F1  
  severity: medium  
  rule: O7, DD8  
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:104  
  evidence: T15 dan T18 menyimpan satu baris `Re-review:` per SHA yang dipindai (`:93`, `:96`). T26 mewajibkan setiap baris cocok. Setelah kode FE digabung, perbandingan `apps packages` antara SHA trek BE lama dan SHA integrasi tetap memuat perubahan FE. Menambahkan baris untuk SHA integrasi tidak menghilangkan perbedaan pada baris lama. Baris lama dapat terus memicu pembaruan dan menahan T27.  
  fix: Bandingkan satu baris `Re-review:` yang berlaku per cakupan dengan hasil pemindaian integrasi. Simpan baris terdahulu sebagai riwayat di ledger. Pastikan commit yang hanya memperbarui bukti mengakhiri putaran ketika hasil pemindaian tetap sama.

- id: P1-R5-F2  
  severity: medium  
  rule: BR12, L138, DD5  
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:136  
  evidence: N2 sudah memakai nama folder dinamis. Namun, T5 menerapkan migrasi ke database dev dan test sebelum mencatat checksum (`:83`). Jika `20261224120000_po_allocation_cancel_unit` kemudian diganti menjadi `20261225120100_po_allocation_cancel_unit`, database T5 masih mencatat nama lama. Pemeriksaan ulang dengan nama baru tidak menemukan barisnya. Menjalankan ulang migrasi bernama baru pada database yang sama juga akan mencoba menambah `cancelled_line_qty` yang sudah ada (`:127–128`).  
  fix: Setelah rename, ulangi deploy dan pemeriksaan checksum T5 pada database lokal terisolasi yang baru dengan seluruh migrasi pendahulu. Nyatakan bahwa batas rename berlaku sebelum deploy pada lingkungan rilis.

- id: P1-R5-F3  
  severity: medium  
  rule: BR16, AB10, DD3  
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:150  
  evidence: Dialog lama mempertahankan entri nol dalam form, lalu memanggil `RequestPurchaseOrderSchema.parse` sebelum `cancel.mutate` (`cancel-dialog.tsx:64–69`, `:163–176`). Pada AC7(3), sisa `3 − 2,99 = 0,01 ROLL` dan `active_qty = 0`, sehingga checkbox mengisi alokasi `0` dan manual `0,01`. Minimum `0,01` per entri menolak body di browser, sehingga tidak ada PATCH. API.md menggambarkannya sebagai HTTP 400 dari dialog lama. Pada AC8, body penutupan yang benar-benar dikirim oleh checkbox lama berisi satu entri `min(100, 2) = 2`, manual `0`, dan tanpa marker. T9 hanya menetapkan entri `1` pada kasus AC1.  
  fix: Catat bahwa dialog lama menghentikan pengiriman saat ada entri nol. Nyatakan bahwa HTTP 400 berlaku jika body itu dikirim langsung ke API. Tambahkan body checkbox lama dari AC8 ke T9 dan asersikan 422 pada `["root"]` serta data tetap sama.

- id: P1-R5-F4  
  severity: medium  
  rule: BR11, BR15, BR16, DD4  
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:87  
  evidence: T9 membuktikan pemeriksaan kategori mendahului marker dengan body beralokasi tanpa marker dari kategori lain. AC30 memakai body manual bertanda `LINE` (`README.md:153`), sedangkan AC22 memakai body yang lolos pemeriksaan marker. Karena itu, semua asersi tersebut masih bisa lulus jika marker diperiksa sebelum penolakan PO lama atau setelah pemeriksaan versi. Kedua urutan menyalahi `flow.md:228–231`.  
  fix: Tambahkan dua kontrol rute di T9. Body beralokasi tanpa marker dari pemegang izin yang sesuai pada PO lama harus mendapat 404. Body beralokasi tanpa marker dengan versi basi pada PO item harus mendapat 422 dengan galat `root`. Baca ulang data dan versi pada kedua kasus.

Coverage: Delta R5, semua slice DESIGN dan PLAN R4 beserta DD1–DD10, lima dokumen modul, dan bagian D9 dari Recommendation R21–R25. Pemeriksaan P1 mencakup kontrak dan urutan fork, kepemilikan, grup peluncuran, migrasi, pembatalan, amend, detail PO, matriks BR/AC/AB, golden fixtures, N18, race R1–R4, versi saat resend, batching, SQL berparameter, dan urutan pemeriksaan keamanan serta CODE review. Untuk AC13–AC15, RB1 menyisakan reservasi masing-masing `0,08 + 0,09 = 0,17 kg`, `0,05 + 0,05 = 0,10 kg`, dan `0,04 + 0,04 = 0,08 kg`.

Limitations: Review statis dan baca-saja. SHA dan base mengikuti input pengguna. Saya menjalankan `team:whoami`, yang memanggil Git secara internal dan gagal membaca `origin/staging`. Itu melanggar larangan Git secara tidak langsung. Tidak ada file yang diubah. Tes, gate, mutasi, migrasi, dan rehearsal tidak dijalankan. SQL D9 final dan dump produksi belum tersedia untuk diperiksa.
## Slice P2

Verdict: REVISE
Summary: [Certain] T5 mengharapkan penolakan yang tidak dapat dihasilkan oleh schema alokasi yang dipertahankan. T26 masih dapat mengulang pembaruan bukti keamanan untuk SHA lama, dan catatan DD3 keliru menempatkan penolakan entri nol pada jalur HTTP dialog lama.

Findings:
- id: P2-R5-F1
  severity: high
  rule: H06, L034
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:83
  evidence: T5 mewajibkan objek alokasi tetap sama dan mengharapkan parser menolak key tambahan `active_line_qty` atau `cancel_room_qty`. Di `packages/shared/src/purchase/po/po.schema.ts:412–424`, `.strict()` berlaku pada objek item. Entri `allocations[]` memakai `z.object()` biasa, sehingga parse berhasil dan membuang key tambahan. Asersi penolakan untuk entri alokasi tetap gagal setelah T5 diimplementasikan sesuai rencana.
  fix: Pertahankan schema alokasi. Uji bahwa parser menolak key tambahan pada item dan membuangnya pada entri alokasi. Pertahankan asersi T21 bahwa respons HTTP mentah bebas dari key tersebut. Selaraskan deskripsi di `api.md` dan `ui.md`.

- id: P2-R5-F2
  severity: medium
  rule: O7, DD8
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:104
  evidence: T15 dan T18 menyimpan satu baris `Re-review:` per SHA pemindaian. T26 mencocokkan setiap baris dan meminta pembaruan untuk diff yang tidak kosong. Setelah trek FE digabung, SHA lama trek BE tetap berbeda dari SHA integrasi pada `apps/`. Menambahkan bukti untuk SHA integrasi tidak mengubah selisih terhadap SHA lama, sehingga putaran berikutnya masih meminta pembaruan.
  fix: Tetapkan satu baris `Re-review:` aktif per berkas untuk keputusan T26. Cocokkan baris aktif dengan cakupan kode integrasi yang dipindai dan simpan riwayat pemindaian di ledger.

- id: P2-R5-F3
  severity: low
  rule: DD3, AC36, AB10
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:154
  evidence: Catatan kompatibilitas menyatakan dialog lama mendapat HTTP 400 saat sebuah entri alokasi bernilai nol. Dialog lama mempertahankan entri itu, lalu menjalankan `RequestPurchaseOrderSchema.parse` sebelum `cancel.mutate` dan menaruh kegagalan pada `root` (`cancel-dialog.tsx:163–178`). Minimum `0,01` pada schema menolak nilai `0`, sehingga jumlah PATCH adalah 0. HTTP 400 berlaku jika body cacat dikirim langsung ke endpoint.
  fix: Bedakan penolakan lokal dan HTTP 400 di `api.md` serta AB10. Pertahankan kontrol manual tanpa alokasi di T9 dan kontrol API untuk penutupan dengan split kosong tanpa marker di T10.

Coverage: Kedua catatan R4, semua slice dan DD1–DD10, delta R5, lima dokumen modul, rencana, dan bagian D9 dari Recommendation R21–R25. Pemeriksaan mencakup body dialog lama, kontrak `@erp/shared`, shadcn, panggilan `apiFetch`, resend dengan versi yang sama, bukti route dan UI, mutasi N18, golden fixtures, rehearsal, QA, PRD, ledger, ownership, dan urutan merge ke `staging` sebelum Recommendation. C8 menghasilkan `Open = 0,02 − 0,01 − 0,01 = 0` dengan tampilan `Dibatalkan` sebesar `0,01`. C13 menghasilkan ruang awal `100 − 30 = 70 PCS` dan reservasi akhir `100 − (40 + 30) = 30 PCS`. Pemeriksaan browser tetap memerlukan persetujuan pengguna.

Limitations: Review statis dan baca-saja. SHA dan base mengikuti input pengguna. Tidak ada berkas yang diubah. Git, tes, gate, mutasi, browser, dan rehearsal tidak dijalankan. SQL final dan dump produksi belum tersedia untuk memverifikasi hasil migrasi atau hitungan aktual.
## Dispositions (orchestrator, 2026-12-25)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule.
Directions labels: DE1–DE5

Directions:
- DE1 Allocation entries are not strict (P2-R5-F1): `allocations[]` entries use a plain `z.object()` (`po.schema.ts:412-424`), so
  an extra key is stripped, not refused. T5 asserts that the parsed entry has no `active_line_qty` key (stripped) and keeps the
  refusal assertion only for the strict item object. Do not make the allocation entry strict (H06, L034).
- DE2 Real old-dialog bodies (D1-R5-F1, P1-R5-F3): the old dialog runs `RequestPurchaseOrderSchema.parse` before `cancel.mutate`
  (`cancel-dialog.tsx:163-177`); an entry of 0 fails the 0.01 minimum in the browser and sends no request. Remove every "HTTP
  400 from the old dialog" claim. Recompute AC7(3) and AC8 for an old tab from the real code: AC8 sends `cancel_qty: 2` with one
  allocation entry `min(100, 2) = 2` and no marker → 422 stale message; AC7(3) is refused in the browser (no PATCH).
- DE3 Rename after a track deploy (D1-R5-F2, P1-R5-F2): a rename is allowed only before the first staging deploy. When a rename
  happens after T5 deployed to the track databases, the orchestrator recreates the track dev and test databases empty and
  redeploys; T5 then records the checksum under the new name. Write this in N2 and the runbook; never run the renamed folder on
  a database that holds the old name.
- DE4 Evidence lines (P1-R5-F1, P2-R5-F2): T26 compares only the newest `Re-review:` line of each evidence file with the
  integration head; older lines are history and never trigger an update.
- DE5 Check order proof (P1-R5-F4): T9 adds the cases that pin `flow.md:228-231`: an allocated body without the marker on an old
  IMPORT PO answers the BR15 404 (not 422), and the same body with a stale version answers the version error first. Fix every
  low too.
- PS Rerun the sweep.
