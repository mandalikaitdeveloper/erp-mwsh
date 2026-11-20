# CODE review branch r1 — sso-multi-app

Reviewed commit: ad0136e0d (diff f39047eef..ad0136e0d) · Reviewer: codex (codex-cli 0.169.0) · Model: gpt-6-luna · Effort: high · Transport: cli read-only · 4 slices (1 contract and data, 2 backend, 3 frontend, 4 docs and records)

## Slice 1

```text
Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: penyimpanan pengaturan SSO saat keadaan mati tetap menetapkan access key, bertentangan dengan BR6. Migrasi juga memakai timestamp yang bergantung pada zona waktu sesi.

Findings:
- id: F1
  severity: medium
  rule: BR6
  path: apps/api/src/modules/application/integration-client/integration-client.service.ts:414
  evidence: Saat `sso_access_permission` masih null, kode selalu menetapkan `sso:<code>:access` sebelum memproses `data.sso_enabled`. Skenario: admin menyimpan pengaturan dengan SSO tetap mati; client tetap mendapat access key dan muncul sebagai aplikasi di editor Hak Akses.
  fix: Tetapkan access key dan periksa kode reserved hanya saat `data.sso_enabled` bernilai `true`. Pertahankan key yang sudah ada saat SSO dimatikan.

- id: F2
  severity: low
  rule: D04 (conv:R010)
  path: apps/api/prisma/migrations/20261120120100_sso_drp_catalog_seed/migration.sql:6
  evidence: `updated_at` diisi dengan `now()` untuk kolom `TIMESTAMP(3)` tanpa zona waktu. Nilai yang tersimpan bergantung pada zona waktu sesi database.
  fix: Gunakan `NOW() AT TIME ZONE 'UTC'` untuk menulis timestamp dalam UTC.

Coverage: AGENTS.md; docs/modules/sso/README.md (BR6, BR18–BR30, AC9b, AC25, AC36–AC55, AB11–AB17, keputusan SOP); docs/modules/sso/ui.md, api.md, data.md, flow.md; docs/modules/rbac/README.md; plan T1–T9 dan N1–N9; backend-dev-flow rules, frontend-dev-flow rules, docs/DESIGN.md, testing-policy; checklist backend/frontend code review dan security review; migrasi skema dan seed, skema shared serta tes, tes migrasi dan arsitektur, penghapusan registry statis dan semua pemanggil tersisa; integrasi silang dengan layanan API, token OIDC, validasi Jabatan, dan editor web. OWASP: Idempotency—n/a, tidak ada mutasi stok/uang/dokumen; Race—diperiksa pada penguncian katalog, versi, dan simpan Jabatan; N+1—diperiksa pada query katalog dan daftar izin; A01/API1/API5/API7—diperiksa pada batas izin dan lingkup; A02/API8—tidak ada perubahan konfigurasi; A03—tidak ada dependensi baru; A04—tidak ada perubahan kriptografi atau penyimpanan rahasia; A05—SQL migrasi diperiksa, temuan F2; A06/API6—aturan katalog dan penyalahgunaan diperiksa; A07/API2—tidak ada perubahan autentikasi; A08—Role.permissions dan nilai claim DRP diperiksa; A09—logging perubahan katalog diperiksa; A10—jalur error diperiksa pada kontrak dan API; API3—skema request/response diperiksa; API4—batas manifest dan daftar diperiksa; API9—inventaris endpoint bukan fokus slice; API10—tidak ada API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tinjauan lintas-slice hanya memeriksa titik integrasi yang relevan; implementasi antarmuka secara menyeluruh tidak ditinjau di slice ini.```

## Slice 2

