# CODE review r1 — Amendment 1, track fe — termin-tracking S1

- Reviewed SHA: a97cd9b08 (delta from fbfe6a63c)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium; slices fa, fb, fc

## Slice fa

```text
Verdict: REVISE
Summary: [Certain] Cancel memakai outcome layer dan service mengirim body dengan kunci idempotensi; replay tidak menganggap `VALIDATION_ERROR` atau `PURCHASE_ORDER_INVALID_STATUS` sebagai penolakan pasca-replay. [Certain] Validasi form belum menolak tanggal pembayaran sebelum tanggal PO. Tes cancel juga belum mencakup beberapa transisi kunci dan outcome yang diwajibkan.

Findings:
- id: F1
  severity: medium
  rule: FF05
  path: apps/web/src/features/purchase/po/payment-form.schema.ts:33
  evidence: Skema hanya mewajibkan `paid_on` terisi dan baris 38 menolak tanggal setelah hari ini. Skema tidak memeriksa batas bawah `po_date`, meskipun A12 dan `ui.md` mensyaratkan penolakan tanggal sebelum PO. Date picker membatasi tanggal di UI, tetapi pemeriksaan itu tidak melindungi validasi form dari nilai yang disetel lewat jalur lain.
  fix: Validasi tanggal terhadap `po_date` pada form boundary, lalu tambahkan kasus skema untuk tanggal sebelum PO dan tanggal sama dengan PO.

- id: F2
  severity: medium
  rule: FQ08
  path: apps/web/src/test/purchase/po/use.po.test.tsx:559
  evidence: Tes cancel mencakup kunci UUID, resend setelah jawaban hilang, konflik 409, dan tanpa refresh pada 422. Tes belum mencakup perubahan payload setelah penolakan pasti dan kunci baru, perubahan identitas sebelum resend, kegagalan refresh setelah commit, atau hand-off UI ketika dialog ditutup. Aturan FQ08 mewajibkan jalur tersebut untuk setiap hook outcome.
  fix: Tambahkan tes hook dan hand-off dialog untuk jalur yang belum tercakup, termasuk kegagalan pasti lalu payload berubah dengan kunci baru.

Coverage: `apps/web/src/features/purchase/po/payment-form.schema.ts`; `apps/web/src/features/purchase/po/payment-preview.ts`; `apps/web/src/features/purchase/po/po.service.ts`; `apps/web/src/features/purchase/po/use.po.ts`; `apps/web/src/test/purchase/po/payment-preview.test.ts`; `apps/web/src/test/purchase/po/po.service.test.ts`; `apps/web/src/test/purchase/po/use.po.test.tsx`
Limitations: Tidak menjalankan tes sesuai instruksi. Review tidak memverifikasi hasil security scan, gate output, maupun perilaku backend runtime.```

## Slice fb

```text
Verdict: REVISE  
Summary: [Certain] Dialog cancel menjaga key dan payload saat `Kirim Ulang`, dan upload memakai `recorded_payment.first_term_slug` termasuk kasus null. Pemilihan tanggal menonaktifkan hari sebelum tanggal PO, tetapi tanggal default masih dapat melanggar batas itu.

Findings:
- id: F1
  severity: medium
  rule: A12, AC1b
  path: apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx:46
  evidence: Form selalu menetapkan `paid_on` ke `todayInJakarta()`. Jika tanggal PO berada di masa depan, nilai default tetap sebelum tanggal PO; baris 149 hanya menonaktifkan pilihan kalender dan tidak mencegah nilai default dikirim.
  fix: Tetapkan default ke tanggal paling akhir antara hari ini dan tanggal PO, atau validasi nilai awal sebelum submit.

Coverage: `apps/web/src/features/purchase/po/components/payment/cancel-payment-dialog.tsx`; `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`; `apps/web/src/features/purchase/po/components/po-detail.tsx`; `apps/web/src/test/purchase/po/components/cancel-payment-dialog.key.test.tsx`; `apps/web/src/test/purchase/po/components/cancel-payment-dialog.test.tsx`; `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx`

Limitations: Tes dan perintah verifikasi tidak dijalankan sesuai instruksi. Reviewed code commit yang disebutkan melalui diff dan file worktree; status runtime tidak diverifikasi.```

