# DESIGN review r2 — po-number-format

- Reviewed commit: `9acbefce5` (delta `966c4edf0..9acbefce5`)
- Stage: DESIGN, round 2 (delta round; previous: [r1](2026-12-01-po-number-format-design-r1.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_415e0865194d`, dispatch `ctx_2d4577ffd28f`, message `msg_db57b0875f95` (saved from `orca orchestration inbox`, the scratch copy was cleared)
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Field respons wajib memutus replay keputusan lama. Guard registry baru juga memungkinkan deadlock antara amend dan penulisan SQL langsung. Desain masih perlu menyelaraskan alokasi, penanganan hasil tak pasti, dan beberapa kriteria penerimaan.

Findings:
- id: R2-F1
  severity: high
  rule: H06, S11
  path: docs/modules/purchase/po-number-format/api.md:68
  evidence: Field number_series menjadi wajib, tetapi findDecisionReplay mem-parse snapshot tersimpan dengan ResponsePurchaseOrderSchema saat ini (decision-request.shared.ts:54–62). Replay approve atau submit dari sebelum rilis akan gagal parse. GET daftar juga memakai schema itu melalui purchase-order.mapper.shared.ts:424–427, sementara api.md:21 menyebut respons daftar tetap.
  fix: Pisahkan schema detail yang mewajibkan field dari schema daftar dan pembaca snapshot lama. Uji replay approve dan submit dari snapshot sebelum rilis, serta GET daftar yang tetap kompatibel.

- id: R2-F2
  severity: high
  rule: D14, T07
  path: docs/modules/purchase/po-number-format/data.md:42
  evidence: Amend memegang PO A dengan FOR UPDATE (purchase-order.shared.ts:611–620). SQL langsung yang menambahkan alias retired POL20261201001-A untuk A mengambil advisory lock seri POL:20261201/001 sebelum FK meminta KEY SHARE pada A. Amend lalu mencoba mendaftarkan POL20261201001 dan menunggu advisory lock tersebut. Kedua transaksi saling menunggu. FK registry ada di schema.prisma:2399.
  fix: Selaraskan urutan lock pemilik dan guard untuk penulis SQL langsung. Tetapkan urutan untuk semua penulis dan tambahkan uji held-lock yang mencakup FK pada PO yang sama.

- id: R2-F3
  severity: medium
  rule: BR5, BR14, BR16, D13
  path: docs/modules/purchase/po-number-format/data.md:58
  evidence: Algoritme menjaga kontinuitas selama klaim lama tetap ada. Guard pada baris 42 mengizinkan perubahan po_number ke teks tanpa seri. Jika alias retired POL20261203001 diganti, pencarian alias kehilangan teks asli meski PO masih ada. Manual 001 kini bisa menerbitkan ulang teks itu. Penghapusan cascade yang disebut baris 58 juga membuka nilai untuk mode manual, yang tidak memeriksa last_value.
  fix: Jaga identitas nomor registry tetap utuh untuk PO yang masih ada. Nyatakan batas invariant saat cascade berlangsung dan selaraskan jaminan reuse manual dengan kebijakan penghapusan yang berlaku.

- id: R2-F4
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/po-number-format/data.md:68
  evidence: Urutan WO sebelum sequence sudah benar. Daftar lock masih melewatkan supplier yang ikut dikunci pada purchase-order.shared.ts:620, RM pada po.service.ts:1196–1205 dan :1333–1349, serta supplier_materials pada amend.service.ts:211–218. flow.md:59–62 menaruh pemeriksaan aktif per RM sebelum lock baris PO, sedangkan amend.service.ts:46–75 mengambil lock baris lebih dulu.
  fix: Tetapkan urutan lengkap per jalur, termasuk lock kondisional. Selaraskan flow dengan urutan itu dan beri AB10 fixture yang mencapai lock WO dan sequence di kedua transaksi.

- id: R2-F5
  severity: medium
  rule: BR5, BR10, D12
  path: docs/modules/purchase/po-number-format/flow.md:81
  evidence: Jalur otomatis N menuju W pada baris 94, tetapi W menyatakan last_value tidak berubah. Baris 97 juga merujuk diagram penerbitan yang mengubah status ke ORDERED. Amend gabungan bisa menentukan status dari kuantitas baru (amend.service.ts:331–334).
  fix: Pisahkan fungsi alokasi dari transisi status. Gambarkan jalur otomatis menaikkan last_value dan jalur manual atau pertahankan nilai menjaga counter. Biarkan amend menulis status hasil aturannya sendiri.

- id: R2-F6
  severity: medium
  rule: FS12, DS-M07, T08
  path: docs/modules/purchase/po-number-format/ui.md:147
  evidence: Desain menyentuh dialog approve dan submit tetapi hanya menyebut kanal error lama. docs/DESIGN.md:904 dan backlog B4 mewajibkan FS12 untuk dialog yang disentuh. approve-dialog.tsx:64–66 menandai semua 409 sebagai stale. submit-dialog.tsx:91–103 juga menandai 409 prefix hilang dan sequence habis sebagai stale. Kriteria baru belum membuktikan replay penerbitan hanya memberi satu nomor dan satu efek keputusan.
  fix: Tetapkan penanganan berdasarkan kode untuk kedua dialog dan adopsi status hasil FS12 di keduanya. Uji replay approve dan submit, termasuk nomor, versi, dan audit.

- id: R2-F7
  severity: medium
  rule: FS12, FQ08, T08
  path: docs/modules/purchase/po-number-format/ui.md:140
  evidence: Desain mempertahankan attempt setelah sheet ditutup, sedangkan ADR 0015:51–63 membedakan sheet yang tersembunyi dari penutupan yang dikonfirmasi. Desain belum menetapkan tempat membuka ulang saat refetch menyembunyikan Ubah PO, atau kode setelah replay yang boleh mengakhiri status tak pasti. AC44–AC46 hanya membuktikan replay berurutan dan resend sukses. AB9 menyebut paralel tetapi menautkan dua AC berurutan.
  fix: Tetapkan pemilik slot di atas percabangan tampilan, perilaku tutup dan buka ulang, pemeriksaan identitas, opt-in apiFetch, serta hasil tiap penolakan resend. Tambahkan verifikasi kasus FQ08, request paralel, dan scope idempotency per aktor.

- id: R2-F8
  severity: medium
  rule: S02, T08
  path: docs/modules/purchase/po-number-format/flow.md:66
  evidence: Replay disimpan dalam transaksi, tetapi controller baru menulis activity log setelah commit dan melewatinya pada replay. Jika proses berhenti sesudah commit atau logActivity gagal, replay sukses dengan nol activity log. AC44 menjanjikan tepat satu. Logger lama memang menelan kegagalan (activity-logger.ts:61–76).
  fix: Tulis activity log yang diwajibkan AC44 dalam transaksi efek pertama dengan identitas audit yang sama, atau gunakan pencatatan durabel yang dideduplikasi. Uji sela gagal antara commit dan jawaban.

- id: R2-F9
  severity: medium
  rule: BR12, FF03, FF06, DS-M01
  path: docs/modules/purchase/po-number-format/ui.md:194
  evidence: Jika pengguna memilih Format baru lalu mengganti tanggal, opsi menghilang tetapi numberMode dapat tetap AUTOMATIC. Konverter mengirim kombinasi yang AC41 tolak. Desain masih menamai field manual manualSequence meski F7 meminta nama sequence. Selain itu, ui.md:198–201 menaruh semua NUMBER_TAKEN di field, sedangkan api.md:97 mendefinisikan konflik otomatis tanpa path yang dapat terjadi saat menyimpan perubahan tanggal.
  fix: Reset pilihan ke KEEP/Otomatis ketika Format baru tidak berlaku. Tegaskan nama field sequence dan daftar perubahan konverter. Tampilkan konflik otomatis tanpa path di Alert dan uji kedua mode konflik.

- id: R2-F10
  severity: medium
  rule: H06, DS-O03
  path: docs/modules/purchase/po-number-format/ui.md:160
  evidence: Aturan pencil di baris 66–68 hanya menyebut number_series bukan null, sementara field juga bisa absen. Pada API lama, form tetap menawarkan amend bagian lain, tetapi Simpan selalu mengirim idempotency_key (baris 97). Schema API lama menolak key asing (amend.schema.ts:45–65).
  fix: Syaratkan objek series yang tersedia untuk pencil. Dokumentasikan kompatibilitas atau blokir submit terhadap API lama sampai versi cocok. Tambahkan AC untuk respons tanpa field.

- id: R2-F11
  severity: medium
  rule: BR5, BR6, BR10, BR13, BR14
  path: docs/modules/purchase/po-number-format/README.md:341
  evidence: AB1 menjanjikan kelanjutan ketika manual 999 berhasil. Jika 001–998 sudah terisi, alokasi berikutnya 409. AB3 hanya menghasilkan 006 jika 006 bebas. AB6 menyatakan tanggal dalam body ditolak, padahal po_date root sah. AB8 juga menolak nilai retired milik sendiri secara umum, padahal MANUAL 026 pada 20 September sah bila alias sendiri memakai 22 September dan teks target belum pernah dipakai.
  fix: Tambahkan dua kondisi batas untuk 999. Nyatakan 006 bebas dan kedua PO berbeda di AB3. Bedakan tanggal root dari tanggal di objek nomor. Batasi konflik alias sendiri pada teks yang sama. Selaraskan deskripsi exhausted di api.md:98–99 dengan rentang BR6.

- id: R2-F12
  severity: medium
  rule: BR6, BR10, T07
  path: docs/modules/purchase/po-number-format/README.md:316
  evidence: Dua klaim 026 pada AC39 hanya dapat dibuat sebagai fixture sebelum guard aktif (data.md:42–44). AC51 tidak memeriksa baris approval atau riwayat SUBMITTED, walau submit menulis keduanya sebelum alokasi (approval.service.ts:202–226). AC56 tidak menjamin tanggal target melewati aturan WO, sehingga request bisa berhenti dengan 422 sebelum menguji exhaustion.
  fix: Jelaskan cara menyiapkan pasangan legacy lewat migrasi. Periksa approval dan riwayat pada rollback submit. Tetapkan fixture AC56 tanpa WO atau dengan tanggal target yang sah. Nyatakan juga 050 bebas pada AC27.

- id: R2-F13
  severity: medium
  rule: S05, S14
  path: docs/modules/purchase/po-number-format/ui.md:169
  evidence: Matriks dan api.md:12–13 sudah memperbaiki kunci dan pemisahan tugas. Keduanya masih memberi allow tanpa status PENDING_APPROVAL atau DRAFT. Service menolak status lain sebelum tindakan (approval.service.ts:138, :282). Baris pembuat atau pengaju juga memberi akses baca tanpa menyatakan prasyarat read.
  fix: Tulis status dan prasyarat baca per tindakan. Nyatakan AC48 menggunakan PO PENDING_APPROVAL dengan approval aktif dan versi yang cocok.

- id: R2-F14
  severity: low
  rule: BR4, BR7
  path: docs/modules/purchase/po-number-format/data.md:32
  evidence: Kalimat ERP never issues PRO bertentangan dengan BR7. Deployment boleh memilih PRO sebagai prefix fragrance dan menerbitkan PRO22092026-026 untuk seri PRO:2026. Seri harian PRO:20260827 pada AC54 tetap legacy.
  fix: Batasi klaim legacy pada seri harian PRO.

- id: R2-F15
  severity: low
  rule: module-documentation 2, docs/conventions/discovery.md §5
  path: docs/modules/purchase/po-number-format/api.md:19
  evidence: Saat memindahkan GET integrasi, tabel baru menghapus keterangan scope izin. GET daftar hanya menunjuk nama layar tanpa baris Elements. README.md:132–133 masih tidak memberi path:line untuk pembaca QC, forecast, tracking, dan print yang disebut F16.
  fix: Rujuk izin yang berlaku dan baris konsumen daftar. Lengkapi sumber call site yang tetap membaca nomor sekarang melalui relasi PO.

Round 1 check:
F1: not fixed — WO kini mendahului sequence, tetapi daftar lock belum lengkap dan guard baru membuka siklus lain.
F2: not fixed — suffix dan kolom turunan dijaga. Perubahan identitas masih dapat menghilangkan klaim lama, dan urutan FK menimbulkan deadlock.
F3: not fixed — pembuatan row dan pemetaan SQLSTATE benar. Jalur guard otomatis belum konsisten sampai UI dan belum punya uji race yang memeriksa hasilnya.
F4: fixed — BR10 menerapkan ketiga fallback Q21 dan pemeriksaan pemilik berjalan setelah lock.
F5: fixed — pratinjau dan ringkasan memakai alias retired. AC40 menghasilkan FOM22092026-028.
F6: not fixed — API, flow, dan AC41 sudah selaras. Form belum menetapkan transisi ketika tanggal berubah sesudah Format baru dipilih.
F7: not fixed — objek strict dan path validasi sudah ditetapkan. Nama field form, daftar perubahan konverter, dan kanal konflik tanpa path perlu diselaraskan.
F8: not fixed — BR14, API, dan flow membedakan alias sendiri serta no-op. AB8 masih menolak penggunaan ulang nilai sendiri pada tanggal lain.
F9: not fixed — Q22 sudah masuk BR17 dan replay amend. Kompatibilitas snapshot, audit, dan status hasil belum lengkap.
F10: not fixed — order dan publish serta larangan menyetujui PO sendiri sudah benar. Prasyarat status dan satu prasyarat baca masih hilang.
F11: rejection fails — klaim berurutan berlaku selama registry utuh. Desain mengizinkan perubahan identitas dan cascade yang membuka nilai di bawah last_value. BR6 dan AC49 sudah benar. AB1 dan AB3 masih perlu batas fixture.
F12: fixed — grammar SQL dan TypeScript sama. Keempat hasil seri dan lima hasil tanpa seri di AC54 cocok.
F13: not fixed — kasus block dan null tertutup. Respons tanpa field belum aman bagi pencil dan amend yang lain.
F14: fixed — Select memenuhi Q23 dan DS-O02. Sheet dicatat sebagai pengecualian DS-F04 sesuai D1.
F15: not fixed — fixture umum, ETA, dan uji block sudah diperbaiki. AC51 dan prasyarat jalur uji tertentu masih kurang.
F16: not fixed — sumber sort, lookup alias, dan konverter sudah benar. Pembaca QC, forecast, tracking, dan print masih tanpa rujukan call site.
F17: fixed — status, konsumen QC, sumber version/category, dan langkah Ready sudah jelas. Tabel baru masih memiliki kekurangan terpisah pada izin dan rujukan konsumen.

Coverage: Delta 966c4edf0..9acbefce5 untuk README.md, api.md, data.md, flow.md, dan ui.md, beserta 17 disposition r1. Saya menghitung contoh nomor yang berubah, memeriksa AB1–AB11 dan Q21–Q23, menelusuri konsumen endpoint dan sumber data layar, serta memeriksa 56 sel Screen dan matriks izin. Pemeriksaan D09 menemukan satu kueri untuk pencarian nilai dan penggunaan supplier yang sudah dimuat. Pemeriksaan S11 dan D12–D14 mencakup scope replay, snapshot, audit, urutan lock, FK, dan rollback.
Limitations: Review terbatas pada delta dan sumber yang mendukung klaimnya. Data produksi dan aplikasi QC eksternal tidak diperiksa. Tes dan gate tidak dijalankan.
[payload] {"taskId":"task_415e0865194d","dispatchId":"ctx_2d4577ffd28f","outcome":"succeeded"}
```

## Dispositions (author, `claude:claude-opus-5-5`)

Each finding was checked against the code. One fix added scope; the user decided it first (Q24,
module README → Clarifications → "DESIGN review r2 session 2026-12-01").

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R2-F1 | high | Accepted | Confirmed: `findDecisionReplay` parses stored snapshots with the current schema (`decision-request.shared.ts:54-62`), and the list maps rows through it (`purchase-order.mapper.shared.ts:424-427`). Fix: `number_series` stays optional and nullable for good (`api.md` → Response addition, README H06). AC57, AC58 test approve and submit replays |
| R2-F2 | high | Accepted | Confirmed: `lockPurchaseOrder` takes `FOR UPDATE OF po, supplier` (`purchase-order.shared.ts:611-620`), which blocks the FK `KEY SHARE`. Fix: the guard locks the owner PO row `FOR KEY SHARE` before its advisory lock (`data.md` → Changes, Locks); AB12 held-lock SQL test |
| R2-F3 | medium | Accepted | Fix: the guard refuses an update that changes `po_number` or `po_id` of a registry row. The invariant names its boundary: a direct SQL delete of a numbered PO cascades its registry rows (po-number-edit D11, user decision O6), so a manual value may reuse a freed value (`data.md` → Invariants). AB11 covers the identity update |
| R2-F4 | medium | Accepted | Confirmed the RM locks (`po.service.ts:1196-1201`, `:1333-1349`), the supplier lock, and the `supplier_materials` lock (`amend.service.ts:211-218`). Fix: `data.md` → Locks states the rule (the sequence row is the last row lock) and the order per path with citations; `flow.md` follows the code order (lines locked right after the version check, `amend.service.ts:46`); AB10 names a fixture that reaches both locks |
| R2-F5 | medium | Accepted | Fix: one allocation function that changes no status (`flow.md` → Allocation); the number step shows which branches move `last_value`; the amend writes the status of its own quantity rules (step 6, step 8) |
| R2-F6 | medium | Accepted (user Q24) | Confirmed: both dialogs map every 409 to stale (`approve-dialog.tsx:66`, `submit-dialog.tsx:102`). Fix: both dialogs map by code and adopt the outcome layer (`ui.md` → dialogs, uncertain state); AC57–AC61 |
| R2-F7 | medium | Accepted | Fix: the slot owner is `PurchaseOrderDetailPage`, above its loading and error switch (`po-detail-page.tsx:7-25`, ADR 0015 §8); one slot per PO for the three commands; a confirmed close ends the attempt; a hidden form gives the "Buka Form" `Alert`; the codes that end a resend are listed per command (`flow.md`). AC64 (parallel), AC65 (hidden form), AC67 (per-actor scope); the FQ08 paths go to the plan as the test list of each hook |
| R2-F8 | medium | Accepted | Fix: the amend writes its activity log in the transaction with `logActivityForTransaction`; the controller logs only as a fallback and not on a replay (`receipt.service.ts:491`, `receipt.controller.ts:25` precedent, R002 shape kept). AC44 now says where the one entry is written |
| R2-F9 | medium | Accepted | Fix: a date change resets "Format baru" to "Otomatis" (AC62); the form field is `sequence`; the converter changes are listed; a `PURCHASE_ORDER_NUMBER_TAKEN` without a field goes to the sheet `Alert` (AC66) |
| R2-F10 | medium | Accepted | Fix: the pencil needs `number_series` present and not null; an absent field shows the reload note (AC63). `api.md` → Contract changes names the 400 in both directions during the release switch |
| R2-F11 | medium | Accepted | Fix: AB1 says the period ends after `998`; AB3 states that `005` and `006` are free and the POs differ; AB6 keeps the root `po_date` valid; AB8 limits the own-number refusal to the same text; the exhausted rows of `api.md` name the BR6 range |
| R2-F12 | medium | Accepted | Fix: AC39 says how the legacy pair is built (guard trigger off for that insert, or a migration test); AC51 checks the approval row and the `SUBMITTED` change row; AC56 uses a PO without WO lines; AC27 states that `050` is free |
| R2-F13 | medium | Accepted | Fix: the matrix header names the status of each action and says every row holds `read`; AC48 uses a `PENDING_APPROVAL` PO with an active approval and the current version |
| R2-F14 | low | Accepted | Fix: `data.md` → Number grammar limits the legacy claim to daily series of other prefixes; a fragrance prefix `PRO` has a yearly key |
| R2-F15 | low | Accepted | Fix: the integration row names its scopes (`packages/shared/src/integration/scope.ts:20-22`); the list row names `po-list-table.tsx`; README cites each reader of `po_number` with `path:line` |

Round 1 F11: the reviewer's check "rejection fails" holds for the cases the r1 design allowed
(identity change, cascade). Those cases are now closed or named (R2-F3).

Candidate lessons: R2-F1 (a required response field breaks stored response snapshots that the
same schema parses) is new. Lesson L361 is written in this commit.
