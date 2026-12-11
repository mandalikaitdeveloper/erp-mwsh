# CODE review r1 — track be — termin-tracking S1

- Reviewed SHA: 851cca998 (be branch; fork 5ea4a77aa)
- Reviewer: codex exec -s read-only (cli row, L333), gpt-6-luna, effort medium; slices be1–be5; be1 (BLOCKED, unread) rerun as be1a, be1b; be5 (BLOCKED) rerun with the replacement map

## Slice be1

```text
Verdict: BLOCKED
Summary: [Certain] Saya belum dapat memberi verdict CODE yang memenuhi cakupan wajib. Diff mencantumkan 27 berkas, tetapi sesi ini belum membuka setiap berkas secara penuh dalam potongan maksimal 150 baris.

Findings:
- id: F1
  severity: -
  rule: -
  path: -
  evidence: Belum ada temuan yang dapat divalidasi terhadap seluruh berkas slice.
  fix: Lengkapi pembacaan semua berkas yang berubah sebelum menetapkan verdict review.

Coverage: Saya membaca diff awal, lalu sebagian isi `purchase-order.mapper.shared.ts`, `purchase-order.shared.ts`, `amend.service.ts`, `amend.utils.ts`, `payment-term.service.ts`, `payment-term.controller.ts`, `payment-term.route.ts`, `po.service.ts`, `payment.race.test.ts`, `payment.service.test.ts`, `payment.routes.test.ts`, dan `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md`. Berkas lain belum dibuka; beberapa keluaran juga terpotong.
Limitations: Belum memeriksa seluruh berkas dalam potongan perintah yang disyaratkan, checklist review backend, atau setiap AC dan skenario integritas. Saya tidak menjalankan tes atau perintah tulis.```

## Slice be1a

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada dua berkas dalam cakupan slice. Alokasi, replay idempotensi, pembatalan, dan race memakai lock baris PO; tes terkait memeriksa nilai hasilnya.

Findings:
- Tidak ada.

Coverage: `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts` (seluruh 135 baris); `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (seluruh berkas, dibaca per 150 baris); `apps/api/src/test/purchase/po/payment/payment.service.test.ts` (baris 1–450); `apps/api/src/test/purchase/po/payment/payment.race.test.ts` (baris 1–150); `docs/plans/2026-12-11-termin-tracking-s1.md`; `docs/modules/purchase/termin-tracking/README.md`; `docs/modules/purchase/termin-tracking/data.md`; `docs/modules/purchase/termin-tracking/flow.md`; `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md`; katalog aturan, kebijakan tes, dan checklist CODE serta security.

Limitations: Tidak menjalankan tes atau perintah pemeriksaan, sesuai instruksi. Berkas tes endpoint tidak dibuka; cakupan 401/403 dan tes route dinilai dari bukti security review yang diberikan.```

## Slice be1b

```text
Verdict: REVISE  
Summary: Tes mencakup alokasi, pembayaran, pembatalan, idempotensi, dan race pada PO lock. Namun, helper fixture dan race test memakai aritmetika `Number` untuk nilai uang, sehingga kasus bernilai pecahan tidak membuktikan invariant dengan presisi desimal.

Findings:
- id: F1
  severity: medium
  rule: D07
  path: apps/api/src/test/purchase/po/payment/payment.fixture.ts:39
  evidence: `payTermFixture` menjumlahkan `paid_amount.toNumber()` dan `amount.toNumber()` sebagai `Number`, lalu menentukan status pembayaran dengan perbandingan angka biasa. Race test juga menjumlahkan nominal dengan cara yang sama di `payment.race.test.ts:62`. Nilai uang pecahan dapat kehilangan presisi dan membuat fixture atau assertion memberi hasil yang keliru.
  fix: Gunakan `Prisma.Decimal` untuk penjumlahan dan perbandingan tersebut. Terapkan pola yang sama pada assertion jumlah pembayaran dalam race test.

Coverage: `apps/api/src/test/purchase/po/payment/payment.fixture.ts`, `apps/api/src/test/purchase/po/payment/payment.race.test.ts`, `apps/api/src/test/purchase/po/payment/payment.service.test.ts`. Saya juga membaca `payment-term.service.ts` untuk memeriksa klaim lock dan idempotensi, serta aturan backend, testing policy, checklist review, cuplikan plan, module docs, dan security evidence.

Limitations: Tes tidak dijalankan sesuai instruksi. Saya tidak memeriksa seluruh implementasi track be1a atau menjalankan gate; review ini terbatas pada tiga file slice dan pemeriksaan produksi yang diperlukan untuk klaim tes.```

