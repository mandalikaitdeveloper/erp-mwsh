# Review: arrival SJ document — rework CODE be, round 1

- Stage: CODE (track be, rework diff `226114141..31f07219f`)
- Reviewed commit: `31f07219f`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Builder: `claude:sonnet`
- Verdict: REVISE (1 medium)

## Dispositions

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | Fix dispatch to the be worker: a full AC16 test (refusal without a file after the cancel; the second arrival owns its file; the first keeps its file) and the wrong AC16 label fixed |

Lessons: F1 → L230.

## Reviewer output

Verdict: REVISE  
Summary: Satu finding medium: AC16 belum diuji penuh. Tes mengulang kedatangan setelah cancel, tetapi tidak membuktikan penolakan tanpa file atau kepemilikan file baru oleh kedatangan kedua.

Findings:
- id: F1
  severity: medium
  rule: T01
  path: apps/api/src/test/qc/incoming/incoming.arrival.test.ts:129
  evidence: Tes membatalkan kedatangan pertama lalu memanggil `arrive(...)` dengan `arrivalFiles()` dan hanya memeriksa slug serta jumlah incoming (baris 133–140). Tes tidak mencoba ulang tanpa file, dan tidak memeriksa bahwa incoming kedua punya file sendiri. Tes `tracking.arrival-files.test.ts:155–163` berlabel AC16, tetapi hanya menguji tipe file.
  fix: Setelah cancel, buktikan request tanpa file ditolak tanpa mengubah data. Lalu buat kedatangan kedua dengan file baru dan periksa attachment aktif terhubung ke incoming kedua; attachment kedatangan cancelled pertama tetap milik incoming pertama.

Coverage: Baca seluruh `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; README, `api.md`, `flow.md`, `data.md`; `plan-final.md` dan bagian rework T26–T27, N9–N12; diff dan berkas backend/test berubah yang disebut di bawah; aturan backend A/E/D/H/S/T, OWASP, checklist backend code/security/auth, testing policy, serta bukti security rework. FE track tidak ada di worktree.

### Coverage (owasp.md)

- Idempotency: not found — hash file, replay, konflik payload, dan request paralel diperiksa.
- Race conditions: not found — transaksi mengunci PO lalu shipment; status dan revision diperiksa ulang; tes race tersedia.
- N+1: not found — attachment memakai satu `createManyAndReturn`; audit event memakai satu helper batch; batas file lima.
- A01 Access control / API1 / API5 / API7: not found — route punya dua `requirePerm`; service memeriksa izin QC dan kategori PO; tes 401/403; tidak ada URL dari pengguna.
- A02 Misconfiguration / API8: not found — body limit diperiksa; tidak ada perubahan CORS atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau kriptografi.
- A05 Injection: not found — tidak ada raw SQL baru; nama file tidak membentuk storage key.
- A06 Insecure design / API6: not found — transaksi menjaga arrival dan file bersama; AC16 tetap terbuka sebagai finding F1.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi; tes endpoint mencakup 401.
- A08 Data integrity: not found — attachment, audit event, incoming, dan status shipment ditulis dalam satu transaksi.
- A09 Logging and alerting: not found — satu activity log per efek; tidak ada aturan alerting yang disentuh.
- A10 Exceptional conditions: not found — parse multipart rusak menjadi 4xx; kegagalan setelah penyimpanan memicu best-effort delete dan log warning.
- API3 Object properties: not found — schema memvalidasi payload; part asing ditolak; actor, title, dan storage key dibuat server.
- API4 Resource consumption: not found — body, ukuran file, jumlah file, dan ukuran payload dibatasi; RW-SF2/RW-SF3 tercatat sebagai risiko rendah yang diterima.
- API9 Inventory: not found — pemeriksaan route memastikan inventaris tracking sesuai.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review berdasar diff yang disediakan dan source worktree; saya tidak menjalankan Git. FE track tidak tersedia untuk diperiksa.
