# DESIGN review r5 — POS stock documents, two-plan design (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-10-23). Author: Claude Code (claude-opus-5-5). Reviewed commit: `248363fc`. Full review of the rewritten design; the r4 approval of the previous version no longer applies. Round 5 is the last round of the cap; one scope-limited round on the fix diff follows (review-loop step 7).

Verdict: REVISE
Summary: [Certain] Desain belum siap disetujui pada commit `248363fc`. Masalah utama mencakup kelengkapan cutover, konkurensi PUT client, dan kompatibilitas panel dokumentasi dengan POST baru.

Findings:
- id: F1
  severity: high
  rule: BR10, T01
  path: docs/modules/integration/stock-document/flow.md:78
  evidence: [Certain] Runbook menyebut backlog “opening and every later document”. Namun, `pos-backfill.go:197` menghitung opening dengan mengurangi seluruh ledger sebelumnya. Contoh: ledger sebelum opening −10, live 50, sehingga opening +60. Setelah import nol, opening +60 dan sale berikutnya −1 menghasilkan 59, bukan 49. Dokumen −10 sebelum opening juga harus diterapkan. BR10 juga menjanjikan kesamaan setelah setiap dokumen, padahal backlog parsial belum tentu sama dengan live.
  fix: Wajibkan pengiriman seluruh movement yang diperhitungkan dalam opening, termasuk sebelum opening. Verifikasi kelengkapan backlog dan invariant ledger POS. Batasi klaim kesamaan pada saldo setelah sinkronisasi lengkap. Tambahkan skenario tersebut ke AC4, termasuk lintas bulan.
  disposition: Accepted. BR10 and the runbook now require the full POS ledger of the outlet, every movement counted in the opening included (runbook step 3 checks the 0064 → 0065 gap). The equality claim holds only after the full backlog. AC4 adds the −10 before the opening, every order, and an earlier month.

- id: F2
  severity: high
  rule: D12, D14, T07
  path: docs/modules/integration/stock-document/flow.md:92
  evidence: [Likely] Lock hanya mencakup outlet yang berubah. Dua PUT client yang awalnya kosong dapat menghitung selisih bersamaan: permintaan pertama memilih A, permintaan kedua memilih B. Keduanya mengunci outlet berbeda dan memasukkan assignment. Hasilnya A+B, meskipun setiap permintaan mengirim satu outlet sebagai seluruh set yang diinginkan. Pembaruan client pada langkah terakhir tidak memperbaiki selisih yang sudah dihitung.
  fix: Serialkan pembaruan per client sebelum membaca scope dan menghitung selisih assignment. Gunakan lock domain yang mengikuti urutan lock dokumen → outlet. Tambahkan pengujian PUT bersamaan, termasuk penghapusan scope versus penambahan outlet. Tetapkan pula perilaku field yang tidak dikirim pada PUT parsial.
  disposition: Accepted. A client save locks the client row FOR UPDATE first, then reads the scopes and active outlets and computes the desired set (flow.md plan 2 steps 1-2; lock order level 1). PUT stays partial: an absent field keeps the set, removing the scope ends every outlet (BR5). AC11 adds two parallel saves.

- id: F3
  severity: medium
  rule: D14, T07
  path: docs/modules/integration/stock-document/flow.md:93
  evidence: [Likely] Pemeriksaan outlet aktif dilakukan sebelum lock outlet. Contoh: PUT membaca outlet aktif, penghapusan memindahkannya ke trash, lalu PUT memperoleh lock dan memasukkan assignment. FK tetap menerima outlet tersebut karena barisnya masih ada. Hasil ini melanggar pemeriksaan “not in trash”.
  fix: Periksa kembali keberadaan dan `deleted_at` setelah memperoleh lock outlet. Tambahkan pengujian deterministik assignment versus soft delete.
  disposition: Accepted. The added outlets are checked for existence and trash after their FOR UPDATE lock (flow.md plan 2 step 4). AC11 adds save versus soft delete.