## Slice be2

```text
Verdict: APPROVED  
Summary: **[Likely]** Tidak ada cacat yang dapat dibuktikan pada perubahan slice yang saya tinjau. Tes rute mencakup autentikasi, izin, replay dan konflik idempotensi, pembatalan, validasi nominal, serta penghapusan rute lama; saya tidak menjalankan tes sesuai instruksi.

Findings:
- id: -
  severity: low
  rule: -
  path: -
  evidence: Tidak ada temuan.
  fix: -

Coverage: `be2.diff` (dibaca, keluaran terpotong); `payment-term.controller.ts` (utuh); `payment-term.route.ts` (utuh); `payment.routes.test.ts` (utuh); `po.routes.test.ts` (dibaca, keluaran terpotong; potongan awal 1–150 dibaca); `setup.ts` (dibaca, keluaran terpotong); `backend-dev-flow/references/rules.md`; `docs/conventions/testing-policy.md`; `backend-code-review/SKILL.md`; `backend-security-review/SKILL.md`; `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md`.  
Limitations: Keluaran beberapa berkas panjang terpotong, sehingga saya tidak dapat memastikan telah membaca seluruh isi `po.routes.test.ts`, `setup.ts`, dan diff. Saya juga tidak membuka tes layanan dan tes race yang dirujuk bukti keamanan, jadi klaim tentang lock tertahan dan race tidak saya verifikasi langsung. Tes tidak dijalankan.```

## Slice be3

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan cacat pada slice be3. Aturan amend dan alokasi pembayaran selaras dengan plan serta keputusan A9–A11; tes yang relevan memeriksa hasil amend, penolakan, rebase rencana, dan pembatalan pembayaran.

Findings:
- id: none
  severity: -
  rule: -
  path: -
  evidence: Tidak ada temuan.
  fix: -

Coverage: `/tmp/purchase-termin-tracking/code-be-r1/be3.diff`; `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`; `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`; `apps/api/src/test/purchase/po/amend/amend.discount.test.ts`; `apps/api/src/test/purchase/po/amend/amend.service.test.ts`; `apps/api/src/test/purchase/po/amend/amend.terms.test.ts`; `apps/api/src/test/purchase/po/payment/payment.service.test.ts` (AC15 dan amend rebase); `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-security-review/SKILL.md`; `docs/conventions/testing-policy.md`; `docs/plans/2026-12-11-termin-tracking-s1.md`; `docs/modules/purchase/termin-tracking/README.md`; `docs/modules/purchase/termin-tracking/api.md`; `docs/modules/purchase/termin-tracking/data.md`; `docs/modules/purchase/termin-tracking/flow.md`; `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md`.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Temuan gate hanya diperiksa melalui bukti pada review keamanan yang disediakan.```

## Slice be4

```text
Verdict: REVISE  
Summary: [Certain] Detail mapping follows the documented field sources, and the security evidence covers idempotency, races, and the held-lock cases. One test gap remains: the new detail test checks that IDR term fields exist, but not their values.

Findings:
- id: F1
  severity: low
  rule: H06, T01
  path: apps/api/src/test/purchase/po/payment/payment.detail.test.ts:36
  evidence: The test checks `planned_amount_idr` and `paid_amount_idr` only for defined values. It does not assert their mapped amounts; the payment assertions also omit `amount_idr`.
  fix: Assert expected IDR values for both term fields and payment `amount_idr`, including a non-IDR case if this slice must verify currency conversion.

