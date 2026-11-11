# Review: po-discount — CODE branch r3

- Reviewed commit: `746aeef6` (full SHA in the ledger; branch `bugfix/po-discount-deduction`, base `94d93237`)
- Diff: `git diff 94d93237..746aeef6` in four slices (A 10 files, B 14, C 20, D 18), plus the fix diff `7d95852e..746aeef6`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `medium`, read-only, one new session per slice
- Round verdict: not approved (A APPROVED, B APPROVED on the retry, C REVISE, D APPROVED)
- Slice B, first try: `BLOCKED`. The reviewer could not open `apps/api/src/test/purchase/po/po-discount.fixture.ts`. The
  file exists (the tests import it with the `.js` suffix of `nodenext`). The slice was retried once with the path in the
  spec (`review-loop.md` step 3). This file holds the retry.

## Reviewer reply — slice A

Verdict: APPROVED

Summary: **[Certain]** Tidak ada temuan high atau medium yang terbuka pada slice A. BR1–BR11a cocok dengan kalkulasi dan jalur writer PO yang diperiksa; constraint, migrasi, dan snapshot kategori menjaga aturan diskon.

Findings:
- none

Coverage: Membaca seluruh diff `/tmp/po-discount/branch3-A.diff`; sepuluh berkas slice; README, data, API, UI, dan plan; instruksi repo serta katalog dan checklist backend. Menelusuri create, replace, financials, submit, approve, approval preview, amend, dan remainder cancel. Memeriksa pembulatan IDR dengan subtotal Rp0,03 pada kurs 2,5, serta membandingkan snapshot kategori dan trigger terhadap BR1–BR11a. Fix ronde 3 yang terlihat di `branch3-fix.diff` menutup tes tampering amend dan memberi pemberitahuan untuk pratinjau kategori nonaktif. Disposisi A-F1 ronde 1 tetap tepat: idempotency draft PO sudah tidak ada sebelum perubahan diskon. Salinan schema beku berbeda pada enum dan komentar; perbedaan komentar tidak mengubah validasi.

### Coverage (owasp.md)
- Idempotency: not found: draft create tidak mendapat perubahan kontrak atau writer pada slice ini; temuan lama A-F1 sudah didisposisikan dengan bukti bahwa perilakunya mendahului perubahan.
- Race conditions: not found: writer mengunci baris PO; constraint trigger tertunda memeriksa subtotal dan jumlah diskon saat commit.
- N+1: not found: kategori diambil batch, kalkulasi memakai array lokal, dan mapper menghitung dari charge rows yang sudah dimuat.
- A01 Access control / API1 / API5 / API7: not found: slice tidak menambah route atau scope; master dan PO tetap memakai otorisasi yang ada. Tenant: n/a menurut S09; tidak ada URL pengguna yang di-fetch.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi, body limit, CORS, atau header keamanan.
- A03 Supply chain: n/a: tidak ada dependensi yang berubah.
- A04 Cryptography: n/a: tidak ada token, secret, password, atau enkripsi yang berubah.
- A05 Injection: not found: SQL migrasi memakai nama tetap; query layanan menggunakan tagged template. Tidak ada input baru untuk log atau header.
- A06 Insecure design / API6: not found: penyalahgunaan nilai negatif dan diskon melebihi subtotal ditolak; server menghitung total dan constraint DB menjadi lapisan penegak tambahan.
- A07 Authentication / API2: n/a: autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found: migrasi tidak mengubah atau menghapus baris; aturan trigger sebelumnya dipertahankan dan diperluas untuk subtotal.
- A09 Logging and alerting: n/a: logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found: kegagalan diskon melebihi subtotal memakai `ValidationError` berkode stabil; constraint gagal membatalkan transaksi.
- API3 Object properties: not found: kontrak charge tidak menerima snapshot atau total sebagai sumber otoritatif; layanan memetakan kategori dan menghitung nilai.
- API4 Resource consumption: not found: daftar charge dibatasi 20; migrasi memakai constraint dan trigger tanpa pemrosesan aplikasi per baris.
- API9 Inventory: n/a: tidak ada endpoint atau inventaris route yang berubah.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga yang berubah.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya mengandalkan bukti verifikasi yang diberikan; ukuran tabel dan durasi lock pada database produksi tidak tersedia, sehingga dampak lock aktual tidak dapat dipastikan.
## Reviewer reply — slice B

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium yang terbuka. Ada satu celah uji berseverity rendah: kasus AB2 untuk replace tidak mengirim `total_amount` palsu, padahal tes writer lain mengujinya.

