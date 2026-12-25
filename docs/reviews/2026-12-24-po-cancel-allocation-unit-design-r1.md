# DESIGN review r1 — PO cancel allocation unit fix

- Reviewed SHA: 7a5685d4e3 (branch bugfix/po-cancel-allocation-unit)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice D1

Verdict: REVISE  
Summary: **[Certain]** RB1 menghasilkan nilai simpan yang diharapkan pada ketiga contoh r25, tetapi penutupan kedua dapat memakai kembali kapasitas alokasi yang sudah ditutup. Dialog juga memakai `open_qty` untuk menentukan penutupan, sementara server memakai `arrivalRoomQty`.

Findings:

- id: D1-R1-F1  
  severity: high  
  rule: BR3, BR7, RA1, RB1  
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:88  
  evidence: Baris 0,02 unit pada rasio 10 kg/unit memiliki alokasi berurutan 0,03/0,03/0,04/0,10 kg. Setelah menerima 0,01 unit, penutupan 0,01 unit menyimpan pasangan `(cancelled_line_qty, cancelled_qty)` sebesar `(0; 0,03)`, `(0; 0,03)`, `(0,01; 0,04)`, `(0; 0)`. Ketiga alokasi pertama sudah ditutup. Jika baris lain menjaga PO tetap `PARTIALLY_RECEIVED`, amend dapat menaikkan baris pertama menjadi 0,03 unit. Penutupan kedua sebesar `0,03 − 0,01 diterima − 0,01 dibatalkan = 0,01` membaca `e(a)` sebesar 0,003/0,003/0/0,010. Algoritme memakai 0,006 unit dari dua alokasi yang sudah ditutup. Alokasi keempat mendapat `floor2(0,004) = 0` dan masih mereservasi 0,10 kg. `amend.utils.ts:160–161` mengizinkan kenaikan kuantitas tersebut.  
  fix: Tetapkan cara mengenali alokasi yang sudah ditutup pada penutupan berikutnya. `cancelled_qty = allocated_qty` saja tidak cukup karena AC7(3) mencapai nilai itu lewat pembulatan parsial. Tambahkan AC yang membuktikan penutupan kedua menyimpan `(0,01; 0,10)` pada alokasi keempat dan mempertahankan tiga pasangan sebelumnya.

- id: D1-R1-F2  
  severity: high  
  rule: BR7, BR9, Q-R23a  
  path: docs/modules/purchase/po-cancel-allocation-unit/ui.md:68  
  evidence: `po.service.ts:216,247` mengirim `coverage.open_qty`. `coverage.ts:247–248` menghitung `arrivalRoomQty` dengan mengurangi Incoming aktif dan penerimaan QC yang belum dihitung. Pada baris 0,03 unit dengan Incoming aktif 0,01 unit dan tanpa penerimaan atau pembatalan, checkbox menargetkan 0,03. Server hanya mengizinkan `0,03 − 0,01 = 0,02` dan menjawab 422. Input 0,02 juga tidak dikenali sebagai penutupan oleh aturan UI, sehingga mengirim split terisi.  
  fix: Pakai kuantitas yang sama dengan `arrivalRoomQty` untuk target checkbox, klasifikasi payload, dan pemilihan baris. Dokumentasikan sumber wire-nya. Tambahkan AC untuk Incoming aktif dan penerimaan QC yang belum dihitung.

- id: D1-R1-F3  
  severity: medium  
  rule: BR9, AC8, AC12  
  path: docs/modules/purchase/po-cancel-allocation-unit/ui.md:69  
  evidence: `cancel-dialog.tsx:122–127,154–160` menjumlahkan bucket dengan `number`. Pada baris 0,30 unit yang terbagi menjadi 0,10 dan 0,20, input manual menghasilkan `0.30000000000000004`. Nilai itu gagal dibandingkan dengan 0,30 dan gagal pemeriksaan dua desimal di `packages/shared/src/lib/decimal.ts:3–4`. AC8 dengan `1 + 1` melewatkan kasus ini.  
  fix: Tetapkan aritmetika per seratus unit untuk penjumlahan bucket dan perbandingan penutupan. Uji input manual dan checkbox pada nilai pecahan yang sama.

