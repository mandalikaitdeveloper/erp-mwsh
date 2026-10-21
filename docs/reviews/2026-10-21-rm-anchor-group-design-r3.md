# DESIGN review r3 — forecast anchor groups

- Reviewed commit: `8fb39f1dfc30014bd88ca03f59aca4e60467cb1f`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Commit `8fb39f1dfc30014bd88ca03f59aca4e60467cb1f` sudah mencatat override satu arah dan mempertahankan resep untuk RM_ENGINE. AC1 benar: `562500 ÷ 256 × 5000/14000 = 784,737723… KG`. Masih ada celah scope, atribusi demand, safety, dan penanganan konfigurasi invalid.

Findings:

- id: F6
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:43
  evidence: Scope tetap mensyaratkan recipe line dalam FG ACTIVE, dengan alasan “Anchor and member RM pass them because recipes keep their lines”. Namun BR5–BR6 hanya mensyaratkan recipe line member RM; anchor pilihan baru tidak wajib ada dalam resep. Skenario: pilih anchor reguler baru, member valid, kebutuhan 232 PCS, yield 232. Group save lolos, tetapi anchor tersaring oleh `rm-planning.scope.shared.ts:144`, sehingga kebutuhan satu lembar tidak tampil.
  fix: Tambahkan eligibility khusus anchor berdasarkan anggota eligible. Jangan bergantung pada recipe line anchor. Uji anchor pilihan baru tanpa recipe line pada list, count, search, report, dan export.

- id: F19
  severity: medium
  rule: S12, E01
  path: docs/modules/forecast/anchor-group/flow.md:65
  evidence: Konfigurasi rusak hanya mendapat badge dan “keeps today's scope”. Belum ditentukan apakah perhitungan grup tetap berjalan, berhenti, atau kembali ke resep. Contoh: hapus paired-RM line tetapi pertahankan KA line. BR9 tetap mengecualikan KA line member, sementara Step E kehilangan sumber kebutuhan member. Kebutuhan anchor dapat menjadi nol. Jika anchor menjadi Others, barisnya hilang dari scope; badge pada planning row juga tidak terlihat.
  fix: Tetapkan perilaku numerik untuk setiap kondisi invalid: pasangan hilang, resep hilang, RM Others/deleted, dan FG tidak eligible. Tentukan apakah grup dinonaktifkan atau read ditolak. Tampilkan status invalid pada daftar konfigurasi, termasuk ketika baris planning hilang.

- id: F20
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:14
  evidence: Flow menghitung member RM melalui FG pasangannya. BR7 menyebut mengikuti BOM saat ini, tetapi `rm-planning.source.shared.ts:44-89` mengagregasikan semua FG pengguna RM tersebut. `paired_fg_id` tidak membatasi RM hanya dipakai FG pasangan. Contoh: FG-A pasangan member M; FG-B juga memakai M dan anchor K. Menggunakan total BOM M lalu menambahkan kebutuhan K dari FG-B menurut BR9 menghitung kontribusi FG-B dua kali. Menggunakan FG-A saja menghilangkan kebutuhan M dari FG-B pada baris member.
  fix: Tetapkan atribusi kebutuhan per FG sebelum agregasi dan pengurangan stok. Jelaskan perlakuan kebutuhan member dari FG non-pasangan. Alternatif: larang penggunaan tersebut sebagai invariant grup. Tambahkan AC dua FG berbagi member RM dan anchor.

- id: F1
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/README.md:73
  evidence: BR8 belum membatasi alokasi stok sebelum safety pada horizon efektif. Source saat ini membaca minimal dua bulan (`rm-planning.source.shared.ts:70`), sementara recommendation dapat memakai satu bulan (`rm-planning.utils.ts:29`). Skenario: horizon satu bulan, kebutuhan M1/M2 masing-masing 232, safety 232, stok member 464, yield 232. Recommendation member nol. Jika alokasi memakai seluruh source, stok habis untuk M1/M2 dan anchor mendapat safety satu lembar.
  fix: Alokasikan persediaan untuk kebutuhan dalam horizon efektif terlebih dahulu, lalu safety. Pisahkan perhitungan pembanding dua bulan. Tetapkan perilaku ketika horizon member dan anchor berbeda, lalu tambahkan AC skenario tersebut.

- id: F21
  severity: medium
  rule: T01, S12
  path: docs/modules/forecast/anchor-group/README.md:86
  evidence: AC3 menjanjikan member dan anchor need nol ketika stok FG melebihi demand horizon. Safety tetap dihitung terpisah dari histori (`recipe-bom.shared.ts:103`, `recipe-bom.utils.ts:160`). Contoh: demand 232 FG, stok FG 233, safety 232 PCS, stok/PO RM nol. Demand bulanan nol, tetapi recommendation member dan kebutuhan safety anchor tetap positif menurut BR8.
  fix: Batasi AC3 pada kebutuhan bulanan sebelum safety, atau nyatakan safety nol dalam fixture. Jika stok FG juga harus menutup safety, ubah aturan bisnis dan rumus secara eksplisit.