Findings:
- id: F1
  severity: low
  rule: T11, API3
  path: apps/api/src/test/purchase/po/po.discount.routes.test.ts:108
  evidence: Tes replace mengirim `supplier_payable_amount: 1`, tetapi tidak mengirim `total_amount` palsu. Tes create, financials, dan amend menguji field tersebut. Karena itu, tes replace tetap lulus jika writer mulai menerima `total_amount` dari klien.
  fix: Tambahkan `total_amount: 1` pada request replace dan pastikan total tersimpan tetap hasil perhitungan server.

Coverage: Saya membaca seluruh diff slice B (1513 baris), dokumen README/data/API/UI dan plan, instruksi repo, kebijakan tes, backend-testing, aturan T01–T11, dan seluruh baris katalog OWASP. Saya juga membuka fixture `.ts` yang disebutkan, memeriksa pengujian migrasi, route, writer, lifecycle, amend, master, dan shared schema, serta mencocokkan rumus server dan skenario uang. AC1–AC14, AC18–AC31, AB1–AB6, 401/403, race held-lock, integritas, N+1, dan perubahan `toEqual` menjadi `toMatchObject` telah dinilai. Assertion yang dilonggarkan tetap dilengkapi tes baru yang membandingkan seluruh daftar kode secara tepat.

### Coverage (owasp.md)
- Idempotency: not found: slice ini menambah tes, bukan endpoint atau writer idempotency baru.
- Race conditions: not found: tes held-lock menahan baris PO, mengubah subtotal, lalu memastikan financials menolak diskon yang melampaui subtotal terbaru.
- N+1: not found: layanan kalkulasi memakai operasi array; pemeriksaan query list/detail tidak ditambahkan pada slice ini.
- A01 Access control / API1 / API5 / API7: found: F1 mencatat cakupan properti yang kurang pada uji replace. Tes route memeriksa 401/403 untuk jalur relevan; tenant n/a menurut S09; tidak ada fetch URL pengguna.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi server atau rute produksi.
- A03 Supply chain: n/a: tidak ada dependensi yang berubah.
- A04 Cryptography: n/a: tidak ada perubahan token, rahasia, atau kriptografi.
- A05 Injection: not found: SQL migrasi memakai nama tetap dan query tes memakai parameter; tidak ada jalur log, header, atau HTML baru.
- A06 Insecure design / API6: found: F1 adalah kekurangan cakupan AB2 untuk field total di writer replace.
- A07 Authentication / API2: not found: tes route mencakup kasus autentikasi dan otorisasi yang relevan.
- A08 Data integrity: not found: tes mencakup constraint, rollback, checksum migrasi, snapshot amend, serta race subtotal.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: tes memeriksa kode error, status, rollback, dan constraint pada jalur gagal yang ditambahkan.
- API3 Object properties: found: F1; tes replace belum menguji `total_amount` palsu.
- API4 Resource consumption: n/a: slice tidak menambah rute atau pemrosesan berbiaya baru.
- API9 Inventory: n/a: slice tidak mengubah inventaris endpoint.
- API10 Third-party APIs: n/a: slice tidak mengubah konsumsi API eksternal.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Hasil verifikasi yang tersedia berasal dari bukti orchestrator yang diberikan.
## Reviewer reply — slice C

Verdict: REVISE  
Summary: **[Certain]** Rumus pratinjau cocok dengan server untuk BR2–BR8, termasuk cap IDR berurutan dan pasangan snapshot amend. Namun, tiga tes helper ditulis setelah implementasi tanpa bukti RED, melanggar FQ01.

Findings:
- id: F1
  severity: high
  rule: FQ01
  path: apps/web/src/test/purchase/po/po-charge-preview.test.ts:44
  evidence: Ledger plan mencatat tiga tes helper ditulis setelah kodenya dan “no RED recorded” (`docs/plans/2026-11-10-po-discount-deduction.md`, entri execute T11). Kebijakan tes mewajibkan tes lebih dahulu dan bukti tes gagal sebelum implementasi.
  fix: Tambahkan bukti RED untuk tes helper yang datang terlambat, lalu jalankan kembali tes terkait dan catat hasilnya.

