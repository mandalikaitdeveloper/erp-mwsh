# CODE review be r1 w1 — forecast discontinue

- Reviewed commit: `687df379`; diff `0d8b1623..687df379` (w1 slice)
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only`
- Author: Claude Code worker (claude:opus)

## Reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Satu penyimpangan low dari BR5 membulatkan nilai `equivalent_fg` sebelum kebutuhan akhir dihitung.

Findings:
- id: F1
  severity: low
  rule: BR5
  path: apps/api/src/modules/application/forecast/discontinue/discontinue.calc.utils.ts:57
  evidence: `equivalentFg` dibulatkan ke 8 desimal, padahal BR5 menyatakan hanya kebutuhan akhir yang dibulatkan ke 8 desimal. Nilai kebutuhan dihitung terpisah dengan presisi penuh sebelum pembulatan.
  fix: Hilangkan `toDecimalPlaces(NEED_DECIMALS, ...)` dari perhitungan `equivalentFg`; tetap bulatkan kebutuhan akhir.

Coverage: File dan area yang diperiksa mencakup `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, rencana lengkap termasuk D1–D6, BR1–BR12, T2–T8, N1–N9 dan ledger, README forecast, diff w1, sumber layanan dan route terkait, shared schema Discontinue, serta tes terkait akses, ekspor, idempotensi, dan race.

### Coverage (owasp.md)
- Idempotency: not found — save menyimpan scope, key, hash, hasil, dan efek dalam transaksi; tes memeriksa replay, konflik, panggilan paralel, dan scope actor.
- Race conditions: not found — lock transaksi per bulan dan lock baris digunakan; tes memeriksa anchor-save melawan Work Order save serta save paralel.
- N+1: not found — pemeriksaan manual pada loop dan batching; tes membandingkan jumlah panggilan untuk ukuran data berbeda.
- A01 Access control / API1 / API5 / API7: not found — semua route baru memiliki `requirePerm`; uji 401/403 tersedia; tidak ada URL eksternal atau scope tenant baru. S09 tidak berlaku.
- A02 Misconfiguration / API8: not found — body limit dipasang pada CSV; tidak ada route debug atau perubahan CORS/security headers pada diff.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, password, atau secret.
- A05 Injection: not found — SQL memakai tagged template; sort dibatasi enum; CSV meng-escape formula; input pengguna tidak dimasukkan ke SQL mentah.
- A06 Insecure design / API6: not found — actor dan status dihitung di server; quantity memakai Decimal; aturan Work Order punya constraint dan lock.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi atau kredensial.
- A08 Data integrity: not found — mutasi mencatat activity log dan change row; tabel history tidak memiliki jalur update/delete baru.
- A09 Logging and alerting: not found — handler mutasi mencatat activity log; replay sengaja tidak membuat log kedua. Alerting tidak berubah.
- A10 Exceptional conditions: not found — kegagalan bisnis memakai error aplikasi; saya tidak melihat respons internal error secara langsung.
- API3 Object properties: not found — request divalidasi dengan shared schema; respons memakai DTO.
- API4 Resource consumption: not found — `take` dibatasi, export memiliki cap, body limit, dan limiter. Risiko limiter di `NODE_ENV=test` serta indeks trigram sudah diterima sebagai tindak lanjut dan tidak diangkat ulang.
- API9 Inventory: not found — endpoint berada pada route aplikasi yang ada; tidak ada route dokumentasi atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga baru.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan mencakup file implementasi dalam diff w1 dan tes yang diperlukan untuk klaim akses, idempotensi, race, serta batching; file tes lain tidak diperiksa satu per satu.
## Dispositions

- F1 (low): **accepted.** BR5 rounds only the final need; `equivalent_fg` keeps full precision in the computation and rounds for the response only.