- id: D1-R1-F4  
  severity: medium  
  rule: D12, D14  
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:178  
  evidence: Desain mewajibkan supplier dikunci sebelum PO, tetapi mengecualikan helper QC dengan klaim bahwa tidak ada writer yang meminta PO setelah memegang supplier. Cancel yang dirancang di langkah 1–2 melakukan persis itu. Helper QC masih memakai satu `FOR UPDATE OF po, supplier` di `incoming-arrival.shared.ts:36–44`. Jika QC mengambil PO lebih dulu dan cancel mengambil supplier lebih dulu, masing-masing menunggu baris yang dipegang transaksi lain.  
  fix: Selaraskan urutan lock pada kedua helper, atau buktikan urutan yang sama untuk caller QC di staging. Tambahkan verifikasi konkurensi PO cancel terhadap writer QC yang relevan.

- id: D1-R1-F5  
  severity: medium  
  rule: BR3, BR12, PZ4  
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:191  
  evidence: Desain tidak menetapkan penolakan sebelum tulis untuk PO lama yang masih memiliki `rm_id`. `cancelPurchaseOrder` mengakhiri transaksi sebelum `resolveDetail` di `po.service.ts:1789–1791`, sedangkan `resolveDetail` menolak PO tersebut dengan 404 di `:186–187`. Pada PO lama berstatus `ORDERED` dengan baris berjumlah 5 dan tanpa pembatalan, pembatalan manual 1 yang lolos validasi dapat menyimpan total 1 lalu menjawab 404.  
  fix: Nyatakan kapan cancel menolak PO lama sebelum tulis. Pertahankan faktor 1 pada helper dan migrasi. Tambahkan AC 404 dengan kuantitas dan versi yang tetap.

- id: D1-R1-F6  
  severity: medium  
  rule: BR12, D13, AC25  
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:138  
  evidence: Kasus kedua AC25 memerlukan nilai lama 3,01 pada alokasi 1,00 kg. CHECK lama di `apps/api/prisma/migrations/20260811160000_purchase_po_open_plan1/migration.sql:270–272` menolak `3,01 > 1,00` sebelum migrasi C berjalan. Kasus itu tidak membuktikan penolakan ketika hasil eksak melampaui batas tetapi hasil pembulatan masih muat.  
  fix: Gunakan nilai lama 0,01, alokasi 0,01 kg, dan rasio 1001/1000. CHECK lama menerima `0,01 ≤ 0,01`, konversi eksak memberi 0,01001 kg, dan pembulatan memberi 0,01 kg. Tetapkan bahwa C menolak tanpa memperbarui nilai item atau audit.

- id: D1-R1-F7  
  severity: medium  
  rule: BR10, PY3  
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:156  
  evidence: Dokumen menjelaskan pembulatan batas alokasi, tetapi belum menetapkan bahwa sisa pengurangan setelah bagian manual harus dapat disimpan tepat dalam satuan item. Pada baris 6 unit, rasio 1/300 kg/unit, manual 3 unit, alokasi 0,01 kg, dan pembatalan manual 1 unit, amend ke 3 unit memotong 3. Manual menampung `3 − 1 = 2`. Sisa 1 unit setara `1/300 kg = 0,00333… kg`, di bawah kapasitas 0,01 kg tetapi tidak dapat disimpan pada dua desimal. `amend.utils.ts:123–140,165–169` menjawab 422. `flow.md:167` juga menyebut penolakan perubahan satuan pada baris beralokasi secara umum, padahal `amend.service.ts:285–296,326–335` mengizinkannya dengan syarat.  
  fix: Dokumentasikan pemeriksaan presisi sisa pengurangan dan pertahankan syarat perubahan satuan yang berlaku. Tambahkan contoh penolakan RM dan batas bilangan bulat FG.

