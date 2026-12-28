# QA final review r3 — PO cancel allocation unit (D9, T30)

- Reviewed commit: e6fd6bdde3 (delta cb922a5dbf..e6fd6bdde3)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (1 medium, 4 low)
- Round: 3
- Review checkout: detached scratch checkout at e6fd6bdde3; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] BB23 masih menandai PASS untuk klaim bahwa “Kirim Ulang” tampil sebagai aksi utama, tetapi tes yang dirujuk hanya membuktikan tombol tersedia dan berfungsi. Perbaikan satuan kirim ulang terbukti lewat tes yang memuat ulang baris dalam PCS dan tetap mengirim payload awal dalam ROLL.

Findings:

- id: QA3-F1
  severity: medium
  rule: L379, DS-M07
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:85
  evidence: BB23 menandai “Kirim Ulang primary” sebagai PASS. `cancel-dialog.test.tsx:404–407` memeriksa form terkunci dan mengklik tombol. Baris 566 memeriksa keberadaannya. Assertion tersebut tetap lulus jika tombol memakai varian sekunder.
  fix: Tambahkan assertion untuk varian aksi utama atau batasi klaim BB23 pada perilaku tombol yang diuji.

- id: QA3-F2
  severity: low
  rule: docs/qa/README.md:64
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:6
  evidence: Hasil keseluruhan masih berlabel “PASS with one PARTIAL row”. Aturan mensyaratkan semua baris PASS, sementara baris 148 dan checklist baris 202 sudah mencatat WB26 sebagai PARTIAL.
  fix: Catat bahwa hasil QA belum memenuhi syarat PASS dan pertahankan status WB26 sebagai PARTIAL.

- id: QA3-F3
  severity: low
  rule: L384
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:59
  evidence: Laporan menyatakan semua nomor baris merujuk `afbcd741be`. BB23 dan BB40 kini memakai nomor baris setelah perubahan `4c44cec99b`. Baris 5 juga masih menyebut `3125bef839` sebagai commit kode terakhir.
  fix: Catat commit kode yang memuat tes baru dan sebutkan commit rujukan untuk nomor baris BB23 dan BB40.

- id: QA3-F4
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:130
  evidence: WB13 tidak merujuk bukti urutan lock yang diklaimnya. Bukti itu tersedia di WB25. `po.cancel-locks.test.ts:216–231` memeriksa bahwa close menunggu lock, membaca efek Incoming yang baru dikomit, lalu menjawab 422 tanpa mengubah data.
  fix: Tambahkan rujukan ke tes R4 dari WB25 pada baris WB13.

- id: QA3-F5
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-po-cancel-allocation-unit.md:143
  evidence: WB26 menyatakan empty split berhasil dengan dan tanpa marker. Rujukan `po.cancel-close.test.ts:158–167` hanya membuktikan jalur tanpa marker. Jalur dengan `LINE` dibuktikan pada baris 169–178 dan sudah dirujuk di BB8.
  fix: Tambahkan judul lengkap dan rujukan tes AC8 dengan marker `LINE` ke WB26.

Round 2 status:  
QA2-F1: fixed — BB23 membatasi klaim baris B pada teks Open, checkbox, dan field “Manual”. `cancel-dialog.test.tsx:516–522` membuktikan ketiganya.  
QA2-F2: partly fixed — WB26 berstatus PARTIAL, hitungan menjadi 28 PASS dan 1 PARTIAL, dan checklist tidak dicentang. Label hasil keseluruhan masih memakai PASS.  
QA2-F3: fixed — `cancel-dialog.tsx:186–191` menyimpan tampilan saat payload dibuat dan baris 228–251 membacanya kembali. `cancel-dialog.test.tsx:585–593` membuktikan tampilan baru memakai PCS, pratinjau tetap `2 ROLL`, dan payload versi 3 dikirim ulang tanpa perubahan.  
QA2-F4: fixed — Judul C11 dan C13 di WB13 cocok dengan pembentukan judul pada `po.cancel-dialog.integration.test.ts:363`. Baris 401, 416–419, dan 447 membuktikan status 422 serta kecocokan isi respons dengan fixture.

Coverage: Delta `cb922a5dbf..e6fd6bdde3`, keempat temuan ronde 2, assertion BB23, BB40, WB13, dan WB26, serta perubahan ledger dan catatan keamanan frontend.

Limitations: Review statis memakai delta yang diberikan. Git, tes, gate, dan browser tidak dijalankan. Pesan form dan ketiadaan PATCH pada tab lama tetap belum terbukti.

## Dispositions (orchestrator, QA)

All five are fixed by the orchestrator (QA) in the QA report, commit `7630244539`:
- QA3-F1 (medium): BB23 claims "Kirim Ulang" shown and working; its primary emphasis is named as not asserted (browser pending).
- QA3-F2 (low): the result line says NOT YET PASS: WB26 PARTIAL blocks a full PASS.
- QA3-F3 (low): the head is `e6fd6bdde3`, the last code commit `4c44cec99b`, and BB23 and BB40 name their line base.
- QA3-F4 (low): WB13 cites the R4 lock test of WB25.
- QA3-F5 (low): WB26 cites the AC8 close test with the `LINE` marker.
