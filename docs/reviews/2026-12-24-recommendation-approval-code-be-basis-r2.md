# CODE review r2 — Recommendation approval, track be-basis

- Reviewed commit: 7717bd6ddc (delta 4f7a4e493b..7717bd6ddc, apps and packages, branch feature/recommendation-approval-v3-contract)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_a106abd36a6f
- Verdict: REVISE (B1: 2 medium, 3 low; B2: 1 medium, 1 low; B3: 3 medium). Three mediums are one defect (the replace pairing regression). B3-R1-F3 is reopened with a two-unit counterexample and accepted
- Round: 2
- Review checkout: detached scratch checkout at 7717bd6ddc; `git status --short` empty before and after

## Slice B1

Verdict: REVISE
Summary: [Certain] Delta membuka regresi pada `replaceDraft` yang dapat menyimpan alokasi WO ke baris PO milik item lain. Validasi runtime preview sudah menolak detail pemasok yang kosong, tetapi tipe DTO masih mengizinkannya. Tiga perbaikan fixture masih belum lengkap.

Findings:
- id: B1-R2-F1
  severity: medium
  rule: D14, S05
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1934
  evidence: `lockAllocatedWorkOrders` membiarkan ID baru yang belum terlihat lewat. Jika WO item B berstatus `APPROVED` dengan 100 PCS baru terlihat setelah pembacaan `visible` di gate, `collectWorkOrders` pada baris 1946 dapat mengambilnya. Replace yang mengalokasikan 30 PCS dari WO itu ke baris item A dapat lolos. Validasi pasangan yang sebelumnya memakai hasil `collectWorkOrders` telah dihapus dari `validateDraftItems`.
  fix: Gunakan satu hasil row lock untuk memeriksa cakupan unit, pasangan item–WO, dan kuantitas. Tolak ID yang belum terlihat saat lock itu. Kembalikan `STALE_RM_WORK_ORDER` jika WO yang terkunci belum tercakup oleh unit lock.

- id: B1-R2-F2
  severity: medium
  rule: H01, BR24
  path: packages/shared/src/forecast/recommendation/recommendation-approval.schema.ts:114
  evidence: `.refine()` menolak `SUPPLIER_MISSING` tanpa `rows` saat parsing. Tipe `ResponseRecommendationApprovePreviewDTO` pada baris 126 masih menerima `{ unit, label, cause: "SUPPLIER_MISSING" }` karena `rows` tetap opsional dalam tipe yang diinferensikan.
  fix: Gunakan union berdasarkan `cause`. Wajibkan `rows` dengan minimal satu item pada cabang `SUPPLIER_MISSING`. Pertahankan bentuk cabang lain.

- id: B1-R2-F3
  severity: low
  rule: T01, BR7
  path: apps/api/src/test/fixtures/recommendation-units.ts:117
  evidence: Fixture mengisi `approved_by` WO dengan `STAGE_FIXTURE_ACTOR`. Baris APPROVER memakai `options.approver.email` atau `STAGE_APPROVER.email`. Kedua email bahkan berbeda pada konfigurasi default, dan WO yang sudah `APPROVED` melewati pembaruan snapshot.
  fix: Isi snapshot setiap WO positif dari approver dan waktu approval yang sama dengan baris APPROVER. Uji kesamaan nilai tersebut.

- id: B1-R2-F4
  severity: low
  rule: T01, BR15
  path: apps/api/src/test/forecast/sign-off/recommendation-flow.fixtures.ts:64
  evidence: Satu alokasi 10 pada baris Draft PO berkuantitas 10 memperbaiki jumlah alokasi. `coverage.ts:62–67` tetap menghitung `open_qty = 10 − 0 − 0 − 0 − 0 = 10`. Fixture `fxrev` di `recommendation-fixtures.test.ts:159` menyisakan `open_qty = 20` dengan pola yang sama. Keduanya masih akan ditolak oleh revise produksi.
  fix: Siapkan penyelesaian PO yang sah sebelum membentuk `REVISION_REQUIRED`. Tegaskan `open_qty = 0` melalui pembaca coverage produksi.

