# QA final review r3 — QC receive quantity difference

- Reviewed commit: `b5dec21c2`
- Reviewer: codex (Codex CLI 0.179.0, `codex exec -s read-only`, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run
- Previous round: `docs/reviews/2026-12-21-qc-receive-quantity-difference-qa-final-r2.md`

## Reply

Verdict: REVISE

Summary: [Certain] F11 dan F12 tertutup. F9 masih terbuka karena perubahan per commit melanggar aturan metadata, meskipun kedua pemeriksaan kumulatif lolos. F10 masih melewatkan perubahan tes AC10.

Findings:
- id: F9
  severity: medium
  rule: POLICY.md §Manual merge rule 3, flow §7
  path: docs/reviews/2026-12-21-qc-receive-quantity-difference-qa-final-r2.md:79
  evidence: [Certain] Kedua pemeriksaan kumulatif `868c00600..HEAD` lolos. Namun, `POLICY.md:58–60` mensyaratkan setiap commit berikutnya hanya menambahkan baris ledger. `1594be43c` mengganti tiga baris lama. `b5dec21c2` mengganti enam baris, termasuk tiga pemulihan dan tiga koreksi T28 menjadi T27. Commit `1594be43c` juga mengubah catatan review layout yang sudah ada pada baris 29. Klaim pengecualian metadata pada `docs/reviews/2026-12-22-qc-receive-quantity-difference-code-qa-fixes-r1.md:51` belum berlaku untuk seluruh riwayat tersebut.
  fix: Dapatkan persetujuan CODE branch untuk delta `868c00600..b5dec21c2`. Gunakan commit yang disetujui sebagai acuan baru. Tambahkan bukti persetujuan melalui baris ledger baru.

- id: F10
  severity: low
  rule: L235
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:37
  evidence: [Certain] Pengecualian sudah mencakup AC22, BR2, dan AC18. Namun, BB10 juga mengutip `incoming.count-notification.test.ts:147`. Diff `7c1c566fa..868c00600` menunjukkan AC10 mengganti argumen objek langsung dengan `SHORT` pada baris 150. Nilainya setara, tetapi isi tes berubah. Tes migrasi Q1 yang dikutip pada baris 16 juga berubah pada `shipment-arrival.migration.test.ts:266`.
  fix: Batasi klaim kesamaan pada tes BB dan WB. Tambahkan AC10 sebagai pengecualian serta jelaskan penggunaan fixture `SHORT` yang setara.

Coverage: [Certain] Saya membaca seluruh 158 baris `qa-delta3.diff` dan mencocokkannya dengan `git diff 1594be43c..HEAD`. Hasilnya identik. Saya memeriksa review r2 beserta dispositions, laporan QA, kedua ledger, definisi T27–T28, dan referensi kode terkait.

- Pemeriksaan pertama item 2 lolos untuk kedua rencana. Isi hingga `## Ledger` identik, masing-masing 33.118 dan 3.618 byte.
- Pemeriksaan kedua item 2 tidak menghasilkan keluaran untuk kedua rencana. Diff kumulatif hanya menambahkan tujuh baris ledger utama dan satu baris ledger layout.
- Pemeriksaan `git patch-id --verbatim` menghasilkan ID yang sama, `5f82a397b5f153364af35e300616e6bd9cffeb40`.
- Kedua commit setelah `868c00600` hanya menyentuh tujuh berkas dokumentasi. F9 menjelaskan hasil pemeriksaan masing-masing commit.
- F11 tertutup. Laporan baris 139–141 sesuai dengan `incoming.receive.service.ts:443–445` dan `incoming-arrival-files.shared.ts:86–87`.
- F12 tertutup. Baris review dan perbaikan QA final menggunakan T27. T28 tetap untuk sign-off dan serah terima.

### Coverage (owasp.md)
- Idempotency: n/a. Delta hanya mengubah dokumentasi.
- Race conditions: n/a. Transaksi dan penguncian tidak berubah.
- N+1: n/a. Tidak ada perubahan kueri atau panggilan API.
- A01 Access control / API1 / API5 / API7: n/a. Otorisasi tidak berubah. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a. Konfigurasi tidak berubah.
- A03 Supply chain: n/a. Dependensi tidak berubah.
- A04 Cryptography: n/a. Mekanisme kriptografi tidak berubah.
- A05 Injection: n/a. Tidak ada perubahan pemrosesan input.
- A06 Insecure design / API6: n/a. Alur bisnis tidak berubah.
- A07 Authentication / API2: n/a. Autentikasi tidak berubah.
- A08 Data integrity: n/a. Delta tidak mengubah integritas data aplikasi. F9 menyangkut riwayat persetujuan.
- A09 Logging and alerting: not found. Deskripsi peringatan kegagalan penghapusan objek sesuai implementasi.
- A10 Exceptional conditions: not found. Deskripsi rollback dan kemungkinan kegagalan penghapusan objek sudah tepat.
- API3 Object properties: n/a. Kontrak tidak berubah.
- API4 Resource consumption: n/a. Batas sumber daya tidak berubah.
- API9 Inventory: n/a. Endpoint tidak berubah.
- API10 Third-party APIs: n/a. Integrasi eksternal tidak berubah.

Limitations: [Certain] Pemeriksaan statis dan hanya-baca. Saya tidak menjalankan tes atau gate. `team:whoami` gagal menjangkau `origin/main`, tetapi referensi Git lokal tersedia. Sandbox menolak akses `/dev/fd` dan permintaan izin ulang. Saya membandingkan keluaran `git show` dan `sed` langsung dalam memori. Browser, E2E, billing GitHub Actions, sign-off tertunda, serta iterasi lain yang telah disetujui dikecualikan sesuai instruksi.

## Dispositions (QA, 2026-12-22)

- F9 (medium): accepted. The docs commits after `868c00600` get a CODE review of their own (QA fixes r2). Its commit is the new reference of POLICY.md rule 3.
- F10 (low): accepted, fixed in the report.
