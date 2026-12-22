# DESIGN review r1 — qc receive quantity difference

- Reviewed commit: `7193b071f`
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:claude-opus-5-5)

## Reply

Verdict: REVISE

Summary: [Certain] Desain belum menjamin kebenaran selisih tanpa pengiriman dan akses lonceng bagi penerima baru. Kontrak konfirmasi, idempotensi, dan beberapa kriteria penerimaan juga memerlukan revisi.

Findings:
- id: F1
  severity: high
  rule: S12, S13, BR1, BR4, BR8
  path: docs/modules/qc/receive-quantity-difference/data.md:46-51
  evidence: [Certain] `incoming.receive.service.ts:309-318` mengubah `allocated_qty` menjadi 0 untuk semua item. Pembacaan notifikasi kemudian kehilangan referensi asli. Alokasi 100 kg dengan penerimaan 80 kg menghasilkan kelebihan 80 kg, padahal kekurangannya 20 kg. Item yang tidak datang juga hilang. `incoming.service.ts:146-149` membuktikan bahwa alokasi dapat berbeda dari `sj_qty`.
  fix: Simpan referensi sebelum alokasi dikonsumsi dalam transaksi penerimaan. Gunakan referensi tersebut untuk membaca notifikasi. Tambahkan AC untuk penerimaan tanpa pengiriman, termasuk item yang tidak datang.

- id: F2
  severity: high
  rule: FS01, BR5, AC14
  path: docs/modules/qc/receive-quantity-difference/ui.md:79-90
  evidence: [Certain] `apps/web/src/features/me/notification/components/notification-bell.tsx:18-22` menyembunyikan seluruh lonceng tanpa `purchase:tracking:write`. `docs/modules/notification/ui.md:37,69` mempertahankan aturan tersebut. R1 tidak dapat membuka notifikasi dalam AC14. `lot-inspection/ui.md:300` juga masih menolak penerima dengan akses baca saja.
  fix: Tetapkan perubahan izin tombol lonceng secara eksplisit. Selaraskan matriks izin dan dokumen lama. Tambahkan pengujian tampilan tombol, badge, daftar, dan navigasi untuk R1 tanpa izin tulis.

- id: F3
  severity: high
  rule: BR4, BR8, AC6, AC7, AC15
  path: docs/modules/qc/receive-quantity-difference/ui.md:71-81
  evidence: [Certain] BR4 dan AC6 mewajibkan identitas pengiriman, Dikirim, Diterima, dan selisih. Baris lonceng hanya menampilkan transportasi dan selisih dua item pertama. AC15 meminta “Tidak datang (Dikirim 100 kg)”, sedangkan desain hanya menampilkan “tidak datang”. `lot-inspection/README.md:272-273` menetapkan Selisih pada PO Delivery sebagai Hasil hitung − Dikirim. Nilainya kosong sebelum penghitungan.
  fix: Sediakan cara membaca seluruh informasi BR4 dan BR8 dari notifikasi. Tetapkan tampilan ketika terdapat lebih dari dua item atau tidak ada pengiriman. Selaraskan wireframe dan AC.

- id: F4
  severity: medium
  rule: S05, FS01
  path: docs/modules/qc/receive-quantity-difference/api.md:10
  evidence: [Certain] Kontrak hanya menyebut `qc:incoming:receive` dan izin kategori `receive`. `apps/api/src/modules/application/qc/internal/qc.shared.ts:74-79` juga mewajibkan izin kategori `read`. `ui.md:46` mengulangi kekurangan tersebut. `lot-inspection/README.md:199` dan `lot-inspection/ui.md:290` menetapkan staf gudang RM sebagai penerima fisik. Dokumen baru menetapkan staf QC tanpa menjelaskan perubahan aktor.
  fix: Cantumkan seluruh izin layanan dan izin membuka detail. Jelaskan apakah aktor berubah atau hanya nama perannya. Lengkapi izin Q1 pada fixture.

