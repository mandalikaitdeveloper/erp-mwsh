# CODE review r3 — item S12c-2 be (T25, T26, T28, T29, tolerance fix)

Reviewer: codex:gpt-6-luna, effort high, read-only, 7 parallel slices of at most 140 diff lines. Reviewed commit: `d49eeda31` (diff `664ea5547..d49eeda31`, apps/ and the rm-items doc). Builder: claude:sonnet (T25, T26, T28, T29), claude:claude-opus-5-5 (tolerance fix).

## Slice 1

```text
Verdict: REVISE  
Summary: [Certain] Rule C dapat menyembunyikan GAP rekomendasi yang berasal dari perubahan open PO, bukan saldo terbawa. Total kontrol stok juga dapat lolos saat jumlah berpindah antar-item.

Findings:
- id: F1
  severity: high
  rule: BR21
  path: apps/api/scripts/item-gate/intended-relations.ts:447
  evidence: Rule C menghitung rekomendasi tiap sisi memakai open PO masing-masing, tetapi tidak memastikan nilainya sama. Contoh: total 40, safety 5, stok A 0, stok B 30, open PO A 100, open PO B 0 menghasilkan rekomendasi 0 dan 15; kondisi baris 446 terpenuhi, sehingga GAP dihapus walau penyebabnya bukan saldo terbawa.
  fix: Pastikan faktor lain yang memengaruhi rekomendasi sama sebelum menghapus GAP, termasuk open PO dan Di QC; tambahkan tes yang mempertahankan GAP saat faktor tersebut berbeda.
- id: F2
  severity: medium
  rule: BR13
  path: apps/api/scripts/item-migration/stage-stock.ts:104
  evidence: Total kuantitas dikelompokkan hanya menurut lokasi dan kondisi, sedangkan `stock_rows` hanya membandingkan jumlah baris. Dua saldo item yang tertukar di lokasi dan kondisi sama tetap dapat menghasilkan jumlah baris dan total kuantitas yang cocok.
  fix: Bandingkan saldo sumber dan target per item hasil pemetaan, lokasi, dan kondisi; uji kasus saat saldo dua item tertukar.
- id: F3
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/report.ts:52
  evidence: Label laporan menyebut “saldo stok bulan cutover”, padahal jumlah baris kini mencakup saldo terbaru hingga bulan cutover, termasuk saldo dari bulan sebelumnya.
  fix: Ubah label agar menyebut saldo terbawa hingga bulan cutover.

Coverage: Slice dibaca penuh. Saya memeriksa logika bulan terbaru, batas cutover, kondisi dan lokasi; pemetaan RM berpasangan serta item Trash; blocker; total kontrol; relasi C; tes migrasi dan gate yang relevan; serta BR9, ID11, T25–T29, dan N15. SQL yang diperiksa memakai tagged templates; kueri saldo utama berbasis set.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya tidak meninjau enam bagian diff lainnya. Pemeriksaan `team:whoami` gagal karena `origin/staging` tidak terjangkau.
```

## Slice 2

