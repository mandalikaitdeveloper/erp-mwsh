# CODE review r1 — track fe — termin-tracking S1

- Reviewed SHA: e468a8b5a (fe branch; fork 5ea4a77aa)
- Reviewer: codex exec -s read-only (cli row, L343), model gpt-6-luna, effort medium; slices fe1, fe2 (BLOCKED, unread → rerun as fe2a, fe2b), fe3, fe4
- Specs and raw output: /tmp/purchase-termin-tracking/code-fe-r1

## Slice fe1

```text
Verdict: REVISE
Summary: [Certain] Ada risiko integritas pada daftar kode yang mengakhiri status tidak pasti setelah `Kirim Ulang`. Tes slice juga belum mencakup seluruh jalur outcome dan race yang diwajibkan FS12/FQ08.

Findings:
- id: F1
  severity: high
  rule: FS12
  path: apps/web/src/features/purchase/po/use.po.ts:581
  evidence: `VALIDATION_ERROR` dimasukkan ke `PAYMENT_POST_REPLAY_CODES`. Aturan FS12 menyebut kode umum ini tidak boleh mengakhiri status tidak pasti; penolakan 422 dapat terjadi sebelum pemeriksaan replay, sehingga key baru pada percobaan berikutnya berisiko mencatat pembayaran ganda.
  fix: Hapus `VALIDATION_ERROR` dari daftar. Hanya izinkan kode yang terbukti muncul setelah pemeriksaan replay dan tidak dapat muncul sebelum pemeriksaan tersebut.
- id: F2
  severity: medium
  rule: FQ08, FS10
  path: apps/web/src/test/purchase/po/use.po.test.tsx:419
  evidence: Tes memverifikasi resend sukses dengan payload dan key yang sama, tetapi tidak menguji resend yang ditolak tetap uncertain, perubahan identitas sebelum resend menghasilkan nol request, atau submit bersamaan hanya mengirim satu request. Tes key per dialog yang terpisah tidak membuktikan perlindungan race pada hook ini.
  fix: Tambahkan tes hook untuk resend yang ditolak, perubahan identitas, dan dua submit bersamaan; pastikan key dan payload tetap sama selama status uncertain.

Coverage: `apps/web/src/features/purchase/po/po-command-outcome.ts`; `apps/web/src/features/purchase/po/po.service.ts`; `apps/web/src/features/purchase/po/use.po.ts`; `apps/web/src/test/purchase/po/po.service.test.ts`; `apps/web/src/test/purchase/po/use.po.test.tsx`; baris elemen terkait pada `docs/modules/purchase/termin-tracking/ui.md`; `docs/plans/2026-12-11-termin-tracking-s1.md`; aturan frontend, DESIGN, kebijakan testing, checklist review frontend/security, dan bukti security FE.

Limitations: Tidak menjalankan tes sesuai instruksi. Route backend tidak tersedia di worktree FE; bukti security juga menyatakan verifikasi route dilakukan setelah merge BE.```

## Slice fe2

```text
Verdict: BLOCKED
Summary: [Certain] Saya belum membuka semua file slice yang diwajibkan, jadi belum bisa memberi verdict CODE yang lengkap. Dari file yang sempat dibuka, alur pembayaran memakai allocator bersama dan menangani pengiriman ulang; pemeriksaan AC, idempotency, race, dan seluruh test belum tuntas.

Findings:
- id: F1
  severity: medium
  rule: FQ02, FQ03, FQ08
  path: apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx
  evidence: Belum dapat dinilai; file test dan test kunci idempotency belum dibuka, sehingga syarat pembuktian AC melalui nilai yang dirender, batas mocking, serta alur hasil tidak pasti belum terverifikasi.
  fix: Buka seluruh test slice dan cocokkan tiap AC dengan assertion nilai yang dirender, serta skenario submit, retry, penolakan retry, perubahan identitas, dan refresh gagal.

Coverage: Dibuka: `/tmp/purchase-termin-tracking/code-fe-r1/fe2.diff` (output terpotong), `.agents/skills/frontend-dev-flow/references/rules.md` (output terpotong), `.agents/skills/frontend-code-review/SKILL.md` (output terpotong), `docs/modules/purchase/termin-tracking/ui.md`, `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`, `apps/web/src/features/purchase/po/payment-preview.ts`.

Limitations: Belum membuka semua file baru/berubah, checklist keamanan, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, rencana, atau bukti keamanan. Tidak menjalankan tes atau perintah yang menulis.```