- id: F5
  severity: medium
  rule: S10, BR3
  path: docs/modules/qc/receive-quantity-difference/api.md:20-28
  evidence: [Certain] `items[]` mewakili batch, sedangkan batas konfirmasi berlaku pada total item PO. `incoming.receive.service.ts:226-231` mengelompokkan beberapa batch berdasarkan `po_item_slug`. Untuk referensi 100 kg dan batch 60 + 65 kg, desain belum menentukan hasil ketika hanya satu batch mengirim `confirm_over_tolerance: true`.
  fix: Tetapkan aturan konfirmasi untuk seluruh batch satu item PO. Selaraskan pengiriman formulir dan pemeriksaan server. Tambahkan AC untuk konfirmasi sebagian dan beberapa item yang melewati batas.

- id: F6
  severity: medium
  rule: S11, T08, FS10
  path: docs/modules/qc/receive-quantity-difference/README.md:162
  evidence: [Certain] Keputusan S11 hanya membahas waktu penulisan notifikasi. `incoming.receive.service.ts:89-99,137-145` menyusun hash dari daftar field eksplisit. Field konfirmasi baru belum mempunyai aturan hash. Sebaliknya, `incoming.count.service.ts:38-48` memasukkan konfirmasi dalam hash. Tanpa perubahan, permintaan yang menghapus konfirmasi dengan kunci tersimpan dapat dianggap identik.
  fix: Tetapkan representasi konfirmasi dalam hash dan pertahankan kompatibilitas kunci lama. Tambahkan kasus replay identik dan perubahan konfirmasi dengan kunci sama yang menghasilkan 409 `IDEMPOTENCY_CONFLICT`.

- id: F7
  severity: medium
  rule: FS12, DS-M07, FQ08
  path: docs/modules/qc/receive-quantity-difference/ui.md:65-67
  evidence: [Certain] `apps/web/src/features/qc/incoming/use.incoming.ts:93-104` memiliki daftar khusus kode penolakan setelah pemeriksaan replay. `use-command-outcome.ts:246-255` mempertahankan status `uncertain` untuk kode lain. Jika jawaban pertama hilang dan pengiriman ulang menghasilkan `QC_RECEIVE_CONFIRMATION_REQUIRED`, dialog dapat tetap terkunci. Kode konfirmasi penghitungan sudah tercantum pada `use.incoming-count.ts:32`.
  fix: Tetapkan kode baru sebagai penolakan setelah pemeriksaan replay. Jelaskan transisi dari status tidak pasti ke dialog konfirmasi. Tambahkan pengujian pengiriman ulang untuk kasus tersebut.

- id: F8
  severity: medium
  rule: H06
  path: docs/modules/qc/receive-quantity-difference/api.md:62
  evidence: [Certain] Dokumen menggolongkan perubahan sebagai aditif. `.agents/skills/backend-dev-flow/references/rules/api.md:124-131` menggolongkan perubahan makna status atau kode kesalahan sebagai perubahan yang memutus kompatibilitas. Penolakan 400 `QC_QUANTITY_MISMATCH` berubah menjadi 422 `QC_RECEIVE_CONFIRMATION_REQUIRED`. `README.md:164` mengulangi klasifikasi yang salah.
  fix: Tandai perubahan sebagai breaking menurut H06. Dokumentasikan dampaknya pada klien lama, pemberitahuan kepada pengguna, dan pembaruan frontend dalam perubahan yang sama.

- id: F9
  severity: medium
  rule: BR7, AC10
  path: docs/modules/qc/receive-quantity-difference/flow.md:43-45
  evidence: [Certain] Desain menyatakan bahwa setiap penghitungan tersimpan dengan selisih memicu notifikasi. `incoming-count-posting.shared.ts:184,212,263-277,372` mengecualikan `RECHECK`, `HOLD`, dan koreksi dengan selisih yang sama. `count-calculation.ts:281-283` mewajibkan outcome jika terdapat selisih. AC10 memberikan hasil 92 dari 100 kg tanpa menentukan outcome.
  fix: Nyatakan kondisi pemicu yang dipertahankan secara lengkap. Gunakan `RELEASED` pada AC10. Tambahkan kasus negatif untuk `RECHECK`, `HOLD`, dan koreksi dengan selisih yang sama.

