# Review: po-discount — CODE branch r1

- Reviewed commit: `3bc4488abfebd812709044ed303294be54dbcfa1` (branch `bugfix/po-discount-deduction`, base `94d93237`)
- Diff: `git diff 94d93237..3bc4488a`, 87 files. Four slices of at most 30 files (`.agents/prompt-review.md` rule 8),
  one new read-only session per slice: A production backend and contract (10 files; the four frozen copies in
  `compat-pre-discount/` were named, not pasted), B backend and contract tests (14), C frontend production code (19),
  D frontend tests (17). Docs, plan, and review records were context, not a slice.
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `medium`, read-only (`codex exec -s read-only`)
- Builders: Claude Code (`claude:opus` contract and be, `claude:sonnet` fe, the orchestrator for T13)
- Round verdict: REVISE (A REVISE, B REVISE, C REVISE, D APPROVED)

## Reviewer reply — slice A

Verdict: REVISE  
Summary: **[Certain]** Ada satu temuan medium: pembuatan draft PO dengan diskon tidak memakai idempotency key. Migrasi mempertahankan aturan trigger yang ada dan tidak mengubah atau menghapus baris.

Findings:
- id: F1
  severity: medium
  rule: S11, T08
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1479; packages/shared/src/purchase/po/po.schema.ts:169
  evidence: `createDraft` membuat dokumen PO baru, tetapi request schema tidak memiliki `idempotency_key`. Skenario: POST draft berisi diskon berhasil disimpan, respons hilang, lalu klien mengulang request → dua draft PO dibuat dengan nilai dan diskon yang sama.
  fix: Tambahkan `idempotency_key` ke request. Simpan scope, key, dan hash payload dengan constraint unik dalam transaksi yang membuat PO. Untuk replay, kembalikan hasil pertama; tolak payload berbeda dengan 409.

Coverage: Berkas yang dibaca mencakup `AGENTS.md`, `CLAUDE.md`, konteks produk, seluruh diff 450 baris, empat dokumen modul, seluruh plan, berkas produksi yang berubah, jalur writer PO, dan tes kalkulasi, writer, lifecycle, route, migration, serta shared schema. Aturan yang diperiksa mencakup katalog backend, OWASP, backend code review, backend security review, backend auth, dan backend database.

### Coverage (owasp.md)
- Idempotency: found: `createDraft` menerima pembuatan dokumen PO tanpa key; lihat F1. Submit dan keputusan approval memakai replay key, tetapi itu tidak menutup duplikasi saat membuat draft.
- Race conditions: not found: pemeriksaan PO lock, version guard, trigger tertunda, serta tes held-lock untuk perubahan subtotal dan penambahan diskon.
- N+1: not found: kalkulasi dan mapper tidak menjalankan query per baris; seed membaca kategori dalam satu query dan memproses daftar seed yang tetap.
- A01 Access control / API1 / API5 / API7: not found: route auth matrix dan tes 401/403 diperiksa; tidak ada URL dari pengguna yang di-fetch. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found: perubahan tidak menambah route, body besar, CORS, atau konfigurasi keamanan.
- A03 Supply chain: n/a: tidak ada dependensi yang berubah.
- A04 Cryptography: n/a: tidak ada perubahan secret, token, password, atau enkripsi.
- A05 Injection: not found: SQL migrasi memakai nama tetap; query layanan menggunakan tagged template. Tidak ada log, header, ekspor, atau print baru.
- A06 Insecure design / API6: found: F1 melanggar kebutuhan idempotency S11 untuk pembuatan dokumen.
- A07 Authentication / API2: not found: route PO tetap memakai autentikasi dan tes auth; tidak ada perubahan autentikasi.
- A08 Data integrity: not found: migrasi tidak mengubah atau menghapus baris; trigger lama dipertahankan dan diperluas untuk subtotal.
- A09 Logging and alerting: not found: tidak ada perubahan logging atau data sensitif; aturan alerting tidak ditentukan dalam katalog.
- A10 Exceptional conditions: not found: kalkulasi diskon melempar `ValidationError` berkode stabil; kegagalan migrasi dan constraint tidak ditelan.
- API3 Object properties: not found: request tidak menerima total atau snapshot sebagai sumber otoritatif; server menghitung total dan memetakan DTO.
- API4 Resource consumption: not found: charge array dibatasi 20; migrasi melakukan validasi CHECK pada tabel yang ada, tetapi ukuran tabel dan durasi lock produksi tidak tersedia untuk diverifikasi.
- API9 Inventory: n/a: tidak ada route atau endpoint integrasi baru.
- API10 Third-party APIs: n/a: tidak ada panggilan API pihak ketiga yang berubah.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya mengandalkan bukti orchestrator yang Anda berikan untuk commit parent; pemeriksaan lock produksi memerlukan ukuran tabel dan observasi basis data produksi.
## Reviewer reply — slice B