- id: B1-R2-F5
  severity: low
  rule: T01, BR4
  path: apps/api/src/test/fixtures/recommendation-units.ts:107
  evidence: Panggilan `APPROVED` lalu `DRAFT` pada unit dengan WO 5 PCS mengakhiri kedua sign-off dengan `REVOKED`. Pemeriksaan baru membaca `DRAFT` dan menerima hasilnya, sementara WO 5 PCS tetap `APPROVED`. `flow.md:59` menetapkan transisi dari `APPROVED` ke `REVISION_REQUIRED` melalui revise.
  fix: Validasi prasyarat `DRAFT` sebelum menulis. Batasi helper ke unit baru dan uji bahwa pemanggilan pada unit `APPROVED` ditolak tanpa mengubah baris.

Round 1 status:
- B1-R1-F1: partly fixed — Runtime menolak `rows` yang hilang atau kosong. Tipe DTO masih menerima keduanya.
- B1-R1-F2: fixed — Wrapper `RepeatableRead` read-only mencakup seluruh pembacaan tahap. Tes baru menyisipkan commit WO 25 di antara pembacaan konten dan sign-off.
- B1-R1-F3: partly fixed — Submit fixture memerlukan WO positif. Snapshot approval belum konsisten dengan baris APPROVER.
- B1-R1-F4: partly fixed — Alokasi pengisi sudah dihapus. Kuantitas terbuka baris PO masih positif.
- B1-R1-F5: partly fixed — Fixture menolak unit yang terakhir `REVISED`, tetapi masih menerima transisi `APPROVED` ke `DRAFT`.
- B1-R1-F6: fixed — Cleanup menghapus berdasarkan ID yang dikembalikan `createManyAndReturn`. Tes mencakup baris legacy yang sudah ada.
- B1-R1-F7: fixed — Tes membentuk fingerprint legacy dari serialisasi empat kolom yang independen dari helper produksi.
- B1-R1-F8: fixed — `finally` melepas lock dan menunggu transaksi pesaing saat penantian waiter atau inspeksi gagal.
- B1-R1-F9: fixed — Kedua gate memakai `assertLockedWorkOrderUnits`. T14 tetap memfilter target setelah memeriksa cakupan lock. Regresi pada WO yang terlambat terlihat tercatat di B1-R2-F1.

Coverage: Delta B1, sembilan temuan putaran pertama, Dispositions, dan pemanggil T14 yang terdampak. Migrasi, tes migrasi, `material.service.ts`, `candidates.service.ts`, dan pembaca konten produksi tidak berubah dalam delta.

Limitations: Review statis dari delta dan berkas terkait. Tes, gate, dan migrasi tidak dijalankan. Wiring pembaca snapshot di `be-core` berada di luar delta. Pemeriksaan posisi awal `bun run team:whoami` memanggil Git secara tidak langsung dan gagal membaca `origin/staging`.

## Slice B2

Verdict: REVISE
Summary: [Certain] Delta memperbaiki urutan pemeriksaan pada helper aksi bertanda tangan. Pemakaian helper validasi lock set pada `replaceDraft` masih memungkinkan alokasi ke WO milik item lain jika WO itu baru terlihat setelah pemeriksaan.

Findings:
- id: B2-R2-F1
  severity: medium
  rule: D14
  path: `apps/api/src/modules/application/purchase/po/po.service.ts:1478`
  evidence: Draft untuk item A meminta alokasi 30 PCS dari WO 100 PCS milik item B. Jika WO B belum terlihat saat penguncian baris dan pembacaan ulang di `recommendation-gate.shared.ts:100`, pemeriksaan unit dan pasangan item melewatinya. Jika WO B menjadi terlihat dengan status `APPROVED` sebelum `collectWorkOrders` di `po.service.ts:1946`, pembacaan kedua menerima WO itu. Delta menghapus pemeriksaan pasangan dari validasi akhir di `po.service.ts:1089`, sehingga draft dapat menyimpan 30 PCS dari WO B pada baris A.
  fix: Gunakan satu set baris WO yang dikunci untuk validasi lock set, pasangan item, dan penulisan draft. Tolak ID yang belum tercakup sebelum penulisan.

- id: B2-R2-F2
  severity: low
  rule: T07
  path: `apps/api/src/test/forecast/sign-off/recommendation-action-request.test.ts:337`
  evidence: Stub batas langsung melempar 422. Jika pemulihan dipindah ke sebelum `assertBound`, rollback tetap menghapus perubahan `EMPTY_ENDED` dan semua assertion setelah transaksi tetap lulus.
  fix: Dalam `assertBound`, baca baris konfirmasi melalui `tx` dan pastikan `ended_at` masih `null` sebelum melempar 422.

