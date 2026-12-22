# QA final review r2 — QC receive quantity difference

- Reviewed commit: `1594be43c`
- Reviewer: codex (Codex CLI 0.179.0, `codex exec -s read-only`, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run
- Previous round: `docs/reviews/2026-12-21-qc-receive-quantity-difference-qa-final-r1.md`

## Reply

Verdict: REVISE

Summary: [Certain] F1–F3 dan F5–F8 sudah tertutup. F4 masih memerlukan koreksi kecil tentang penghapusan objek. Satu temuan medium baru menyangkut validitas persetujuan CODE setelah perubahan ledger.

Findings:
- id: F9
  severity: medium
  rule: POLICY.md §Manual merge rule 3, flow §7
  path: docs/reviews/2026-12-22-qc-receive-quantity-difference-code-qa-fixes-r1.md:51
  evidence: [Certain] Commit `1594be43c` mengganti tiga baris ledger yang sudah ada setelah persetujuan `868c00600`. Lokasinya pada rencana utama baris 228 dan 231 serta rencana layout baris 48. Pemeriksaan `POLICY.md:66–70` menghasilkan tiga baris penghapusan. Pengecualian metadata hanya memperbolehkan penambahan baris ledger. Catatan persetujuan menyatakan seluruh perubahan berikutnya memenuhi pengecualian tersebut.
  fix: Pulihkan ketiga baris lama dan tambahkan koreksi sebagai baris ledger baru. Alternatifnya, dapatkan persetujuan CODE untuk delta yang mencakup perubahan ledger tersebut.

- id: F10
  severity: low
  rule: L235
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:37
  evidence: [Certain] Dengan head baru `868c00600`, pernyataan bahwa seluruh isi tes identik dengan `7c1c566fa` kecuali dua kasus frontend menjadi keliru. Diff menunjukkan perubahan pada `incoming.count-notification.test.ts:135–150` dan `incoming.routes.test.ts:340–353,418–438`.
  fix: Tambahkan kedua berkas tes API sebagai pengecualian. Sebutkan pemeriksaan ulang AC22, BR2, dan AC18.

- id: F11
  severity: low
  rule: L235, D03
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:140
  evidence: [Certain] Perbaikan F4 sudah menjelaskan urutan validasi dan rollback dengan benar. Namun, laporan menyatakan layanan menghapus objek unggahan. `incoming-arrival-files.shared.ts:86–87` menangkap kegagalan `deleteObject` dan hanya mencatat peringatan `orphan QC attachment object`. Penghapusan dapat gagal.
  fix: Nyatakan bahwa layanan mencoba menghapus objek setelah rollback dan mencatat peringatan jika penghapusan gagal.

- id: F12
  severity: low
  rule: T27, T28
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:233
  evidence: [Certain] Baris 233–235 memasukkan review QA final r1, perbaikan, dan review CODE perbaikan ke T28. Definisi tugas pada baris 74–75 menempatkan review QA final dalam T27. T28 mensyaratkan persetujuan T27 sebelum serah terima.
  fix: Catat review QA final dan tindak lanjutnya dalam T27. Gunakan T28 untuk sign-off dan serah terima.

Coverage: [Certain] Saya mencocokkan seluruh 456 baris `qa-delta2.diff` dengan `81e6415dc..1594be43c`. Saya membuka semua referensi tes dan kode pada 12 baris BB serta enam baris WB yang berubah.

- BB1–BB34 mencakup AC1–AC28. WB1–WB15 mencakup BR1–BR9 dan AB1–AB5.
- F1 terbukti melalui empat kombinasi kekurangan atau kelebihan dengan RECHECK atau HOLD.
- F2 terbukti melalui kedua posisi alasan yang hilang. WB2 membatasi klaimnya pada receipt dan stok, sesuai risiko rendah yang diterima.
- F3 terbukti melalui kode konflik 409 dan pemeriksaan tiga jumlah efek sebelum serta sesudah konflik.
- F5–F7 sesuai dengan fixture, identitas aktor, izin penerima, dan harness DIRECT serta COUNT.
- F8 tertutup. Ketiga log lokal mencantumkan `868c00600`. Hasilnya 693 migrasi lulus, tiga dilewati, enam skenario API lulus, dan dua skenario formulir lulus.
- Saya mencocokkan tabel pemeriksaan, kedua ledger, status keamanan, dan riwayat persetujuan review terkait.
- Self-review tercatat untuk SA `e58675195`, ARC `7b588aba7`, BE `ba99c5c39`, FE `1d5ca1182`, FE layout `4f2efe364`, dan QA `868c00600`.
- `1594be43c` merupakan satu-satunya commit setelah `868c00600`. Keenam berkas yang berubah berada dalam `docs/`. F9 menjelaskan batas pengecualian metadata.

### Coverage (owasp.md)
- Idempotency: not found. Pemeriksaan hash konfirmasi, konflik, replay serial dan paralel, serta payload pengiriman ulang sesuai.
- Race conditions: not found. Penguncian transaksi, pemeriksaan replay kedua, dan unique constraint diperiksa.
- N+1: not found. Kueri penerima tunggal, nested select, dan penulisan kelompok maksimal 500 baris diperiksa.
- A01 Access control / API1 / API5 / API7: not found. Izin kategori, receive, penerima, dan pengecualian act-as diperiksa. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a. Delta tidak mengubah konfigurasi.
- A03 Supply chain: n/a. Dependensi tidak berubah.
- A04 Cryptography: n/a. Mekanisme kriptografi tidak berubah.
- A05 Injection: n/a. Delta tidak menambahkan SQL mentah atau rendering HTML.
- A06 Insecure design / API6: not found. Validasi alasan setiap batch dan konfirmasi gabungan diperiksa.
- A07 Authentication / API2: n/a. Autentikasi tidak berubah.
- A08 Data integrity: not found. Rollback, efek konflik, jumlah tersimpan, serta batas unik notifikasi diperiksa.
- A09 Logging and alerting: not found. Kegagalan penghapusan objek mencatat peringatan. Mekanisme alerting tidak berubah.
- A10 Exceptional conditions: found. F11 mencatat klaim penghapusan objek yang melampaui jaminan implementasi. Jalur 400, 409, dan 422 diperiksa.
- API3 Object properties: not found. Pemeriksaan payload konfirmasi dan penghilangan `notes` sesuai bukti.
- API4 Resource consumption: not found. Batas kuantitas dan ukuran kelompok penerima diperiksa.
- API9 Inventory: n/a. Delta tidak mengubah endpoint atau koleksi Postman.
- API10 Third-party APIs: n/a. Delta tidak menambahkan integrasi eksternal.

Limitations: [Certain] Review dilakukan secara statis tanpa perubahan berkas, tes, atau gate baru. `team:whoami` tidak dapat menjangkau `origin/main`. Log lokal tersedia untuk migrasi dan kedua harness. Hasil gate lainnya diperiksa melalui laporan, ledger, dan catatan review. Browser, E2E, kendala billing GitHub Actions, serta sign-off yang menunggu dikecualikan sesuai keputusan pengguna. Iterasi lain yang telah disetujui tidak ditinjau ulang.

## Dispositions (QA, 2026-12-22)

- F9 (medium): accepted. The three old ledger rows are restored word for word. New rows carry the corrections.
- F10, F11 (low): accepted, fixed in the report.
- F12 (low): accepted. The rows added after `868c00600` name T27.
