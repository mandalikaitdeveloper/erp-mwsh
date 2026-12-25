# CODE review r3 — Recommendation approval, track be-basis

- Reviewed commit: 066c945b4f (delta 7717bd6ddc..066c945b4f, apps and packages, branch feature/recommendation-approval-v3-contract)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_a106abd36a6f
- Verdict: REVISE (B1 APPROVED, 4 low; B2 APPROVED, 2 low; B3 REVISE, 1 medium, 2 low). Round 2: 8 fixed, 3 partly fixed
- Round: 3
- Review checkout: detached scratch checkout at 066c945b4f; `git status --short` empty before and after

## Slice B1

Verdict: APPROVED
Summary: [Certain] Delta B1 menutup celah alokasi WO lintas item dan mewajibkan `rows` untuk `SUPPLIER_MISSING` pada schema dan DTO. Empat temuan tersisa berdampak pada fixture atau pengujian.

Findings:
- id: B1-R3-F1
  severity: low
  rule: T01, BR15
  path: apps/api/src/test/forecast/sign-off/recommendation-flow.fixtures.ts:57
  evidence: `cancelPoLine` membatalkan 10 dari 10 pada `revisionRequiredUnit` dan 20 dari 20 pada `fxrev`, tetapi kedua PO tetap `DRAFT`. Pembatalan produksi menolak `DRAFT` di `po.service.ts:1703` dan menyimpan status `CANCELLED` untuk pembatalan penuh tanpa penerimaan. Kedua fixture mencapai `open_qty = 0` dengan status PO yang tidak dapat dihasilkan oleh pembatalan produksi.
  fix: Bentuk PO dan alokasi dalam keadaan batal yang konsisten. Tegaskan status PO `CANCELLED` dan `open_qty = 0` pada kedua fixture.

- id: B1-R3-F2
  severity: low
  rule: T01, BR4
  path: apps/api/src/test/fixtures/recommendation-units.ts:106
  evidence: Guard `DRAFT` hanya menghitung baris sign-off. Unit legacy tanpa sign-off yang memiliki WO `APPROVED` 5 PCS lolos. Helper menghapus penanda legacy pada baris 109 dan meninggalkan WO `APPROVED` di unit alur baru yang terbaca `DRAFT`.
  fix: Tolak unit dengan WO yang sudah disetujui sebelum menghapus penanda legacy. Uji bahwa penanda legacy dan WO tetap utuh saat permintaan ditolak.

- id: B1-R3-F3
  severity: low
  rule: T07
  path: apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts:323
  evidence: Tes menyatakan bahwa `EXCLUSIVE` menang ketika satu key meminta dua mode. Kedua kemunculan `middle` selalu meminta `SHARED`, sehingga tes tetap lulus jika implementasi memakai mode dari kemunculan pertama.
  fix: Gunakan dua objek unit dengan key yang sama. Minta `SHARED` pada objek pertama dan `EXCLUSIVE` pada objek kedua, lalu pastikan lock yang dipegang adalah `ExclusiveLock`.

- id: B1-R3-F4
  severity: low
  rule: T07
  path: apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts:343
  evidence: `sharedAsk` ditunggu sebelum blok `try`. Jika permintaan itu gagal, `hold.release()` tidak terpanggil. Tes WO terlambat di `po.allocation-gate.test.ts:410` juga hanya melepas transaksi dari hook, sehingga kegagalan sebelum hook meninggalkan transaksi terbuka hingga timeout.
  fix: Lindungi kedua transaksi penahan dengan `try/finally`. Pertahankan pelepasan dari hook untuk urutan commit yang diuji.