Round 1 status:
- B2-R1-F1: partly fixed. `recommendation-action-request.shared.ts:96–101` menjalankan replay kedua, batas, lalu pemulihan. Tes memakai stub 422 dan belum membuktikan urutan tulis atau kasus di atas 2.000 WO.
- B2-R1-F2: rejection stands. BR27 yang diklarifikasi menghitung 12 dari 10 sebagai penuh. `sign-off.legacy-guard.test.ts:185–193` memeriksa bahwa maker sign menjawab 409 `RECOMMENDATION_LEGACY_CLOSED`.
- B2-R1-F3: fixed. `recommendation-gate.shared.ts:92–107` memusatkan validasi lock set. `assertWorkOrderUnits` dan gate alokasi memakai helper tersebut. Regresi pada `replaceDraft` tercatat di B2-R2-F1.
- B2-R1-F4: fixed. `recommendation-action-request.test.ts:87–94` memeriksa hasil normalisasi UUID sebelum akses database.
- B2-R1-F5: fixed. `recommendation-action-request.test.ts:235–244` membandingkan hasil replay dengan hasil pemenang dan JSON tersimpan.
- B2-R1-F6: fixed. `sign-off.legacy-guard.test.ts:314–350` mencakup maker revoke, approver sign, dan approver revoke pada ketiga scope, dengan dua respons 409 dan satu jalur sukses.

Coverage: Saya memeriksa delta B2, enam disposisi ronde 1, urutan replay dan pemulihan, pembacaan ulang P2002, validasi lock set bersama, serta matriks HTTP legacy ketiga scope.

Limitations: Review statis berdasarkan diff dan sumber lokal. Git, tes, dan gate tidak dijalankan. Pemanggil produksi aksi bertanda tangan belum ada pada checkpoint ini, sehingga batas batch aktual dan pemeriksaan tahap, ID, versi, serta marker pada endpoint belum dapat diverifikasi.

## Slice B3

Verdict: REVISE
Summary: [Certain] Delta masih memungkinkan replace menyimpan alokasi untuk item yang salah. Gate juga dapat mengungkap status unit lewat item yang tidak dapat dibeli. Dua replace paralel dapat sama-sama lolos meski salah satunya harus ditolak dalam setiap urutan serial.

Findings:
- id: B3-R2-F1  
  severity: medium  
  rule: D14, BR28  
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1935  
  evidence: Replace meminta alokasi 30 PCS pada baris item A untuk WO item B berkapasitas 100 PCS. WO itu belum terlihat saat row lock maupun saat pemeriksaan di `recommendation-gate.shared.ts:100`. Jika WO menjadi `APPROVED` dan terlihat sebelum `collectWorkOrders` di baris 1946, pembacaan kedua menerimanya. Pemeriksaan pasangan di baris 1089 sudah dihapus. Replace dapat menyimpan 30 PCS pada pasangan yang salah, tanpa memeriksa unit WO tersebut.  
  fix: Gunakan hasil row lock pertama untuk gate, validasi pasangan, dan penulisan. Kembalikan `STALE_RM_WORK_ORDER` jika hasil lock berisi WO yang belum tercakup oleh unit lock.

- id: B3-R2-F2  
  severity: medium  
  rule: S05  
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1459  
  evidence: Baris dengan `item_id` yang tidak ada tetap dapat menyebut WO milik item B. Kondisi `!item` melewati pemeriksaan pasangan. Gate di baris 1489 dapat menjawab `RECOMMENDATION_FLOW_UNIT` atau `RECOMMENDATION_LEGACY_CLOSED` sebelum validasi item di baris 1033.  
  fix: Tolak item yang tidak dapat dibeli dan pasangan item–WO yang salah sebelum memeriksa status unit. Pertahankan pemeriksaan izin kategori sebelum gate.

- id: B3-R2-F3  
  severity: medium  
  rule: D14, BR27, PI1  
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1489  
  evidence: Ambil dua unit legacy pada bulan yang sama. Unit U berisi A 90/100 dan B 100/100. Unit V berisi C 90/100 dan D 100/100. Replace pertama menaikkan A ke 100 dan memindahkan alokasi D sebesar 100 PCS ke 10 BOX. Replace kedua menaikkan C ke 100 dan memindahkan alokasi B dengan konversi yang sama. Dengan supplier dan item yang berbeda, kedua transaksi memegang unit lock `SHARED` dan mengunci WO yang berbeda. Keduanya dapat membaca U dan V masih terbuka. Jika transaksi pertama berjalan dulu, U menutup dan perpindahan B harus ditolak. Jika transaksi kedua berjalan dulu, V menutup dan perpindahan D harus ditolak.  
  fix: Serialkan pemeriksaan penutupan dan perubahan alokasi pada setiap unit terkait. Ambil lock dalam urutan unit yang tetap dan tambahkan uji konkurensi dua unit.

