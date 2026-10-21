# DESIGN review r2 — forecast anchor groups

- Reviewed commit: `9828d308937a5ba50b92d724c39c725a30454ccf`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain commit `9828d308937a5ba50b92d724c39c725a30454ccf` belum memenuhi cascade proporsional pilihan pengguna. Masih ada celah kebutuhan safety, batas hasil konversi, invariant database, dan regresi input RM_ENGINE. AC1 benar: `562500 ÷ 256 = 2197,265625` lembar; `× 5000/14000 = 784,737723… KG`.

Findings:

- id: F1
  severity: high
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:29
  evidence: Pengurangan stok member berlaku pada demand bulanan, tetapi safety dikonversi penuh secara terpisah. Skenario: demand member 232 PCS, safety 232 PCS, stok RM 464 PCS, yield 232, tanpa PO atau stok anchor. Rekomendasi member nol, tetapi anchor tetap mendapat safety satu lembar. `calculatePlanning` menghitung member sebagai `max(0, demand + safety - stock - PO)` (`rm-planning.utils.ts:30`).
  fix: Alokasikan stok/PO terhadap demand dan safety tanpa memakai persediaan dua kali. Konversikan hanya kekurangan safety yang tersisa. Tambahkan AC stok cukup menutup demand beserta safety.

- id: F2
  severity: high
  rule: -
  path: docs/modules/forecast/anchor-group/README.md:76
  evidence: BR10 menyatakan “An anchor override replaces the anchor need only; members do not change.” Pengguna memilih cascade proporsional. Baris 122 mengakui pilihan tersebut, tetapi menggantinya dengan asumsi override satu arah. Temuan ronde 1 tentang non-member demand dan perubahan yield belum diselesaikan dalam perilaku yang disetujui.
  fix: Pertahankan cascade proporsional. Tetapkan porsi non-member, batas override di bawah kebutuhan non-member, rounding/residual, provenance, reset, dan perubahan konfigurasi. Alternatif satu arah membutuhkan persetujuan pengguna sebelum desain dikunci.

- id: F8
  severity: medium
  rule: D13
  path: docs/modules/forecast/anchor-group/data.md:44
  evidence: BR7 secara eksplisit hanya ditegakkan service dengan advisory lock. Unique `anchor_rm_id` dan `fg_id` tidak melarang RM-X menjadi anchor grup A sekaligus paired RM member grup B. Katalog D13 mensyaratkan invariant ditopang database; SOP baris 117 belum memenuhi bagian ini.
  fix: Tetapkan enforcement database lintas peran, melalui model role dengan unique RM atau constraint trigger. Dokumentasikan enforcement BR6/BR7 dan batas jumlah member yang melibatkan beberapa baris.

- id: F11
  severity: medium
  rule: D07, S12
  path: docs/modules/forecast/anchor-group/data.md:63
  evidence: Batas hanya membuktikan produk usage muat dalam `Decimal(18,2)`. Input legal demand `100000000`, yield `0.000001`, conversion `1000000` menghasilkan `10²⁰` unit stok, sebelum penjumlahan member atau horizon. Hasil melampaui kapasitas `Decimal(18,2)` dan batas aman DTO angka. Primitive BOM sudah menolak hasil berlebih (`recipe-bom.utils.ts:22`).
  fix: Tetapkan batas hasil setelah pembagian, konversi, penjumlahan member, dan horizon. Validasi sebelum konversi ke number atau penyimpanan. Tentukan respons error dan AC overflow.

- id: F12
  severity: high
  rule: H06
  path: docs/modules/forecast/anchor-group/README.md:55
  evidence: Desain menjanjikan RM_ENGINE tidak terpengaruh, tetapi BR6 dan script mengharuskan penghapusan recipe anchor. RM_ENGINE masih mengambil histori melalui `fetchBomSalesMap` (`rm-forecast.run.shared.ts:612`); histori tampilan juga memakai sumber tersebut (`rm-forecast.read.shared.ts:281`). Setelah seluruh line KA dihapus, kontribusi issuance tester terhadap KA hilang saat engine dijalankan ulang. Guard mode pada read tidak menjaga sumber ini.
  fix: Pertahankan sumber BOM untuk RM_ENGINE dan hindari double counting khusus pada proyeksi FG_BOM. Jika perubahan input engine memang diinginkan, nyatakan sebagai perubahan scope dan minta persetujuan. Perluas AC8 hingga sesudah backfill, perubahan resep, dan rerun engine.