## Slice fc

```text
Verdict: REVISE
Summary: [Certain] Dua kondisi masih dapat lolos sebagai valid: nominal termin terkunci dihitung dari `amount`, bukan total `paid_amount`, dan termin negatif yang bukan termin terakhir tidak ditolak. Tes baru mencakup pesan dan pencegahan request untuk kasus nol serta total di bawah pembayaran, tetapi tidak mencakup dua kondisi tersebut.

Findings:
- id: F1
  severity: high
  rule: FS09
  path: apps/web/src/features/purchase/po/po-amend-calc.ts:42
  evidence: `paidTotal` menjumlahkan `term.amount` untuk semua termin terkunci. Termin yang hanya dibayar sebagian dikunci berdasarkan `paid_amount` di `amend-form.ts:96-99`, sehingga guard membandingkan tagihan baru dengan nominal termin, bukan jumlah yang sudah dibayar.
  fix: Sertakan `paid_amount` pada data ringkasan dan jumlahkan nilai tersebut untuk termin terkunci; tambahkan kasus uji termin dibayar sebagian.
- id: F2
  severity: medium
  rule: FQ01
  path: apps/web/src/features/purchase/po/po-amend-calc.ts:47
  evidence: Validasi hanya memeriksa nominal termin terakhir yang belum terkunci. Jika termin belum terkunci sebelumnya bernilai negatif dan termin terakhir bernilai positif, `error` tetap `null`; tes yang ditambahkan hanya memeriksa nominal nol.
  fix: Tolak setiap nominal termin negatif, dan tambahkan tes yang membuktikan amend tidak mengirim request saat ada termin negatif.

Coverage: `apps/web/src/features/purchase/po/po-amend-calc.ts`; `apps/web/src/test/purchase/po/components/amend-drawer.terms-guard.test.tsx`; `apps/web/src/test/purchase/po/po-amend-calc.test.ts`; `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`; `apps/web/src/features/purchase/po/components/actions/amend-form.ts`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/frontend-code-review/SKILL.md`; `.agents/skills/frontend-security-review/SKILL.md`; `docs/DESIGN.md`; `docs/conventions/testing-policy.md`.

Limitations: Tidak menjalankan tes sesuai instruksi. Diff slice tidak mengubah siklus idempotensi atau logika kirim ulang; penilaian siklus tersebut hanya berdasarkan pemeriksaan drawer yang terkait.```

## Dispositions

- fc F1 (high) — rejected with evidence. The server refuses an amend whose payable is below the sum of the locked term **amounts**
  (`apps/api/src/modules/application/purchase/po/amend/amend.utils.ts:62-65`): a locked term keeps its full amount (BR13, A9), so a
  partly paid last term still needs its whole amount in the new payable. The drawer guard mirrors that rule.
- fc F2 (medium) — accepted. Any unlocked term at 0 or below is refused, not only the absorbing one; test it.
- fa F1 (medium) — accepted, with a changed bound (see fb F1): the form schema checks the lower bound too.
- fa F2 (medium, FQ08) — accepted. Hook tests: definite failure then an edited note uses a new key; identity change before the resend
  sends nothing; refresh failure after a committed cancel goes to the page notice; the dialog close hand-off.
- fb F1 (medium) — accepted, and it exposes a rule defect: the PO date can be in a later month (the PO date follows the WO month), so
  "not before the PO date" plus "not after today" leaves no valid day and blocks every payment, down payments included. A12 changes:
  `paid_on` is not before the day the PO was created in ERP (`purchase_orders.created_at`, Asia/Jakarta day). The default (today) is
  always valid then. BE and FE change together; README A12 and AC1b are updated.