Round 1 status:  
B3-R1-F1 — partly fixed — Tes di `po.allocation-gate.test.ts:329` mencakup WO yang terlihat sebelum row lock. Replace masih dapat menerima WO yang baru terlihat sesudah pemeriksaan.  
B3-R1-F2 — partly fixed — Dispositions mencatat temuan ini diterima. Create dan replace menolak pasangan yang salah untuk item yang dapat dibeli. Item yang tidak dapat dibeli masih dapat memicu kode unit.  
B3-R1-F3 — not fixed — Dispositions menunjukkan urutan serial yang sah untuk contoh satu unit. Contoh dua unit di B3-R2-F3 tidak memiliki urutan serial yang mengizinkan kedua replace.  
B3-R1-F4 — fixed — Kedua jalur memakai `assertLockedWorkOrderUnits`. Pemeriksaan tahap tetap memakai target alokasi.  
B3-R1-F5 — fixed — `slices.arch.test.ts:32` menegaskan pasangan `from` dan `to` untuk E1–E6.  
B3-R1-F6 — fixed — `po.allocation-gate.test.ts:382` menguji pengurangan 30 ke 20 PCS pada baris yang sama dan memeriksa nilai tersimpan.

Coverage: Delta B3 pada `7717bd6ddc`, termasuk gate create dan replace, validasi pasangan, urutan lock, tes PO, dan assertion S1. Pemeriksaan kode yang tidak berubah terbatas pada konteks yang diperlukan untuk menelusuri dampak delta.

Limitations: Review statis. Tes dan gate tidak dijalankan. Saya menjalankan `bun run team:whoami` saat boot. Skrip itu memanggil Git secara internal dan operasi fetch gagal.

## Dispositions (orchestrator, ARC)

All findings are accepted. The fix owner is the be-basis track. Lows are fixed too.

- B1-R2-F1, B2-R2-F1, B3-R2-F1 (medium, one defect): accepted. The r1 fix moved the item to WO pairing check before the gate and removed it from `validateDraftItems`, so a WO that becomes visible after the lock-set check passes `collectWorkOrders` unchecked. Use one locked WO row set for the lock-set check, the pairing check, the gate, and the write. A WO id of the request that is not in that locked set answers 409 `STALE_RM_WORK_ORDER` before any write. Test: a WO of item B that becomes visible after the lock-set check is refused, and nothing is stored.
- B1-R2-F2 (medium): accepted. Make the preview skip a discriminated union on `cause`: the `SUPPLIER_MISSING` branch requires `rows` with at least one row in the type too. Keep the other branches. Add a type-level test (`expectTypeOf` or a `@ts-expect-error` case).
- B3-R2-F2 (medium): accepted. Refuse an item that cannot be bought (missing or inactive item) and a wrong item to WO pair before any unit-specific error. Keep the category permission check before the gate.
- B3-R2-F3 (medium): accepted; the r1 rejection of B3-R1-F3 was wrong. The r1 argument covered transactions on one unit. The two-unit case is a write skew: Tx1 closes U and moves an allocation of V, Tx2 closes V and moves an allocation of U; each serial order refuses one of them, but both pass under SHARED unit locks. Fix: an allocation writer whose gate reads the closed state of a legacy unit takes the unit lock of every legacy unit it reads or changes in EXCLUSIVE mode, in the fixed unit order of D14, before the gate. New-flow units keep their current mode. Add the two-unit concurrency test of the finding (a held-lock test: one transaction waits, then gets 409 `RECOMMENDATION_LEGACY_CLOSED`). Add a lesson: a serializability argument must cover transactions that read one unit and write another.
- B1-R2-F3 (low): accepted. Fill the approval snapshot of every positive WO from the same approver and time as the APPROVER row; assert equality.
- B1-R2-F4 (low): accepted. Settle the PO line in a valid way before REVISION_REQUIRED; assert `open_qty = 0` through the production coverage reader (both fixtures).
- B1-R2-F5 (low): accepted. The DRAFT helper refuses a unit that is not new, without a write; test it.
- B2-R2-F2 (low): accepted. Inside `assertBound`, read the confirmation row through `tx` and assert `ended_at` is still null before the 422.
