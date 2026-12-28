# CODE review r1 — Recommendation approval, track be-basis

- Reviewed commit: 4f7a4e493b (range 1c58f79c15^..4f7a4e493b, code under apps and packages, branch feature/recommendation-approval-v3-contract)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices (B1 contract fixes and stage T10, T11, SE1, T90; B2 T12, T13; B3 T14, T15, T16)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca workers of the contract and be-basis tasks
- Verdict: REVISE (B1: 2 medium, 7 low; B2: 2 medium, 4 low; B3: 3 medium, 3 low)
- Round: 1
- Review checkout: detached scratch checkout at 4f7a4e493b; `git status --short` empty before and after

## Slice B1

Verdict: REVISE
Summary: [Certain] Pada slice B1 commit `4f7a4e493b`, schema preview menerima `SUPPLIER_MISSING` tanpa detail item, padahal kontrak mewajibkannya. Pembacaan tahap juga dapat menggabungkan status dan isi unit dari dua snapshot berbeda. Pemeriksaan lock set T14 benar secara perilaku, dengan duplikasi berseverity rendah.

Findings:
- id: B1-R1-F1
  severity: medium
  rule: H01, BR24
  path: `packages/shared/src/forecast/recommendation/recommendation-approval.schema.ts:114`
  evidence: `rows` opsional untuk setiap `cause`. Preview dengan `cause: "SUPPLIER_MISSING"` dan tanpa `rows`, atau dengan `rows: []`, lolos parsing. `api.md:189–191` mewajibkan detail item agar pengguna tahu item mana yang perlu diperbaiki.
  fix: Wajibkan minimal satu baris item saat `cause` adalah `SUPPLIER_MISSING`. Tambahkan pengujian yang menolak field yang hilang dan array kosong.

- id: B1-R1-F2
  severity: medium
  rule: BR4, BR14b
  path: `apps/api/src/modules/application/forecast/internal/sign-off/recommendation-stage.shared.ts:120`
  evidence: Pembaca tanpa lock mengambil isi unit, baris aktif, dan baris terbaru lewat pernyataan terpisah. Jika pembaca melihat unit `CONFIRMED_EMPTY` tanpa WO, lalu transaksi lain menambah WO 25 kg dan mengakhiri konfirmasi, pembaca menghasilkan `DRAFT` dengan `hasPositiveWorkOrder: false` dan `workOrderIds: []`. Sebelum commit unit itu `CONFIRMED_EMPTY`. Sesudah commit unit itu `DRAFT` dengan WO 25 kg.
  fix: Gunakan satu snapshot untuk seluruh pembacaan tahap tanpa lock, misalnya transaksi baca-saja `RepeatableRead` pada pemanggil. Uji interleaving pengisian WO tersebut.

- id: B1-R1-F3
  severity: low
  rule: T01, BR5, BR7
  path: `apps/api/src/test/fixtures/recommendation-units.ts:114`
  evidence: Fixture menulis MAKER untuk unit tanpa WO positif dan mengembalikan `APPROVED` tanpa mengubah status WO. `recommendation-fixtures.test.ts:101` memakai unit tanpa WO untuk `WAITING_APPROVAL`. `recommendation-flow.stage.test.ts:46–49` menyisakan WO 5 kg berstatus DRAFT pada unit `APPROVED`.
  fix: Siapkan WO positif untuk submit. Untuk `APPROVED`, isi status dan snapshot approval pada setiap WO positif. Pertahankan WO berkuantitas nol sebagai DRAFT.

- id: B1-R1-F4
  severity: low
  rule: T01, BR15, BR28
  path: `apps/api/src/test/forecast/sign-off/recommendation-flow.fixtures.ts:61`
  evidence: Fixture membuat line Draft PO 5 unit dengan alokasi pengisi 5, lalu menambah alokasi Recommendation 10 pada line itu. Hasilnya dua alokasi berjumlah 15 pada line 5. Line masih terbuka, sehingga revise produksi juga akan menolaknya. `recommendation-fixtures.test.ts:134–136` memakai pola yang sama.
  fix: Buat line dengan satu alokasi Recommendation, kuantitas yang konsisten, dan `open_qty = 0` sebelum membentuk status `REVISION_REQUIRED`.

