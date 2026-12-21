# CODE review branch r1: QC receive quantity difference

- Stage: CODE whole branch (Full, team mode; QA starts it after the ARC records, T24), round 1
- Reviewed commit: `4498d1071` (diff `ed062d6ff..4498d1071`, merge base with `origin/main`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only`, new session
- Author: Claude Code (`claude-opus-5-5`)
- Input: `bun scripts/check-parity.ts --strict` exit 0, "0 error, 0 warn"
- Verdict: REVISE. The fe r3 findings F10, F14, and F15 are closed (the reviewer checked `incoming-receive-dialog.tsx` and
  its tests). Cross-track wiring, the 422 details shape, and the notification response match. The reviewer replied in
  Indonesian; the record is in English.

## Findings and dispositions

| ID | Severity | Rule | Finding | Disposition |
|---|---|---|---|---|
| F1 | high | FT06 | `ReceiveBoxLines` and `ReceiveItem` (`receive-item.tsx`) type their props inline; the change touched both | Accepted. Named `ReceiveBoxLinesProps` and `ReceiveItemProps`; the touched `IncomingReceiveDialog` gets `IncomingReceiveDialogProps` too |
| F2 | high | FA05 | The new `receive-confirm-dialog.tsx` imports `../../qc-format`, `../incoming-forms`, `../use.return-focus` | Accepted. The three imports use the `@/` alias. The other files of the folder keep their relative imports (not touched by this change, Coding guideline 6) |
| F3 | medium | FA08, F003 | `incoming-receive-dialog.tsx` has 403 lines | Accepted. `receiveDocumentProblems` (final-decision BR24) moves to `receive-documents.tsx`; the dialog has 391 lines; `check:conventions` has no F003 warning for it. Mutation: the Packing List check disabled → AC33 fails (`incoming-receive-dialog.test.tsx`); restored from the copy |
| F4 | medium | BR5, BR9 | `notification/ui.md` permission matrix denies the bell for an account without tracking write | Accepted. Three columns: tracking write, reader (read, no write), no tracking read; separate rows for the payment and the QC notifications |
| F5 | medium | BR5 | `lot-inspection/ui.md` denies the QC bell to the Purchasing reader; `lot-inspection/README.md` Actors still needs tracking write | Accepted. Cell `allow`; the Actors row names BR5 and the old rule |
| F6 | medium | BR1, BR3 | lot-inspection AC29 still says "7.921 is refused" | Accepted. AC29: 7.921 with a reason answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` and saves with the confirmation |
| F7 | medium | BR4, BR6 | PRD row and README purpose say one notification per differing item; the code writes one per recipient and receipt | Accepted. Both say one notification per receipt that lists every differing item |
| F8 | medium | N8 | Plan `Environment per track` keeps `PENDING` for be and fe | Accepted. be: `flamboyan_qcrd_be`, `flamboyan_qcrd_be_test`, `REDIS_DB` 3 and 4, API 3041 (from `proteus-be/apps/api/.env*`); fe: Vitest only |
| F9 | low | BR3 | AC19 mock answers 422 for 100 → 110, which BR3 accepts without confirmation | Accepted. The mock uses the server reference 90, as the AC4 and late-422 tests do |
| F10 | low | AC27 | The AC27 test name claims "an item within 110% gets no flag", but both items are above 110% | Accepted. The name states what the test proves; the within-110% clause is the test "exactly 110% sends without a question and without the flag" |
| F11 | low | BR4 | `notification/README.md` says two events; diagrams send every row to PO Tracking; the module index names one event | Accepted. Three events; the ui.md and flow.md diagrams split the payment and QC targets; the `notifyAccounts` row names the three writers and the three unique keys; the module index names three events |
| F12 | low | D13 | The notification ERD shows each source as mandatory | Accepted. `\|o--o{` for each source, labelled with its type, and a line that the sources are exclusive (`notifications_source_check`) |
| F13 | low | AB5 | README `Plans: none yet`; C8 names AB1–AB4; L599 points to T15 | Accepted. Plan link; C8 AB1–AB5; L599 names T18 |
| F14 | low | BR3, AC19 | `receive-quantity-difference/ui.md` says a 422 always opens the question | Accepted. ui.md names both paths: same versions → the question; changed versions → the form message "Data penerimaan berubah. …" (Elements and States) |
| F15 | low | S22 | Postman receive misses the combined file limit and `QC_FG_QTY_NOT_WHOLE` | Accepted. At most 5 files together (400 `DOCUMENT_LIMIT_REACHED`, `incoming-arrival-files.shared.ts:46-47`); 422 `QC_FG_QTY_NOT_WHOLE` |

## Checks after the fixes

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0
- `bunx vitest run --config vitest.ui.config.ts src/test/qc/incoming/` (apps/web): 27 files, 655 pass
- `bun run --cwd apps/web check:conventions`: 0 error, 3 warn (none in a changed file); `check:arch`: 11 pass
- `bun run --cwd apps/api postman:validate`: JSON valid; relative link and anchor check of the changed docs: 0 bad

No lesson: each finding is a one-off slip of this branch, and the rules exist (FT06, FA05, FA08, L230).

## Reviewer reply (verbatim, Indonesian)

````text
Verdict: REVISE

Summary: [Certain] Perbaikan FE r3 F10 dan F14 sudah benar. F15 sudah ditangani untuk putaran ketiga. Kontrak 422, route, penerima notifikasi, dan tampilan bell konsisten, tetapi masih ada pelanggaran aturan frontend dan dokumentasi yang bertentangan dengan implementasi.

Findings:
- id: F1
  severity: high
  rule: FT06
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:36
  evidence: [Certain] Signature `ReceiveBoxLines` yang diubah masih menggunakan tipe props anonim, termasuk parameter baru `basis: ReferenceBasis`. FT06 mewajibkan tipe props bernama. `ReceiveItem` pada baris 94 juga masih menggunakan tipe anonim.
  fix: Deklarasikan `ReceiveBoxLinesProps` dan `ReceiveItemProps` dalam berkas tersebut. Gunakan keduanya pada signature komponen.

- id: F2
  severity: high
  rule: FA05
  path: apps/web/src/features/qc/incoming/components/receive-confirm-dialog.tsx:3-5
  evidence: [Certain] Komponen baru mengimpor `../../qc-format`, `../incoming-forms`, dan `../use.return-focus`. FA05 mewajibkan alias `@/` untuk impor lintas folder.
  fix: Gunakan `@/features/qc/qc-format` dan `@/features/qc/incoming/...` untuk impor lintas folder yang ditambahkan.

- id: F3
  severity: medium
  rule: FA08, F003
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:403
  evidence: [Certain] Berkas sekarang memiliki 403 baris. Batas FA08 adalah 400 baris. `apps/web/scripts/conventions/f003-component-line-limit.ts` memeriksa batas tersebut. Tidak ada alasan pengecualian dalam kode.
  fix: Pindahkan helper validasi dokumen atau pemetaan error ke helper lokal fitur yang sesuai. Pertahankan pengujian perilaku dialog.

- id: F4
  severity: medium
  rule: BR5, BR9, AC21, L230
  path: docs/modules/notification/ui.md:67-70
  evidence: [Certain] Kolom `Account without tracking write` masih menyatakan `deny` untuk bell dan menyebut akun tersebut tidak menerima notifikasi. `notification-bell.tsx:21` memeriksa `trackingRead`. Tes `notification-bell.test.tsx:121` membuktikan pembaca tanpa write melihat bell.
  fix: Pisahkan kolom berdasarkan `tracking:read` dan category read. Bedakan hak melihat bell, menerima notifikasi QC, dan menerima notifikasi pembayaran.

- id: F5
  severity: medium
  rule: BR5, AC10, L230
  path: docs/modules/qc/lot-inspection/ui.md:299-300
  evidence: [Certain] `Purchasing reader` boleh melihat shipment dengan kedua izin read, tetapi baris berikutnya menyatakan `deny` untuk notifikasi dengan izin yang sama. `lot-inspection/README.md:207` juga masih mensyaratkan tracking write. `quantity-difference-notification.shared.ts:12-13` hanya mensyaratkan kedua izin read dan mengecualikan aktor.
  fix: Ubah sel penerima `Purchasing reader` menjadi `allow` untuk notifikasi QC. Selaraskan tabel Actors dengan BR5.

- id: F6
  severity: medium
  rule: BR1, BR3, lot-inspection BR26
  path: docs/modules/qc/lot-inspection/README.md:375
  evidence: [Certain] AC29 masih menyatakan `7.921 is refused`. `incoming.direct-receive.test.ts:360-374` sekarang membuktikan penerimaan 7.921 terhadap 7.200 berhasil setelah alasan dan konfirmasi diberikan. `lot-inspection/ui.md:114` masih merujuk AC29 tersebut.
  fix: Perbarui AC29 agar membedakan penolakan tanpa konfirmasi dan keberhasilan setelah konfirmasi. Pertahankan kasus batas 7.920.

- id: F7
  severity: medium
  rule: BR4, BR6, AC26
  path: docs/prd/README.md:130
  evidence: [Certain] PRD menyatakan `a bell notification per differing item`. `receive-quantity-difference/README.md:13-14` menyatakan hal serupa. Implementasi `incoming.receive.service.ts:361-368` memanggil fan-out satu kali per receipt. Unique key menggunakan `(account_id, receipt_id)`. Empat item berbeda menghasilkan satu notifikasi berisi empat item untuk setiap penerima.
  fix: Nyatakan satu notifikasi per penerima per receipt. Jelaskan bahwa notifikasi memuat seluruh item yang berbeda.

- id: F8
  severity: medium
  rule: N8, flow §6.4, feature-execute §2
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:180
  evidence: [Certain] `Environment per track` masih menyatakan `be and fe: PENDING until their worktrees exist`. Ledger baris 200–221 mencatat pengujian dan penggabungan kedua track. N8 mewajibkan pencatatan environment masing-masing.
  fix: Catat database dan indeks Redis yang benar-benar digunakan track BE berdasarkan bukti eksekusi. Catat environment FE atau `n/a` untuk layanan yang tidak digunakan.

- id: F9
  severity: low
  rule: BR3, AC5, AC19
  path: apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:714-720
  evidence: [Certain] Mock AC19 mengembalikan `QC_RECEIVE_CONFIRMATION_REQUIRED` untuk `reference_qty: 100` dan `received_qty: 110`. Backend menerima tepat 110% tanpa konfirmasi. Tes ini menggunakan respons yang tidak dapat dihasilkan aturan BR3.
  fix: Gunakan pasangan kuantitas yang benar-benar melebihi 110%, misalnya referensi server 90 dan penerimaan 110 seperti tes AC4.

- id: F10
  severity: low
  rule: AC27
  path: apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:577-589
  evidence: [Certain] Nama tes menyatakan `an item within 110% gets no flag`. Fixture hanya memiliki dua item, 111 terhadap 100 dan 56 terhadap 50. Keduanya mendapat flag. Tes tersebut tidak membuktikan klausa terakhir namanya.
  fix: Tambahkan item ketiga dalam toleransi dan periksa bahwa flag tidak dikirim untuk item tersebut. Alternatifnya, sesuaikan nama tes dengan cakupan aktual.

- id: F11
  severity: low
  rule: BR4, AC14
  path: docs/modules/notification/README.md:14-16
  evidence: [Certain] README menyatakan `It serves two events` lalu mencantumkan tiga event. `docs/modules/README.md:18` masih menyebut satu event. Diagram `notification/ui.md:11` dan `notification/flow.md:65` mengarahkan semua notifikasi ke PO Tracking. `notification-bell.tsx:39-45` mengarahkan kedua tipe QC ke PO Delivery.
  fix: Selaraskan jumlah event menjadi tiga. Pisahkan tujuan navigasi pembayaran dan QC dalam kedua diagram. Perbarui daftar pemanggil `notifyAccounts` di `notification/flow.md:79`.

- id: F12
  severity: low
  rule: D13, BR4
  path: docs/modules/notification/data.md:11-13
  evidence: [Certain] ERD menggunakan `||--o{` untuk ketiga sumber. Diagram tersebut mewajibkan setiap notifikasi mempunyai satu payment, satu count, dan satu receipt sekaligus. `notifications_source_check` mewajibkan tepat satu sumber sesuai tipe.
  fix: Gunakan kardinalitas sumber opsional untuk setiap relasi. Tambahkan keterangan bahwa ketiganya saling eksklusif.

- id: F13
  severity: low
  rule: AB5, T18
  path: docs/modules/qc/receive-quantity-difference/README.md:6
  evidence: [Certain] `Plans: none yet` bertentangan dengan tautan plan pada baris 3. C8 pada baris 211 hanya mencakup AB1–AB4, meskipun AB5 tercatat pada baris 187. `docs/lessons/L599-recipient-change-needs-ux-gate.md:21` menunjuk T15 untuk tes bell, sedangkan plan menempatkannya pada T18.
  fix: Isi tautan plan, perluas C8 sampai AB5, dan koreksi rujukan L599 menjadi T18.

- id: F14
  severity: low
  rule: BR3, AC19, DS-W03
  path: docs/modules/qc/receive-quantity-difference/ui.md:30
  evidence: [Certain] Dokumen menyatakan server 422 selalu membuka dialog konfirmasi. Baris 75 dan tabel States juga belum menjelaskan pengecualian respons kedaluwarsa. `incoming-receive-dialog.tsx:238-243` menampilkan `STALE_CONFIRMATION_MESSAGE` ketika versi Incoming atau PO berubah.
  fix: Dokumentasikan kedua jalur 422. Versi yang sama membuka konfirmasi. Versi berbeda menampilkan pesan pemeriksaan ulang pada form.

- id: F15
  severity: low
  rule: S22, API9
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:19655
  evidence: [Certain] Deskripsi menerima 0–5 `packing_list_files` dan 0–5 `sj_files` tanpa menyebut batas gabungan. `incoming-arrival-files.shared.ts:46-47` menolak jumlah gabungan di atas lima dengan `DOCUMENT_LIMIT_REACHED`. Deskripsi juga belum mencantumkan `QC_FG_QTY_NOT_WHOLE` yang dibuktikan `incoming.routes.test.ts:434-444`.
  fix: Tambahkan batas lima berkas gabungan, kode penolakan jumlah berkas, dan kode 422 untuk pecahan FG.

Coverage: [Certain] Saya meninjau diff tersimpan `ed062d6ff..4498d1071`, perubahan produksi BE, FE, shared, kedua migrasi, perubahan tes, Postman, dokumentasi modul, plan N1–N11 dan ledger, catatan CODE BE/FE r1–r3, serta kedua bukti security.

- **FE r3 F10** selesai. `incoming-receive-dialog.tsx:166-190,296-303` membatasi `confirming` pada permintaan konfirmasi sendiri. Tes baris 772–807 mencakup kedua jalur reload.
- **FE r3 F14** selesai dalam kode. Tes baris 744–762 dan 808–846 mencakup perubahan versi Incoming, PO, dan resend.
- **FE r3 F15** selesai sebagai koreksi proses. Penyimpangan dua putaran sebelumnya tercatat. Putaran ketiga menggunakan tes terdampak dan typecheck.
- **Kontrak dan route** cocok. Saya memeriksa prefix `/api/app`, route Incoming, permission registry, multipart parser, `validate`, `requirePerm`, serta tiga operasi notifikasi self-service.
- **422** cocok. `ValidationError.details.items[]` diteruskan melalui error handler dan `ApiClientError.body`, kemudian dibaca dengan `QCReceiveConfirmationDetailsSchema.safeParse`.
- **Notifikasi** cocok. Saya memeriksa snapshot referensi, agregasi batch, item absen, urutan item, filter kategori, pengecualian aktor, mark read, dan navigasi.
- **Idempotency, race, N+1** tidak ditemukan masalah baru. Saya memeriksa hash lama dan baru, replay, permintaan paralel, transaksi, FK, unique key, nested select, dan panggilan HTTP.
- **OWASP A01/API1/API5/API7, A02/API8, A05, A06/API6, A08–A10, API3–API4** tidak ditemukan masalah keamanan baru pada perubahan yang diperiksa. API9 memiliki kekurangan dokumentasi pada F15. A03, A04, A07/API2, dan API10 tidak memiliki perubahan terkait.
- **Persyaratan** mencakup BR1–BR9, AC1–AC28, AB1–AB5, lot-inspection BR26/BR34 dan AC29, serta final-decision BR29. Output parity tersimpan menunjukkan `0 error, 0 warn`.

Limitations: [Certain] README fitur baru dan plan hanya mendefinisikan AC1–AC28. AC29 yang tersedia berasal dari lot-inspection. T24 belum selesai. Kegagalan AC35 pada pengujian gabungan belum terbukti penyebabnya. Saya tidak menjalankan Git, tes, gate, atau browser, dan tidak mengubah berkas apa pun.
````
