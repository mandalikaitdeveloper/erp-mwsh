# CODE review r1 — whole branch — termin-tracking S1

- Reviewed SHA: d4fe55b89 (base cedb25ccb)
- Reviewer: codex exec -s read-only (cli), gpt-6-luna, effort medium; slices w1 (migration), w2 (allocation), w3 (wire schemas; first run BLOCKED on a mistyped path, rerun), w4 (integration)

## Slice w1

```text
Verdict: REVISE  
Summary: [Certain] Backfill dan constraint baru tampak menjaga nilai lama, termasuk termin bernilai nol dan pembayaran di luar urutan. Namun FK `RESTRICT` pada pembayaran LEGACY menghalangi penghapusan termin PAID yang masih dirujuk saat amandemen menghapus termin berubah.

Findings:
- id: F1
  severity: high
  rule: D02, D11
  path: apps/api/prisma/migrations/20261211120000_po_payment_ledger/migration.sql:63
  evidence: Migrasi membuat satu pembayaran LEGACY yang mereferensikan setiap termin PAID bernilai positif pada baris 74–89, lalu melarang penghapusan termin yang dirujuk. Skenario: amandemen menghapus termin PAID yang berubah; penghapusan gagal karena baris LEGACY tetap mereferensikannya. Ini mengubah perilaku penghapusan termin yang sudah ada.
  fix: Pertahankan termin yang dirujuk saat amandemen, atau rancang relasi dan penyimpanan pin LEGACY agar riwayat pembayaran tetap utuh tanpa memblokir penghapusan termin yang memang harus direkreasi. Tambahkan uji migrasi atau layanan untuk skenario amandemen tersebut.

Coverage: `apps/api/prisma/migrations/20261211120000_po_payment_ledger/migration.sql` (seluruh 116 baris); `apps/api/prisma/schema.prisma` (bagian enum dan model terkait); `apps/api/src/test/migration/po-payment-ledger.migration.test.ts` (seluruh 375 baris). Membaca aturan backend, checklist migrasi database, checklist security, dan kebijakan testing. Tidak ada berkas `apps/web` pada diff slice ini.

Limitations: Tidak menjalankan tes, sesuai instruksi. Tidak memeriksa atau menjalankan implementasi track BE/FE maupun review sebelumnya. Semantik penghapusan amandemen dinilai dari skenario yang disebutkan dalam instruksi; cakupan pengujian masih terbatas pada fixture migrasi dan CHECK constraint.```

## Slice w2

```text
Verdict: REVISE  
Summary: Ada satu temuan pada pengujian: dua assertion mengubah nilai uang menjadi `Number`, sehingga pemeriksaan jumlah IDR memakai aritmetika floating-point. Fungsi alokasi sendiri memakai `BigInt` dan hasil contoh yang diperiksa sesuai aturan.

Findings:
- id: F1
  severity: medium
  rule: D07
  path: packages/shared/src/purchase/po/payment/payment-allocation.test.ts:111
  evidence: Assertion total IDR memakai `Number(term.amount_idr)`; baris 127 juga menjumlahkan hasil konversi `Number` lalu memakai `toBeCloseTo`.
  fix: Bandingkan jumlah sebagai string desimal atau unit minor integer agar assertion tidak memakai aritmetika floating-point.

Coverage: `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/payment/payment-allocation.test.ts`, `packages/shared/src/purchase/po/payment/payment-allocation.ts`, `docs/modules/purchase/termin-tracking/flow.md`, `docs/modules/purchase/termin-tracking/README.md`, `docs/conventions/testing-policy.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/backend-security-review/SKILL.md`, `.agents/skills/backend-database/SKILL.md`, `.agents/skills/frontend-code-review/SKILL.md`.

Limitations: Tidak menjalankan tes sesuai instruksi. Slice ini tidak mengubah migrasi atau berkas `apps/web`; checklist migrasi dan frontend tidak memiliki perubahan slice untuk diperiksa.```

## Slice w3-blocked

```text
Verdict: BLOCKED  
Summary: [Certain] Berkas `/tmp/purchase-flow-termin-tracking/code-branch-r1/w3.diff` tidak ditemukan. Karena itu, saya tidak dapat memastikan daftar berkas slice w3 atau menyelesaikan pemeriksaan sesuai cakupan yang diminta.

Findings:
- id: F1
  severity: medium
  rule: -
  path: /tmp/purchase-flow-termin-tracking/code-branch-r1/w3.diff
  evidence: `cat` gagal karena berkas tidak ada di lokasi yang disebutkan. Daftar perubahan commit menunjukkan berkas kontrak, migrasi, dan tes, tetapi tidak menetapkan batas slice w3.
  fix: Sediakan diff w3 di lokasi tersebut agar pemeriksaan dapat dilanjutkan.

Coverage: `packages/shared/src/purchase/po/po.schema.ts` (baris 1–750); `packages/shared/src/purchase/po/po.schema.test.ts` (baris 1–750); `apps/api/prisma/migrations/20261211120000_po_payment_ledger/migration.sql` (baris 1–116); pencarian konteks model dan enum pada `apps/api/prisma/schema.prisma`.
Limitations: Diff slice tidak tersedia. Saya tidak dapat memastikan atau membuka setiap berkas yang berubah di w3, menerapkan seluruh checklist review pada cakupan itu, maupun mengonfirmasi pemanggil schema pay/unpay yang dihapus. Saya tidak menjalankan tes.```

## Slice w3

