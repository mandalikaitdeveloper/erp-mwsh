# DESIGN review r3 — po-number-format

- Reviewed commit: `4d8f9fc39` (delta `9acbefce5..4d8f9fc39`)
- Stage: DESIGN, round 3 (delta round; previous: [r2](2026-12-01-po-number-format-design-r2.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_eaa3e8a68188`, dispatch `ctx_c9d9a4b40338`, message `msg_5bd068ac126c`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Trigger registry lama masih bisa mengambil advisory lock sebelum PO dikunci, sehingga deadlock tetap mungkin. Desain juga perlu memperbaiki aturan resend dan beberapa fixture uji.

Findings:
- id: R3-F1
  severity: high
  rule: D14, T07
  path: docs/modules/purchase/po-number-format/data.md:80
  evidence: Baris 50 mempertahankan trigger equivalent_check. Trigger itu berjalan sebelum series_guard dan mengambil advisory lock berdasarkan teks nomor (apps/api/prisma/migrations/20261126111219_po_number_six_digits/migration.sql:48–71). Amend memegang PO A. Insert langsung untuk A dengan teks target yang sama mengambil advisory lock lama, lalu menunggu KEY SHARE pada A. Amend menunggu advisory lock lama saat mencoba mendaftarkan teks itu. Untuk varian AB12 dengan teks berbeda dan nilai sama pada A, guard yang hanya menolak PO lain tidak akan menghasilkan 23505.
  fix: Kunci PO pemilik sebelum kedua advisory lock. Pisahkan uji AB12 untuk teks identik dari uji untuk teks berbeda dengan nilai seri yang sama.

- id: R3-F2
  severity: medium
  rule: BR14, BR16, D13
  path: docs/modules/purchase/po-number-format/data.md:60
  evidence: Guard di baris 44 hanya berlaku pada INSERT dan UPDATE. DELETE langsung atas alias retired dengan PO pemilik masih hidup lolos dari guard. Alias hilang dari lookup, dan nilai yang bebas dapat diterbitkan ulang secara manual.
  fix: Lindungi registry dari penghapusan langsung selama PO pemilik masih ada. Pertahankan cascade saat PO dihapus. Tambahkan kedua kasus ke uji invariant.

- id: R3-F3
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/po-number-format/flow.md:49
  evidence: Flow menempatkan penulisan approval dan SUBMITTED sebelum lock item serta publish checks. Service melakukannya sesudah checks (approval.service.ts:149–152, :202–226). Urutan amend di data.md:79 juga menghilangkan syarat pindah bulan dan source selain MANUAL (amend.service.ts:70–75). AB10 hanya menentukan tahun. Pindah ke bulan berbeda saat kedua PO berbagi satu bulan WO bisa berhenti dengan 422 sebelum mencapai sequence (po-date-rule.ts:29–49).
  fix: Selaraskan kedua urutan dengan service. Sebutkan lock kondisional yang sebenarnya. Tetapkan tanggal uji AB10 yang sah, dua supplier berbeda, dan kapasitas WO yang cukup untuk kedua PO.

- id: R3-F4
  severity: medium
  rule: S05, FS12
  path: docs/modules/purchase/po-number-format/flow.md:139
  evidence: Penolakan pembuat atau pengaju memakai kode FORBIDDEN, sama dengan penolakan izin sebelum replay (approval.service.ts:278–291, purchase-order.shared.ts:90–97, errors.ts:31–34). Hook hanya membandingkan kode (use-command-outcome.ts:246–252). Memasukkan FORBIDDEN dapat menyelesaikan hasil secara keliru setelah izin dicabut. Sebaliknya, tabel tidak memasukkan STALE_PURCHASE_APPROVAL_POLICY_REVISION yang muncul sesudah replay submit (approval.service.ts:133–137). Resend dengan revisi lama dapat terkunci di status tak pasti. Wildcard DISCOUNT_* juga berbeda dari kode aktual PO_DISCOUNT_EXCEEDS_SUBTOTAL (purchase-order.shared.ts:448).
  fix: Cantumkan kode literal per command. Pertahankan hasil tak pasti untuk FORBIDDEN selama kode SoD masih sama. Tambahkan transisi submit untuk revisi usang dan pertahankan alur konfirmasi ulang kebijakan.

- id: R3-F5
  severity: medium
  rule: FS12, FQ08, DS-M07
  path: docs/modules/purchase/po-number-format/ui.md:58
  evidence: Desain hanya menyediakan pemulihan di header dan AC65 hanya mencakup perubahan status ke RECEIVED. Saat refetch gagal atau akses baca hilang, po-detail-page.tsx:11–27 melewati header. ADR 0015:51–67 mengharuskan slot tetap tersedia saat tampilan hilang, termasuk pemulihan akses tanpa data PO. ui.md:165 juga menawarkan Kirim Ulang tanpa pengecualian untuk resend yang diblokir akses. Baris 167 menunjuk AC46, yang menguji replay sukses tanpa kegagalan refresh. Delta belum mencatat jalur uji FQ08 per hook.
  fix: Tetapkan pemulihan dari cabang loading, error, dan penolakan akses di pemilik slot. Tampilkan Periksa Akses tanpa data PO saat akses ditolak. Nyatakan kapan resend diblokir. Catat uji penolakan resend, perubahan identitas saat offline, dan refresh gagal atau tertunda untuk ketiga hook.

- id: R3-F6
  severity: low
  rule: H06, T08
  path: docs/modules/purchase/po-number-format/README.md:352
  evidence: number_series sudah opsional, tetapi AC57 dan AC58 membentuk snapshot setelah penerbitan format baru. Keduanya belum menguji snapshot tersimpan sebelum rilis yang tidak memiliki field itu. finishDecision memakai resolveDetail (approval.service.ts:113–117), sehingga bentuk snapshot baru juga perlu diselaraskan dengan klaim api.md:70–72 bahwa snapshot tidak membawa field.
  fix: Uji replay snapshot sebelum rilis untuk approve dan submit. Tegaskan apakah snapshot baru membawa field. Pastikan GET daftar tetap mengembalikan bentuk lama.

- id: R3-F7
  severity: medium
  rule: S11, T08
  path: docs/modules/purchase/po-number-format/README.md:352
  evidence: AC57 dan AC58 tidak memeriksa jumlah activity log. AC58 juga tidak memeriksa versi dan baris APPROVED. Submit tanpa approval menaikkan versi dari DRAFT ke PENDING_APPROVAL lalu ke ORDERED, dan menulis SUBMITTED serta APPROVED (approval.service.ts:183–187, :216–226, :80–91). Replay dapat memenuhi AC58 meski audit atau versi jalur terbit salah.
  fix: Tegaskan delta versi approve +1 dan submit tanpa approval +2 dari versi awal. Periksa jumlah riwayat serta activity log sebelum dan sesudah replay. Kaitkan hasil paralel dan scope aktor ke pengujian yang sudah ada.

- id: R3-F8
  severity: medium
  rule: BR10, T07
  path: docs/modules/purchase/po-number-format/README.md:334
  evidence: Opsi fixture AC39 yang mematikan trigger juga mematikan pengisian series_key dan series_value (data.md:44–46). Jika B dimasukkan tanpa kedua kolom itu, pencarian seri tidak melihat klaim 026. Amend A mempertahankan 026 dan menghasilkan FOM20092026-026, bukan hasil fallback FOM20092026-028.
  fix: Buat pasangan sebelum migrasi dan pastikan backfill mengisi kedua klaim FOM:2026/026. Jalankan amend setelah guard aktif. Jika memakai fixture layanan, isi kedua kolom turunan secara eksplisit dan verifikasi sebelum panggilan.

- id: R3-F9
  severity: medium
  rule: BR5, BR6
  path: docs/modules/purchase/po-number-format/README.md:370
  evidence: AB1 menjamin periode berakhir setelah 998. Jika 998 juga sudah dipegang secara manual, nilai otomatis terakhir bisa 997 dan alokasi berikutnya 409. AC49 hanya memeriksa 003 dan 004, sehingga belum membuktikan batas itu.
  fix: Nyatakan bahwa manual 999 sendiri tidak memajukan last_value. Uji 998 bebas sehingga bisa diterbitkan, dan 998 sudah dipegang sehingga alokasi berikutnya 409.

- id: R3-F10
  severity: low
  rule: S05, S14
  path: docs/modules/purchase/po-number-format/api.md:12
  evidence: Baris approve dan submit masih tidak menyebut prasyarat PENDING_APPROVAL dan DRAFT yang diperiksa service (approval.service.ts:138, :282). ui.md:188 juga menyatakan semua baris memegang read, sedangkan baris 199 secara eksplisit tanpa read.
  fix: Cantumkan prasyarat status di API. Batasi pengantar read pada baris yang diberi akses kategori tersebut.

- id: R3-F11
  severity: low
  rule: module-documentation 2
  path: docs/modules/purchase/po-number-format/api.md:21
  evidence: GET daftar sekarang menunjuk komponen tabel. ui.md:204–206 hanya menyatakan tidak ada daftar baru dan tidak menyediakan baris Elements untuk GET tersebut. Consumer rule meminta baris Elements untuk konsumen layar.
  fix: Tautkan GET daftar ke baris Elements dari layar daftar yang sudah ada atau tambahkan baris untuk tabel tersebut.

Round 2 check:
R2-F1: not fixed — schema sudah kompatibel, tetapi fixture replay sebelum rilis dan kontrak snapshot baru belum jelas.
R2-F2: not fixed — trigger lama masih dapat mengambil advisory lock sebelum lock PO.
R2-F3: not fixed — perubahan identitas diblokir dan cascade dijelaskan. Penghapusan alias secara langsung masih lolos.
R2-F4: not fixed — lock tambahan sudah dicatat, tetapi urutan submit, kondisi lock RM, dan fixture WO belum tepat.
R2-F5: fixed — alokasi terpisah dari perubahan status. Hanya alokasi otomatis memajukan counter.
R2-F6: not fixed — kedua dialog mengadopsi outcome layer dan memetakan kode. Uji replay belum memeriksa activity log dan versi submit.
R2-F7: not fixed — slot, tutup, buka kembali, dan tes amend paralel sudah ada. Kode resend, pemulihan akses, dan peta FQ08 masih kurang.
R2-F8: fixed — activity log amend berada dalam transaksi efek pertama dan replay tidak menulis log kedua.
R2-F9: fixed — perubahan tanggal mereset pilihan, field bernama sequence, dan konflik otomatis masuk Alert.
R2-F10: fixed — field yang absen menyembunyikan pencil. Kontrak mencatat 400 dua arah selama pergantian rilis.
R2-F11: not fixed — AB3, AB6, AB8, dan rentang exhausted sudah selaras. Batas AB1 masih terlalu mutlak.
R2-F12: not fixed — AC27, AC51, dan AC56 sudah tepat. Opsi fixture AC39 dapat menyembunyikan klaim legacy.
R2-F13: not fixed — status di matriks dan fixture AC48 sudah benar. Prasyarat status di API dan pengantar read masih perlu diselaraskan.
R2-F14: fixed — seri harian PRO:20260827 tetap legacy. Prefix fragrance PRO menghasilkan seri tahunan PRO:2026.
R2-F15: not fixed — scope integrasi dan rujukan pembaca sudah ada. GET daftar masih belum menunjuk baris Elements.

Coverage: Delta 9acbefce5..4d8f9fc39 pada README.md, api.md, data.md, flow.md, dan ui.md. Saya memeriksa 15 disposisi, penerapan Q24, konsumen endpoint, sumber data layar, matriks izin, dan 67 sel Screen. Saya menghitung contoh nomor yang berubah dan memeriksa replay per aktor, audit, skenario paralel, rollback, dan urutan trigger. Untuk D09, pencarian nilai memakai satu kueri per alokasi dan detail memakai supplier yang sudah dimuat.
Limitations: Review terbatas pada delta dan sumber pendukung. Perilaku SQL, UI, dan data produksi tidak diuji. Tes dan gate tidak dijalankan.
```

## Dispositions (author, `claude:claude-opus-5-5`)

No fix changed an approved rule or the scope, so no user question.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R3-F1 | high | Accepted | Confirmed: `purchase_order_numbers_equivalent_check` takes its advisory lock before any owner lock (`migrations/20261126111219_po_number_six_digits/migration.sql:48-71`) and fires first by name. Fix: the new migration redefines that function so its first statement locks the owner PO row `FOR KEY SHARE`; both registry triggers take the owner row first (`data.md` → Changes, Locks). AB12 (same text: the primary key refuses it after the amend) and AB13 (same value, same PO: it succeeds) are now separate |
| R3-F2 | medium | Accepted | Fix: trigger `purchase_order_numbers_delete_guard` refuses a delete while the owner PO exists; a cascade from a deleted PO passes. `data.md` → Reference check lists the direct deletes that must change (`setup.ts:67`, `po.approval.test.ts:270`) and the migration test to check (`purchase-order-numbers.migration.test.ts:114`). AB11 covers the delete |
| R3-F3 | medium | Accepted | Confirmed the submit writes come after the publish checks (`approval.service.ts:149-152`, `:183-226`) and the RM lock condition (`amend.service.ts:70-75`). Fix: `flow.md` → Approve and submit is a step table in service order; `data.md` → Locks names the condition; AB10 has two fragrance suppliers, valid dates (A a free PO moved inside November, B in December), and WO room for both |
| R3-F4 | medium | Accepted | Confirmed `ForbiddenError` defaults to `FORBIDDEN` (`lib/errors.ts:31-34`), the policy code is `STALE_PURCHASE_APPROVAL_POLICY_REVISION` (`packages/shared/src/purchase/po/settings.schema.ts:29`), and the discount code is `PO_DISCOUNT_EXCEEDS_SUBTOTAL`. Fix: `flow.md` lists literal codes per command; `FORBIDDEN` keeps the state uncertain; the submit policy code ends it and runs the existing policy confirmation flow |
| R3-F5 | medium | Accepted | Confirmed the page renders only a load error on a failed read (`po-detail-page.tsx:11-20`). Fix: `flow.md` → recovery table per branch with the tracking pattern (`tracking-detail.tsx:100-104`, `:227-231`): "Buka Form" with data, "Periksa Akses" without; a blocked resend hides "Kirim Ulang"; the FQ08 test list for the three hooks. AC68 (refresh failed), AC72 (access lost) |
| R3-F6 | low | Accepted | Fix: `api.md` says old snapshots lack the field and new ones carry it (`approval.service.ts:113-117`); AC69 replays pre-release snapshots of approve and submit |
| R3-F7 | medium | Accepted | Confirmed approve moves the version by 1 and submit with the PO approval off by 2, with `SUBMITTED` and `APPROVED` rows (`approval.service.ts:80-91`, `:183-226`). Fix: AC57, AC58 state the versions and the counts before and after the replay, and name the existing tests they extend |
| R3-F8 | medium | Accepted | Fix: AC39 builds the legacy pair before the migration (migration test), or in a service fixture that fills both series columns and checks them before the amend |
| R3-F9 | medium | Accepted | Fix: AB1 says a manual value does not move `last_value` and automatic numbers end at the highest free value below 999; AC70 covers `998` free, then 409 |
| R3-F10 | low | Accepted | Fix: `api.md` names the status of approve (`PENDING_APPROVAL`) and submit (`DRAFT`); the matrix intro excludes the last row from the `read` statement |
| R3-F11 | low | Accepted | Fix: `ui.md` → "PO list — column Nomor PO" has an Elements row for `GET /api/app/purchase/po`; AC71 covers the text order of ASSUMPTION A4 |

Candidate lessons: R3-F1 is the rule of L061 (fit every writer of a table into one lock order);
an existing trigger is such a writer. No new lesson; the L061 line already applies.