- id: F4
  severity: medium
  rule: S11, D14, T08
  path: docs/modules/integration/stock-document/flow.md:39
  evidence: [Likely] Tidak ada pemeriksaan replay kedua setelah serialisasi. Contoh: permintaan B tidak melihat header A yang belum commit. A kemudian commit, admin melepas outlet, lalu B menjalankan pemeriksaan assignment. B mendapat 422 sebelum mencapai insert header dan penanganan unique conflict. POS menandai 422 sebagai dead-letter, meskipun dokumennya sudah diterapkan.
  fix: Ambil lock per `(client, document_id)` sebelum pemeriksaan domain. Ulangi pemeriksaan replay setelah lock. Tambahkan skenario retry bersamaan dengan pelepasan outlet.
  disposition: Accepted. The transaction takes an advisory lock on (client, document_id) and checks the replay again before every other database check (BR2, flow.md document processing). AC12 adds a retry after the outlet removal.

- id: F5
  severity: medium
  rule: D09, T09
  path: docs/modules/integration/stock-document/flow.md:121
  evidence: [Certain] Perluasan ledger hanya menyebut idempotency per entry dan opsi saldo negatif. Primitive yang digunakan menjalankan `await tx.stockMovement.create()` dalam loop pada `stock-ledger.ts:231-255`. Dokumen 200 baris berarti 200 insert berurutan. Rancangan belum menentukan penulisan movement secara batch.
  fix: Masukkan batch insert movement dalam perubahan primitive. Pertahankan pemetaan hasil dan idempotency setiap baris. Catat pemeriksaan jumlah statement untuk satu dan banyak baris.
  disposition: Accepted. postStockEntries inserts all movements of a posting in one statement (BR14, SOP D09, ledger options row). AC6 adds the statement count for a 200-line document.

- id: F6
  severity: medium
  rule: BR9, T01
  path: docs/modules/integration/stock-document/flow.md:45
  evidence: [Certain] Flow mengarahkan baris nonzero ke `postStockEntries`, tanpa cabang ketika seluruh baris bernilai nol. Primitive menolak array kosong pada `stock-ledger.ts:180`. POS dapat menghasilkan opening bernilai nol ketika live sudah sama dengan jumlah ledger (`pos-backfill.go:197-203`).
  fix: Nyatakan bahwa dokumen tanpa delta nonzero menyimpan header tanpa memanggil primitive. Tambahkan kriteria untuk apply, replay, dan konflik hash dokumen seluruhnya nol.
  disposition: Accepted. A document with only zero lines stores its header and does not call postStockEntries (BR9, flowchart branch). AC2 covers apply, replay, and conflict.

- id: F7
  severity: high
  rule: H06, FQ01, docs/conventions/discovery.md §5
  path: docs/modules/integration/stock-document/ui.md:14
  evidence: [Certain] Penambahan tag-to-scope belum cukup. `integration-docs.openapi.ts:58` mewajibkan GET pada setiap path. Baris 69 membatasi method menjadi GET, sedangkan baris 105-107 mewajibkan respons `data.items`. Parser berjalan saat import pada baris 146. OpenAPI dengan path POST baru akan gagal diparse dan mengganggu halaman detail client yang mengimpor panel tersebut. Parameter header dan respons dokumen juga belum didukung.
  fix: Masukkan perubahan parser untuk POST, header, request body, dan respons tanpa daftar ke scope plan 1. Tambahkan pengujian parser dengan OpenAPI baru. Perbarui teks panel yang masih menyatakan penjualan tidak mengurangi stok ERP.
  disposition: Accepted. Plan 1 scope now includes the docs panel: the parser accepts post paths and skips them in the GET list; the scope shows a note that points to the README and the OpenAPI download; the stock text at integration-docs.tsx:175 changes (ui.md screens). AC9 adds a parser test and the detail page load.