- id: F22
  severity: medium
  rule: D13, D14
  path: docs/modules/forecast/anchor-group/flow.md:78
  evidence: Backfill mencocokkan `UPPER(TRIM(...))`, tanpa kebijakan kandidat ambigu. Unique FG code bersifat pada nilai tersimpan (`schema.prisma:375`), sehingga `KT-A` dan `kt-a` dapat menjadi dua FG berbeda yang sama-sama cocok dengan satu RM. “Both sides are free” tidak membedakan keduanya. Memilih kandidat pertama dapat membuat pasangan salah; endpoint koreksi pasangan justru di luar scope.
  fix: Hanya apply kecocokan satu-ke-satu setelah normalisasi. Laporkan dan lewati kandidat ambigu, deleted, atau tidak eligible. Revalidasi pasangan kosong dan ketiadaan role dalam transaksi apply; jangan menimpa pasangan yang sudah berubah.

- id: F23
  severity: low
  rule: H05
  path: docs/modules/forecast/anchor-group/api.md:31
  evidence: Error table menetapkan RM deleted sebagai 404. Baris berikutnya menetapkan BR6 broken sebagai 409, padahal BR6 juga mencakup RM deleted. Implementer mendapat dua kontrak untuk input sama.
  fix: Tetapkan prioritas: missing/deleted RM → 404; RM ditemukan tetapi melanggar eligibility atau aturan grup → 409. Selaraskan AC dan route tests.

Coverage: Keenam dokumen target dibaca seluruhnya, termasuk Codebase findings, BR1–BR13, AC1–AC11, abuse cases, SOP decisions, model, bounds, delete strategy, flow, API, permission, wireframe, URL state, dan UI states. Model Prisma yang diminta, seluruh `rm-planning.*`, kedua file recipe-bom, RM routes, seluruh recommendation-settings, kontrak shared RM terkait, serta permission Forecast diperiksa. Pemeriksaan tambahan mencakup recipe update/delete, RM create/update/eligibility/delete, sumber run RM_ENGINE, Settings guard, mapper, dan service list/detail/report.

Disposisi temuan sebelumnya:

- F1 sebagian selesai: pengurangan stok terhadap safety sudah ada; batas horizon masih terbuka.
- F2 dan F7 selesai melalui keputusan pengguna tentang override satu arah.
- F3–F5 tertangani melalui perubahan scope: resep tidak diubah, konfigurasi dapat invalid setelah save; perilaku invalid masih F19.
- F6 masih terbuka.
- F8 selesai untuk invariant satu role per RM melalui unique `rm_id`.
- F9–F14 tertangani: permission, preview tersimpan, magnitude guard, pelestarian resep RM_ENGINE, label konteks produksi, dan J02 n/a.
- F15–F18 tertangani: multiplier stok FG, daftar datar, penghapusan guard import dari scope, dan koreksi inventaris writer.
- F19 sebagian selesai: eligibility saat save jelas; perilaku read invalid belum lengkap.

Cakupan keamanan:

- Idempotency: n/a; CRUD konfigurasi tidak memposting stok, uang, atau dokumen.
- Race conditions: unique role dan transaksi save diperiksa; backfill masih F22.
- N+1: primitive sumber memakai batch; implementasi grup belum tersedia.
- A01 Access control / API1 / API5 / API7: tidak ditemukan gap baru pada matriks permission; tanpa tenant atau URL outbound baru.
- A02 Misconfiguration / API8: n/a; tanpa perubahan konfigurasi runtime.
- A03 Supply chain: n/a; tanpa perubahan dependency.
- A04 Cryptography: n/a; tanpa perubahan kriptografi.
- A05 Injection: SQL sumber memakai parameter; rendering baru belum tersedia.
- A06 Insecure design / API6: ditemukan F1/F6/F19/F20/F21/F22.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: ditemukan F19/F22.
- A09 Logging and alerting: activity log direncanakan; implementasi belum tersedia.
- A10 Exceptional conditions: ditemukan F19/F23.
- API3 Object properties: strict request dan nilai hasil hitung server direncanakan.
- API4 Resource consumption: batas member, take, dan magnitude diperiksa.
- API9 Inventory: endpoint direncanakan diperiksa; konflik error F23.
- API10 Third-party APIs: n/a; tanpa konsumsi API eksternal baru.

Limitations: Review DESIGN saja. HEAD cocok dengan commit target; tracked working tree bersih. Tidak ada file diubah, dibuat, atau dihapus; tes, gate, browser, dan query database tidak dijalankan. Klaim produksi/legacy tidak diverifikasi ulang. CodeGraph MCP tidak tersedia; CLI tidak dijalankan. `RTK.md` tidak ditemukan.

## Dispositions

- F6 accepted: a valid group makes its anchor eligible when one member FG is ACTIVE, without an anchor recipe line.
- F19 accepted: an invalid group is inactive on read. Its RM follow today's path (supplier group, every recipe line). The settings list shows the status and the reasons.
- F20 accepted: new invariant BR5: a member RM appears only in the recipe of its paired FG. Group save checks it; a later break makes the group invalid (F19).
- F1 accepted: member stock and open PO cover the months of the member effective horizon, then the safety, then the later months.
- F21 accepted: AC3 covers the monthly need with safety 0.
- F22 accepted: the backfill applies only one-to-one matches and reports ambiguous, deleted, and Others candidates. It rechecks each pair in the apply transaction.
- F23 accepted: missing or deleted RM → 404; found but breaks an eligibility or group rule → 409.