- id: F15
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:32
  evidence: Stok FG anchor ditampilkan sebagai `Σ member FG stock ÷ yield`, sedangkan BR5 mendefinisikan yield dalam unit paired RM. BR6 hanya mensyaratkan keberadaan recipe line; quantity dan `use_size_calc` tetap berlaku. Contoh valid: stok 232 FG, recipe quantity 2 RM/FG, yield 232 RM/lembar. Dokumen menghasilkan satu lembar; ekuivalen resep menghasilkan dua.
  fix: Konversikan stok FG melalui multiplier paired RM sebelum membaginya dengan yield. Alternatif: tetapkan invariant recipe tepat 1:1 tanpa size multiplier. Tambahkan AC quantity bukan satu.

- id: F16
  severity: medium
  rule: D10, FD04, FU06
  path: docs/modules/forecast/anchor-group/ui.md:56
  evidence: “Member rows are indented under their anchor”, tetapi pagination tetap mengikuti baris RM biasa (`ui.md:65`). Grup boleh mempunyai 200 member. Dengan halaman 25 baris, anchor dan sebagian besar member terpisah. Pencarian barcode member juga dapat menghilangkan anchor. Belum ada aturan sorting, pagination, atau parent context untuk kondisi tersebut.
  fix: Pilih pagination per grup atau tampilan RM datar dengan identitas grup. Jika memakai hierarki, tetapkan count, filtering, sorting, parent context, dan export tanpa memfilter ulang halaman di browser.

- id: F17
  severity: medium
  rule: H05, T11
  path: docs/modules/forecast/anchor-group/README.md:90
  evidence: AC5 meminta import menghasilkan HTTP 409 dan “nothing is stored”. `api.md:25` menetapkan kegagalan per FG group pada apply worker. Import campuran grup valid dan invalid dapat menyimpan grup valid; hasil worker bukan HTTP 409 execute. AC7 juga menyebut override 1.000 PCS “rises by 4 sheets”, padahal override mengganti nilai. Jika source semula 500 PCS dan yield 250, kenaikannya dua lembar.
  fix: Bedakan hasil API sinkron dan hasil job per grup. Tetapkan atomicity import pada AC5. Pada AC7, sebut nilai awal, stok, PO, serta apakah empat lembar merupakan hasil akhir atau delta.

- id: F18
  severity: low
  rule: -
  path: docs/modules/forecast/anchor-group/flow.md:64
  evidence: Writer “RM update of `paired_fg_id` (`rm-write.shared.ts:101`)” tidak sesuai kode. Baris tersebut merupakan field `CreateRMInput`; helper melakukan create pada baris 117. Request RM tidak mempunyai `paired_fg_id` (`packages/shared/src/inventory/rm/rm.schema.ts:42`), dan update service tidak menulisnya (`inventory/rm/rm.service.ts:208`).
  fix: Koreksi Codebase findings dan tabel writer. Bedakan create, backfill, dan endpoint perubahan pasangan yang belum tersedia. Tetapkan guard/lock pada penulis pasangan yang benar.

- id: F19
  severity: medium
  rule: D13, S12
  path: docs/modules/forecast/anchor-group/flow.md:72
  evidence: Group save memeriksa anchor/FG tidak terhapus dan paired RM tersedia, tanpa menetapkan eligibility paired RM atau `is_others`. Scope planning tetap menolak RM Others (`rm-planning.scope.shared.ts:143`), sedangkan RM dapat dipindahkan menjadi Others melalui `setForecastEligibility` (`inventory/rm/rm.service.ts:250`). Grup dapat tetap tersimpan ketika anchor/member RM hilang dari jalur planning reguler.
  fix: Tetapkan anchor dan paired RM wajib reguler serta aktif/tidak terhapus. Tentukan guard atau status invalid saat eligibility, soft delete, atau restore berubah. Terapkan pemeriksaan pada group save dan writer master terkait.

Coverage: Keenam dokumen target dibaca seluruhnya: purpose, Codebase findings, scope, BR1–BR14, AC1–AC9, abuse cases, SOP decisions, model, bounds, delete strategy, flow, locks, API, permission, wireframe, URL state, dan UI states. Model Prisma yang diminta, seluruh `rm-planning.*`, kedua file recipe-bom, RM routes, recommendation-settings, kontrak shared RM terkait, serta permission Forecast diperiksa. Pemeriksaan tambahan: recipe save/delete/import, FG Builder, RM create/update/eligibility/delete, sumber histori engine, Settings guard, dan sidebar.