```text
Verdict: REVISE  
Summary: [Certain] Katalog mempertahankan key pensiun selama Jabatan masih memegangnya, sehingga jumlah baris per client dapat terus bertambah. Endpoint katalog dan jalur preview/apply membaca seluruh baris tanpa batas; ini melanggar batas resource S22/API4.

Findings:
- id: F1
  severity: medium
  rule: S22 / API4
  path: apps/api/src/modules/application/integration-client/sso-catalog/sso-catalog.service.ts:100
  evidence: `getSsoCatalog` memuat semua baris client tanpa `take`; `storedOf` juga membaca semua baris untuk preview/apply. Setiap katalog membatasi 200 key dalam satu manifest, tetapi apply dapat mempertahankan key lama sebagai retired selama Jabatan memegangnya. Skema Jabatan tidak membatasi jumlah permission, jadi upload berulang dapat membuat pembacaan dan respons terus membesar. [Certain]
  fix: Tetapkan batas total baris katalog yang dapat ditegakkan. Tolak apply yang melewati batas dengan error terkontrol, sambil mempertahankan key retired yang masih dipegang Jabatan.

Coverage: `branch-2.diff` dan source/test terkait katalog, `updateSso`, `permission.service`, `role.service`, serta `token.service`; SSO README, API/data/flow/UI, RBAC README/API/UI, plan N1–N9, dan migration/seed sebagai referensi lintas-slice. Dicek: lock `RBAC_GRANT` sebelum row lock, transaksi/version check, validasi key setelah lock, filter klaim terhadap katalog aktif, akhir sesi dengan prefix katalog dan access key, penghapusan referensi statis DRP/SSO setelah T9, A-8, serta seed tanpa perubahan `Role.permissions`. OWASP: Idempotency—n/a; race—tidak ditemukan selain F1 resource; N+1—tidak ditemukan; A01/API1/API5/API7—tidak ditemukan; A02/API8—tidak ditemukan; A03—n/a; A04—tidak ditemukan; A05—tidak ditemukan; A06/API6—tidak ditemukan; A07/API2—n/a untuk perubahan kredensial; A08—alur job mengikuti keputusan BR14/J02; A09—tidak ditemukan; A10—tidak ditemukan; API3—tidak ditemukan; API4—F1; API9—n/a untuk rute `/api/app/*`; API10—n/a.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi; hasil hijau yang disebutkan berasal dari orchestrator. Precondition A-8 ditinjau dari migration, tetapi kondisi data produksi tidak diverifikasi.```

## Slice 3

```text
Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: fitur salin Jabatan dapat menambahkan izin katalog yang sudah pensiun, lalu simpan ditolak backend.

Findings:
- id: F1
  severity: medium
  rule: BR29
  path: apps/web/src/features/rbac/role/use.permission-editor.ts:134
  evidence: `copyFrom` menyalin `source.permissions` langsung. Jika Jabatan sumber memegang key pensiun yang tidak dimiliki Jabatan tujuan, key itu ikut terpilih dan dapat disimpan. Backend hanya menerima key pensiun yang sudah dipegang Jabatan tujuan (`apps/api/src/modules/application/rbac/role/role.service.ts:62`), sehingga simpan berakhir dengan 422. Ini juga melanggar aturan BR29 bahwa key pensiun tidak dapat ditambahkan.
  fix: Saat menyalin, saring pilihan dengan `withoutNewRetired(initial, copied.selected, meta)`. Tambahkan tes untuk menyalin key pensiun ke Jabatan yang belum memegangnya.

Coverage: Berkas frontend dan tes yang berubah pada slice 3; layanan dan kontrak API katalog; editor izin serta validasi simpan backend; daftar izin API dan metadata `app`; penghapusan entri statis `sso`/`drp` pada T9 dan fallback helper untuk key statis; dokumen SSO README (BR6, BR18–BR30, AC9b, AC25, AC36–AC55, AB11–AB17), ui/api/data/flow; dokumen RBAC ui/api; plan T9, T12–T16, N5/N8; DESIGN, testing policy, aturan frontend/backend, checklist review dan security. Integritas: idempotency n/a untuk perubahan ini; race katalog memakai lock, versi, dan penanganan 409; N+1 tidak ditemukan pada jalur frontend dan pemeriksaan backend yang dirujuk. OWASP: A01/API1/API5/API7—tidak ditemukan pada cakupan; A02/API8—n/a, konfigurasi tidak berubah; A03—n/a, dependensi tidak berubah; A04/A07/API2—n/a, autentikasi dan kriptografi tidak berubah; A05—tidak ditemukan pada input dan rendering yang diperiksa; A06/API6—temuan F1; A08—tidak ditemukan, migration seed tidak mengubah `Role.permissions` dan mempertahankan key DRP; A09—n/a, tidak ada perubahan logging pada slice; A10—error file, 422, 409 ditangani; API3—tidak ditemukan pada kontrak yang diperiksa; API4—batas file 512 KiB dan katalog sesuai kontrak; API9—n/a untuk perubahan inventaris rute; API10—n/a, tidak ada API pihak ketiga.

Limitations: Tes, gate, dan browser visual tidak dijalankan sesuai instruksi. Saya mengandalkan bukti gate hijau dari orchestrator yang disebutkan dalam permintaan.```

## Slice 4

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Ada dua ketidaktepatan dokumentasi berseverity low pada scope DRP lama dan pemetaan AC26.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/rbac/ui.md:7
  evidence: Baris ini masih mendeskripsikan scope statis “DRP” dengan enam key. Baris berikutnya menyebut scope tersebut diganti oleh satu scope per aplikasi SSO; README SSO juga menyebut migrasi delapan key DRP.
  fix: Hapus baris scope DRP lama atau tandai sebagai riwayat. Pertahankan baris scope per aplikasi sebagai deskripsi UI saat ini.
- id: F2
  severity: low
  rule: -
  path: docs/modules/sso/README.md:339
  evidence: AC26 menguji validasi key Jabatan dan respons 422, tetapi memetakannya ke BR18, yang mengatur claim `app_permissions`. Validasi tersebut sekarang diatur BR29.
  fix: Ubah pemetaan AC26 ke BR29 dan cantumkan endpoint update Jabatan sebagai jalur pengujian.

Coverage: Diff slice 4; `docs/modules/sso/` README, API, data, flow, dan UI; dokumen RBAC, integrasi, produk, arsitektur, PRD, plan, dan Postman. Saya cocokkan manifest dengan schema `@erp/shared`, rute dan error API, batas request, katalog RBAC, serta contoh Postman. Saya periksa T9 terhadap registry dan consumer setelah penghapusan key statis; migrasi mempertahankan string `Role.permissions`, menyalin delapan key DRP, dan memeriksa prasyarat A-8 sebelum membuat indeks unik. Integritas: idempotensi n/a untuk operasi katalog; race dan N+1 tidak ditemukan dari alur lock/query serta bukti review dan test yang tersedia. OWASP: A01/API1/API5/API7 tidak ditemukan; A02/API8 tidak ditemukan; A03 n/a tanpa perubahan dependensi; A04 n/a tanpa perubahan kriptografi; A05 tidak ditemukan; A06/API6 tidak ditemukan; A07/API2 n/a tanpa perubahan autentikasi; A08 tidak ditemukan pada migrasi dan log katalog; A09 tidak ditemukan pada logging yang ditinjau; A10 tidak ditemukan; API3 dan API4 tidak ditemukan; API9 n/a karena rute baru bukan Integration API; API10 n/a tanpa pemanggilan pihak ketiga. S09/isolasi tenant n/a.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya mengandalkan bukti gate dan review sebelumnya. Saya tidak memeriksa jumlah client DRP langsung di database produksi; migrasi memiliki pemeriksaan A-8 yang menghentikan migrasi bila ada duplikat.```

## Dispositions (orchestrator: claude:opus-5.5)

- Slice 1 F1 (medium, BR6) — accepted. Checked `integration-client.service.ts:414`: the key is set before `sso_enabled` is read. Fix dispatch to be (ctx_97c15d8cd949): key and BR23 check only when SSO turns on; failing test first.
- Slice 1 F2 (low, R010) — accepted as low risk, no change. Prisma's own migration uses `DEFAULT CURRENT_TIMESTAMP` for the same `TIMESTAMP(3)` columns (folder 1, `created_at`); the database session time zone of the deploy decides both alike. The migration is applied on the track databases, and D01 forbids an edit of an applied migration.
- Slice 2 F1 (medium, S22/API4) — accepted with a rule change. User decision Q36 (2026-11-20): the stored catalog holds at most 1000 rows; an apply over it gets 422 with the held retired keys; every catalog read has a hard limit. BR25 and AC56 updated (69117ea22). Fix dispatch to be (ctx_97c15d8cd949). Lesson L201 covers the class (hard take on every list read); this read was missed by the be fix of r1 because the dispatch named only the permission list.
- Slice 3 F1 (medium, BR29) — accepted. Checked `use.permission-editor.ts:134` copies `source.permissions` as is, and `role.service.ts:62` refuses a new retired key. Fix dispatch to fe (ctx_e45122a3b925).
- Slice 4 F1 (low) — accepted, fixed in 69117ea22: the old static "DRP" scope row of `docs/modules/rbac/ui.md` is marked history.
- Slice 4 F2 (low) — accepted, fixed in 69117ea22: AC26 maps to BR29.
