# DESIGN review r1 — forecast anchor groups

- Reviewed commit: `04bcaf46a31d2fc4ec594d70a037ef7e8aef4d01`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain pada commit `04bcaf46a31d2fc4ec594d70a037ef7e8aef4d01` masih memiliki celah perhitungan, integritas, dan kontrak. AC1 benar: `562500 ÷ 256 = 2197,265625` lembar, lalu `× 5000/14000 = 784,737723… KG`.

Findings:

- id: F1
  severity: high
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:14
  evidence: Anchor dihitung dari demand member sebelum pengurangan stok dan Open PO RM member. Pengurangan baru terjadi pada cabang `calculatePlanning`. Skenario: demand 232 PCS, yield 232, stok FG nol, stok RM member 232 PCS, safety nol. Rekomendasi member nol, tetapi anchor tetap membutuhkan satu lembar.
  fix: Tetapkan apakah stok dan Open PO RM member dapat memenuhi demand tersebut. Jika ya, alokasikan secara kronologis sebelum konversi ke anchor. Tambahkan AC dengan stok RM member positif.

- id: F2
  severity: high
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:40
  evidence: Cascade membagikan seluruh override anchor kepada member. Namun BR7 juga menambahkan demand non-member. Contoh: member 60 lembar, non-member 40 lembar, override total 100 lembar. Cascade membuat member menjadi 100 lembar. Ketika override member disimpan dan BR11 menghapus override anchor, total berubah menjadi 140 lembar.
  fix: Definisikan bagian override yang mencakup demand non-member. Tentukan perlakuan ketika override lebih kecil daripada kebutuhan non-member. Uji konsistensi setelah edit member dan reset.

- id: F3
  severity: high
  rule: D12, D14
  path: docs/modules/forecast/anchor-group/flow.md:54
  evidence: Configuration save hanya menyebut transaksi, tanpa lock bersama penulis resep. Group save dapat membaca resep tanpa KA, sementara recipe save membaca FG yang belum menjadi member. Keduanya kemudian commit dan melanggar BR6. Resep saat ini mengunci FG di `apps/api/src/modules/application/forecast/recipe/recipe.service.ts:177`; desain tidak menetapkan partisipasi group save pada lock tersebut.
  fix: Dokumentasikan lock bersama dan urutannya untuk konfigurasi, resep, dan cascade override. Revalidasi setelah lock diperoleh. Sertakan skenario race konfigurasi versus resep dan konfigurasi versus override.

- id: F4
  severity: medium
  rule: D13, T11
  path: docs/modules/forecast/anchor-group/api.md:25
  evidence: Perubahan guard hanya menyebut `PUT /recipe/:fg_slug` dan recipe service. Import mempunyai penulis terpisah, `apps/api/src/modules/application/forecast/recipe/import/bulk/bulk.upsert.ts:48`, yang menulis recipe items langsung. Import append dapat memasukkan kembali anchor RM setelah grup tersimpan.
  fix: Cantumkan import bulk sebagai caller terdampak dalam Codebase findings. Terapkan BR6 pada transaksi apply import, termasuk preview lama yang dieksekusi setelah konfigurasi berubah.

- id: F5
  severity: medium
  rule: D13, S12
  path: docs/modules/forecast/anchor-group/README.md:69
  evidence: BR9 membagi override dengan “its recipe qty”. Group save hanya mensyaratkan paired RM tersedia. `paired_fg_id` menjamin hubungan unik, bukan keberadaan atau rasio recipe item. Resep dapat dihapus melalui `recipe.service.ts:233`. Member tetap valid menurut desain, tetapi pembagi tidak tersedia. `use_size_calc` juga tidak tercakup dalam rumus pembagian.
  fix: Tetapkan invariant konversi FG–paired RM: rasio tetap 1:1 atau multiplier resep yang didefinisikan lengkap. Tentukan guard pada group save, edit/hapus resep, dan perubahan pasangan.

