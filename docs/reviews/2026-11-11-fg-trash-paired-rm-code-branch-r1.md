# CODE review r1 (whole branch) — FG trash moves its paired RM

- Reviewed commit: dbf1f17095409c592ccc068c48eb8d28c46c145f
- Diff: `git diff 3f282785..dbf1f17095409c592ccc068c48eb8d28c46c145f` (2398 lines)
- Reviewer: codex 0.167.0, gpt-6-luna, effort medium, `-s read-only`
- Authors: claude:opus (contract, be), claude:sonnet (fe), claude:claude-opus-5-5 (docs)

## Reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Ada satu temuan low: activity log menyisipkan nilai pengguna mentah; kode kontrol dapat memalsukan baris log.

Findings:
- id: F1
  severity: low
  rule: S26
  path: apps/api/src/modules/application/inventory/fg/fg.controller.ts:98-101
  evidence: `item.group_name` dan `result.paired_rm.barcode` masuk langsung ke deskripsi activity log. Nilai dengan CR/LF dapat menyisipkan baris log palsu.
  fix: Hilangkan CR/LF atau enkode nilai tersebut sebelum memasukkannya ke deskripsi log.

Coverage:

### Coverage (owasp.md)
- Idempotency: n/a: delete dan restore FG adalah perubahan master data, bukan posting stok, uang, atau dokumen.
- Race conditions: not found: skenario kedua operasi berulang menghasilkan 404; delete dan restore mengunci FG lalu RM dalam transaksi. Tes lock resep tertahan memeriksa 409 tanpa perubahan parsial; konflik deadlock dipetakan ke 409.
- N+1: not found: FG memuat paired RM lewat `FG_INCLUDE`; cek pemakaian RM memakai satu kueri terbatas. Pemeriksaan manual tidak menemukan kueri per baris atau `await` dalam loop.
- A01 Access control / API1 / API5 / API7: not found: route delete dan restore memiliki `requirePerm`; tes 401/403 memakai token non-system. Tidak ada scope pemilik atau URL pengguna.
- A02 Misconfiguration / API8: not found: tidak ada perubahan konfigurasi, CORS, header, atau route dokumentasi.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan token, password, atau kunci.
- A05 Injection: found: F1; SQL baru memakai tagged template dan fragmen tetap.
- A06 Insecure design / API6: not found: alur abuse dan keputusan D1–D5 diperiksa; risiko stok/PO tercatat sebagai keputusan yang diterima.
- A07 Authentication / API2: not found: autentikasi tidak berubah; kedua route memiliki tes 401.
- A08 Data integrity: not found: perubahan FG, RM, dan anchor item berada dalam satu transaksi. Tes memeriksa penolakan tanpa write dan rollback restore; job sheet dijalankan setelah commit.
- A09 Logging and alerting: found: F1; handler mencatat mutasi dan menyebut RM, tetapi nilai pengguna mentah dapat memalsukan baris.
- A10 Exceptional conditions: not found: konflik kunci dipetakan ke 409; P2028 tetap menjadi kesalahan server sesuai keputusan rencana.
- API3 Object properties: not found: request tidak menerima otoritas dari klien; respons dipetakan melalui DTO, dan tes memakai schema ketat untuk respons delete.
- API4 Resource consumption: not found: tidak ada body baru; batas list dan kueri pemakaian RM dibatasi. Tidak ada perubahan konsumsi sumber daya.
- API9 Inventory: not found: metode dan path route tetap; deskripsi koleksi Postman diperbarui.
- API10 Third-party APIs: n/a: tidak ada panggilan API pihak ketiga baru; job sheet hanya dijadwalkan setelah commit.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya membaca ledger verifikasi pada rencana sebagai bukti; pemeriksaan UI browser tidak dilakukan. Tidak ada perubahan file atau perintah yang menulis ke repository.

## Dispositions

- F1 (low, S26) rejected with evidence. `logActivity` stores the description as one column of one `loggingActivity` row (`apps/api/src/lib/activity-logger.ts:35-41`); it is not a line-based log, so CR or LF cannot forge a second entry. On a write failure the description goes into winston metadata (`activity-logger.ts:43`), which S26 asks for. The group name text follows the existing RM handler (`apps/api/src/modules/application/inventory/rm/rm.controller.ts:68`). No change.

Verdict APPROVED with no open high or medium finding: the code review gate is closed (review-loop.md, "What a passing loop authorizes").