## Slice fe2a

```text
Verdict: REVISE  
Summary: Dialog pembayaran belum sepenuhnya read-only saat penyimpanan masih berjalan atau hasilnya belum pasti; dropzone tetap dapat diubah. Saya juga menemukan pelanggaran aturan tipe props komponen.

Findings:
- id: F1
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/components/payment/payment-document-fields.tsx:32
  evidence: `disabled` diterapkan ke jenis dan judul dokumen, tetapi tidak ke `TermDocumentDropzone`. Saat pembayaran sedang dikirim atau berstatus uncertain, pengguna masih dapat memilih, mengganti, atau menghapus file dokumen.
  fix: Tambahkan dukungan `disabled` pada dropzone dan teruskan prop tersebut agar semua kontrol dokumen terkunci selama `readOnly` atau `busy`.
- id: F2
  severity: low
  rule: FT06
  path: apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx:45
  evidence: `RecordPaymentDialog`, `RecordPaymentDialogBody`, dan `PaymentDocumentFields` mendeklarasikan tipe props inline; FT06 mewajibkan tipe bernama `Props` di berkas komponen.
  fix: Deklarasikan tipe props bernama `Props` untuk setiap komponen dan gunakan tipe tersebut pada parameter.

Coverage: `/tmp/purchase-termin-tracking/code-fe-r1/fe2a.diff`; tiga berkas produksi fe2a: `payment-document-fields.tsx`, `record-payment-dialog.tsx`, `payment-form.schema.ts`, `payment-preview.ts`; `docs/modules/purchase/termin-tracking/ui.md`; bagian T13–T16 dari plan; security evidence; frontend rules; checklist code-review dan security-review; bagian pola layar DESIGN; bagian relevan fe2b.diff untuk tes dialog dan idempotency.
Limitations: Tes tidak dijalankan sesuai instruksi. Saya memeriksa diff tes fe2b, bukan membuka setiap berkas tes fe2b secara penuh; cakupan AC yang tidak tampak pada potongan diff tidak dapat saya verifikasi. Backend route tidak diperiksa; security evidence menandainya sebagai verifikasi setelah merge.```

## Slice fe2b

```text
Verdict: REVISE  
Summary: [Certain] Tes dialog belum membuktikan seluruh skenario pratinjau AC1–AC4 sebagai nilai yang dirender, seperti diminta T14. Siklus idempotensi juga belum menguji perubahan payload.

Findings:
- id: F1
  severity: medium
  rule: FQ02; plan T14
  path: apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx:87
  evidence: Hanya satu tes komponen yang memeriksa baris pratinjau yang dirender. Kasus AC1–AC4 lainnya ada di `payment-preview.test.ts`, yang memanggil helper langsung dan memeriksa hasilnya, bukan nilai pada dialog.
  fix: Tambahkan tes komponen yang merender dan memeriksa baris pratinjau untuk masing-masing kasus AC1–AC4.
- id: F2
  severity: medium
  rule: FS10
  path: apps/web/src/test/purchase/po/components/record-payment-dialog.key.test.tsx:49
  evidence: Tes membuktikan kunci dipakai ulang saat `Kirim Ulang` dan berubah pada dialog baru. Tes tidak membuktikan kunci berubah saat payload diubah, padahal FS10 mensyaratkan kunci baru ketika payload berubah.
  fix: Tambahkan skenario perubahan payload dan pastikan pengiriman memakai kunci baru.

Coverage: Dibuka penuh: `apps/web/src/test/purchase/po/components/record-payment-dialog.key.test.tsx`, `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx`, `apps/web/src/test/purchase/po/fixtures.ts`, `apps/web/src/test/purchase/po/payment-form.schema.test.ts`, `apps/web/src/test/purchase/po/payment-preview.test.ts`. Juga dibaca diff slice, baris UI `Catat Pembayaran`, `frontend-dev-flow` rules, checklist code review dan security review, `docs/DESIGN.md`, testing policy, serta plan dan security evidence terkait.

Limitations: Tidak menjalankan tes sesuai instruksi. Tidak membuka file produksi fe2a atau seluruh `ui.md`; penilaian cakupan pratinjau didasarkan pada T14 dan baris UI dialog yang dibaca. Tidak memverifikasi output gate atau kondisi runtime.```