```text
Verdict: REVISE  
Summary: [Likely] Skema request memenuhi strictness, validasi tanggal, batas catatan, dan UUID; skema response menambahkan field secara opsional. Validasi nominal berbentuk angka masih dapat menerima nilai yang sudah kehilangan presisi sen sebelum transformasi.

Findings:
- id: F1
  severity: medium
  rule: S12
  path: packages/shared/src/purchase/po/po.schema.ts:322
  evidence: Input `number` dibatasi hanya dengan `< 1e15`, lalu diperiksa dua desimal setelah nilainya menjadi floating point JavaScript. Di kisaran `1e14`, jarak antarangka yang dapat direpresentasikan melebihi satu sen; nominal yang dimasukkan sebagai `100000000000000.01` dapat berubah sebelum schema memeriksanya, lalu lolos validasi dan ditransformasi menjadi string pada baris 324.
  fix: Terima nominal sebagai string desimal yang mempertahankan input pengguna, atau batasi jalur angka ke rentang yang dapat merepresentasikan sen secara tepat sebelum mengubahnya menjadi string.

Coverage: `/tmp/purchase-termin-tracking/code-branch-r1/w3.diff`; seluruh `packages/shared/src/purchase/po/po.schema.ts` dan `packages/shared/src/purchase/po/po.schema.test.ts` dibaca dalam potongan maksimal 150 baris; enum shared dan Prisma dibaca untuk parity; pencarian caller schema lama dilakukan pada `packages/shared`, `apps/api`, dan `apps/web`.

Limitations: Tidak menjalankan tes sesuai instruksi. Slice ini tidak mengubah migration, enum, atau file `apps/web`, jadi checklist migration dan frontend tidak memiliki file berubah untuk diperiksa.```

## Slice w4

```text
Verdict: REVISE  
Summary: **[Certain]** Ada ketidakcocokan antara kode penolakan yang didaftarkan frontend untuk mengakhiri percobaan ulang dan kode yang dilempar backend. **[Likely]** Preview juga dapat mengalokasikan pembayaran berbeda dari backend jika waktu penciptaan pembayaran sama persis.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/po/use.po.ts:580
  evidence: Hook mendaftarkan `PURCHASE_ORDER_INVALID_STATUS` sebagai kode penolakan pasca-replay. Saat PO tidak dapat dibayar, service melempar `ValidationError(NOT_PAYABLE_MESSAGE)` tanpa kode eksplisit di [payment-term.service.ts:53](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow/apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:53), sehingga kode aktualnya `VALIDATION_ERROR`. Pada resend setelah pembayaran awal tidak tersimpan dan status PO berubah, outcome tidak mengenali penolakan itu; percobaan tetap tidak pasti.
  fix: Selaraskan kode error backend dan daftar `postReplayCodes` dengan kontrak outcome. Jangan masukkan `VALIDATION_ERROR` sebagai kode replay; gunakan kode khusus yang stabil untuk status PO yang tidak valid.
- id: F2
  severity: low
  rule: FS12
  path: apps/web/src/features/purchase/po/payment-preview.ts:29
  evidence: Preview memakai `created_at: nowIso` dan ID `~new` untuk menentukan urutan pembayaran manual. Backend memakai timestamp penciptaan aktual dan ID hasil `makeSlug("pay")` di [payment-term.service.ts:72](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow/apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:72). Jika tanggal bayar dan timestamp sama persis dengan pembayaran lain, pembanding ID pada allocator dapat mengurutkan preview berbeda dari hasil server.
  fix: Hindari menyajikan alokasi deterministik sebelum server menentukan urutan pembayaran baru, atau ubah kontrak supaya preview dan penyimpanan memakai tie-break yang sama.

Coverage: `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`; `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`; `apps/web/src/features/purchase/po/payment-preview.ts`; `apps/web/src/features/purchase/po/po.service.ts`; `apps/web/src/features/purchase/po/use.po.ts`.

Limitations: Tidak menjalankan tes sesuai instruksi. Slice diff tidak mengubah berkas tes; saya membaca allocator bersama dan fungsi alokasi backend untuk membandingkan input dan urutan. Reviewed track reports dan bukti gerbang sebelumnya tidak diverifikasi independen.```

## Dispositions

- w1 F1 (high) — rejected with evidence. A term with `paid_amount` > 0 cannot leave the amend: a missing, moved, re-dated, or
  re-priced paid term throws `PAID_PAYMENT_TERM_LOCKED` or `PAID_PAYMENT_TERM_AMOUNT_LOCKED`
  (`apps/api/src/modules/application/purchase/po/amend/amend.utils.ts:51-58`), and the amend keeps every pinned term
  (`apps/api/src/modules/application/purchase/po/amend/amend.service.ts:419-420`), so the delete never reaches a term that a
  LEGACY payment references. Draft edit and approval recreate terms only before a PO can take a payment (BR11). The be track
  CODE review slice be3 approved the amend with these tests.
- w2 F1 (medium, D07) — accepted. The allocation test compares IDR totals as decimal strings, no `Number`.
- w3 first run — BLOCKED unread (the reviewer typed another folder name); rerun with the exact path.
- w3 F1 (medium, S12) — accepted. The `number` input path of the payment amount accepts only values whose cents a double holds
  exactly (at most `Number.MAX_SAFE_INTEGER / 100`); larger amounts must come as a decimal string.
- w4 F1 (medium, FS12) — accepted, fixed in the frontend: `PURCHASE_ORDER_INVALID_STATUS` leaves `PAYMENT_POST_REPLAY_CODES`.
  The backend answers 422 `VALIDATION_ERROR` for a non-payable PO (AC11, api.md); a resend refused for it keeps the uncertain
  state (the safe side, like fe r1 F1). No contract or AC change.
- w4 F2 (low) — rejected. The preview orders the new payment with `created_at` = now; every stored payment has an earlier
  `created_at`, so ties need equal `paid_on` and the same millisecond. The server result decides (FA01).
