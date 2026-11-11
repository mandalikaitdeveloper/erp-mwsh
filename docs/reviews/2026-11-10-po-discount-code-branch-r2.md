# Review: po-discount — CODE branch r2

- Reviewed commit: `7d95852ea9370765175f8da12e35f819b669be72` (branch `bugfix/po-discount-deduction`, base `94d93237`)
- Diff: `git diff 94d93237..7d95852e` in four slices (A 10 files, B 14, C 20, D 18), plus the fix diff `3bc4488a..7d95852e`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `medium`, read-only, one new session per slice
- Round verdict: not approved (A BLOCKED after a partial read, B APPROVED, C REVISE with one low finding, D APPROVED)

## Reviewer reply — slice A

Verdict: BLOCKED  
Summary: **[Certain]** Saya belum menyelesaikan pemeriksaan yang diminta. Saya membaca seluruh diff slice A serta konteks awal, disposisi round 1, README modul, data.md, dan sebagian plan; saya belum membuka semua berkas target, rule catalog, jalur writer, tes, diff perbaikan, atau frozen copies.

Findings:
- none

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, seluruh 450 baris `/tmp/po-discount/branch2-A.diff`, disposisi round 1, `docs/modules/purchase/po-discount/README.md`, `data.md`, dan bagian awal plan.

Limitations: Belum memeriksa semua berkas changed/new dan tes, BR1–BR11a pada setiap writer, rule catalog dan checklist OWASP, frozen copies, serta fix round 2. Karena pemeriksaan slice belum lengkap, verdict belum menilai branch.
## Reviewer reply — slice B

Verdict: APPROVED  
Summary: **[Certain]** Perbaikan putaran kedua menutup temuan 401 pada PATCH `/financials` dan uji tampering amend. Ada satu celah cakupan abuse berseverity rendah; tidak ada temuan high atau medium yang terbuka.

Findings:
- id: F1
  severity: low
  rule: T11
  path: apps/api/src/test/purchase/po/po.discount.routes.test.ts:134
  evidence: Uji amend mengirim `treatment`, `billed_by`, `amount`, dan `amount_idr` palsu, lalu memeriksa snapshot serta total tersimpan. Uji itu tidak mengirim `total_amount` palsu, padahal AB2 mencakup total pada setiap writer.
  fix: Sertakan `total_amount` palsu pada request amend dan tegaskan perilakunya sesuai AB2, beserta total tersimpan hasil perhitungan server.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, dokumen modul README/data/API/UI, seluruh plan, catatan review putaran pertama dan disposisinya, seluruh diff slice 1.505 baris, diff perbaikan putaran kedua, dan 14 berkas slice. Memeriksa AC1–AC14, AC18–AC31, AB1–AB6, perubahan assertion `toEqual` menjadi `toMatchObject`, aturan T01–T11, serta berkas produksi yang dipanggil tes. Perhitungan uang diperiksa dengan angka konkret; uji race memakai held lock. N+1 ditinjau pada list/detail; query coverage dan material terkait dibaca secara batch.

### Coverage (owasp.md)
- Idempotency: not found: slice ini menambah tes, bukan endpoint atau writer idempotency baru.
- Race conditions: not found: tes held-lock menahan baris PO, mengubah subtotal, lalu memastikan financials menolak diskon yang melampaui subtotal terbaru.
- N+1: not found: list memakai query batch dan detail memakai `include` serta query batch; tidak ada query per baris. Jumlah query tidak diuji.
- A01 Access control / API1 / API5 / API7: not found: tes route master dan PO mencakup 401/403 untuk jalur relevan; tenant n/a menurut S09; tidak ada fetch URL pengguna.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi atau rute produksi.
- A03 Supply chain: n/a: tidak ada dependensi berubah.
- A04 Cryptography: n/a: tidak ada token, secret, atau kriptografi berubah.
- A05 Injection: not found: SQL migrasi memakai nama tetap; query test memakai parameter; tidak ada input untuk log, header, atau HTML.
- A06 Insecure design / API6: found: F1 mencatat cakupan uji AB2 yang belum menguji total palsu pada amend.
- A07 Authentication / API2: not found: tes financials PATCH tanpa token ditambahkan; tes kategori mencakup 401/403.
- A08 Data integrity: not found: tes mencakup constraint, rollback, checksum migrasi, snapshot amend, dan race subtotal.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: tes memeriksa kode error, status, rollback, dan constraint pada jalur gagal.
- API3 Object properties: found: F1; request amend belum menguji `total_amount` palsu.
- API4 Resource consumption: n/a: slice tidak menambah input atau pemrosesan berbiaya.
- API9 Inventory: n/a: tidak ada endpoint atau inventaris API berubah.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga berubah.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Hasil verifikasi setelah perbaikan berasal dari bukti orchestrator yang diberikan.
## Reviewer reply — slice C

