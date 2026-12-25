# QA final review r4 — PO cancel allocation unit (D9, T30)

- Reviewed commit: d3b9df0269 (delta e6fd6bdde3..d3b9df0269: the QA report, the review record, and the ledger)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: APPROVED (3 low)
- Round: 4
- Review checkout: detached scratch checkout at d3b9df0269; `git status --short` empty before and after

## Slice S

Verdict: APPROVED
Summary: [Certain] Kelima temuan ronde 3 sudah diperbaiki sesuai disposisi. Ada tiga temuan low pada pencatatan bukti. Hasil laporan QA tetap `NOT YET PASS` karena WB26 masih `PARTIAL`.

Findings:
- id: QA4-F1
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:130
  evidence: WB13 menyebut “the R4 test of WB25”. Assertion pada `po.cancel-locks.test.ts:216–231` membuktikan klaimnya. Judul lengkap di baris 197 hanya dikutip di WB25.
  fix: Kutip judul lengkap tes R4 langsung di WB13.
- id: QA4-F2
  severity: low
  rule: L384
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:5
  evidence: Header kini menunjuk `e6fd6bdde3` dan menyebut `4c44cec99b` sebagai commit kode terakhir. Bagian Environment baris 18–33 hanya mencatat run sampai ronde 1. Hasil run untuk perubahan ronde 2 tercatat di ledger plan baris 756.
  fix: Tambahkan rujukan dari Environment ke hasil verifikasi ronde 2 di ledger.
- id: QA4-F3
  severity: low
  rule: "-"
  path: docs/plans/2026-12-24-po-cancel-allocation-unit.md:758
  evidence: Ledger menyebut “QA report only”. Delta juga menambah baris ledger dan catatan review ronde 3.
  fix: Ubah deskripsi menjadi “QA report, review record, and ledger only”.

Round 3 status:  
QA3-F1: fixed. BB23 membatasi PASS pada tombol “Kirim Ulang” yang tampil dan berfungsi. `cancel-dialog.test.tsx:404–416` dan `:590–593` membuktikannya.  
QA3-F2: fixed. Laporan baris 6 menyatakan `NOT YET PASS`. WB26 tetap `PARTIAL` di baris 143.  
QA3-F3: fixed. Laporan baris 5 dan 59 mencatat commit kode terakhir dan sumber nomor baris BB23 serta BB40. Rujukannya cocok dengan tes yang dibuka.  
QA3-F4: fixed. WB13 merujuk R4. `po.cancel-locks.test.ts:216–231` memeriksa close menunggu lock, menerima 422 setelah Incoming dikomit, dan tidak mengubah data PO.  
QA3-F5: fixed. WB26 mengutip tes AC8 dengan `LINE`. `po.cancel-close.test.ts:169–178` memeriksa alokasi 100 PCS, status `CANCELLED`, dan reservasi nol.

Coverage: Delta `e6fd6bdde3..d3b9df0269`, catatan ronde 3, ledger T30, assertion yang dirujuk BB23, BB40, WB13, dan WB26, serta label UI terkait di `docs/DESIGN.md`.

Limitations: Review statis memakai delta dan berkas yang tersedia. Git, tes, gate, dan browser tidak dijalankan sesuai batasan. Penekanan visual “Kirim Ulang”, pesan form tab lama, dan ketiadaan PATCH dari tab lama masih belum terverifikasi.

## Dispositions (orchestrator, QA)

Decision "Lewati ronde low-only" (2026-12-25) applies. QA4-F1 to F3 are fixed by the orchestrator in the commit of this record.
The QA result stays NOT YET PASS until the user decides on WB26 (browser run or acceptance of the PARTIAL row) at the end stop.