- id: D1-R1-F8  
  severity: medium  
  rule: BR6, AC10, AC11  
  path: docs/modules/purchase/po-cancel-allocation-unit/ui.md:67  
  evidence: UI menjanjikan tampilan sisa manual, tetapi `cancel-dialog.tsx:266–277` hanya menampilkan label dan input `Manual`. `api.md:81–88` tidak menamai sumber sisa manual. Jika `manual_qty = 1` dan 0,50 unit sudah dibatalkan dari manual, kapasitas yang dapat ditampilkan adalah 0,50. Nilai 1 pada respons adalah kuantitas manual awal. `active_line_qty` yang sudah dibulatkan atau dibatasi ke nol juga tidak dapat dipakai untuk memperoleh `Σ cancelled_line_qty` secara umum.  
  fix: Tetapkan sumber kapasitas manual yang dihitung server, atau hapus janji angka sisa manual dari rancangan. Jelaskan bahwa bucket manual yang diisi untuk penutupan adalah tampilan split form.

- id: D1-R1-F9  
  severity: medium  
  rule: BR3, BR8, BR9, AC2–AC4, AC17, AB3, AB6  
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:115  
  evidence: AC2 mengirim 3 ROLL pada baris 2 ROLL, sehingga batas baris menolak lebih dulu. AC3 mencoba pembatalan keempat setelah seluruh 3 ROLL habis. AC4 tidak menyebut sisa baris untuk permintaan 0,02 setelah total 2,99 ROLL. Pada baris 3 ROLL, sisa 0,01 kembali menutupi batas eksak alokasi. AC17 tidak memberi angka split penutupan yang salah, dan AB6 merujuk AC16 yang memakai split kosong untuk kasus payload yang memilih WO berikutnya. AB3 juga menyebut pembatalan parsial menutup baris, bertentangan dengan BR7.  
  fix: Isolasi batas alokasi pada baris yang masih punya ruang. Untuk AC4, gunakan baris 4 ROLL dengan manual 1, alokasi 1 kg pada rasio 1/3, dan total pembatalan alokasi 2,99. Permintaan 0,02 masih muat pada sisa baris 1,01, tetapi `3,01 ÷ 3 = 1,00333… kg` melampaui alokasi. Tambahkan payload split salah jumlah, payload berjumlah benar yang menunjuk WO berikutnya, serta ekspektasi tersimpan untuk keduanya.

- id: D1-R1-F10  
  severity: medium  
  rule: BR2, BR12, RA1, H06  
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:71  
  evidence: Inventaris melewatkan `fetchReservedByWorkOrder` dan `assertWorkOrderCommitment` di `po.service.ts:960–979,1300–1314`, mapper di `purchase-order.mapper.shared.ts:295–303`, serta snapshot penghapusan draf di `deleted-draft.service.ts:90–108`. Snapshot memuat seluruh objek alokasi, sehingga juga ikut membaca kolom baru. `data.md:82–84` menyebut hanya cancel sebagai writer, sementara `data.md:97–113` menetapkan dua writer migrasi. `api.md:12` menyebut respons amend tetap sama, tetapi `amend.service.ts:691` memakai `resolveDetail` yang juga mengirim field baru.  
  fix: Namai pembaca langsung, mapper, snapshot, pembuat baris, writer runtime, dan writer migrasi. Daftar semua respons yang memakai mapper detail. Bedakan konsumen yang memakai nilai untuk perhitungan dari konsumen yang hanya menyalin nilai tersimpan.