```text
Verdict: REVISE
Summary: **[Certain]** Logika carried balance memakai baris terbaru per sumber, lokasi, dan kondisi dengan batas cutover yang benar. Saya menemukan dua celah yang dapat menyembunyikan selisih atau kesalahan pemetaan, serta satu label laporan yang sudah usang.

Findings:
- id: F1
  severity: medium
  rule: BR20, Q41
  path: apps/api/scripts/item-gate/intended-relations.ts:29
  evidence: Rule C memakai `TOLERANCE = 0.011` untuk membandingkan rekomendasi. Nilai rekomendasi yang meleset tepat 0.01 masih lolos `close()` dan dapat dihapus dari laporan; tes C hanya memastikan selisih besar tetap menjadi GAP.
  fix: Batasi toleransi pada selisih yang dibuktikan oleh pembulatan desimal dan noise float. Tambahkan kasus kept untuk rekomendasi yang meleset 0.01.

- id: F2
  severity: medium
  rule: BR13
  path: apps/api/scripts/item-migration/stage-stock.ts:100
  evidence: Kontrol stok membandingkan jumlah baris keseluruhan dan kuantitas per lokasi serta kondisi, tanpa membandingkan `item_id`. Dua item yang saling tertukar dengan jumlah sama dapat lolos kontrol; total stok Trash juga hanya membandingkan jumlah baris dan jumlah kuantitas keseluruhan.
  fix: Bandingkan saldo sumber dan target per item hasil pemetaan, lokasi, dan kondisi. Bandingkan saldo Trash per kunci yang sama.

- id: F3
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/report.ts:52
  evidence: Teks laporan menyebut “saldo stok bulan cutover”, padahal perhitungan sekarang memakai saldo terbaru sampai bulan cutover.
  fix: Ubah label agar menyatakan saldo carried sampai bulan cutover.

Coverage: Slice dibaca penuh. Saya memeriksa file sumber migrasi dan gate yang diminta, tes carried stock, Trash, ekspor side A, rule C, serta bagian dokumen dan plan terkait Q38–Q41. Tidak menemukan masalah pada urutan bulan, kunci lokasi/kondisi, pemetaan RM berpasangan dan Trash, atau SQL bertag.
Limitations: Saya tidak menjalankan tes sesuai instruksi. `team:whoami` tidak dapat memeriksa posisi karena `origin/staging` tidak terjangkau.
```

## Slice 3

```text
Verdict: REVISE
Summary: [Certain] Implementasi carried stock dan aturan RM/Trash konsisten dengan BR9, Q38, Q40, dan Q41. Bukti security review yang tersedia hanya mencakup T24 dan menyatakan tidak ada SQL baru, padahal delta ini menambahkan SQL.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/reviews/2026-12-19-item-s12c2-be-security.md:3
  evidence: Bukti security review membatasi cakupan ke diff `0af75e63a..97b5201cf` dan menyatakan “no SQL”. Delta yang ditinjau menambahkan query SQL bertag di `apps/api/scripts/item-migration/carried-stock.ts:13` serta mengubah query blocker dan ekspor gate. Gate security untuk perubahan SQL ini belum tercakup.
  fix: Jalankan backend-security-review untuk delta setelah `5cb8b1120`, lalu perbarui bukti security sesuai cakupan dan temuan terbaru.
- id: F2
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/report.ts:52
  evidence: Laporan menyebut “saldo stok bulan cutover”, tetapi `stock_rows` menghitung saldo terbaru hingga bulan cutover, termasuk saldo yang dibawa dari bulan sebelumnya.
  fix: Ubah label menjadi “saldo stok terakhir hingga bulan cutover”.
- id: F3
  severity: low
  rule: -
  path: apps/api/src/test/scripts/item-gate/export-data.test.ts:521
  evidence: Test memastikan ekspor A memuat saldo lama dan ekspor B kosong, tetapi tidak memastikan perbandingan gate mempertahankan GAP ketika saldo carried hilang di sisi B. T26 secara khusus meminta kasus kept ini.
  fix: Tambahkan assertion melalui `compareExports` atau `applyIntended` yang memastikan saldo carried yang hilang di sisi B tetap menghasilkan GAP.

Coverage: Membaca slice yang diberikan; file lengkap `carried-stock.ts`, `stage-stock.ts`, `snapshot.ts`, `snapshot-quantities.ts`, `preconditions.ts`, `report.ts`, `export-data.ts`, dan `intended-relations.ts`; test migrasi stok carried dan Trash, blocker, ekspor gate, serta aturan C. Membandingkan BR9, Q38–Q41, ID11, T25–T29, N15, dan aturan SQL D04, D05, D09. SQL memakai tagged templates, dan tidak ditemukan query per baris di loop.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Slice yang diberikan berakhir di tengah diff `snapshot.ts`; enam slice lainnya tidak ditinjau. `team:whoami` gagal karena `origin/staging` tidak terjangkau; saya tidak menjalankan `git fetch` karena batas read-only.
```

## Slice 4