- id: F8
  severity: medium
  rule: D01, D13, T07
  path: docs/modules/integration/stock-document/flow.md:98
  evidence: [Certain] Riwayat dokumen tidak selalu menentukan satu pemilik outlet. Contoh: client A pernah menulis MKG, kemudian diganti client B sebelum plan 2. Single writer tetap dipatuhi secara berurutan. Migrasi yang menugaskan outlet berdasarkan seluruh riwayat akan berbenturan dengan unique `outlet_id`. Plan 1 juga memungkinkan riwayat menunjuk outlet yang kemudian dibersihkan karena header tidak memiliki FK outlet.
  fix: Tentukan preflight dan pemetaan pemilik aktif sebelum migrasi. Tangani riwayat beberapa client, outlet hilang atau trashed, scope yang sudah dilepas, dan batas 500 outlet. Tambahkan kriteria migrasi untuk setiap kondisi tersebut.
  disposition: Accepted. The plan 2 migration assigns an outlet to the client of its latest document only when that client holds the scope and the outlet exists outside trash; it lists skipped outlets and stops above 500 per client (flow.md, AC16).

- id: F9
  severity: medium
  rule: S02, D03
  path: docs/modules/integration/stock-document/flow.md:96
  evidence: [Certain] Satu activity log harus menyebut seluruh outlet yang ditambah dan dilepas. Namun, `LoggingActivity.description` hanya 255 karakter (`schema.prisma:304`), dan helper memangkasnya (`activity-logger.ts:6-9`). Perubahan hingga 500 outlet tidak dapat tersimpan lengkap. Lokasi penulisan juga bertentangan: flow menempatkannya dalam transaksi service, sedangkan BR18 menempatkannya pada controller. Controller saat ini menulis setelah service selesai.
  fix: Tetapkan format audit yang dapat menyimpan seluruh perubahan. Selaraskan jumlah row, kapasitas penyimpanan, dan lokasi penulisannya. Gunakan helper transaksi jika audit harus atomik. Tambahkan skenario perubahan maksimum dan rollback.
  disposition: Accepted. Assignments keep removed_at and removed_by (status strategy), so the rows are the complete record. The controller writes one summary activity row, as today (BR18, data.md delete strategy, SOP S02).

- id: F10
  severity: medium
  rule: -
  path: docs/modules/integration/stock-document/README.md:137
  evidence: [Certain] Penyesuaian pemeriksaan 2xx POS disebut sudah diterima melalui keputusan “fewest ERP changes”. Instruksi review menyatakan rekomendasi itu belum dikonfirmasi. Perubahan ketiga reader juga sudah menjadi scope, BR19, dan AC8 tanpa penanda proposal pada Open questions. Usulan toleransi 24 jam sudah ditandai sebagai keputusan tertunda.
  fix: Tandai penyesuaian POS dan perubahan reader sebagai rekomendasi yang menunggu konfirmasi. Selaraskan statusnya pada SOP decisions, scope, aturan, dan kriteria penerimaan.
  disposition: Accepted. The POS 2xx adaptation and the BR19 readers are marked as recommendations that wait for the user, in Scope, BR19, AC8, SOP H05, api.md, and Open questions.

- id: F11
  severity: medium
  rule: H01, FD01
  path: docs/modules/integration/stock-document/api.md:15
  evidence: [Certain] Endpoint opsi harus membedakan outlet milik client yang sedang diedit dari outlet milik client lain. Namun, input hanya menyebut `search`, `page`, dan `take`. Admin yang sama menghasilkan request identik ketika mengedit client A dan B. Backend tidak menerima identitas client yang diperlukan untuk penyaringan tersebut.
  fix: Tambahkan parameter client yang tervalidasi atau tetapkan bahwa endpoint hanya mengembalikan outlet tanpa assignment. Selaraskan perilaku tambah, edit, dan pemilihan ulang chip dengan keputusan tersebut.
  disposition: Accepted. The option endpoint lists outlets without an active assignment to any client; the dialog takes the outlets of the edited client from the client detail and keeps a removed chip selectable until save (api.md, ui.md).