- id: D1-R1-F11  
  severity: medium  
  rule: BR11, AB7, D12, D14  
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:152  
  evidence: AB7 menjanjikan bahwa operasi kedua selalu mendapat 409. Jika cancel menutup satu-satunya baris 10 PCS pada versi 7, PO menjadi `CANCELLED` pada versi 8. Amend yang menunggu dengan versi 7 memeriksa status dahulu di `amend.service.ts:138–148` dan menjawab 422. Rancangan BR11 memindahkan urutan pemeriksaan hanya pada cancel.  
  fix: Tetapkan kedua urutan operasi AB7. Harapkan 409 untuk cancel kedua dengan versi lama. Untuk amend kedua setelah cancel terminal, harapkan penolakan status dan buktikan tidak ada tulis tambahan.

- id: D1-R1-F12  
  severity: medium  
  rule: BR12, D11, H06  
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:118  
  evidence: Migrasi 1 dan 2 bertransaksi terpisah. Jika migrasi 1 menyalin nilai lama 1 ke `cancelled_line_qty`, lalu migrasi 2 gagal pada baris lain, migrasi 1 sudah berlaku. Jika API lama menerima lagi pembatalan 1, nilai lama `cancelled_qty` menjadi 2 sementara salinan tetap 1. Percobaan ulang C pada rasio 100 kemudian menghitung `1 × 100 = 100` PCS. Total yang benar adalah `2 × 100 = 200` PCS. Urutan deploy hanya menjelaskan jalur sukses.  
  fix: Dokumentasikan penanganan kegagalan di antara kedua migrasi. Tetapkan bahwa writer tetap berhenti sampai C berhasil atau pemulihan yang menjaga konsistensi kedua kolom selesai. Tetapkan kapan trafik API dan web boleh dibuka kembali.

- id: D1-R1-F13  
  severity: low  
  rule: BR7, RB1  
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:94  
  evidence: `T` dinyatakan dalam kuantitas baris, tetapi langkah 4 menyuruh memilih “`T` of them”. Jika `T = 0,01`, jumlah alokasi penerima adalah `0,01 ÷ 0,01 = 1`. Klaim di `flow.md:117–119` juga mencampur bagian line-unit dengan reservasi item yang dibulatkan. Misalnya pada rasio 0,4 kg/unit dengan `f = 0,065`, `floor2(f) = 0,06`. Selisih bagian adalah 0,005 unit, tetapi pembatalan tersimpan 0,02 kg dibandingkan pengisian eksak 0,026 kg. Selisih reservasinya `0,006 ÷ 0,4 = 0,015` unit.  
  fix: Nyatakan jumlah penerima sebagai `T ÷ 0,01`. Batasi jaminan kurang dari 0,01 pada selisih bagian yang disimpan dalam `cancelled_line_qty`.

- id: D1-R1-F14  
  severity: low  
  rule: S01, S05  
  path: docs/modules/purchase/po-cancel-allocation-unit/flow.md:193  
  evidence: Tabel dan diagram menempatkan validasi sebelum izin route. `po.route.ts:102` menjalankan `requireAnyPerm` sebelum validasi param dan JSON. Permintaan dengan token tanpa izin order dan body tidak valid menerima 403 lebih dulu.  
  fix: Samakan urutan pada tabel dan diagram dengan middleware. Tambahkan kontrol permintaan tanpa izin dengan body tidak valid pada AB4.

- id: D1-R1-F15  
  severity: low  
  rule: D9  
  path: docs/modules/purchase/po-cancel-allocation-unit/README.md:33  
  evidence: README membawa aturan BR16 dan revision check Recommendation ke bagian dampak D9. Urutan merge adalah keputusan pengguna. Referensi ke aturan branch berikutnya tidak diperlukan untuk menentukan perilaku D9 di staging. Nama `recommendation-stage.shared.ts` pada inventaris tetap relevan karena file staging tersebut memang membaca alokasi.  
  fix: Pertahankan asal keputusan dan urutan merge. Pindahkan penjelasan tentang BR16 dan revision check ke dokumen branch Recommendation yang menjadi pemilik aturan itu.