Verdict: REVISE

Summary: [Certain] Tes menutup AC1–AC13, AC18–AC31, dan AB1–AB6 pada slice ini, dengan satu celah otorisasi dan satu celah cakupan abuse. Assertion `toMatchObject` tetap aman karena tes kontrak baru memeriksa daftar kode secara tepat.

Findings:
- id: F1
  severity: medium
  rule: T02
  path: [po.discount.routes.test.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-po-discount/apps/api/src/test/purchase/po/po.discount.routes.test.ts:72)
  evidence: Tes PATCH `/financials` memeriksa 403 untuk token tanpa izin. Tes tanpa token hanya menguji POST `/`; matriks otorisasi yang ada juga tidak mencakup PATCH `/financials`.
  fix: Tambahkan tes PATCH `/financials` tanpa token dan tegaskan status 401.
- id: F2
  severity: low
  rule: T11
  path: [po.discount.routes.test.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-po-discount/apps/api/src/test/purchase/po/po.discount.routes.test.ts:91)
  evidence: AB2 menyatakan seluruh writer membuang field charge yang ditamper. Tes route mencakup create, replace, dan financials; amend tercakup di [amend.discount.test.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-po-discount/apps/api/src/test/purchase/po/amend/amend.discount.test.ts), tetapi hanya melalui service dengan input normal.
  fix: Tambahkan tes route amend dengan `treatment`, `billed_by`, dan `amount` palsu, lalu tegaskan snapshot dan total tersimpan tetap berasal dari server.

Coverage:

### Coverage (owasp.md)
- Idempotency: not found: slice tes ini tidak menambah idempotency replay atau conflict; tidak ada endpoint idempotency baru dalam slice.
- Race conditions: not found: AB6 memakai transaksi pemegang `FOR UPDATE`, menunggu penulis financials, lalu menguji diskon 800.000 terhadap subtotal 500.000.
- N+1: not found: telaah `resolveChargeCategories` dan kalkulasi memakai query batch serta operasi atas array; tes detail tidak memeriksa jumlah query (gap T09).
- A01 Access control / API1 / API5 / API7: found: F1 adalah tes 401 yang hilang untuk financials; tidak ada perubahan scope, identitas, atau URL fetch pada slice.
- A02 Misconfiguration / API8: n/a: slice hanya berisi tes backend dan kontrak; tidak mengubah konfigurasi server atau rute.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: n/a: slice tidak mengubah autentikasi, secret, atau penyimpanan kredensial.
- A05 Injection: not found: SQL migrasi terparameterisasi; tidak ada input pengguna untuk log, header, redirect, atau HTML pada tes yang ditinjau.
- A06 Insecure design / API6: found: F2 adalah cakupan tes abuse AB2 yang belum mencakup amend; tes jumlah uang menguji batas subtotal, pembulatan, IDR, dan payable.
- A07 Authentication / API2: found: F1; tes kategori memeriksa 401 dan 403, sedangkan financials hanya memeriksa 403.
- A08 Data integrity: not found: tes memeriksa perubahan state gagal, checksum migrasi, constraint DB, serta race held-lock; tidak ada tabel history baru.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: tes memeriksa kode error stabil, status, rollback, dan constraint untuk jalur gagal yang ditambahkan.
- API3 Object properties: not found: tes memeriksa field charge palsu pada create, replace, dan financials; amend masih kurang, tercatat pada F2.
- API4 Resource consumption: n/a: slice tidak menambahkan rute, array, pencarian, atau pemrosesan berbiaya baru.
- API9 Inventory: n/a: slice ini tidak mengubah daftar rute atau koleksi API.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API eksternal.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Penilaian mengikuti pembacaan penuh diff dan berkas terkait; hasil verifikasi orchestrator yang diberikan berasal dari parent commit, dengan hanya ledger berubah setelahnya.
## Reviewer reply — slice C