- id: B1-R1-F5
  severity: low
  rule: T01
  path: `apps/api/src/test/fixtures/recommendation-units.ts:92`
  evidence: `setRecommendationStage(unit, "DRAFT")` hanya mengakhiri baris aktif. Jika baris terakhir sudah berakhir dengan `REJECTED` atau `REVISED`, fixture selesai tanpa perubahan yang membuat unit DRAFT. Pembaca tetap menghasilkan `REVISION_REQUIRED`.
  fix: Batasi fixture DRAFT pada unit baru atau bangun transisi yang sah menuju DRAFT. Uji tahap aktual setelah fixture selesai.

- id: B1-R1-F6
  severity: low
  rule: T01
  path: `apps/api/src/test/fixtures/recommendation-units.ts:40`
  evidence: `markLegacyUnits` mencatat semua input meski `skipDuplicates` melewatkan baris yang sudah ada. `cleanupLegacyUnits` kemudian menghapus baris lama itu berdasarkan identitas unit.
  fix: Catat ID baris yang benar-benar dibuat. Hapus hanya ID tersebut saat cleanup.

- id: B1-R1-F7
  severity: low
  rule: T01, BR20
  path: `apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts:121`
  evidence: Uji kompatibilitas memakai `workOrderTuple` dan `fingerprintOf` dari implementasi saat ini untuk membentuk fingerprint lama. Perubahan pada format tuple lama atau serialisasinya dapat mengubah input dan hasil uji bersama-sama, sehingga uji tetap lulus walau signature lama menjadi stale.
  fix: Hitung fingerprint legacy dari tuple literal dan serialisasi versi lama yang independen, atau gunakan fixture dengan digest dari versi sebelum migrasi.

- id: B1-R1-F8
  severity: low
  rule: T07
  path: `apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts:289`
  evidence: Jika penantian waiter habis atau kueri inspeksi gagal, eksekusi melewati `hold.release()`. Transaksi pemegang lock tetap terbuka sampai timeout dan dapat mengganggu tes berikutnya.
  fix: Lepaskan pemegang lock dan tunggu transaksi pesaing selesai melalui `finally`.

- id: B1-R1-F9
  severity: low
  rule: -
  path: `apps/api/src/modules/application/purchase/po/po.service.ts:1458`
  evidence: T14 mengulang resolusi unit dan pembandingan lock set dari `recommendation-gate.shared.ts:97–100`. Jalur alokasi menjalankan pemeriksaan itu sekali untuk seluruh lock set, lalu membatasi pemeriksaan tahap dan penutupan legacy pada target alokasi.
  fix: Pindahkan resolusi dan pembandingan ke helper bersama yang mengembalikan unit hasil pemeriksaan. Pertahankan pemeriksaan seluruh lock set sebelum memfilter target.

Coverage: Saya memeriksa CHECK dan transaksi migrasi B, backfill `seq` dan unit legacy, schema preview, dua caller T90, lima tahap beserta tahap legacy, fingerprint, filter Trash, dan pembacaan batch. Saya membaca isi tes B1 dan menelusuri lock set T14. Tidak ada `await` per baris pada pembacaan produksi yang ditinjau. Bukti keamanan tersedia untuk checkpoint penulis.

Limitations: Review ini mengandalkan diff yang diberikan dan pembacaan statis. Saya tidak menjalankan tes, gate, atau migrasi. Pemeriksaan posisi awal `team:whoami` memanggil Git secara tidak langsung dan gagal membaca `origin/staging`. Saya tidak menjalankan Git lagi.

## Slice B2

Verdict: REVISE  
Summary: [Certain] Slice B2 pada `4f7a4e493b` memiliki dua temuan medium. Pemulihan `EMPTY_ENDED` mendahului batas batch, dan guard legacy menerima alokasi bersih yang melebihi kuantitas WO sebagai selesai.

Findings:

- id: B2-R1-F1  
  severity: medium  
  rule: BR12, S22  
  path: `apps/api/src/modules/application/forecast/internal/sign-off/recommendation-action-request.shared.ts:95`  
  evidence: `endStaleEmptyConfirmations` menghitung stage dan dapat menulis `EMPTY_ENDED` sebelum `run` menjalankan batas WO. Untuk tiga unit dengan 2.010 WO dan satu konfirmasi kosong yang kedaluwarsa, pemulihan berjalan sebelum respons 422 pada langkah 4 di `flow.md:116`.  
  fix: Jalankan pemeriksaan batas WO setelah lookup replay kedua dan sebelum pemulihan. Pertahankan ketiganya dalam transaksi yang memegang lock unit.

