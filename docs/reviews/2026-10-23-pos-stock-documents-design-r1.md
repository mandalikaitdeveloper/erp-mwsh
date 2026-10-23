# DESIGN review r1 — POS stock documents (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-10-23). Author: Claude Code (claude-opus-5-5). Reviewed commit: `b12c95eb` (base `0653b9bd`). Target: `docs/modules/integration/stock-document/` (5 files), `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`.

Verdict: REVISE
Summary: [Certain] Desain belum memenuhi seluruh K5 dan masih memiliki celah pada opening, urutan lock, pembaca stok, serta pelepasan outlet. Kontrak data untuk UI juga belum lengkap.

Findings:
- id: F1
  severity: high
  rule: K3, D14, T07
  path: docs/modules/integration/stock-document/README.md:70
  evidence: [Certain] BR10 menetapkan saldo absolut, sedangkan BR13 menerima dokumen tanpa urutan. Contoh satu periode: saldo ERP 42, opening bertarget 50, lalu sale −1. Opening dahulu menghasilkan 49; sale dahulu menghasilkan 50. Relay paralel dalam referensi POS §11.2 Q12 memungkinkan keduanya.
  fix: Tetapkan batas cutover dan barrier opening sebelum delta setelah baseline. Dokumentasikan koordinasi relay dan uji kedua urutan kedatangan.
  disposition: Accepted. BR10 now defines opening as the client balance at its baseline: delta = qty_after − (balance at the opening period − applied deltas of non-opening lines of that outlet and FG up to that period). The result is the same in both arrival orders (flow.md#opening-cutover, AC4 both orders). The cutover contract for POS is in Open questions.

- id: F2
  severity: high
  rule: D14, T07
  path: docs/modules/integration/stock-document/flow.md:43
  evidence: [Likely] Diagram memasukkan lines sebelum mengambil lock FG. Lines memiliki FK FG menurut data.md:56. Dua dokumen berbeda dapat memegang KEY SHARE pada FG sama, lalu saling menunggu FOR UPDATE dari stock-ledger.ts:99. Mekanisme ini mengikuti [pemeriksaan FK PostgreSQL](https://doxygen.postgresql.org/ri__triggers_8c_source.html) dan [konflik lock PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS).
  fix: Ambil FOR UPDATE untuk seluruh FG dalam urutan id sebelum memasukkan lines. Gunakan lock tersebut untuk perhitungan opening. Tambahkan skenario race dokumen berbeda dengan FG bertumpang tindih.
  disposition: Accepted. Every FG row of the document is locked FOR UPDATE in id order before any insert with an FG foreign key (flow.md document processing and lock order step 3; SOP D14). AC9 adds a parallel test with two documents that share FG.

- id: F3
  severity: high
  rule: K5, D11, S13
  path: docs/modules/integration/stock-document/README.md:129
  evidence: [Certain] Dokumen menyatakan FG dengan movement import atau adjust tetap boleh dipurge. Keputusan K5 melindungi FG dengan movements tanpa pembatasan tersebut. FG tersebut masih dapat terhapus melalui fg.service.ts:488; relasi FGStock pada schema.prisma:953 menggunakan Cascade.
  fix: Lindungi FG yang memiliki StockMovement jenis FG dari seluruh sumber. Selaraskan BR17, data.md, flow.md, dan SOP decisions. Hapus asumsi yang mempersempit K5.
  disposition: Accepted. The narrowing ASSUMPTION is removed. BR17: FG clean trash keeps every FG with an FG stock movement from any source, or a document line (K5 as approved). data.md delete strategy and flow.md FG clean guard match.

- id: F4
  severity: medium
  rule: docs/conventions/discovery.md §5, H06
  path: docs/modules/integration/stock-document/flow.md:119
  evidence: [Certain] Desain menyebut pembaca tidak berubah dan saldo negatif tampil apa adanya pada baris 126. Namun outlet-stock.service.ts:61 menyaring `l.qty > 0`. Outlet stock detail juga menyaringnya pada outlet/stock/stock.service.ts:153. Saldo −1 hilang dari kedua daftar. Filter kondisi FG pada inventory/fg/stock/stock.service.ts:217 juga hanya mengambil saldo positif.
  fix: Masukkan perubahan pembaca tersebut ke scope. Tetapkan perilaku filter nol dan negatif secara eksplisit. Tambahkan acceptance criteria untuk saldo −1 pada setiap pembaca terkait.
  disposition: Accepted. BR19 and the scope add the reader changes: integration outlet stock list qty <> 0, outlet stock view hides only qty = 0, FG stock list condition filter qty <> 0. Findings cite the three filters; AC12 tests them; api.md lists the changed behavior.

- id: F5
  severity: medium
  rule: D13, S13
  path: docs/modules/integration/stock-document/README.md:66
  evidence: [Certain] BR6 memeriksa setiap saldo negatif, tetapi AC8 menjanjikan pelepasan setelah count memulihkan saldo. Contoh: Oktober −1, lalu count November menghasilkan 0. Ledger hanya mengubah periode target dan sesudahnya pada stock-ledger.ts:218. Oktober tetap −1 sehingga pelepasan tetap 409. Setelah jendela enam bulan, periode tersebut tidak dapat dikoreksi melalui endpoint ini.
  fix: Bedakan saldo historis dan saldo aktif dalam guard pelepasan. Pertahankan legitimasi saldo historis melalui riwayat assignment. Selaraskan trigger, BR6, dan AC8 dengan skenario lintas bulan.
  disposition: Accepted. Assignments now end with removed_at and stay as history. The trigger accepts a negative row at an outlet with any assignment row. BR6 checks only the current balance (latest row at or before the current month). AC8 covers October -1 with a November count to 0.

- id: F6
  severity: medium
  rule: D11, E03
  path: docs/modules/integration/stock-document/README.md:77
  evidence: [Certain] BR17 hanya mempertahankan outlet yang dirujuk dokumen. Namun data.md:54 memberi assignment FK outlet Restrict. Skenario: assign outlet, belum menerima dokumen, pindahkan ke trash, lalu clean. Outlet tetap menjadi kandidat penghapusan, tetapi FK menolak. Implementasi outlet.service.ts:249 memakai deleteMany tanpa penanganan FK, sehingga seluruh batch dapat gagal.
  fix: Pertahankan juga outlet yang masih memiliki assignment. Tentukan pelepasan assignment untuk outlet dalam trash. Dokumentasikan hasil clean dan penanganan konflik FK.
  disposition: Accepted. BR17: outlet soft delete answers 409 OUTLET_INTEGRATION_ASSIGNED while an assignment is active; outlet clean trash keeps outlets with an assignment row or a document and deletes the others. AC13 tests it.

- id: F7
  severity: medium
  rule: S01, FS01, FD06
  path: docs/modules/integration/stock-document/ui.md:38
  evidence: [Certain] Combobox harus menyembunyikan outlet yang sudah ditugaskan kepada client mana pun. API yang dirancang hanya menyediakan assignment client tertentu pada api.md:15. Daftar outlet saat ini membutuhkan `outlet:read` pada outlet.route.ts:39 dan tidak membawa status assignment dalam ResponseOutletSchema. Admin dengan permission integration saja tidak memiliki sumber opsi yang memenuhi desain.
  fix: Tentukan endpoint opsi outlet tersedia dengan permission integration yang sesuai. Lakukan penyaringan assignment di backend melalui query batch. Catat kontrak shared dan pengujian pengguna tanpa `outlet:read`.
  disposition: Accepted. New GET /api/app/integration-clients/stock-location-options (system:integration:manage, search, paged) returns outlets not in trash and without an active assignment; the server filters in one query. ui.md uses it; AB13 tests 403.

- id: F8
  severity: medium
  rule: D10, FD04, S22
  path: docs/modules/integration/stock-document/ui.md:54
  evidence: [Certain] Tabel mengambil seluruh assignment tanpa pagination atau batas maksimum. “Bounded by the outlet count” bukan batas tetap; jumlah outlet dapat terus bertambah. SOP decisions README:125 mengulang pengecualian ini sebagai asumsi, tanpa keputusan mode daftar.
  fix: Tetapkan pagination beserta page, take maksimum, urutan stabil, dan state URL. Selaraskan endpoint GET serta SOP decisions dengan mode daftar tersebut.

Coverage: Delapan berkas target dibaca lengkap. Pemeriksaan mencakup K1–K5, Codebase findings, business rules, acceptance criteria, abuse cases, SOP decisions, model, flow, API, dan UI. Kode yang diperiksa mencakup stock-ledger, FGStock/StockMovement, integration auth/scope/routes, integration-client, FG stock/import/reject, clean FG/outlet, pembaca forecast/outlet, response/error helpers, serta kontrak dan UI terkait. Ketiga referensi POS diperiksa pada bagian kontrak dan relay yang relevan. Katalog backend/frontend, dokumen DESIGN, testing policy, module-documentation, serta checklist security/auth diterapkan.

- Idempotency: not found — scope client, hash, unique key, replay, konflik, dan skenario paralel dirancang.
- Race conditions: found — F1 dan F2.
- N+1: not found pada rancangan eksplisit; batch insert movement direncanakan. Jumlah query implementasi belum dapat dibuktikan.
- A01 Access control / API1 / API5 / API7: found — F7; identitas dan scope posting diperiksa.
- A02 Misconfiguration / API8: not found — body limit dan pemisahan route dirancang.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — mekanisme credential tidak diubah.
- A05 Injection: not found — desain memakai primitive ledger dan tidak menambah URL eksternal.
- A06 Insecure design / API6: found — F1, F2, F5.
- A07 Authentication / API2: not found — API key, scope, suspended client, dan cross-identity diperiksa.
- A08 Data integrity: found — F3 dan F6; transaksi dan immutable records diperiksa.
- A09 Logging and alerting: not found pada desain activity log; alerting tidak masuk scope.
- A10 Exceptional conditions: found — F6; envelope dan klasifikasi relay diperiksa.
- API3 Object properties: not found — actor dan applied delta ditentukan server.
- API4 Resource consumption: found — F8; batas body dan jumlah lines diperiksa.
- API9 Inventory: not found — pembaruan OpenAPI direncanakan.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal baru.

Limitations: Review statis DESIGN untuk b12c95eb. Tidak ada berkas diubah dan tidak ada tes atau gate dijalankan. Skenario deadlock merupakan inferensi dari desain dan mekanisme PostgreSQL; belum direproduksi. CodeGraph MCP tidak tersedia; pemeriksaan memakai pembacaan sumber dan pencarian teks.
  disposition: Accepted. The assignment list and the option search are paged (page, take <= 100, fixed order by outlet code then id). The FD04 list mode is proposed as paged, page size 20, and the user confirms it with the design approval.