Round 1 status:
- B1-R2-F1: fixed. `po.service.ts:1966–1978` memakai hasil row lock yang sama untuk gate dan validasi draft. WO 100 PCS yang muncul setelah gate ditolak dengan `STALE_RM_WORK_ORDER`. Tes memastikan draft tetap sama.
- B1-R2-F2: fixed. `recommendation-approval.schema.ts:109–111` memakai union berdasarkan `cause` dan tuple nonkosong. Tes tipe menolak `rows` yang hilang atau kosong.
- B1-R2-F3: fixed. `recommendation-units.ts:138–147` menyalin email, nama, dan waktu dari baris APPROVER ke setiap WO positif. Tes memeriksa ketiganya.
- B1-R2-F4: partly fixed. Kedua fixture membuktikan `open_qty = 0` lewat pembaca coverage produksi. Status PO masih `DRAFT`, sebagaimana dicatat di B1-R3-F1.
- B1-R2-F5: partly fixed. Pemanggilan `DRAFT` setelah `APPROVED` dengan sign-off kini ditolak sebelum penulisan. Kasus WO legacy `APPROVED` tanpa sign-off masih lolos, sebagaimana dicatat di B1-R3-F2.

Coverage: Delta B1 pada `066c945b4f` meliputi schema preview, penggunaan baris WO yang terkunci pada T14, mode advisory lock pada T11, fixture, dan tes terkait. Saya membaca Dispositions kedua ronde dan tidak membuka kembali temuan yang ditolak.

Limitations: Pemeriksaan statis. Migrasi, tes migrasi, `material.service.ts`, `candidates.service.ts`, pembaca konten, dan tes tahap tidak berubah dalam delta. Saya tidak menjalankan tes atau gate. Saya menjalankan `bun run team:whoami` saat boot. Skrip itu memanggil Git secara tidak langsung dan gagal mengambil `origin/staging`.

## Slice B2

Verdict: APPROVED
Summary: [Certain] Kedua temuan B2 putaran 2 sudah diperbaiki. Review statis delta `066c945b4f` menemukan dua masalah pada tes. Tidak ada temuan high atau medium.

Findings:
- id: B2-R3-F1
  severity: low
  rule: T07
  path: `apps/api/src/test/purchase/po/po.allocation-gate.test.ts:410`
  evidence: Tes hanya memanggil `hold.release()` dari `candidateHooks.assert`. Jika `replaceDraft` gagal sebelum mencapai hook, transaksi fixture tetap terbuka sampai timeout 30 detik di `apps/api/src/test/fixtures/race.ts:38`.
  fix: Pertahankan pelepasan lock di hook untuk skenario utama. Tambahkan `finally` untuk melepas dan menunggu transaksi fixture jika hook tidak tercapai.

- id: B2-R3-F2
  severity: low
  rule: T07
  path: `apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts:323`
  evidence: Tes menyatakan bahwa `EXCLUSIVE` menang atas `SHARED` untuk key yang sama. Kedua kemunculan `middle` mendapat `SHARED`, sehingga tes tetap lulus jika implementasi selalu memakai mode dari kemunculan terakhir.
  fix: Gunakan dua objek unit dengan key yang sama. Minta `EXCLUSIVE` pada objek pertama dan `SHARED` pada objek kedua, lalu periksa bahwa PostgreSQL mencatat `ExclusiveLock`.

Round 1 status:
- B2-R2-F1: fixed. `po.service.ts:1966–1978` memakai baris WO dari satu `FOR UPDATE` untuk gate dan pengumpulan data penulisan. WO item B berkuantitas 100 yang baru terlihat setelah gate ditolak dengan `STALE_RM_WORK_ORDER`. Tes di `po.allocation-gate.test.ts:396–417` memeriksa bahwa alokasi 30 untuk WO itu tidak tersimpan dan baris draft tetap sama.
- B2-R2-F2: fixed. `recommendation-action-request.test.ts:337–346` membaca `ended_at` melalui `tx` sebelum melempar 422. Jika recovery berjalan lebih dulu, tes gagal sebelum rollback menyembunyikan perubahan.

Coverage: Delta B2, kedua temuan putaran 2, dan perubahan lock bersama yang memengaruhi T12 dan T13. Kode lama dibaca sebagai konteks. Dispositions B2-R1-F2 dan B3-R1-F3 diperiksa tanpa membuka kembali temuan tersebut.

Limitations: Tes dan gate tidak dijalankan. Tes aksi bertanda tangan memakai stub 422, sehingga batas produksi 2.000 WO belum terverifikasi. Saya menjalankan `bun run team:whoami` saat boot. Skrip itu memanggil Git secara internal dan gagal menjangkau `origin/staging`.

## Slice B3

