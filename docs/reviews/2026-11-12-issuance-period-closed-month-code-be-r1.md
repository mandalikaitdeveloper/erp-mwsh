# CODE review r1 (be track) — issuance-period-closed-month

Reviewed commit: `29393f93` · Diff: `1be31c58..29393f93 -- apps/api packages/shared` · Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only` · Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Guard pada `execute` menolak periode baru sebelum lock Redis, tetapi worker masih dapat menulis periode yang tidak lagi diizinkan. Job yang sudah antre sebelum perubahan dapat melewati aturan baru saat worker memprosesnya.

Findings:
- id: F1
  severity: medium
  rule: T4, S10
  path: apps/api/src/modules/application/inventory/issuance/fg/import/queue/issuance-import.worker.ts:23
  evidence: `processFGIssuanceImportJob` memvalidasi payload di baris 26, lalu meneruskan `payload.year` dan `payload.month` ke `applyFGIssuanceImport` tanpa memeriksa periode. Worker RM melakukan hal yang sama di `rm/import/queue/issuance-import.worker.ts:22-25, 56-65`. Job yang sudah antre sebelum perubahan dapat menulis periode yang kini ditolak oleh `execute`.
  fix: Periksa periode di worker sebelum menulis, dan tambahkan tes untuk job FG serta RM dengan periode yang tidak ditutup.

Coverage: File BE yang berubah dan hunks terkait telah diperiksa pada diff; helper, layanan issuance, serta worker dan bulk writer impor FG/RM dibaca. Rencana T1–T4, keputusan 1–6, N1–N5, aturan arsitektur A01/A02/A08, aturan data dan keamanan terkait, testing policy, serta bukti security author diperiksa. Daftar rute dan bukti gate berasal dari catatan author; gate tidak dijalankan ulang.

### Coverage (owasp.md)
- Idempotency: n/a: perubahan tidak menambah endpoint posting; pola upsert dan lock impor tetap digunakan.
- Race conditions: not found: guard waktu tidak menambah check-then-act atau perubahan state yang bersaing.
- N+1: not found: perubahan guard tidak menambah query; pemeriksaan manual pada jalur tulis impor.
- A01 Access control / API1 / API5 / API7: not found: rute dan permission tidak berubah; bukti security menyatakan middleware rute tetap ada.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan kriptografi.
- A05 Injection: not found: helper hanya membandingkan angka periode; tidak ada SQL baru.
- A06 Insecure design / API6: found: worker impor tidak mengulang validasi periode sebelum menulis; lihat F1.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: found: job impor lama dapat menulis periode yang kini dilarang; lihat F1.
- A09 Logging and alerting: not found: tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found: helper memakai `BadRequestError` dengan kode stabil.
- API3 Object properties: n/a: tidak ada perubahan skema atau DTO.
- API4 Resource consumption: not found: tidak ada query atau beban baru dari guard.
- API9 Inventory: n/a: tidak ada rute baru.
- API10 Third-party APIs: n/a: tidak ada panggilan API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak menjalankan Git, sehingga SHA checkout tidak diverifikasi; saya menggunakan diff yang disediakan dan berkas yang dibuka di working tree.```

## Dispositions

- F1 (medium): **accepted**, fixed in `7dd08228`. Both import workers call `assertIssuancePeriodClosed` right after the payload parse, before the cache read and any write. RED first: `fg/import/import.worker.test.ts` and the new `rm/import/import.worker.test.ts` resolved and wrote a row; GREEN: 292 issuance tests pass, `tsc` clean. The worker `failed` handler already releases the Redis lock (`fg/import/queue/issuance-import.worker.ts:106-116`, `rm/...:98-108`).