- id: F10
  severity: medium
  rule: D13, S05
  path: docs/modules/qc/receive-quantity-difference/data.md:18
  evidence: [Certain] FK `receipt_id` dan FK `po_id` yang terpisah mengizinkan notifikasi PO A menunjuk receipt milik PO B. CHECK pada baris 33–40 hanya memeriksa keberadaan sumber. Pembacaan menentukan akses melalui kategori notifikasi, lalu mengambil item receipt. `schema.prisma:2456,3331` sudah menyediakan kunci unik dan contoh relasi gabungan untuk menjaga kesamaan PO.
  fix: Gunakan FK gabungan `(receipt_id, po_id)` menuju `purchase_receipts(id, po_id)`. Pertahankan batas unik penerima dan receipt. Tambahkan kasus penolakan pasangan PO dan receipt yang berbeda.

- id: F11
  severity: medium
  rule: H01, H06, BR4
  path: docs/modules/qc/receive-quantity-difference/api.md:3-11
  evidence: [Certain] Delta hanya mencantumkan GET daftar notifikasi. `apps/api/src/modules/application/me/notification/notification.service.ts:102-109` juga mengembalikan `ResponseNotificationDTO` melalui `POST /me/notifications/:slug/read`. Endpoint tersebut memakai `notificationSelect` dan `toNotification` yang sama. `notification.service.ts:17-18` pada frontend mengonsumsi DTO tersebut.
  fix: Cantumkan perubahan respons endpoint mark-read beserta konsumennya. Tetapkan bahwa sumber receipt tetap lengkap setelah mark-read dan pengulangan mark-read.

- id: F12
  severity: medium
  rule: BR2, AC1–AC6
  path: docs/modules/qc/receive-quantity-difference/README.md:124-135
  evidence: [Certain] Fixture mempunyai item A dan B. AC1–AC5 hanya menentukan input A. `final-decision/README.md:323` mewajibkan isian box atau tanda tidak datang untuk B. AC6 juga tidak menyebut alasan wajib untuk 125 kg. AC12–AC14 bergantung pada keberhasilan AC6. Formulir memeriksa seluruh item dan dokumen sebelum pengiriman pada `incoming-receive-dialog.tsx:216-232`.
  fix: Tetapkan kondisi awal bersama untuk dokumen, box, dan item B. Cantumkan alasan pada AC6. Pisahkan pemeriksaan API tanpa konfirmasi dari pemeriksaan dialog sebelum pengiriman pada AC4.

- id: F13
  severity: low
  rule: S12, BR1
  path: docs/modules/qc/receive-quantity-difference/README.md:113
  evidence: [Certain] BR1 menyatakan “No limit refuses it”, tetapi AB3 mempertahankan batas schema. `packages/shared/src/purchase/po/po.schema.ts:26-28` membatasi kuantitas antara 0,01 dan 1.000.000.000. `incoming.receive.service.ts:218-222` tetap memeriksa bilangan bulat untuk FG.
  fix: Batasi pernyataan BR1 pada penghapusan batas relatif terhadap pengiriman. Pertahankan validasi kuantitas, presisi, dan satuan yang berlaku.

- id: F14
  severity: low
  rule: DS-F04
  path: docs/modules/qc/receive-quantity-difference/ui.md:24
  evidence: [Certain] `docs/DESIGN.md:569-571` mensyaratkan formulir tanpa line item untuk dialog biasa. `Terima Fisik` memiliki item, batch, dan baris box. `lot-inspection/ui.md:376-378` mencatat pola ini sebagai penyimpangan yang dipertahankan.
  fix: Nyatakan bahwa dialog mempertahankan penyimpangan DS-F04 yang sudah ada. Rujuk keputusan sebelumnya.

- id: F15
  severity: low
  rule: BR6, H05
  path: docs/modules/qc/receive-quantity-difference/flow.md:14-22
  evidence: [Certain] Diagram melanjutkan jalur replay ke penguncian dan respons `201 receipt`. `incoming.controller.ts:68-76` mengembalikan 200 untuk replay dan 201 untuk penerimaan baru. Responsnya berupa detail Incoming dengan `replayed`.
  fix: Pisahkan jalur replay dan penerimaan baru menggunakan `alt`. Cantumkan status HTTP dan bentuk respons yang sebenarnya.