Coverage: Membaca AGENTS.md, CLAUDE.md, konteks produk, dokumen modul README/data/API/UI, plan dan ledger, disposisi review r1/r2, seluruh diff slice C dan diff perbaikan. Memeriksa rumus `purchase-order.shared.ts`, preview web, amend payload, serta perubahan UI master, editor, amend, detail, dan print. Memeriksa FQ01, aturan frontend yang relevan, DS, security/auth, testing policy, dan semua baris laporan OWASP.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan frontend ini tidak menambah mutation ber-idempotency key.
- Race conditions: not found — slice hanya mengubah preview dan UI; writer tetap di server.
- N+1: not found — tidak ada permintaan API per baris atau loop pemanggilan API.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route, guard, scope, redirect, atau fetch URL pengguna yang berubah; tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi transport dan keamanan tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — token, rahasia, dan kriptografi tidak berubah.
- A05 Injection: not found — perubahan print tetap melewatkan nilai interpolasi melalui `escapeHtml`.
- A06 Insecure design / API6: not found — preview tidak menjadi sumber total tersimpan; server menghitung ulang.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — payload amend hanya mengirim field yang diizinkan; tidak mengirim `treatment`, `billed_by`, atau total.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — error diskon melebihi subtotal dipetakan ke pesan tetap.
- API3 Object properties: not found — payload amend memetakan field charge yang diizinkan saja.
- API4 Resource consumption: n/a — tidak ada input atau pemrosesan berbiaya baru.
- API9 Inventory: n/a — tidak ada endpoint berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal berubah.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa tampilan melalui browser. Hasil verifikasi setelah perbaikan berasal dari bukti orchestrator yang diberikan.
## Reviewer reply — slice D

Verdict: APPROVED

Summary: **[Certain]** Seluruh diff slice D dan berkas tes yang berubah sudah dibaca. Tes memberi assertion bermakna untuk AC15–AC17, AC25, serta rumus BR2–BR8; fix putaran ketiga menutup temuan yang diterima tanpa menambah cacat yang saya temukan.

Findings:
- none

Coverage: Membaca 895 baris diff slice D, seluruh 18 berkas tes yang berubah, dan berkas rumus preview serta server yang terkait. Memeriksa AC15–AC17 lewat tes editor, amend, detail, dan print; AC25 lewat tes frozen schema; serta BR2–BR8 dengan angka konkret, termasuk cap IDR `[0,03, 0,03, 0,02]` untuk subtotal IDR `0,08`. Memeriksa pasangan snapshot amend untuk charge yang dikirim dan yang tidak dikirim, serta builder payload amend yang hanya mengirim field allowlist. Fix B-F1 menolak `total_amount` amend dengan 400 dan memastikan PO tidak berubah; fix C-F1 menampilkan peringatan saat kategori tidak aktif. Membaca katalog frontend, DESIGN, testing policy, checklist keamanan dan auth, bukti keamanan frontend, serta bagian relevan dokumen modul dan plan.

### Coverage (owasp.md)
- Idempotency: n/a — slice ini tidak menambah mutation atau kebutuhan `idempotency_key`.
- Race conditions: n/a — slice ini tidak mengubah writer atau operasi server.
- N+1: not found — selector memakai satu query kategori; tidak ada panggilan per baris.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route, guard, scope, redirect, atau URL fetch pengguna berubah.
- A02 Misconfiguration / API8: n/a — konfigurasi keamanan dan transport tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — token, rahasia, dan kriptografi tidak berubah.
- A05 Injection: not found — tes print memeriksa escaping label; tidak ada SQL atau log baru.
- A06 Insecure design / API6: not found — tes mencakup rumus diskon, cap IDR, snapshot amend, dan payload tanpa field otoritatif.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — tes kompatibilitas AC25 memakai frozen schema; tes amend memeriksa perilaku snapshot BR8/BR9.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — tes memeriksa pemetaan error 422 diskon berlebih.
- API3 Object properties: not found — assertion body draft memeriksa field secara persis; builder amend memakai allowlist dan rute menolak total palsu.
- API4 Resource consumption: n/a — tidak ada input atau pemrosesan berbiaya baru.
- API9 Inventory: n/a — tidak ada route berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga berubah.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya mengandalkan bukti verifikasi orchestrator yang diberikan dan tidak memeriksa tampilan melalui browser.