- id: F6
  severity: medium
  rule: -
  path: docs/modules/forecast/anchor-group/flow.md:62
  evidence: Integrasi scope hanya menjelaskan perubahan `resolvePlanningGroup`. Scope aktual memakai SQL `preferred_group` dan mensyaratkan RM muncul dalam resep FG aktif (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:112` dan `:143`). Setelah BR6 menghapus seluruh recipe line anchor, anchor yang hanya dipakai member akan tersaring sebelum klasifikasi.
  fix: Dokumentasikan perubahan eligibility dan SQL grouping, termasuk count, pagination, sorting, detail, serta report. Tambahkan AC: anchor tanpa recipe line tetap muncul dan menerima demand dari member.

- id: F7
  severity: medium
  rule: D13, D14
  path: docs/modules/forecast/anchor-group/README.md:73
  evidence: BR13 menerapkan perubahan grup pada setiap read, sementara override anchor dan member tetap tersimpan. Contoh: cascade 100 lembar menghasilkan 23.200 PCS pada yield 232. Yield diubah menjadi 464; override member kini setara 50 lembar, tetapi override anchor masih 100 lembar. Penghapusan member/grup juga tidak menetapkan nasib override hasil cascade.
  fix: Tetapkan kebijakan perubahan konfigurasi ketika override tersedia: tolak sampai reset, atau rekonsiliasi secara atomik dengan provenance yang jelas. Bedakan override manual dari hasil cascade dan lindungi periode FINALIZED.

- id: F8
  severity: medium
  rule: D13
  path: docs/modules/forecast/anchor-group/data.md:40
  evidence: Unique anchor RM dan member FG tidak melarang RM memegang dua peran. Grup A dapat memakai RM-X sebagai anchor dan FG-Y dengan paired RM-Y. Grup B dapat memakai RM-Y sebagai anchor dan FG-X dengan paired RM-X. Kedua grup memenuhi BR1/BR2/BR6, tetapi RM-X dan RM-Y menjadi ANCHOR sekaligus MEMBER; response hanya menyediakan satu role.
  fix: Larang tumpang tindih peran anchor dan paired RM member, termasuk self-reference, jika perencanaan bertingkat bukan scope. Tetapkan enforcement yang aman terhadap create paralel.

- id: F9
  severity: medium
  rule: S01, FS01
  path: docs/modules/forecast/anchor-group/ui.md:9
  evidence: Settings dijanjikan dapat dibuka dengan `forecast:rm:read` atau `forecast:read`. Guard aktual dan sidebar hanya menerima `forecast:read` (`apps/web/src/app/(application)/forecast/settings.tsx:11`; `apps/web/src/components/layout/sidebar.config.ts:647`). Sebaliknya, pengguna `forecast:read` yang diizinkan desain akan mendapat 403 dari preview, karena `api.md:15` hanya menerima `forecast:rm:read`.
  fix: Selaraskan matriks permission untuk route, sidebar, section, kontrol, dan preview. Catat perubahan guard sebagai scope desain. Tambahkan AC bagi pengguna non-system dengan masing-masing read key secara terpisah.

- id: F10
  severity: medium
  rule: H01, H03, FD09
  path: docs/modules/forecast/anchor-group/api.md:15
  evidence: Preview GET tidak mendefinisikan input group, periode, atau konfigurasi sementara. Form menampilkan preview sebelum Simpan (`ui.md:32`), tetapi tidak ada kontrak yang membawa perubahan yield, conversion, atau usage yang belum tersimpan. Implementer dapat menghitung konfigurasi tersimpan atau nilai form; hasil berbeda.
  fix: Tetapkan preview untuk konfigurasi tersimpan atau draft form. Dokumentasikan request/query, periode, satuan response, dan perlakuan override. Pastikan preview tidak menyimpan konfigurasi.

- id: F11
  severity: medium
  rule: D07, S12, S22
  path: docs/modules/forecast/anchor-group/data.md:40
  evidence: Desain menetapkan positivity, tetapi tidak menetapkan precision, scale, rounding cascade, batas member, atau batas hasil perkalian. `RMNeedOverride.quantity` hanya memiliki dua desimal (`apps/api/prisma/schema.prisma:1638`). Contoh conversion 3 KG/unit, yield 1, override 1 KG menghasilkan member override 0,333… PCS; penyimpanan 0,33 menghasilkan konversi balik 0,99 KG. AB6 juga meminta penolakan “above the bound”, tetapi bound tidak didefinisikan.
  fix: Tetapkan precision/scale, batas input dan array, pengecekan overflow, serta aturan pembulatan dan residual cascade. Perjelas AC5 dengan input API dalam KG dan hasil tersimpan yang diharapkan.

- id: F12
  severity: medium
  rule: H06
  path: docs/modules/forecast/anchor-group/README.md:26
  evidence: Desain memakai FG net demand tanpa menetapkan perilaku ketika FG Forecast tidak aktif. Kode memiliki dua mode: `FG_BOM` dan `RM_ENGINE`; pemilihannya berada di `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:578`. Pada mode kedua, monthly source berasal dari RM forecast tersimpan. Belum jelas apakah anchor mengabaikan mode, memakai engine, atau dinonaktifkan.
  fix: Tetapkan scope anchor group pada kedua mode. Nyatakan perilaku ketika mode berganti dan tambahkan AC yang menjaga RM engine di luar scope perubahan.

- id: F13
  severity: low
  rule: -
  path: docs/modules/forecast/anchor-group/README.md:25
  evidence: Klaim jumlah RM/FG, stok, serta recipe yield produksi tidak mempunyai path laporan, query, atau artefak sumber. `data.md:74` juga menyebut angka fixture tanpa bukti yang dapat dibaca reviewer.
  fix: Tambahkan referensi laporan tersanitasi atau sumber query beserta filter, periode, dan waktu pengambilan. Bedakan fakta terverifikasi dari catatan penulis.

- id: F14
  severity: low
  rule: J02
  path: docs/modules/forecast/anchor-group/README.md:106
  evidence: SOP decisions memakai J02 untuk keputusan “Direct call, no queue”. J02 mengatur enqueue setelah commit, bukan pemilihan sinkron versus worker. Alasan “bounded by group size” juga belum mempunyai batas ukuran grup.
  fix: Tandai J02 tidak berlaku karena tidak ada enqueue. Catat keputusan sinkron dengan batas anggota dan biaya request yang eksplisit.

Coverage: Keenam dokumen target dibaca seluruhnya; purpose, Codebase findings, scope, BR1–BR13, AC1–AC7, abuse cases, SOP decisions, model, enum, delete strategy, flow, API, permission, wireframe, URL state, dan UI states diperiksa. Kode diperiksa: model Prisma yang diminta; seluruh `rm-planning.*`; BOM projection/conversion; RM routes; recommendation-settings; shared RM production schemas; permission registry. Pemeriksaan tambahan mencakup recipe save/delete/import, pemilihan source mode, Settings guard, service, page, dan sidebar. Katalog backend/frontend, checklist review/security/auth, serta `docs/DESIGN.md` diterapkan. Idempotency: tidak berlaku pada CRUD konfigurasi tanpa posting stok/uang/dokumen. Race: ditemukan F3/F8. N+1: primitive sumber memakai batch; implementasi baru belum tersedia. Access control/API1/API5/API7: F9; tanpa tenant atau URL outbound baru. Insecure design/data integrity/API3: F1–F8/F11/F12. Resource consumption/API4: F11. Kontrak/error/API9: F10. Supply chain, cryptography, authentication, injection, transport configuration, logging runtime, dan konsumsi API eksternal: tidak ada perubahan implementasi baru untuk diverifikasi.

Limitations: Review DESIGN saja; bukan persetujuan implementasi. Tes, gate, browser, dan query database tidak dijalankan. Klaim legacy/produksi tidak diverifikasi ulang. `RTK.md` tidak ditemukan; CodeGraph MCP tidak tersedia. HEAD cocok dengan commit target; working tree bersih sebelum dan sesudah review. Tidak ada file diubah, dibuat, atau dihapus.



## Dispositions

- F1 accepted: anchor demand must follow member RM net need (after member RM stock and open PO). Open question to the user on the cascade definition.
- F2 accepted: the anchor override must subtract non-member demand before the share split.
- F3 accepted: config saves take one transaction advisory lock and lock member FG rows `FOR UPDATE` in id order, the lock that recipe save takes (`recipe.service.ts:175-179`).
- F4 accepted: the import apply locks FG `FOR UPDATE` (`recipe/import/bulk/bulk.upsert.ts:55-60`) and gets the same BR6 guard.
- F5 accepted: yield is redefined in member paired-RM units, so no division by recipe qty; recipe writers must keep the paired RM line of a member FG.
- F6 accepted: the scope SQL (`rm-planning.scope.shared.ts:111,132,145`) needs a role CTE and an eligibility branch for anchors.
- F7 accepted: config change is refused while open overrides exist on the anchor or its members.
- F8 accepted: no RM may be an anchor and a member paired RM; enforced under the advisory lock.
- F9 accepted: settings route guard is `forecast:read` (`apps/web/src/app/(application)/forecast/settings.tsx:11`); align the matrix.
- F10 accepted: preview runs on the saved group only (`GET /:id/preview`).
- F11 accepted: define precision, bounds, member cap, and rounding.
- F12 accepted: anchor groups apply in FG_BOM mode only; RM_ENGINE unchanged.
- F13 accepted (low): production numbers come from an author read-only probe; label them as such.
- F14 accepted (low): J02 is n/a; record the synchronous decision with the member cap.