- id: B2-R1-F2  
  severity: medium  
  rule: BR27  
  path: `apps/api/src/modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.ts:36`  
  evidence: Predikat `wo.quantity > COALESCE(p.placed, 0)` mengklasifikasikan unit legacy dengan satu WO 10 kg dan alokasi bersih 12 kg sebagai selesai. Akibatnya, sign-off lama mengembalikan 409 `RECOMMENDATION_LEGACY_CLOSED`. BR27 mensyaratkan kesamaan kuantitas dan memberi pengecualian untuk WO nol.  
  fix: Uji ketidaksamaan untuk WO dengan kuantitas selain nol. Tambahkan kasus alokasi bersih yang melebihi kuantitas WO.

- id: B2-R1-F3  
  severity: low  
  rule: AGENTS.md Coding Guidelines 3  
  path: `apps/api/src/modules/application/purchase/po/po.service.ts:1458`  
  evidence: T14 mengulang pembacaan identitas unit dan perbandingan yang menghasilkan `STALE_RM_WORK_ORDER` di `recommendation-gate.shared.ts:97`. Kedua implementasi setara saat ini. T14 membutuhkan hasil pembacaan itu untuk memilih target alokasi.  
  fix: Ekstrak validasi set lock ke helper yang mengembalikan unit terkini. Pakai hasilnya di kedua gate.

- id: B2-R1-F4  
  severity: low  
  rule: T08  
  path: `apps/api/src/test/forecast/sign-off/recommendation-action-request.test.ts:86`  
  evidence: Tes huruf kapital hanya memeriksa replay melalui kolom PostgreSQL `uuid`. Kolom itu menerima kedua bentuk huruf, sehingga tes tetap lulus jika `.toLowerCase()` dihapus dari `actionRequestKey`.  
  fix: Gunakan UUID tetap yang berisi huruf kapital. Periksa nilai `key` dari helper sebelum akses database.

- id: B2-R1-F5  
  severity: low  
  rule: T08  
  path: `apps/api/src/test/forecast/sign-off/recommendation-action-request.test.ts:228`  
  evidence: Tes P2002 dengan hash yang sama memeriksa flag replay dan jumlah baris. Kedua callback menghasilkan `result.unit` yang berbeda, tetapi tes tidak membandingkan hasil replay dengan hasil pemenang.  
  fix: Cocokkan hasil replay dengan hasil pemenang dan JSON yang tersimpan.

- id: B2-R1-F6  
  severity: low  
  rule: T02  
  path: `apps/api/src/test/forecast/sign-off/sign-off.legacy-guard.test.ts:280`  
  evidence: Matriks HTTP menguji kedua kode 409 untuk maker sign di tiga scope. Maker revoke hanya ditambahkan sebagai kasus sukses. Approver sign dan approver revoke menguji kedua kode melalui pemanggilan fungsi, sementara `api.md:327` meminta kasus per endpoint.  
  fix: Jalankan matriks unit new-flow, legacy selesai, dan legacy terbuka melalui rute maker revoke, approver sign, dan approver revoke.

Coverage: Saya meninjau diff B2, baris rencana dan catatan yang diminta, BR/AC/AB, serta bukti keamanan. Pemeriksaan mencakup replay sebelum dan sesudah lock, pembacaan ulang P2002 setelah rollback, urutan lock domain dan unit, identitas tiga scope, guard legacy, serta tes lama untuk unit yang masih dapat diproses.

Limitations: Review ini statis dengan diff yang diberikan. Saya tidak menjalankan Git, tes, atau gate. Pemeriksaan stage, ID, versi, dan fingerprint pada endpoint baru belum dapat diverifikasi karena pemanggil produksi belum ada pada slice ini.

## Slice B3

Verdict: REVISE
Summary: [Certain] Gate T14 dapat melewatkan WO yang baru terlihat setelah row lock dan dapat mengungkap status unit sebelum memvalidasi pasangan item–WO. [Likely] Lock saat ini juga membiarkan transaksi lain menutup unit legacy setelah gate membaca statusnya.