Coverage: `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`; `apps/api/src/modules/application/purchase/po/po.service.ts`; `apps/api/src/test/purchase/po/payment/payment.detail.test.ts`; `packages/shared/src/purchase/po/po.schema.ts`; `docs/plans/2026-12-11-termin-tracking-s1.md`; `docs/modules/purchase/termin-tracking/README.md`, `api.md`, `data.md`, `flow.md`; `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/owasp.md`; `.agents/skills/backend-code-review/SKILL.md` and `references/gate-protocol.md`; `.agents/skills/backend-security-review/SKILL.md`; `docs/conventions/testing-policy.md`. The payment test files were searched for idempotency, replay/conflict, held-lock race, cancel-race, and allocation-test scenarios.

Limitations: No tests, scans, or commands that write were run, as instructed. Race and idempotency coverage was checked through the security evidence and test-name/source search, not by opening those test files in full.```

## Slice be5

```text
Verdict: REVISE
Summary: **[Certain]** Dua perilaku yang dibuktikan test lama belum terbukti oleh penggantinya: penguncian status saat membatalkan pembayaran dan isi snapshot audit pembatalan. Tes tidak dijalankan, sesuai instruksi.

Findings:
- id: F1
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/payment/payment.service.test.ts:299
  evidence: Test pengganti berjudul “DRAFT and CANCELLED POs refuse a cancel”, tetapi hanya mengubah status PO menjadi `CANCELLED` sebelum menguji penolakan. Test lama “rejects unpay on a DRAFT”, “rejects unpay on immutable status PENDING_APPROVAL and CANCELLED”, dan “allows unpay on RECEIVED” tidak punya pengganti lengkap. Jadi penolakan pada DRAFT dan PENDING_APPROVAL serta penerimaan pada RECEIVED belum terbukti untuk cancel.
  fix: Tambahkan test cancel yang membuktikan penolakan tanpa perubahan pada DRAFT dan PENDING_APPROVAL, serta keberhasilan pada RECEIVED.
- id: F2
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/payment/payment.service.test.ts:246
  evidence: Pengganti test lama “unpay clears the paid fields, recalculates the aggregate, and snapshots the audit payload” hanya memastikan satu baris `PAYMENT_CANCELLED` tercatat. Tidak ada assertion untuk `reason`, snapshot `before` (`amount`, `paid_at`, `paid_by`), atau versi pada `after`.
  fix: Periksa baris perubahan pembatalan dan assertion nilai `reason`, snapshot sebelum, serta versi sesudah.

Coverage: Diff `/tmp/purchase-termin-tracking/code-be-r1/be5.diff`; rules, testing policy, checklist backend code review dan security review, bukti security, serta plan T7–T11; file dibaca penuh: `payment.fixture.ts`, `po-discount.fixture.ts`, `term-document.fixture.ts`, `term-document.service.test.ts`, `po.supplier-payable.test.ts`, `payment.race.test.ts`; bagian relevan dan indeks test: `po.service.test.ts`, `buckets.routes.test.ts`, `payment.service.test.ts`, `payment.routes.test.ts`.
Limitations: Tidak menjalankan tes sesuai instruksi. File besar tidak seluruhnya dibaca penuh; pengganti payment service dan route ditinjau untuk cakupan test saja, sesuai batasan review yang diberikan.```

## Dispositions

- be1, be5 first run — BLOCKED unread; treated as unread and rerun (prompt rule 8).
- be1b F1 (medium, D07) — accepted. Fixture and race-test money sums use `Prisma.Decimal`.
- be4 F1 (low, H06) — accepted (cheap). The detail test asserts `planned_amount_idr`, `paid_amount_idr`, and payment
  `amount_idr` values on a non-IDR PO.
- be5 F1 (low, T01, L234) — accepted. Cancel tests: refused without change on DRAFT and PENDING_APPROVAL, allowed on RECEIVED.
- be5 F2 (low, T01, L234) — accepted. The cancel test asserts the `PAYMENT_CANCELLED` change row: note, before snapshot,
  and the version after.
- be1a, be2, be3 — APPROVED.