Verdict: REVISE  
Summary: **[Certain]** Fix ronde pertama menutup temuan BR11: pratinjau termin kini memakai tagihan supplier. **[Likely]** Masih ada perbedaan pratinjau amend saat kategori diskon yang sudah dipakai PO menjadi nonaktif dan perlakuannya berubah.

Findings:
- id: F1
  severity: low
  rule: BR8, FD09
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:45
  evidence: `masters` berasal dari `useChargeCategorySelector()` tanpa `extraOptions`, yang hanya memuat kategori aktif. Skenario: PO menyimpan snapshot `DISCOUNT`; kategori itu kemudian dinonaktifkan dan master diubah menjadi `LANDED_COST`/`THIRD_PARTY`. Saat pengguna mengubah nominal biaya, `previewAmendCharges` melihat snapshot lama karena master tidak ada. Pratinjau tetap mengurangi diskon dari supplier payable, sedangkan server menerapkan pasangan master menurut BR8. Akibatnya ringkasan dan termin sebelum simpan dapat berbeda dari hasil server.
  fix: Sertakan pasangan master kategori nonaktif yang dipakai PO dalam lookup pratinjau amend, atau tandai pratinjau belum tersedia sampai pasangan master dapat dimuat.

Coverage:

Berkas yang dibaca mencakup `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, empat dokumen modul, plan, catatan ronde pertama beserta disposition, seluruh 734 baris diff slice, seluruh file produksi yang berubah, rumus server, serta bagian terkait dari diff perbaikan dan tes PO editor, payment terms, serta API route. Saya membandingkan BR2–BR8, termasuk cap IDR per urutan dan pasangan snapshot saat amend tanpa `charges`. Payload amend disaring oleh builder; tidak mengirim `treatment`, `billed_by`, atau total. Temuan BR11 diterima dan perbaikannya cocok dengan angka Rp1.000.000 subtotal, Rp100.000 diskon, dan Rp50.000 biaya pihak ketiga.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan frontend ini tidak menambah mutation dengan kontrak idempotency key.
- Race conditions: not found — pemeriksaan difokuskan pada pratinjau; tidak ada writer backend pada slice.
- N+1: not found — selector menggunakan query cache, tanpa permintaan API per baris.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route, guard, scope, redirect, atau URL fetch pengguna yang berubah. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi transport dan keamanan tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — token, rahasia, dan kriptografi tidak berubah.
- A05 Injection: not found — interpolasi nilai cetak melewati `escapeHtml`; tidak ada SQL atau log baru.
- A06 Insecure design / API6: found — F1 menunjukkan pratinjau amend dapat memakai pasangan snapshot lama saat BR8 mengharuskan pasangan master.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — total tetap dihitung server; payload tidak mengirim total otoritatif.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — error 422 diskon berlebih dipetakan ke pesan tetap berbahasa Indonesia.
- API3 Object properties: not found — builder payload menggunakan field yang diizinkan; tes route amend memeriksa field charge yang ditamper.
- API4 Resource consumption: not found — tidak ada daftar, batas, atau pemrosesan berbiaya baru.
- API9 Inventory: n/a — tidak ada route atau inventaris endpoint yang berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga yang berubah.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya mengandalkan bukti verifikasi yang diberikan. Saya tidak memeriksa perilaku visual melalui browser.
## Reviewer reply — slice D

Verdict: APPROVED

Summary: **[Certain]** Tes memberi pemeriksaan bermakna untuk AC15–AC17 dan rumus BR2–BR8, termasuk cap IDR BR6 dan pasangan snapshot amend BR8/BR9. Tes kompatibilitas AC25 di `packages/shared` juga memeriksa schema beku; payload draft diuji secara persis, dan builder amend hanya memetakan field yang diizinkan.

Findings:
- none

Coverage: Membaca seluruh diff 871 baris dalam 18 berkas dan membuka setiap berkas yang berubah. Membaca `AGENTS.md`, `CLAUDE.md`, konteks produk, semua dokumen modul sasaran, plan, disposisi putaran pertama, aturan frontend, DESIGN, testing policy, checklist frontend security/auth, dan bukti keamanan frontend. Memeriksa tes master kategori, editor PO, amend drawer, detail, breakdown, print, rumus preview, serta tes schema AC25. Membandingkan `po-charge-scope.ts` dan `po-amend-calc.ts` dengan rumus server `purchase-order.shared.ts`: persentase biaya memakai net goods, diskon memakai subtotal, payable mengecualikan biaya pihak ketiga, dan IDR diskon dibatasi berurutan. Memeriksa builder amend untuk treatment, billed_by, dan total. Kode OWASP:

### Coverage (owasp.md)
- Idempotency: n/a — slice berisi tes dan preview; tidak menambah mutation atau siklus idempotency.
- Race conditions: n/a — tidak mengubah writer; preview tidak menulis state server.
- N+1: not found — selector memakai satu query kategori; tidak ada panggilan API per baris.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route, guard, scope, redirect, atau fetch URL pengguna yang berubah.
- A02 Misconfiguration / API8: n/a — konfigurasi server dan header tidak berubah.
- A03 Supply chain: n/a — tidak ada dependensi berubah.
- A04 Cryptography: n/a — autentikasi, token, rahasia, dan enkripsi tidak berubah.
- A05 Injection: not found — tes print memeriksa escaping label; tidak ada SQL atau log baru.
- A06 Insecure design / API6: not found — tes memeriksa rumus potongan, jumlah termin, dan body draft tanpa field otoritatif.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — tes amend memeriksa snapshot saat charges tidak dikirim dan pasangan master saat charges ditulis.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — tes memeriksa pesan untuk error 422 diskon melebihi subtotal.
- API3 Object properties: not found — body draft diperiksa persis; builder amend hanya mengirim field allowlist.
- API4 Resource consumption: n/a — tidak ada input atau jalur pemrosesan baru.
- API9 Inventory: n/a — tidak ada route berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal berubah.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya mengandalkan hasil verifikasi yang diberikan untuk putaran ini; browser dan bukti visual tidak diperiksa.

## Dispositions

- Slice A: `BLOCKED` is not an approval and names no finding. The reviewer read the slice diff and stopped before the
  changed files. The slice is reviewed again in round 3 with a file checklist in the spec (`review-loop.md` step 3).
  The round 1 finding A-F1 stays rejected with the evidence of round 1 until a reviewer shows that the evidence is wrong.
- B-F1 (low, T11): accepted. Fix dispatch to the be owner: the amend route test also sends a tampered top-level
  `total_amount` and asserts the result that the amend request schema gives, and the stored totals.
- C-F1 (low, BR8, FD09): accepted. Checked `amend-drawer.tsx:45-46` and `use.charge-category-picker.ts:17-24`: the
  preview masters hold active categories only. A PO row whose category is inactive and was re-classified previews with
  its snapshot, while the server takes the master pair (BR8). The browser cannot read the master pair of an inactive
  category (the list is `is_active: true`), so the fix is the reviewer's second option: the amend drawer states that
  the preview of such a row uses the stored treatment and that the server computes the saved totals. Fix dispatch to
  the fe owner. Saved totals are not affected (FD09).
- D: no finding.
