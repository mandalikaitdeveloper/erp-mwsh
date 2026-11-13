# CODE review be r2 — tester-recommendation-rounding

Reviewed commit: 9f8ca830
Reviewer: codex exec -s read-only, model gpt-6-luna, effort high
Builder: Claude Code (claude-opus-5-5)
Inputs: /tmp/tester-rounding/review-d28d2bbc-be.diff, /tmp/tester-rounding/review-9f8ca830-be-fix.diff

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** F1 sudah diperbaiki: yield enam desimal kini menghasilkan Final yang dibulatkan ke atas ke skala dua desimal Work Order. Saya menemukan satu masalah medium baru: laporan cetak membulatkan Final dan Base ke bilangan bulat, sehingga nilainya dapat berbeda dari angka di API dan CSV.

Findings:
- id: F2
  severity: medium
  rule: BR19, AC16
  path: apps/web/src/features/forecast/rm/planning-report.ts:112
  evidence: `formatPrintQuantity` membulatkan semua nilai numerik ke bilangan bulat (`:12-13`, `:112`, `:149`). Untuk yield `1.234567` dan Base `1`, F1 menghasilkan Final `1.24`, tetapi laporan cetak menampilkan `1`. Laporan tabel cetak juga menerapkan pembulatan yang sama.
  fix: Pertahankan dua angka desimal pada kolom Final dan Base laporan TESTER. Tambahkan pengujian cetak untuk yield pecahan.

Coverage: File dan ketentuan yang diperiksa: seluruh diff BE + contract T1–T3 dan diff fix `d28d2bbc..9f8ca830`; `rm-planning.schema.ts`, tes skema, helper kalkulasi, seluruh `rm-planning.read.shared.ts`, seluruh `rm-planning.utils.ts`, `rm-planning.report.shared.ts`, bagian service yang diminta, tes kalkulasi, anchor, prodev, dan tes route yang berubah; tiga file web T1 yang diminta. Saya juga membaca BR19, AC16–AC18, AB8, keputusan H06, Addendum A4, langkah M2, tugas T1–T3, catatan N1–N6, ledger, dan rekaman security. Kasus decimal yield, Base 0, Base yang sudah kelipatan yield, noise angka, overflow, baris anchor, RM_ENGINE, override anggota, dan label report per grup diperiksa. F1 sudah diperbaiki dengan pembulatan Final ke atas pada skala dua desimal. Idempotency dan race conditions tidak berlaku karena perubahan ini hanya membaca data; N+1 tidak ditemukan lewat pemeriksaan manual—tidak ada kueri atau panggilan per baris baru.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan tidak menambah efek POST; nilai tambahan bersifat baca-saja.
- Race conditions: n/a — perubahan tidak menulis data atau mengubah status.
- N+1: not found — pemeriksaan manual `applyRmPlanning`, jalur laporan, dan ekspor; tidak ada kueri atau panggilan per baris baru.
- A01 Access control / API1 / API5 / API7: not found — tidak ada rute atau perubahan scope; tenant n/a (S09); tidak ada URL eksternal baru.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, header, atau batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan rahasia atau token.
- A05 Injection: not found — tidak ada SQL baru; nilai CSV baru berupa angka atau kosong, melalui jalur escaping yang ada.
- A06 Insecure design / API6: found — F2: nilai pecahan Final dan Base berubah menjadi bilangan bulat dalam laporan cetak.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F2: laporan cetak menampilkan angka berbeda dari Final dan Base yang dihitung server.
- A09 Logging and alerting: not found — tidak ada perubahan logging; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — overflow Final menghasilkan 400 dengan nama grup; tidak ada jalur error baru selain itu.
- API3 Object properties: not found — field tambahan berisi angka perencanaan; tidak mengekspos kredensial atau field sensitif.
- API4 Resource consumption: not found — tidak ada kueri baru; batas report tetap berlaku.
- API9 Inventory: not found — tidak ada rute baru.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi; hasil verifikasi dibaca dari ledger rencana dan security record. Review web terbatas pada file T1 yang ditentukan; T4 tetap di luar cakupan.

## Dispositions

- F1: confirmed fixed by the reviewer.
- F2 (medium): rejected. The whole-number print is a deliberate rule for every quantity column of the RM planning print, not a defect of this change: `apps/web/src/test/forecast/rm/planning-report.test.ts` "rounds quantities, percentages and work-order values without decimal commas in all four PDFs" and "README handover-to-fg AC8: prints Di QC with the whole-number rule of every quantity column"; `formatPrintQuantity` (`planning-report.ts:12-13`) predates this branch. The anchor row of the same print already shows 784,74 as 785. The exact Final and Base stay on the screen, in both CSV paths, and in the Work Order proposal (AC18). With an integer yield (every group today) the Final is an integer, so the print shows it exactly. A two-decimal print for one tab would break the one print format; that change needs its own user decision.
