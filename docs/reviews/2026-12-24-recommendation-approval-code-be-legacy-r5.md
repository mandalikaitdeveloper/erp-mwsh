# CODE review r5 — Recommendation approval, track be-legacy

- Reviewed commit: addae30973 (delta e8c8d1719d..addae30973, apps and packages)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_14e2140723b8
- Verdict: REVISE (1 medium, 1 low; no high)
- Round: 5
- Review checkout: detached scratch checkout at addae30973; `git status --short` empty before and after

## Slice R5

Verdict: REVISE
Summary: [Certain] Delta memperbaiki kasus FFO dan membatasi ukuran batch. Unit legacy lintas kategori masih bisa hilang dari `approvers` dan memicu 403 sebelum seluruh WO-nya teralokasi.

Findings:
- id: R5-F1
  severity: medium
  rule: BR27, AC27e, AC28d
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.open-work-orders.shared.ts:108
  evidence: [Certain] Unit legacy Discontinue berisi WO Local 10 kg yang teralokasi penuh dan WO Import 5 kg tanpa alokasi. Kueri menghapus WO Local karena sisa kuantitasnya nol. Cabang `UNION` hanya menambahkan grup RM utama, sehingga pemeriksaan isi unit tidak pernah menerima unit Discontinue untuk Local. `approvers` kehilangan kotak unit itu, dan `candidates.service.ts:436` mengembalikan 403 jika Local tidak memiliki unit legacy lain yang terbuka.
  fix: Tentukan keanggotaan unit lintas kategori sebelum menyaring sisa kuantitas baris. Gunakan isi sign-off untuk menentukan apakah unit selesai. Tambahkan regresi dengan dua kategori.
- id: R5-F2
  severity: low
  rule: T04
  path: apps/api/src/test/purchase/po/candidates/candidates.legacy-scope.test.ts:101
  evidence: [Certain] Tes memasang `spyOn` pada `computeRecommendationStates` dan `resolveUnitFlows`. T04 membatasi `spyOn` pada I/O eksternal.
  fix: Amati kueri berparameter pada transaksi tes untuk memeriksa ukuran dan jumlah batch.

Round 1 status:
- R4-F1: partly fixed. `candidates.open-work-orders.shared.ts:110–113` memasukkan grup RM utama dari identitas legacy. Unit lintas kategori masih bergantung pada filter baris kandidat.
- R4-F2: fixed. `candidates.units.shared.ts:84,140–146` membatasi batch tahap dan penutupan hingga 1.000 unit di snapshot yang sama. Tes membandingkan empat batch dengan satu batch.
- R4-F3: fixed. `candidates.units.shared.ts:164,220` mengirim `readStates` dan `facts` dalam satu objek opsi.

Coverage: Seluruh `delta-r5.diff` untuk `addae30973`, tiga temuan ronde 4, dan perilaku yang langsung terdampak. Untuk L1-R1-F3, keempat kolom harga tersembunyi dikirim sebagai `null`. `candidates.schema.ts:69–75` mendefinisikannya sebagai harga tersembunyi, sehingga pembaca API dapat membedakannya dari harga Rp0.

Limitations: Tinjauan statis atas delta yang diberikan. Tidak ada perubahan file, penggunaan Git, atau eksekusi tes maupun gate.

## Dispositions (orchestrator, ARC)

- R5-F1 (medium): accepted. The candidate unit selection includes every unit of the category and period that holds an open WO of any category in its unit content (Discontinue and Prodev units too, not only the main RM group), so a fully allocated Local WO with an open Import WO in the same Discontinue unit keeps that unit open; test the finding case.
- R5-F2 (low): accepted. Count statements through the pg client spy the other tests use instead of `spyOn` on internal functions (T04).
