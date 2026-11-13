# CODE review branch r2 — tester-recommendation-rounding

Reviewed commit: 35298c38 (code as at e810f1e1)
Reviewer: codex exec -s read-only, model gpt-6-luna, effort high
Builder: Claude Code (claude-opus-5-5)
Inputs: /tmp/tester-rounding/review-e810f1e1-branch-fix.diff and the round 1 inputs

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** F1 sudah diperbaiki; tes tambahannya memeriksa yield `1,234567` dan Final `1,24`. Masih ada rumus di header TESTER dan blok spesifikasi UI yang tidak menyebut pembulatan tambahan ke dua desimal.

Findings:
- id: F1
  severity: medium
  rule: BR19
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:229
  evidence: Rumus header hanya menyatakan `ROUNDUP(Base ÷ Yield) × Yield`, dan deskripsinya hanya menyebut pembulatan ke lembar utuh. Untuk Base `1` dan yield `1,234567`, rumus itu menghasilkan `1,234567`, sedangkan API dan tampilan Final menghasilkan `1,24` setelah pembulatan ke atas ke dua desimal. Spesifikasi UI di `docs/modules/forecast/anchor-group/ui.md:68` mengulang keterangan yang sama.
  fix: Lengkapi rumus atau deskripsi header dan spesifikasi UI agar menyebut pembulatan ke atas ke dua desimal setelah perkalian, sesuai BR19.

Coverage: Membaca diff branch dan diff perbaikan, daftar 25 file, log parity ketat, rekam review sebelumnya, serta bagian kode dan tes yang berkaitan dengan kalkulasi, kontrak, empat jalur laporan, layar Master RM, dialog Work Order, dan tab Planning. Mencocokkan BR19, AC16–AC18, AB8, H06, Addendum A4, M2, blok UI, dan UIT U-11–U-13 dengan implementasi.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan menambah data baca saja; tidak menambah efek POST.
- Race conditions: n/a — tidak ada penulisan atau transisi status baru.
- N+1: not found — kalkulasi memakai data baris yang sudah dimuat; tidak ada kueri atau panggilan per baris baru.
- A01 Access control / API1 / API5 / API7: not found — tidak ada perubahan route atau scope; tenant n/a (S09); tidak ada URL eksternal baru.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, header, atau batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan rahasia atau token.
- A05 Injection: not found — tidak ada SQL baru; nilai tooltip dirender sebagai teks React; jalur escaping ekspor tetap digunakan.
- A06 Insecure design / API6: found — F1: rumus header tidak menjelaskan pembulatan Final ke dua desimal untuk yield pecahan.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F1: keterangan rumus yang ditampilkan tidak menjelaskan nilai Final yang dikirim server untuk yield pecahan.
- A09 Logging and alerting: not found — tidak ada perubahan logging; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — overflow Final tetap ditolak dengan 400 dan nama grup; tidak ada jalur error baru.
- API3 Object properties: not found — field baru berisi angka perencanaan; tidak mengekspos kredensial.
- API4 Resource consumption: not found — tidak ada kueri baru; batas laporan tetap berlaku.
- API9 Inventory: not found — tidak ada route baru.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi, tidak memakai git, dan tidak memverifikasi tampilan di browser. Log parity dan rekam security dibaca sebagai bukti yang disediakan; status commit tidak diverifikasi langsung.

## Dispositions

- r1 F1: confirmed fixed by the reviewer.
- F1 (medium): accepted. Fixed in 0151231e: the Final Rekomendasi header description and the ui.md block name the 2-decimal round-up for a decimal yield. Presentation text only; the column test still passes (23).