Coverage: README BR1–BR12, AC1–AC25, AB1–AB7, SOP, Coverage, Clarifications, serta `data.md`, `flow.md`, `api.md`, dan `ui.md`. Saya membandingkan bagian D9 dengan sumber Recommendation dan disposisi review, memeriksa titik baca dan tulis pada kode staging, serta meninjau backfill B, repair C, audit, rehearsal, dan urutan deploy. Untuk perhitungan RB1, pasangan berikut berurutan sebagai `(cancelled_line_qty; cancelled_qty dalam kg)`. P1 menyimpan `(0,01; 0,03)`, `(0; 0)`, `(0; 0)` dengan sisa reservasi 0,17 kg. P3 menyimpan `(0,01; 0,02)`, `(0; 0)`, `(0; 0)` dengan sisa 0,10 kg. P4 menyimpan `(0,01; 0,01)`, `(0; 0,01)`, `(0; 0)`, `(0; 0)` dengan sisa 0,08 kg. Ketiganya menambah total pembatalan baris sebesar 0,01 unit. G11 menyimpan `(0,01; 0,01)`, `(0,01; 0,01)`, `(0; 0,01)` dengan total baris 0,02 unit dan reservasi nol. Untuk penutupan tanpa alokasi yang tertutup penuh, baris 0,03 unit pada rasio 10 kg/unit, alokasi 0,20/0,10 kg, dan penerimaan 0,02 menyisakan 0,01. RB1 memberi `P = f = 0,01` dan `T = 0`. Pasangan tersimpan adalah `(0,01; 0,10)` dan `(0; 0)`, total baris 0,01, dan sisa reservasi 0,20 kg.

Limitations: Review statis baca-saja atas snapshot yang disediakan. SHA mengikuti input review. Git, `team:whoami`, tes, gate, migrasi, dan rehearsal tidak dijalankan. SQL migrasi D9 masih dirancang, sehingga hasil terhadap dump produksi belum dapat diverifikasi.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix.
User decision (2026-12-24), asked because the close rule did not cover it:
- Q-D9-1 close with an active Incoming (D1-R1-F2, P1-R1-F1, P2-R1-F1): "Close only without Incoming". A close (cancel of the
  whole open remainder) is allowed only when the line has no active Incoming and no receipt that is not yet counted. Otherwise
  the "Batalkan sisa" checkbox shows the reason (finish or cancel the Incoming first; DS: no control without a reason) and the
  server refuses a close with 422 before any write. A partial cancel inside the free room (open − Incoming − uncounted) works.
Orchestrator (ARC) decisions:
- The lockPurchaseOrder order change (supplier before PO) serves the Recommendation lock order, not D9. D9 drops it; the D9
  cancel keeps the staging lock order. Recommendation T32 owns it.
- An allocation whose stored `cancelled_qty` equals `allocated_qty` is closed: `active_qty` 0, `active_line_qty` 0, and no
  later cancel or amend charges it, whatever `cancelled_line_qty` holds.
Directions labels: DA1–DA11

Directions:
- DA1 Close rule (Q-D9-1): write it in README (BR + AC with a positive and a negative example), flow.md, api.md (the 422 code and
  message), ui.md (the checkbox reason). T10 and T15 implement and test it; T19 and T20 prove it on the route and the dialog.
- DA2 Closed allocation (D1-R1-F1, P1-R1-F2): write the closed rule above in BR, flow.md, data.md (every reader). Test two
  closes in sequence and a partial cancel whose rounded total reaches `allocated_qty`; assert both columns and the WO reservation.
- DA3 Lock order (D1-R1-F4, P1-R1-F3): remove the lockPurchaseOrder change, its race R1 part, and the QC exclusion text from
  this branch. State that the cancel keeps the staging lock order.