Findings:
- id: B3-R1-F1
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1466
  evidence: `lockUnitsOfWorkOrderIds` hanya menyimpan WO yang terlihat pada pembacaan awal. Jika WO 100 PCS belum terlihat saat itu, lalu sudah `APPROVED` ketika row lock diambil, gate tidak memasukkannya ke `targetIds`. `collectWorkOrders` menerima WO tersebut. Create 30 PCS dapat lolos untuk unit legacy yang masih `DIAJUKAN`, padahal gate seharusnya mengembalikan 422.
  fix: Cocokkan semua ID WO pada request dengan `locked.refs` setelah row lock. Jika WO baru terlihat, batalkan transaksi dan minta pemanggil mengulang dari pengambilan unit lock.
- id: B3-R1-F2
  severity: medium
  rule: S05
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1509
  evidence: Create dan replace menjalankan gate sebelum memeriksa kepemilikan WO oleh item baris di `po.service.ts:1083`. Request untuk item A yang menyebut WO milik item B dapat menerima `RECOMMENDATION_FLOW_UNIT` atau `RECOMMENDATION_LEGACY_CLOSED` untuk B sebelum pasangan itu ditolak. Izin atas supplier PO tidak memvalidasi pasangan tersebut.
  fix: Validasi pasangan item–WO dari row yang terkunci sebelum mengembalikan error khusus unit. Pertahankan pemeriksaan izin kategori sebelum gate.
- id: B3-R1-F3
  severity: medium
  rule: D14, BR27
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1472
  evidence: Guard membaca alokasi semua WO dalam unit, sedangkan transaksi memegang unit lock `SHARED` dan mengunci WO milik request atau PO. Misalnya, A sudah teralokasi 100/100 PCS dan B 90/100 PCS. Replace yang memindahkan alokasi A ke unit pembelian lain dapat melihat unit masih terbuka. Draft lain untuk item dan supplier berbeda dapat mengalokasikan 10 PCS terakhir B sebelum replace menulis baris baru A.
  fix: Serialkan pemeriksaan status dan perubahan alokasi yang dapat menutup unit yang sama. Tambahkan uji konkurensi dengan dua transaksi PO pada WO berbeda dalam satu unit.
- id: B3-R1-F4
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1458
  evidence: Pembacaan ulang dan perbandingan unit key mengulang `assertWorkOrderUnits` di `recommendation-gate.shared.ts:97`. Kedua jalur memakai error `STALE_RM_WORK_ORDER` untuk perubahan yang sama.
  fix: Pertahankan pemeriksaan untuk seluruh WO yang diminta. Bagikan fungsi yang memvalidasi dan mengembalikan unit terkini, lalu terapkan pemeriksaan status pada target alokasi.
- id: B3-R1-F5
  severity: low
  rule: A02 (S1)
  path: apps/api/src/test/arch/slices.arch.test.ts:27
  evidence: E1–E6 dan ketiga segmen kosong sesuai dokumen. Tes yang menyatakan kesesuaian dengan ADR 0030 hanya memeriksa ID. Pelebaran E2 dari `purchase/po/` ke `purchase/` tetap lolos jika jumlah import yang tercakup sama.
  fix: Tegaskan pasangan `from` dan `to` untuk E1–E6 dalam tes.
- id: B3-R1-F6
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/po.allocation-gate.test.ts:239
  evidence: Tes mencakup 30 → 30 dan 30 → 40 PCS. Belum ada kasus pengurangan pada baris yang sama. Kasus 1.234 → 1.000 PCS di `candidates.item-candidates.test.ts:194` berpindah dari PCS ke ROLL dan tepat ditolak oleh PI1.
  fix: Tambahkan replace alokasi legacy yang sudah penuh dari 30 ke 20 PCS pada baris yang sama. Tegaskan operasi berhasil dan kuantitas tersimpan menjadi 20 PCS.

Coverage: Review statis slice B3 pada diff `4f7a4e493b`, termasuk create, penambahan dan pemecahan baris melalui replace, merge Kandidat WO, amend, bulk approve, S1, dan tes serta fixture yang disebutkan. Amend menambah kenaikan kuantitas PO ke bagian manual. Bulk approve mengubah status WO. Assertion T16 untuk perpindahan alokasi legacy yang selesai sesuai PI1.

Limitations: Git, tes, dan gate tidak dijalankan sesuai instruksi. Urutan transaksi pada temuan ditelusuri dari kode. Perubahan lanjutan T40 dan T47 berada di luar slice ini.