Verdict: REVISE
Summary: [Certain] Delta mencegah WO yang tidak terkunci ikut tersimpan. Namun, `replaceDraft` masih bisa mengembalikan kode unit lain sebelum mendeteksi WO yang seharusnya menghasilkan `409 STALE_RM_WORK_ORDER`.

Findings:

- id: B3-R3-F1
  severity: medium
  rule: D14, disposisi B3-R2-F1
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1966
  evidence: Replace meminta 30 PCS dari WO B dan 20 PCS dari WO C. WO B baru terlihat setelah row lock, sedangkan WO C dari unit new-flow sudah terkunci. Gate di baris 1967 menolak C dengan `RECOMMENDATION_FLOW_UNIT`. Pemeriksaan WO B di baris 1978 tidak tercapai. Disposisi ronde 2 mewajibkan `STALE_RM_WORK_ORDER` untuk ID permintaan di luar set terkunci.
  fix: Periksa kelengkapan set WO yang terkunci setelah validasi izin kategori dan item, sebelum gate tahap dan penutupan unit.

- id: B3-R3-F2
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/po.allocation-gate.test.ts:475
  evidence: Jika replace pertama gagal sebelum hook, promise `first` selesai dengan kode error. Tes tetap menunggu `pausedInHook` sampai timeout tanpa menampilkan kode tersebut.
  fix: Tunggu hook atau hasil replace pertama, mana yang selesai lebih dulu. Laporkan kode error jika replace selesai sebelum hook.

- id: B3-R3-F3
  severity: low
  rule: T07
  path: apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts:323
  evidence: Kedua kemunculan `middle` meminta `SHARED`. Tes tetap lulus jika permintaan pertama selalu menang, meski judulnya menyatakan `EXCLUSIVE` menang untuk kunci yang sama.
  fix: Ajukan `SHARED` lalu `EXCLUSIVE` untuk kunci yang sama. Tegaskan bahwa PostgreSQL mencatat `ExclusiveLock`.

Round 1 status:  
B3-R2-F1 — partly fixed. `po.service.ts:1978` memakai baris terkunci untuk penulisan. Gate masih bisa mendahului penolakan WO yang terlambat terlihat.  
B3-R2-F2 — fixed. `po.service.ts:1473` memvalidasi item dan pasangan item–WO. Pemeriksaan izin kategori tetap mendahului gate pada create dan replace.  
B3-R2-F3 — fixed. `recommendation-gate.shared.ts:175` memilih `EXCLUSIVE` untuk unit legacy. Replace mencakup WO tersimpan dan WO permintaan. Tes menambahkan skenario dua unit dengan alokasi 90/100 dan 100/100.

Coverage: Delta B3 pada `066c945b4f`, termasuk set baris WO, urutan validasi, mode lock, dan tes regresi. Berkas S1 dan tes Kandidat WO tidak berubah dalam delta.

Limitations: Review statis berdasarkan delta dan sumber lokal. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted. B1-R3-F3, B2-R3-F2, and B3-R3-F3 are one test defect; B1-R3-F4, B2-R3-F1, and B3-R3-F2 are one cleanup class.

- B3-R3-F1 (medium): accepted. No data changes in the scenario (both answers refuse), but the r2 disposition fixed the order: check that every WO id of the request is in the locked row set right after the category permission and item checks, before the stage gate and the unit-closed check. A request with a late-visible WO answers 409 `STALE_RM_WORK_ORDER` even when another WO of it would get a unit code. Test the two-WO case of the finding.
- B1-R3-F1 (low): accepted. Build the PO and its allocation in a consistent cancelled state (status `CANCELLED`, `open_qty = 0`) in both fixtures, and assert both.
- B1-R3-F2 (low): accepted. The DRAFT helper also refuses a unit with an approved WO before it removes the legacy marker; test that the marker and the WO stay unchanged.
- B1-R3-F3, B2-R3-F2, B3-R3-F3 (low): accepted. Use two unit objects with one key: SHARED then EXCLUSIVE, and EXCLUSIVE then SHARED; assert `ExclusiveLock` in `pg_locks` for both orders.
- B1-R3-F4, B2-R3-F1, B3-R3-F2 (low): accepted. Release every holder transaction in `finally`; race the hook against the first replace result and report its error code when it ends first.