## Slice fe3

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada berkas slice fe3 yang diperiksa. Tes tidak dijalankan sesuai instruksi; bukti security review dibaca, tetapi hasil gerbangnya tidak dijalankan ulang.

Findings:
- None.

Coverage: `cancel-payment-dialog.tsx`, `payment-history.tsx`, `po-payment-terms-card.tsx`, `po-payment-term-row.tsx`, `cancel-payment-dialog.test.tsx`, `payment-history.test.tsx`, `po-payment-terms-card.test.tsx`; `ui.md` bagian card Termin Pembayaran; `rules.md`; `DESIGN.md`; `testing-policy.md`; frontend code-review dan security-review checklists; plan T13–T15; security evidence track.

Limitations: Tes dan gerbang tidak dijalankan sesuai instruksi. Kecocokan endpoint dengan rute backend tetap perlu diverifikasi setelah merge BE, sebagaimana dicatat dalam bukti security review.```

## Slice fe4

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan pada diff slice fe4. Perubahan kunci termin dan label timeline sesuai BR13 dan baris `ui.md` yang disentuh.

Findings:
- Tidak ada.

Coverage: `/tmp/purchase-termin-tracking/code-fe-r1/fe4.diff`; `apps/web/src/features/purchase/po/components/actions/amend-form.ts`; `apps/web/src/features/purchase/po/components/actions/amend-payment-terms.tsx`; `apps/web/src/features/purchase/po/components/po-detail.tsx`; `apps/web/src/features/purchase/po/components/po-timeline.tsx`; `apps/web/src/features/purchase/po/po-amend-calc.ts`; `apps/web/src/test/purchase/po/amend-form.test.ts`; `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`; `apps/web/src/test/purchase/po/components/po-timeline.test.tsx`; isi file terhapus yang tercantum dalam diff; `docs/modules/purchase/termin-tracking/ui.md`; `docs/plans/2026-12-11-termin-tracking-s1.md`; `docs/reviews/2026-12-11-termin-tracking-s1-fe-security.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/frontend-code-review/SKILL.md`; `.agents/skills/frontend-security-review/SKILL.md`; `docs/DESIGN.md`; `docs/conventions/testing-policy.md`.

Limitations: Tes tidak dijalankan sesuai instruksi. Pemeriksaan visual browser tidak dilakukan; review dibatasi pada diff slice, dokumen, dan file yang disebut di atas.```

## Dispositions

- fe1 F1 (high, FS12) — accepted. `VALIDATION_ERROR` leaves `PAYMENT_POST_REPLAY_CODES`. The backend checks the key
  before the business checks (flow.md), but a route-level 422 and an unmerged backend order cannot prove that the first
  send was not stored. Keeping the uncertain state is the safe side.
- fe1 F2 (medium, FQ08, FS10) — accepted. Hook tests: a rejected resend stays uncertain, an identity change before the
  resend sends no request, two parallel submits send one request.
- fe2 — BLOCKED unread; treated as unread and rerun as fe2a and fe2b (prompt rule 8).
- fe2a F1 (medium, FS12, DS-M07) — accepted. The dropzone gets `disabled` while busy or uncertain.
- fe2a F2 (low, FT06) — accepted (cheap). Named `Props` types.
- fe2b F1 (medium, FQ02, T14) — accepted. Component tests render the preview rows of AC1, AC2, AC3, AC4.
- fe2b F2 (medium, FS10) — accepted. A payload change after an uncertain outcome is not possible (the form is read-only);
  test a payload change before the first send and after a definite failure: a new key.
- fe3, fe4 — APPROVED.