Disposisi ronde 1: F1 sebagian; F2 belum selesai sesuai pilihan pengguna; F3/F4/F5/F6 tertangani pada desain jalur utama; F7 digantikan kebijakan satu arah yang belum disetujui, sehingga belum dapat ditutup; F8 sebagian; F9 mismatch preview/API tertangani, tetapi README masih menyebut akses Settings dengan salah satu read key sementara UI membutuhkan `forecast:read`; F10 tertangani; F11 sebagian; F12 belum menjaga sumber engine; F13 tertangani sebagai konteks penulis, bukan bukti produksi; F14 tertangani.

- Idempotency: n/a untuk CRUD konfigurasi tanpa posting stok/uang/dokumen.
- Race conditions: lock konfigurasi versus resep/import ditetapkan; enforcement database masih F8.
- N+1: primitive sumber memakai batch; implementasi baru belum tersedia.
- A01 Access control / API1 / API5 / API7: matriks izin diperiksa; tanpa scope tenant atau URL outbound baru.
- A02 Misconfiguration / API8: n/a, tanpa perubahan konfigurasi runtime.
- A03 Supply chain: n/a, tanpa perubahan dependency.
- A04 Cryptography: n/a, tanpa perubahan kriptografi.
- A05 Injection: SQL scope memakai parameter; rendering baru belum tersedia.
- A06 Insecure design / API6: ditemukan F1/F2/F8/F11/F12/F15/F19.
- A07 Authentication / API2: n/a, tanpa perubahan autentikasi.
- A08 Data integrity: ditemukan F8/F12/F19.
- A09 Logging and alerting: activity log direncanakan; runtime belum diperiksa.
- A10 Exceptional conditions: kontradiksi hasil import pada F17.
- API3 Object properties: strict request dan server-computed values direncanakan.
- API4 Resource consumption: member/take dibatasi; batas hasil konversi belum lengkap, F11.
- API9 Inventory: endpoint direncanakan; kesalahan inventaris writer pada F18.
- API10 Third-party APIs: n/a, tanpa konsumsi API eksternal baru.

Limitations: Review DESIGN saja. HEAD cocok dengan commit target; working tree bersih. Tidak ada file diubah, dibuat, atau dihapus; tes, gate, browser, dan query database tidak dijalankan. Klaim legacy/produksi tidak diverifikasi ulang. CodeGraph MCP tidak tersedia; `RTK.md` tidak ditemukan. Memori dipakai sebagai petunjuk legacy; kesimpulan memakai dokumen dan kode saat ini.


## Dispositions

- F1 accepted: member RM stock and open PO cover the monthly need first, then the safety. Only the uncovered safety is converted to the anchor.
- F2 rejected with evidence: after r1 the user approved the one-way override and the member stock rule in the session (2026-10-21 11:01 WIB, reply "ook" to both assumptions). The design now records it as a user decision, not an assumption.
- F8 accepted: one table `rm_anchor_roles` with `rm_id` unique holds the anchor and the member roles, so the database enforces one role per RM. A partial unique index enforces one anchor per group.
- F11 accepted: every converted value passes the existing `MAX_BOM_MAGNITUDE` guard (`recipe-bom.utils.ts:22`); overflow returns 400.
- F12 accepted: recipes keep the anchor lines. RM_ENGINE and its history (`rm-forecast.run.shared.ts:612`) do not change. In FG_BOM only, the projection skips the anchor line of a member FG and the group path replaces it. The recipe guards, the recipe lock, and the strip script are removed.
- F15 accepted: members are paired RM. Demand and the FG stock equivalent go through the recipe multiplier of the paired RM line.
- F16 accepted: flat list with group and role columns, server sort by group, role, barcode; no indent.
- F17 accepted: AC5 now covers group save only (no import guard after F12). AC7 states the start value and the final value.
- F18 accepted: no endpoint updates `paired_fg_id` (`packages/shared/src/inventory/rm/rm.schema.ts:42`, `inventory/rm/rm.service.ts:208`). Writers are create (`rm-write.shared.ts:117`) and the backfill script. The script skips RM in a role.
- F19 accepted: group save needs regular (`is_others = false`), non-deleted RM. A later eligibility change or soft delete shows a warning badge; the row leaves planning as today.