```text
Verdict: APPROVED  
Summary: [Certain] Saldo carried, pemetaan pair/Trash, dan ekspor gate konsisten dengan Q38–Q41 pada slice ini. Ada satu label laporan yang masih menyebut saldo bulan cutover.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/report.ts:52
  evidence: Ringkasan dry run masih menampilkan `saldo stok bulan cutover`, padahal hitungan sekarang memakai saldo terbaru sampai cutover, termasuk saldo dari bulan sebelumnya.
  fix: Ubah label menjadi `saldo stok terbawa sampai cutover`.

Coverage: Slice diff dibaca penuh. Saya memeriksa `carried-stock.ts`, `stage-stock.ts`, `snapshot.ts`, `snapshot-quantities.ts`, `preconditions.ts`, `report.ts`, `export-data.ts`, `intended-relations.ts`, tes ekspor gate, BR9, Q38–Q41, ID11, serta tugas T25, T26, T28, T29, dan N15. SQL memakai tagged templates; query saldo set-based; tes mencakup baris lama, baris nol terbaru, serta kasus Trash dan pair yang relevan.

Limitations: Tes tidak dijalankan sesuai instruksi. Review kode dibatasi pada slice 3; enam slice lainnya tidak diperiksa di sini.
```

## Slice 5

```text
Verdict: REVISE  
Summary: **[Certain]** Rule C memakai toleransi yang dapat menyembunyikan selisih rekomendasi sebesar 0,01. Label jumlah stok pada laporan juga masih menyebut bulan cutover saja, padahal data kini memakai saldo bawaan hingga cutover.

Findings:
- id: F1
  severity: medium
  rule: BR21
  path: apps/api/scripts/item-gate/intended-relations.ts:29
  evidence: `TOLERANCE` bernilai `0.011`, sedangkan nilai GAP rekomendasi sudah dinormalisasi ke dua desimal. Karena `close` menerima selisih hingga toleransi itu, nilai aktual `45.01` dapat cocok dengan rekomendasi hasil hitung `45.00`; relasi lalu dapat menghapus GAP yang tidak dijelaskan oleh saldo bawaan. Perubahan ini juga memengaruhi aturan R dan S.
  fix: Batasi penerimaan pada selisih pembulatan yang diperlukan untuk kasus batas `.xx5`, atau hitung dengan desimal eksplisit. Tambahkan tes yang memastikan selisih satu sen tetap menjadi GAP.

- id: F2
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/report.ts:52
  evidence: Teks laporan menyebut `saldo stok bulan cutover`, tetapi `stock_rows` kini menghitung saldo terbaru hingga bulan cutover, termasuk saldo dari bulan sebelumnya.
  fix: Ubah label menjadi keterangan saldo bawaan hingga bulan cutover dan tambahkan assertion untuk teks laporan.

- id: F3
  severity: high
  rule: -
  path: docs/reviews/2026-12-19-item-s12c2-be-security.md:3
  evidence: Bukti security review hanya mencakup perubahan T24 dan menyatakan tidak ada SQL baru. Bukti itu tidak mencakup perubahan migrasi stok dan ekspor gate pada ronde ini, yang menambah kueri SQL.
  fix: Lengkapi security review untuk perubahan ronde ini dan perbarui bukti sesuai cakupan serta hasil pemeriksaannya.

Coverage: Membaca seluruh slice, berkas migrasi stok, snapshot, prasyarat, laporan, ekspor gate, relasi C, tes yang relevan, dokumen modul, rencana, dan bukti review sebelumnya. Memeriksa urutan bulan, batas cutover, kondisi, lokasi, pemetaan RM berpasangan dan Trash, blocker, kontrol total, aturan SQL, serta kasus tes yang dipertahankan. Kontrol total stok mengelompokkan jumlah berdasarkan lokasi dan kondisi; pemeriksaan itu sendiri tidak mendeteksi pertukaran SKU, sementara gate membandingkan stok per SKU.

Limitations: Tidak menjalankan tes atau pemeriksaan otomatis sesuai instruksi. `team:whoami` tidak dapat memastikan roster karena `origin/staging` tidak terjangkau.
```

## Slice 6