## Dispositions (orchestrator, ARC)

The fix owner is the be-basis track (BE) in the contract worktree. Lows are fixed on this branch too (no deferred follow-ups).
Two mediums are rejected with evidence.

- B1-R1-F1 (medium): accepted (a contract change after the lock, ARC). In the preview DTO, `rows` is required with at least one row when `cause` is `SUPPLIER_MISSING` (api.md:189-191). Add shared schema tests for a missing field and an empty array. No other cause changes.
- B1-R1-F2 (medium): accepted. The unlocked stage read runs in one snapshot. Add one exported wrapper that runs `computeRecommendationStates` in a read-only `RepeatableRead` transaction. Every unlocked read caller (be-core) must use it; state this in the JSDoc. Locked callers keep passing their transaction. A test interleaves a WO fill and the end of an empty confirmation with the read, and shows one consistent snapshot.
- B2-R1-F1 (medium): accepted. Order of flow.md check 4: the second replay lookup, then the WO total bound (422), then the `EMPTY_ENDED` recovery, all inside the transaction that holds the unit locks. A test with a request above 2000 WOs and a stale empty confirmation answers 422 and writes no `EMPTY_ENDED` row.
- B2-R1-F2 (medium): rejected; BR27 text clarified. Q38 (user) says "finished when every WO of it is fully allocated". A net allocation above the WO quantity (12 of 10) is fully allocated. Strict equality would keep such a unit open forever and let the old paths allocate more onto an over-allocated WO. The code `wo.quantity > placed` (open) is the intended rule. The orchestrator changes the BR27 wording from "equals" to "is at least" on the plan branch. The fix owner adds one test: a legacy WO of 10 with a net allocation of 12 is finished (409 `RECOMMENDATION_LEGACY_CLOSED`).
- B3-R1-F1 (medium): accepted. After the row lock, compare every WO id of the request with the locked refs. A WO that is new after the lock answers 409 `STALE_RM_WORK_ORDER` (the existing stale code); no write. Test with a WO that becomes visible between the unit read and the row lock (held-lock test).
- B3-R1-F2 (medium): accepted (S05). Check the item to WO pairing on the locked rows before any unit-specific error (`RECOMMENDATION_FLOW_UNIT`, `RECOMMENDATION_LEGACY_CLOSED`). Keep the category permission check before the gate. Test: a request for item A that names a WO of item B gets the pairing refusal, not a unit code.
- B3-R1-F3 (medium): rejected. Each gated transaction needs "unit open" and can only move a unit toward closed. For the scenario (A 100/100, B 90/100; T1 moves the allocation of A, T2 allocates the last 10 of B), the serial order T1 then T2 gives the same final state: T1 sees B at 90 (open), and T2 then sees B at 90 (open). For two raises (B and C at 90 each), T1 then T2 also passes, because the unit is still open after T1. So every concurrent outcome equals a serial outcome, and no state that BR27 forbids is reachable.
- B1-R1-F9, B2-R1-F3, B3-R1-F4 (low): accepted. Extract the lock-set validation into one shared helper in recommendation-gate.shared.ts. It validates every requested WO and returns the current units. Both gates call it, and T14 then applies the stage checks to the allocation targets only.
- B1-R1-F3, B1-R1-F4, B1-R1-F5, B1-R1-F6 (low): accepted. The fixtures build reachable states only: a positive WO for submit, approval data on every positive WO for APPROVED, one consistent allocation with open_qty 0 for REVISION_REQUIRED, DRAFT only for a new unit (assert the stage after the fixture), and cleanup deletes only created ids.
- B1-R1-F7 (low): accepted. Compute the legacy fingerprint from a literal tuple and the old serialization, independent of the current helpers.
- B1-R1-F8 (low): accepted. Release the lock holder and await the competitor in `finally`.
- B2-R1-F4, B2-R1-F5 (low): accepted. Assert the lower-case `key` from the helper before the database; compare the replay result with the winner result and the stored JSON.
- B2-R1-F6 (low): accepted. Run the three-unit matrix (new flow, finished legacy, open legacy) through the maker revoke, approver sign, and approver revoke routes.
- B3-R1-F5 (low): accepted. Assert the `from` and `to` pair of E1-E6.
- B3-R1-F6 (low): accepted. Add the same-line decrease 30 to 20 PCS of a full legacy allocation; it succeeds and stores 20.
