# Review — qc special test, CODE be r2

- Reviewed SHA: ab6d711d6 (track be; delta `37b917973..ab6d711d6 -- apps/api docs/reviews`, 12 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review-be`
- Team mode: BE track reviewed under the FE holder (Kujangga)
- Verdict: APPROVED (3 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Delapan temuan yang diterima sudah diperbaiki pada sisi BE. Saya tidak menemukan regresi produksi atau temuan berisiko tinggi maupun sedang pada delta. Tiga temuan ringan menyangkut bukti pengujian, label tes, dan format kode.

Findings:
- id: B10
  severity: low
  rule: L009, T11, S05
  path: apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts:144–153
  evidence: [Certain] Token AB4 kini memiliki izin pilih. Namun, permintaan tanpa foto tetap mendapat 403 jika salah satu pemeriksaan kategori dihapus. Pemeriksaan pertama ada di incoming.decision.service.ts:220, pemeriksaan kedua di incoming-lock.shared.ts:76. docs/reviews/2026-12-21-qc-special-test-be-security.md:46 mencatat keduanya dinonaktifkan bersamaan. docs/conventions/testing-policy.md:24–28 meminta mutasi terpisah.
  fix: Kirim foto valid tanpa izin kategori dan pastikan putObject tidak dipanggil. Uji ulang kategori saat transaksi menunggu kunci PO dan kategori pemasok berubah. Pastikan hasilnya 403 tanpa keputusan tersimpan. Catat hasil mutasi setiap pemeriksaan secara terpisah.

- id: B11
  severity: low
  rule: T06, L235
  path: apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts:84
  evidence: [Certain] Nama tes AC4–AC8 masih mencantumkan AB1. Delta memindahkan kedua kasus manipulasi jumlah ke tes AC26 di baris 119–136. Tes pertama kini membuktikan AB5 lewat empat kartu dengan foto.
  fix: Ganti AB1 dengan AB5 pada nama tes baris 84. Pertahankan AB1 pada tes AC26.

- id: B12
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:635
  evidence: [Certain] Perubahan komentar B4 juga mengubah deklarasi menjadi `export const archive =async`. Spasinya berbeda dari deklarasi semula dan fungsi lain di berkas ini.
  fix: Pulihkan `export const archive = async`.

Fixed check: [Certain] B1 fixed — BR21 hanya berlaku saat mengambil sampel baru. Tes mencakup Release dengan sisa 12, REJECT_LOT setelah hitung turun ke 50, dan AC29. B2 fixed — RELEASE memakai saldo khusus setelah perubahan. Pengembalian 987 menghapus status, pembalikannya membuka kembali pinjaman dengan GOOD 0 dan status RELEASE. B4 fixed untuk BE — tes mengunci prioritas SAMPLING_STANDARD_IS_DEFAULT saat kedua tanda aktif. Pencatatan di api.md dan flow.md masih dijadwalkan untuk ARC pada T27. B5 fixed — observasi SQL menggantikan kedua spy internal dan membuktikan posting sebelum rollback. B6 fixed — urutan position unik per keputusan. B7 fixed — izin pilih tidak lagi menutupi penolakan kategori. Foto dari keputusan terkoreksi berhasil pada lot asal dan ditolak pada lot lain. B10 membahas pengujian setiap pemeriksaan kategori secara terpisah. B8 fixed — empat foto tanpa unggahan dan AC26 dengan kontrol positif AC25. B9 fixed — label BR16 serta BR11, BR22, BR23 sesuai dengan skenario. Saya menerima penolakan B3 untuk cabang ini. Kondisi `sample?.result === "HOLD"` sudah ada di ef0f48778:apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts:88. B3 tetap perlu ditindaklanjuti terpisah.

Coverage: [Certain] HEAD ab6d711d6 cocok. Delta tersimpan identik dengan git diff 37b917973..ab6d711d6 untuk apps/api dan docs/reviews. Saya meninjau 12 berkas delta, disposisi r1, aturan terkait T11–T15, bukti penulis dan pemanggil terkait. Saya menerapkan katalog backend, kebijakan pengujian, backend-code-review dan backend-database.

### Coverage (owasp.md)
- Idempotency: not found — S11/T08. Saya memeriksa kunci, lingkup aktor, hash, replay, konflik, dan tes pengiriman paralel.
- Race conditions: not found — D12–D14/T07. Keputusan mengunci PO, Incoming, lalu lot. Pengembalian mengunci Incoming, lot, lalu Goods Issue. Saya memeriksa versi dan tes paralel.
- N+1: not found — D09/T09. Pengurutan relasi memakai indeks unik (decision_id, position). Pembacaan uji memakai IN. Perubahan saldo tetap satu UPDATE per kelompok.
- A01 Access control / API1 / API5 / API7: found — B10 hanya menyangkut bukti tes. Kedua pemeriksaan kategori aktif. Saya memeriksa izin pilih, arsip, dan cakupan foto. Tidak ada URL pengguna. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — Delta tidak mengubah konfigurasi, middleware, atau rute debug.
- A03 Supply chain: n/a — Tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — Tidak ada perubahan kredensial, kunci, atau algoritme.
- A05 Injection: not found — SQL memakai templat berparameter dan kolom pengurutan tetap.
- A06 Insecure design / API6: not found — Saya memeriksa BR16, BR21, BR22, larangan debit manual untuk REJECT_LOT menurut BR47, dan perhitungan jumlah oleh server.
- A07 Authentication / API2: not found — Tes memakai token staf non-sistem dan memeriksa 401 tanpa token serta 403 tanpa izin.
- A08 Data integrity: not found — Saya mencocokkan saldo khusus dengan statusOf, transaksi posting, pengembalian pinjaman, pembalikan, dan rollback.
- A09 Logging and alerting: not found — Saya memeriksa logActivity dan audit transaksi. Tidak ada perubahan mekanisme peringatan.
- A10 Exceptional conditions: not found — Saya menelusuri 409 untuk dua tanda, 422 untuk foto lama, ROLLBACK, dan pembersihan unggahan.
- API3 Object properties: not found — AC26 menolak destroyed_qty dan issue_lines. Permintaan sah menghasilkan satu Goods Issue dari HOLD sebesar 13.
- API4 Resource consumption: not found — Batas tiga uji menolak empat kartu berfoto sebelum unggahan. Delta tidak menambah kueri per baris.
- API9 Inventory: n/a — Tidak ada endpoint baru pada delta.
- API10 Third-party APIs: n/a — Tidak ada perubahan integrasi. Tes memakai pengganti I/O S3.

Limitations: [Certain] Tinjauan statis, baca-saja. Saya tidak menjalankan tes, gate, migrasi, atau pemindaian. Penulis melaporkan gate API lulus, 1.514 tes QC dan 1.204 tes PO lulus pada 977cca691. Pemindaian keamanan lulus pada d2fc07a8d. Penulis mencatat satu kegagalan migrasi lama di shipment-arrival.migration.test.ts:264 (L358). Saya tidak memverifikasi kegagalan itu secara mandiri.

## Dispositions

| Finding | Disposition |
|---|---|
| B10 | accepted — fix dispatch after the merge; the whole-branch CODE review covers its delta |
| B11 | accepted — same dispatch |
| B12 | accepted — same dispatch |

The reviewer accepted the B3 rejection; B3 stays a follow-up for finish.