- id: F12
  severity: low
  rule: S05, module-documentation §5
  path: docs/modules/integration/stock-document/README.md:127
  evidence: [Certain] S05 mewajibkan 404 untuk resource di luar scope. BR4, AC11, dan api.md menetapkan 422 untuk outlet yang tidak ditugaskan kepada client. SOP decisions menjelaskan batas scope, tetapi tidak mencatat penyimpangan status tersebut.
  fix: Ikuti status S05 atau dokumentasikan pengecualian 422 beserta alasan kompatibilitas POS dan pengujiannya.
  disposition: Accepted. SOP S05 records the 422 exception with its reason: POS dead-letters 422 at once and retries a 404 until its attempt limit. api.md names the exception.

- id: F13
  severity: low
  rule: docs/conventions/discovery.md §5, module-documentation
  path: docs/modules/integration/stock-document/README.md:3
  evidence: [Certain] Tautan plan 1 menunjuk berkas yang belum ada. Selain itu, rujukan `backfill.go:130-138` pada baris 25 bukan lokasi rumus opening. Rumus berada pada `pos-backfill.go:197`. Tanggal demo 2026-11-02 juga belum tercatat dalam pembagian dua plan pada dokumen target.
  fix: Tandai plan 1 sebagai belum ditulis tanpa tautan aktif. Catat tanggal demo dan perbaiki rujukan rumus opening.

Coverage: Delapan berkas target dibaca lengkap. Pemeriksaan mencakup keputusan K1–K5 terbaru, pembagian plan, Codebase findings, BR1–BR19, AC1–AC14, abuse cases, SOP decisions, ERD, runbook, lock order, API, dan UI. D13 diperiksa sebagai pengecualian disengaja: alasan dan pengujiannya tersedia.

Kode terkait diperiksa pada stock ledger; FGStock dan StockMovement; integration auth, scope, dan routes; integration-client service, schema, controller, dan route; FG import, adjust, reject/reverse, serta clean; outlet service; tiga reader; forecast stock; response, validator, dan activity logger. Pemeriksaan frontend mencakup dialog, labels, form converter, hooks, detail client, error helper, dan parser OpenAPI. Kelima referensi POS serta catatan r1–r4 diperiksa sebagai bukti historis. Katalog backend beserta detailnya, katalog frontend, DESIGN, testing policy, dan checklist review/auth diterapkan.

- Idempotency: found — F4; unique key, hash, replay, konflik, dan scope client diperiksa.
- Race conditions: found — F2–F4; urutan domain → outlet → FG → balance diperiksa.
- N+1: found — F5; pemeriksaan statement dilakukan secara statis.
- A01 Access control / API1 / API5 / API7: found — F2, F3, F11, F12; permission dan pembatasan outlet diperiksa.
- A02 Misconfiguration / API8: not found pada rancangan body limit dan pemisahan route.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — mekanisme credential tidak diubah.
- A05 Injection: not found pada rancangan penggunaan ledger dan input tervalidasi.
- A06 Insecure design / API6: found — F1–F4, F8.
- A07 Authentication / API2: not found pada desain API key, scope, suspension, dan cross-identity.
- A08 Data integrity: found — F1, F6, F8, F9; transaksi dan immutable movements diperiksa.
- A09 Logging and alerting: found — F9; alerting tidak diubah.
- A10 Exceptional conditions: found — F6–F9; error mapping dan klasifikasi relay diperiksa.
- API3 Object properties: not found — actor dan period ditentukan server; metadata POS bersifat informasi.
- API4 Resource consumption: found — F5; batas 200 lines, 512 KB, 100 opsi per halaman, dan 500 outlet diperiksa.
- API9 Inventory: not found pada rencana pencatatan endpoint OpenAPI; kompatibilitas konsumennya bermasalah pada F7.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal baru.

Limitations: Review statis DESIGN pada `248363fc`; tidak menjalankan tes, gate, browser, atau reproduksi race. Tidak mengubah, membuat, atau menghapus berkas. CodeGraph tidak tersedia; pemeriksaan menggunakan sumber dan pencarian teks. Sumber asli POS `ledger_hooks.go` tidak tersedia dalam salinan referensi, sehingga asal waktu dari tablet tidak diverifikasi langsung.
  disposition: Accepted. The plan 1 path is plain text marked not written yet, the demo date 2026-11-02 is in the status line, and the opening reference is backfill.go:197-203.