- DA4 Cancel dialog (D1-R1-F3, D1-R1-F8, P2-R1-F2 to P2-R1-F6): sum the buckets in integer cents or with the shared decimal
  helper (0.10 + 0.20 = 0.30 test); T15 owns the dialog integration with the PO page, including the switch to the CANCELLED
  summary, and the success proof on the screen that stays; the request type comes from @erp/shared only; test the old API
  response and a partial cancel with zero allocation buckets; cover both reload paths (`use.po.ts:607-608`,
  `cancel-dialog.tsx:199-208`) and the "Periksa Data" path; name the source of the manual remainder in api.md; each mutation row
  targets the code path that its RED value comes from.
- DA5 Old PO with `rm_id` (D1-R1-F5): the cancel refuses it before any write with the existing not-found answer; test it.
- DA6 Migration (D1-R1-F6, D1-R1-F12, P1-R1-F9, P1-R1-F10, P1-R1-F16, P2-R1-F12, P2-R1-F13): put the column, the backfill,
  the repair, and the audit table in ONE migration (one transaction), sorting after 20261214140000_po_qc_item_key and before
  20261230000000 (the Recommendation migrations); the runbook stops the API and the worker before it. AC25 uses values the old
  CHECK accepts. Audit only rows whose value changes. Lines with a negative manual part are repaired like any other line; only the
  manual part stays as stored. Prove the audit survives a draft delete through the application path. Add a rollback mutation
  (the failure after a write leaves no change).
- DA7 Amend precision (D1-R1-F7, P1-R1-F8): the cut left after the manual part must be storable in the item unit at 2 decimals
  (whole for an FG item), else 422 before any write; fix M10-16 so it goes RED with the real loop.
- DA8 Examples and mutations (D1-R1-F9, D1-R1-F13, P1-R1-F6, P1-R1-F7, P1-R1-F12, P2-R1-F9, P2-R1-F10, P2-R1-F11): recompute
  AC2, AC3, AC4, AC16, AC17, AB6 so each reaches the rule it names; M12-9 expects only the partial 100 PCS case to fail; the
  order mutations reverse the ORDER BY instead of removing it; M10-2 targets the second step.
- DA9 Readers and writers (D1-R1-F10, P1-R1-F4, P1-R1-F11, P1-R1-F13, P2-R1-F8): add `fetchReservedByWorkOrder`,
  `assertWorkOrderCommitment` (`po.service.ts:960-979, 1300-1314`), the mapper (`purchase-order.mapper.shared.ts:295-303`), and
  the deleted-draft snapshot (`deleted-draft.service.ts:90-108`); add the ratio to the locked line projection
  (`purchase-order.shared.ts:752-765, 841-855`); keep one batch UPDATE for both columns (`po.service.ts:1695-1718`) and test
  the read shape for one and many lines; T19 asserts the WO reservation readers after each case; state that the WO floor proof
  on staging is the reservation reader (saveWorkOrder still refuses a WO with allocations).
- DA10 Races (D1-R1-F11, P1-R1-F5): AB7 says the second writer gets 409 or 422 by its own check order; R1 and R2 prove the wait
  through pg_locks before the probe and use the real amend path.
- DA11 Process (P1-R1-F14, P1-R1-F15, P2-R1-F7, P2-R1-F14 to P2-R1-F17, D1-R1-F14, D1-R1-F15): tier Full in the header and N1;
  launch groups with one large backend task per launch (split T10); the O7 baseline (backend-verify, frontend-verify, parity
  --strict, security from the merge base) before the CODE branch review; N18 scratch copies hold the new tests and fixtures; one
  ledger table per track and per review loop; QA proves AC5 and AC21 by service evidence; T19 compares JSON without random slugs
  and numbers; the route answers 403 before validation; drop the Recommendation rule text from README impact (keep the inventory
  file name); fix the Ownership file count.
- PS Rerun a consistency sweep: every BR and AC maps to a task; every finding id above appears in a plan note.