## Dispositions

- A: no finding. The reviewer confirmed the rejection of r1 A-F1 (draft create had no `idempotency_key` before this change).
- B-F1 (low, T11): accepted risk, no change. The verdict of the slice is `APPROVED`. The server computes every total from the
  rows (S10; `calculatePurchaseOrderTotals`), `RequestPurchaseOrderSchema` has no total field, and the replace test already
  sends a tampered `supplier_payable_amount` and asserts the stored totals. A tampered `total_amount` on replace is one more
  key of the same class. Listed in the PR body as a follow-up test.
- C-F1 (reviewer severity high, FQ01): accepted. The finding is a process gap that the T11 ledger row already states: three
  helper test groups were written after their code. No code is wrong. Fix: the fe owner produced the missing RED runs
  without a code change (worktree clean at `746aeef6`, no commit). Evidence below.
- D: no finding.

## RED evidence for C-F1 (fe owner, claude:sonnet, 2026-11-11)

# RED evidence: FE helper tests (po-discount, T11, slice C F1, FQ01)

Command: `bun run --cwd apps/web test:logic <file>`. Production files restored exactly after each group (`git status --short` and `git diff --stat` empty at the end).

## Group 1: previewChargesFromForm
File: `apps/web/src/test/purchase/po/po-charge-preview.test.ts`
Temporary change: in `po-charge-preview.ts`, `previewChargesFromForm` used `{ treatment: row.treatment, billed_by: row.billed_by }` instead of `resolveChargePair(row, masters)`.

### RED (1 failed, 8 passed)
```
 × turns form text into numbers and resolves the pair of each row; an empty or invalid text is 0
AssertionError: expected [ Array(3) ] to deeply equal [ Array(3) ]
- Expected / + Received
  row 1: expected billed_by "SUPPLIER", treatment "DISCOUNT"   | received no billed_by, treatment "LANDED_COST"
  row 2: expected billed_by "THIRD_PARTY", treatment "LANDED_COST" | received neither field
 Tests  1 failed | 8 passed (9)
```

### GREEN (restored)
```
 Test Files  1 passed (1)
      Tests  9 passed (9)
```

## Group 2: previewAmendCharges
File: `apps/web/src/test/purchase/po/amend-form.test.ts`
Temporary change: in `amend-form.ts`, the guard became `if (!chargesSent || chargesSent) return rows;` (the preview always keeps the snapshot).

### RED (2 failed, 9 passed)
```
 × AC12: gives each row the master pair when the charges changed
   expected [["DISCOUNT","SUPPLIER"],["LANDED_COST","THIRD_PARTY"]]
   received [["LANDED_COST","THIRD_PARTY"],["LANDED_COST","THIRD_PARTY"]]
 × treats a currency change as a charge write
   expected rows[0].treatment "DISCOUNT", received "LANDED_COST"
 Tests  2 failed | 9 passed (11)
```

### GREEN (restored)
```
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

## Group 3: po-discount cases of useAmendDrawerState
File: `apps/web/src/test/purchase/po/use-amend-drawer-state.test.ts`
Temporary change: in `use-amend-drawer-state.ts`, `previewAmendCharges(initial, state, NO_MASTERS)` instead of `masters`.

### RED (2 failed, 9 passed)
```
 × AC12: an amend that sends the charges takes the master pair, so the row deducts
   expected after: { chargeTotal: 0, discount: 3, netGoods: 7, subtotal: 10, supplierPayable: 7, total: 7 }
   received after: { chargeTotal: 3, discount: 0, netGoods: 10, subtotal: 10, supplierPayable: 13, total: 13 }
 × flags a discount above the subtotal
   expected discountExceedsSubtotal true, received false
 Tests  2 failed | 9 passed (11)
```

### GREEN (restored)
```
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

## Notes
- Every group has at least one failing test under its break. No test was found that fails to prove its rule.
- Not probed: the converse break (always apply the master pair, even when charges are not sent). The tests "AC11" (hook) and the BR9 case (amend-form) pass under all three breaks above, as expected. No run shows they fail when the snapshot rule breaks.

Limit of this evidence (from the worker report): the opposite rule, "an amend that sends no charges keeps the snapshot"
(AC11, BR9 in the browser preview), has passing tests but no RED run of its own. The server side of that rule has a RED
run (plan ledger, T7).
