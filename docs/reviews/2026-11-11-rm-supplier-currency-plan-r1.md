# PLAN review r1 — rm-supplier-currency

- Reviewed commit: 823e8d72c64004972ff1dc47cac955d5935381ac
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] T13 menyebut BR9 dalam peta aturan, tetapi verifikasinya tidak menyatakan bahwa PO baru tetap memakai `Supplier.currency` sebagai default. Temuan ini melanggar checklist pemetaan aturan ke verifikasi.

Findings:
- id: F1
  severity: medium
  rule: L007
  path: docs/plans/2026-11-11-rm-supplier-currency.md:37
  evidence: BR9 dipetakan ke T13 pada baris 73, tetapi Verification T13 hanya menyebut AC7, AC7a, dan perilaku sync pada mismatch. BR9 mensyaratkan default mata uang PO baru tetap berasal dari `Supplier.currency`.
  fix: Tambahkan pengujian dan sebutkan BR9 secara eksplisit di Verification T13. Pastikan pengujian mencakup pemilihan supplier saat membuat PO baru.

Coverage: Berkas yang diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, bagian 6–7 `docs/ai-development-flow.md`, skill `feature-plan`, katalog aturan backend dan frontend, `docs/conventions/testing-policy.md`, modul docs inventory RM currency, rencana, dan jalur kode yang disebut untuk penulis, pembaca, PO, forecast, serta UI. BR1–BR11, AC1–AC13, AB1–AB5, urutan kontrak, dependensi, kepemilikan, idempotensi, race, N+1, dan OWASP ditinjau.

### Coverage (owasp.md)
- Idempotency: not found: T8 mempertahankan pengujian replay yang ada; tidak ada perubahan endpoint idempoten yang direncanakan.
- Race conditions: found: rencana T10 mencakup tabel race D14 dengan held-lock tests.
- N+1: found: T2 meminta query count tetap untuk `syncSuppliers`; pembaca lain diverifikasi melalui pengujian reader.
- A01 Access control / API1 / API5 / API7: not found: tidak ada rute atau permission baru; scope/SSRF tidak berubah. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi transport atau security.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi atau kriptografi.
- A05 Injection: found: SQL upsert dan migrasi disebut; rencana mengharuskan SQL tagged dan pemeriksaan migrasi.
- A06 Insecure design / API6: found: abuse cases dipetakan; BR9 belum diverifikasi secara eksplisit.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: found: migrasi mempertahankan harga, sync memasangkan harga dengan mata uang, dan race diuji.
- A09 Logging and alerting: not found: perubahan memakai activity log PO yang sudah ada; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found: skema dan rute mencakup validasi 422; tidak ada perubahan error handler.
- API3 Object properties: found: kontrak shared mewajibkan currency dan menolak nilai tidak dikenal.
- API4 Resource consumption: n/a: tidak ada endpoint atau batas resource baru.
- API9 Inventory: found: perubahan endpoint direncanakan memperbarui koleksi Postman.
- API10 Third-party APIs: n/a: tidak ada integrasi pihak ketiga baru.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review menilai kelengkapan rencana dan kode yang dinamai, bukan implementasi yang belum dibuat.
## Dispositions

- F1: accepted. T13 Verification now names BR9 with a test in `po-editor-defaults.test.ts` (new PO default = selected supplier currency, also when its links use another currency); the rule map row points to it. No business rule changed.