Verdict: REVISE  
Summary: [Certain] Pratinjau termin pada editor PO memakai total kas keluar, sementara aturan menetapkan basisnya tagihan supplier. Dengan diskon Rp100.000 dan biaya pihak ketiga Rp50.000 atas barang Rp1.000.000, pratinjau 100% menunjukkan Rp950.000, tetapi tagihan supplier adalah Rp900.000.

Findings:
- id: F1
  severity: medium
  rule: BR11, FD09
  path: apps/web/src/features/purchase/po/components/form/po-editor.tsx:371
  evidence: `POPaymentTermsEditor` menerima `grandTotal`, yang berasal dari `chargePreview.total`. Untuk subtotal Rp1.000.000, diskon Rp100.000, dan biaya pihak ketiga Rp50.000, total kas keluar Rp950.000, sedangkan supplier payable Rp900.000. Termin 100% karena itu tampil sebagai Rp950.000 walaupun basis termin yang ditetapkan BR11 adalah Rp900.000.
  fix: Kirim `chargePreview.supplierPayable` ke `POPaymentTermsEditor` sebagai basis nominal termin.

Coverage: Seluruh 19 file produksi dalam `/tmp/po-discount/branch-C.diff` telah dibaca, beserta README, data, API, UI, plan, katalog frontend, desain, checklist review, dan bukti keamanan. Rumus browser dibandingkan dengan `purchase-order.shared.ts` untuk BR2–BR8: rumus subtotal, persentase, agregat, dan batas IDR per urutan cocok. Amend mempertahankan pasangan snapshot saat `charges` tidak dikirim; builder payload hanya mengirim label, tipe biaya, slug kategori, serta nilai. Tidak mengirim `treatment`, `billed_by`, atau total.

### Coverage (owasp.md)
- Idempotency: n/a — mutation pada slice tidak memiliki `idempotency_key` di kontraknya; FS10 tidak menuntut kunci untuk mutation ini.
- Race conditions: not found — pratinjau tidak mengubah data; backend memakai penguncian PO dan tes race tercatat pada bukti verifikasi yang diberikan.
- N+1: not found — selector memakai query cache; tidak ada panggilan API per baris.
- A01 Access control / API1 / API5 / API7: not found — tidak ada route atau guard baru; bukti keamanan menyatakan lapisan UI tetap ada. Tenant n/a menurut S09; tidak ada fetch URL dari pengguna.
- A02 Misconfiguration / API8: n/a — konfigurasi transport, CORS, dan header tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — token, secret, dan kriptografi tidak berubah.
- A05 Injection: not found — nilai interpolasi cetak melewati `escapeHtml`; tidak ada SQL atau log baru.
- A06 Insecure design / API6: found — F1 menunjukkan nominal termin pratinjau berbeda dari basis supplier payable BR11.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — payload tidak membawa total sebagai otoritas; server menghitung nilai tersimpan.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — galat diskon menampilkan pesan tetap dalam Bahasa Indonesia.
- API3 Object properties: not found — builder amend menyaring pasangan dan total; kontrak server tetap menjadi otoritas.
- API4 Resource consumption: not found — tidak ada input list, loop panggilan, atau batas sumber daya baru.
- API9 Inventory: n/a — tidak ada route publik atau inventaris API berubah.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya mengandalkan bukti verifikasi orchestrator yang diberikan. Tes yang berubah berada di luar diff slice ini.
## Reviewer reply — slice D

Verdict: APPROVED  
Summary: [Certain] Saya membaca seluruh 818 baris diff dan semua 17 file test yang berubah. Pengujian memberi bukti bermakna untuk AC15–AC17 dan BR2–BR8; AC25 tercakup oleh tes kompatibilitas schema bersama, dan payload amend dibentuk tanpa treatment, billed_by, atau total.

Findings:
- none

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh README/data/api/ui PO discount, dan seluruh plan. Membaca semua 17 file test pada slice, termasuk kedua bagian file yang melebihi 120 baris. Membandingkan `po-charge-scope.ts`, `po-amend-calc.ts`, `po-charge-preview.ts`, `po-discount.ts`, `amend-form.ts`, `po-amend-payload.ts`, dan rumus server di `purchase-order.shared.ts`. Tes mencakup angka AC1–AC4, perlakuan label, preview amend BR8/BR9, serta cap IDR BR6: subtotal Rp0,03 pada kurs 2,5 menghasilkan potongan IDR Rp0,03, Rp0,03, Rp0,02 dan total nol. Tes `packages/shared/src/purchase/po/po.discount.schema.test.ts` mencakup AC25. Assertion payload draft membandingkan body secara tepat; builder amend hanya memetakan field request yang diizinkan. Tidak ada perubahan route atau permission dalam slice, sehingga tes 401/403 tidak berlaku.

