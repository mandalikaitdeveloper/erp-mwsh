# CODE review fe r1 w1 — forecast discontinue

- Reviewed commit: `3579a3a8`; diff `0d8b1623..3579a3a8` (w1 slice)
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only`
- Author: Claude Code worker (claude:sonnet)

## Reply

Verdict: REVISE  
Summary: [Certain] Satu temuan medium membuat kuantitas anchor yang valid dapat kehilangan presisi sebelum dikirim. Ada juga dua label konfirmasi berbahasa Inggris yang melanggar aturan teks UI.

Findings:
- id: F1
  severity: medium
  rule: BR4, FD01
  path: apps/web/src/features/forecast/discontinue/anchor-form.schema.ts:10
  evidence: BR4 mengizinkan kuantitas sampai 999.999.999.999 dengan 8 desimal. `Number(normalized)` mengubah teks desimal menjadi floating-point; untuk nilai besar, presisi 8 desimal tidak dapat dipertahankan. `toAnchorRequest` mengirim hasil konversi itu di baris 43, sehingga nilai yang disimpan bisa berbeda dari input.
  fix: Pertahankan kuantitas sebagai desimal string pada kontrak bersama, validasi skala tanpa `Number`, dan serialisasikan presisi yang sama sampai respons API.
- id: F2
  severity: low
  rule: FU08
  path: apps/web/src/features/forecast/discontinue/components/fg-columns.tsx:49
  evidence: Judul dialog dan label konfirmasi pada baris 49 dan 51 menggunakan “Reset anchor” dalam UI berbahasa Indonesia.
  fix: Ganti kedua teks dengan “Reset anchor” berbahasa Indonesia, misalnya “Reset anchor” menjadi “Reset anchor” dalam terjemahan Indonesia yang konsisten dengan istilah produk.

Coverage: Membaca 22 file source dalam slice, README modul, plan lengkap termasuk T9–T11, N1–N9, BR1–BR12, D1–D6, serta aturan frontend, desain, testing, auth, security, dan OWASP. Membaca tes layanan, hook idempotensi, route guard, sidebar, kontrol izin Material, PO Candidate, dan periode anchor/reset. Route terdaftar di `routeTree.gen.ts`. Lihat laporan OWASP di bawah.

### Coverage (owasp.md)
- Idempotency: not found: hook memakai satu `idempotency_key` per buka dialog, memakai ulang saat retry, mengganti saat payload berubah, dan reset setelah sukses; tes terkait diperiksa.
- Race conditions: not found: alur FE mempertahankan periode saat dialog anchor/reset terbuka; kunci penyimpanan Work Order diuji untuk retry. Transaksi backend tidak termasuk slice.
- N+1: not found: layanan tidak memanggil API per baris; tes layanan memeriksa pemanggilan tepat.
- A01 Access control / API1 / API5 / API7: not found pada lapisan FE: route guard, `<Can>`, dan sidebar memakai permission yang sesuai plan. Route backend perlu diverifikasi setelah merge.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi server, CORS, atau header keamanan.
- A03 Supply chain: n/a: slice tidak menambah dependensi.
- A04 Cryptography: n/a: slice tidak mengelola rahasia atau kredensial.
- A05 Injection: not found: teks API dirender sebagai teks React; tidak ada HTML mentah atau URL buatan pengguna.
- A06 Insecure design / API6: not found pada FE: klien hanya mengirim periode, pilihan RM, kuantitas, dan kunci idempotensi; kalkulasi Work Order tetap di server.
- A07 Authentication / API2: n/a: slice tidak mengubah autentikasi atau sesi.
- A08 Data integrity: n/a untuk transaksi dan activity log backend yang tidak ada dalam slice; perlu diverifikasi setelah merge.
- A09 Logging and alerting: n/a untuk logging dan alert backend; FE tidak menambah log.
- A10 Exceptional conditions: not found: error form dipetakan, dan error aksi tampil melalui toast atau alert.
- API3 Object properties: not found: body mengikuti DTO bersama dan tidak mengirim status, pemilik, izin, atau total sebagai otoritas.
- API4 Resource consumption: tidak ditemukan masalah FE; kedua daftar memakai paging. Batas ekspor berdasarkan plan, belum diverifikasi pada handler backend.
- API9 Inventory: method, path, dan permission cocok dengan tabel API plan; verifikasi terhadap route backend menunggu merge.
- API10 Third-party APIs: n/a: slice hanya memanggil API ERP.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Route backend belum tergabung, sehingga otorisasi server dan batas ekspor hanya dicocokkan dengan plan. Pemeriksaan visual ditunda sesuai lingkup review.
## Dispositions

- F1 (medium): **accepted, rule change by the user** (plan N10): BR4 narrows to ≤ 999,999,999 with at most 6 decimals; the contract, the CHECK, and the web form follow it.
- F2 (low): **rejected with evidence.** "Reset" is the UI term of this app ("Reset filter" in two list screens, "Reset Add Ratio" in the Forecast RM screen); "anchor" is the domain term of the plan. The label "Reset anchor" matches them.