- id: F16
  severity: low
  rule: -
  path: docs/modules/qc/receive-quantity-difference/README.md:61-62
  evidence: [Certain] Pernyataan “A new receive after it runs the normal receive path” tidak menjelaskan identitas Incoming. `qc.shared.ts:403-408` menetapkan `CANCELLED` setelah seluruh lot dikoreksi. `incoming.receive.service.ts:161` hanya menerima `AWAITING_RECEIPT`. Koreksi tidak membuka kembali Incoming yang sama.
  fix: Jelaskan bahwa BR4 berlaku pada penerimaan baru yang memenuhi syarat. Bedakan penerimaan tersebut dari koreksi dan penyimpanan ulang Incoming lama.

Coverage: [Certain] Commit `7193b071f`. Saya memeriksa `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, kelima dokumen desain, serta perubahan BR26, BR34, UI lot-inspection, dan Purpose notification. Saya memeriksa seluruh berkas sumber yang diminta, termasuk model Prisma, migrasi, dan urutan pembersihan data pengujian. Saya juga memeriksa jalur koreksi, izin kategori, penghitungan, replay, formulir, lonceng, mark-read, dan PO Delivery. Pemeriksaan mencakup Codebase findings, SOP decisions, BR1–BR8, AC1–AC15, AB1–AB4, katalog backend dan frontend, serta aturan DS terkait. Batas 110% benar secara numerik. Semua AC mempunyai referensi layar atau `-`, dan matriks izin tidak mempunyai sel kosong. Penguncian PO → pengiriman → Incoming dan pemeriksaan replay paralel mendukung D12–D14. Nested select dan fan-out per 500 penerima tidak menunjukkan N+1 baru. Jalur DIRECT yang sudah ada masih mengunci setiap gudang secara terpisah pada `incoming-arrival.shared.ts:226-227`.

Limitations: Peninjauan statis sesuai tahap DESIGN. Saya tidak menjalankan tes, gate, migrasi, atau browser. Saya memeriksa keberadaan referensi praktik eksternal dalam Codebase findings tanpa memverifikasi isi setiap halaman eksternal. Tidak ada berkas yang diubah.
## Dispositions

All 16 findings were checked against the code and accepted.

- F1: accepted. The receive stores `qc_incoming_items.receive_reference_qty`; the read uses it (data.md, SOP S13). AC20 added.
- F2: accepted. The bell shows for `purchase:tracking:read` holders (BR9, ui.md → Topbar bell); notification ui and lot-inspection ui marked. AC21 added.
- F3: accepted. BR4 states what the notification holds and what the row shows (first 3 items, "a → b", "tidak datang (dikirim …)"); AC15 aligned.
- F4: accepted. The actor is RM warehouse staff with the PO category `read` and `receive` keys (README Actors, api.md, ui.md matrix); fixture W1.
- F5: accepted. BR3 applies per PO item on all batch rows; AC17 added.
- F6: accepted. `confirm_over_tolerance` joins the hash only when true (api.md, SOP S11). AC18 added.
- F7: accepted. `QC_RECEIVE_CONFIRMATION_REQUIRED` joins `RECEIVE_POST_REPLAY_CODES` (api.md). AC19 added.
- F8: accepted. H06 row and api.md mark the change breaking, with its impact.
- F9: accepted. BR7 names Release and the exclusions; AC10 uses Release; AC22 added.
- F10: accepted. Composite FK `(receipt_id, po_id)` (data.md, SOP D11, D13). AB5 added.
- F11: accepted. api.md lists the mark-read answer; AC23 added.
- F12: accepted. The AC fixture states the documents, item B, and W1; AC4 is the API case, AC16 the dialog case; AC6 names the reason.
- F13: accepted. BR1 keeps the schema bounds and the FG rule; AC24 added.
- F14: accepted. ui.md names the kept DS-F04 deviation.
- F15: accepted. flow.md splits replay (200), conflict (409), and new receive (201).
- F16: accepted. The ASSUMPTION and Codebase findings state that a correction never reopens the Incoming.

Candidate lessons: F1 (a read that derives from a column the write resets), F2 (a recipient rule without its UX gate).