### Coverage (owasp.md)
- Idempotency: n/a — slice mengubah tes dan preview, bukan alur POST baru atau lifecycle idempotency key.
- Race conditions: n/a — tidak ada writer atau operasi state yang diubah dalam slice; isu race berada di layanan backend.
- N+1: not found — tes dan helper preview yang dibaca tidak menambah query atau panggilan API per baris.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route, guard, scope, redirect, atau fetch URL pengguna yang berubah.
- A02 Misconfiguration / API8: n/a — tidak ada konfigurasi server atau header keamanan yang berubah.
- A03 Supply chain: n/a — tidak ada dependency yang berubah.
- A04 Cryptography: n/a — tidak ada autentikasi, token, atau rahasia yang berubah.
- A05 Injection: not found — tes print memeriksa escaping `Diskon <promo>`; slice tidak mengubah kode render.
- A06 Insecure design / API6: not found — tes memeriksa rumus potongan dan payload draft; total browser tetap preview, bukan nilai simpan.
- A07 Authentication / API2: n/a — tidak ada autentikasi atau refresh session yang berubah.
- A08 Data integrity: not found — tes mencakup snapshot saat amend tanpa charges dan pasangan master saat charges ditulis; tidak ada writer database dalam slice.
- A09 Logging and alerting: n/a — tidak ada logging atau alert yang berubah.
- A10 Exceptional conditions: not found — tes memeriksa pesan untuk error 422 diskon melebihi subtotal.
- API3 Object properties: not found — tes payload draft memeriksa body persis tanpa treatment, billed_by, atau total; builder amend memetakan payload dari field allowlist.
- API4 Resource consumption: n/a — tidak ada input cap atau jalur konsumsi resource yang berubah.
- API9 Inventory: n/a — tidak ada route atau inventaris endpoint yang berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga yang berubah.

Limitations: Saya tidak menjalankan tes, gate, atau browser sesuai instruksi. Hasil verifikasi yang diberikan dari orchestrator mencatat gate dan suite lulus pada commit ini; saya mengandalkannya sebagai bukti eksekusi.

## Dispositions

- A-F1 (medium, S11): rejected for this change, with evidence. The finding is correct about the code, but the code is
  not part of this change: `git diff 94d93237..3bc4488a -- apps/api/src/modules/application/purchase/po/po.service.ts`
  is empty, and `RequestPurchaseOrderSchema` (`packages/shared/src/purchase/po/po.schema.ts:169`) has the same fields on
  `94d93237`. Draft create had no `idempotency_key` before this branch, with or without a discount. The approved design
  of the PO module gives a key to submit and approve only (`docs/modules/purchase/wo-single-approval/README.md` BR13,
  H06). A new required request field is a breaking contract change with a migration (H06, flow §2): it needs its own
  design and the user's decision. Follow-up: reported to the user and listed in the PR body.
- B-F1 (medium, T02): accepted. `po.routes.test.ts:212-219` has a 401 matrix, but no row for PATCH `/financials`, and
  `po.discount.routes.test.ts` tests only 403 there. Fix dispatch to the be owner: a 401 test for PATCH `/financials`.
- B-F2 (low, T11): accepted. Fix dispatch to the be owner: a route test for amend with tampered `treatment`,
  `billed_by`, and `amount` inside a charge; the stored snapshot and totals come from the server.
- C-F1 (medium, BR11, FD09): accepted. The term preview used the grand total before this branch too
  (`94d93237:apps/web/src/features/purchase/po/components/form/po-editor.tsx:362`), so the defect is older than the
  discount. It is fixed here because the supplier payable preview now exists in the same component and README BR11 and
  BR12 state the preview formula. Fix dispatch to the fe owner: pass the supplier payable to `POPaymentTermsEditor`,
  with a failing test first. Stored term amounts were never wrong: the server computes them.
- D: no finding.