```text
Verdict: REVISE
Summary: [Certain] Gate rule C can clear a recommendation GAP without verifying that side A’s reported stock matches the cutover-month stock. The report also labels carried stock as cutover-month stock.

Findings:
- id: F1
  severity: high
  rule: BR21
  path: apps/api/scripts/item-gate/intended-relations.ts:446
  evidence: Rule C checks that side B stock matches the item export and exceeds side A stock, then checks each recommendation against its reported inputs. Side A’s export now contains carried stock (`export-data.ts:88-101`), so it cannot verify side A’s month-only forecast stock. If side A reports stock 0 despite cutover-month stock 30, while side B reports the correct 30, the stock export can match on both sides and C can remove the recommendation GAP.
  fix: Export side A’s cutover-month stock separately. Require it to match the side A result stock before C can remove a GAP, and test a mismatched side A stock case.
- id: F2
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/report.ts:52
  evidence: The report labels `stock_rows` as “saldo stok bulan cutover”, but Q38 changes this count to balances from each key’s latest row up to cutover.
  fix: Rename the label to describe balances carried through cutover.

Coverage: Read the full diff slice and the specified migration and gate files, relevant tests, both module README files, the plan, and the security evidence. Checked latest-row ordering and cutover bounds, paired RM and Trash handling, blockers, totals, gate C, SQL templates and query loops, test cases, and documentation wording.
Limitations: I did not run tests or gates, as instructed. The security evidence covers `0af75e63a..97b5201cf` and says no SQL changed; it does not cover the later migration SQL changes recorded for T25–T29 in the plan.
```

## Slice 7

```text
Verdict: REVISE
Summary: [Likely] Rule C can hide a recommendation difference partly caused by unequal open PO quantities. Add an open PO comparison and a kept case.

Findings:
- id: F1
  severity: medium
  rule: BR21 (Q41 rule C)
  path: apps/api/scripts/item-gate/intended-relations.ts:444
  evidence: Rule C checks equal totals and safety, then validates each recommendation against its own stock and open PO. It does not require open PO quantities to match. For example, total 100, safety 0, side A stock 0 / open PO 10, and side B stock 30 / open PO 40 produce recommendations 90 and 30; the rule accepts the gap even though only half the difference comes from carried stock. The C tests cover equal open POs, but not this case.
  fix: Require side A and side B open PO quantities to match within the intended tolerance before accepting C. Add a test that keeps a recommendation gap when the open POs differ.

Coverage: Read the requested migration and gate source files at d49eeda31, the relevant migration and gate tests, the release and rm-items docs, plan tasks T25–T29, and note N15. Reviewed latest-row selection, Trash and paired-RM mapping, blockers, control totals, gate relations, SQL patterns, and documented requirements.
Limitations: Did not run tests, as requested. Reviewed the provided diff slice and its related files; other diff slices were outside this review. The checkout is at efab472cf, and `team:whoami` could not check team mode because `origin/staging` was unavailable.
```

## Dispositions

| Findings | Severity | Disposition |
|---|---|---|
| s1 F1, s6 F1, s7 F1 (rule C hides open PO or non-carried differences) | high/medium | Accepted: side A exports `carried_only_stock`; rule C needs equal open PO and stock B - stock A - Di QC A = carried-only stock. Kept-case tests |
| s2 F1, s5 F1 (tolerance 0.011 passes a 1-cent miss) | medium | Accepted: R, S, C accept equal rounded text or a 0.005 boundary only; 1-cent tests |
| s1 F2, s2 F2 (stock totals not per item) | medium | Accepted: `stock_key_hash` and `stock_skipped_trash_key_hash` per item, location, condition, qty; swap test |
| s1 F3, s2 F3, s3 F2, s4 F1, s5 F2, s6 F2 (report label) | low | Accepted: "saldo stok terakhir hingga bulan cutover" |
| s3 F3 (no kept case through compare) | low | Accepted: `compareExports` test |
| s3 F1, s5 F3 (security evidence misses the new SQL) | high | Accepted: evidence updated after the fix (`docs/reviews/2026-12-19-item-s12c2-be-security.md`) |

Fix commit `3bcc4800d` (claude:sonnet). T27 rerun on the three production clones: 0 GAP in all 6 runs; stock key hashes equal. Candidate lessons: none new (relation precision, N2; control totals per key are covered by the fix).
