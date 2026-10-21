# CODE review r4 — track be — forecast anchor groups

- Reviewed commit: `6fe108a1`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: claude:sonnet

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Celah `source_need` dengan override 0 sudah tertutup; C17 juga teratasi. Namun C4 masih menyisakan overflow agregat safety anchor yang dapat lolos ketika stok menekan rekomendasi menjadi 0.

Findings:

- id: C4
  severity: medium
  rule: BR12, AB6, S12
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.utils.ts:51
  evidence: Wrapper memeriksa effective need, total need, pembanding dua bulan, dan recommendation; safety tidak diperiksa. Skenario anchor grup valid: kebutuhan bulanan 0; FG non-member menyumbang safety BOM `5e15` dan safety outlet `5e15`; stok anchor `1e16`, PO 0. Pada `rm-planning.source.shared.ts:246–263`, guard memeriksa safety BOM tetapi meneruskan outlet terpisah. `applyRmPlanning` menjumlahkannya menjadi `totalSafety=1e16` pada baris 113. Recommendation menjadi 0 karena stok mencukupi, sehingga seluruh pemeriksaan wrapper lolos. Respons mengembalikan `planning.total_safety_stock=1e16` dengan 200, melanggar BR12. Masing-masing komponen safety masih di bawah batas; stok tersebut dapat berasal dari dua lokasi masing-masing `5e15`.
  fix: Guard safety gabungan sebelum serialisasi, khusus RM grup valid agar C17 tetap terjaga. Tambahkan regresi list/detail dalam kedua mode: safety gabungan overflow, stok mencukupi, tetap wajib 400.

Coverage:

- Seluruh **29 file full-track** dibaca, termasuk semua tes: package script; migration permission; backfill; enam file `anchor-group`; tujuh internal forecast/planning; route RM; sebelas file tes/setup; security evidence.
- Dibaca: AGENTS.md, CLAUDE.md, product context, seluruh module docs, plan T5–T12/N1–N4/map BR, fix diff lengkap, laporan ronde 1–3.
- Diperiksa: BR1–BR13, AC/AB, kedua mode, stok/PO, satuan, penghapusan anchor recipe anggota, tambahan non-member, override satu arah, TESTER eligibility, snapshot, lock, permission, activity log, SQL, layering, pagination, backfill.
- Kedua migration diperiksa: CHECK role/yield/bounds, unique RM, partial unique anchor, Cascade/Restrict, grant idempotent pada `roles.permissions`.
- C17: `calculatePlanning` kembali memakai perilaku lama; guard grup dipilih melalui `ctx.anchor`. Regresi RM_ENGINE tanpa grup memeriksa agregat `1e16` pada list/detail.

OWASP report block:

- Idempotency: n/a — CRUD konfigurasi; bukan posting stok, uang, atau dokumen.
- Race conditions: not found — lock grup/RM, advisory cap, constraints, guarded backfill, tes paralel diperiksa.
- N+1: not found — query batch dan loop chunk diperiksa; helper statement-count T09 belum tersedia.
- A01 Access control / API1 / API5 / API7: not found — tujuh endpoint anchor memiliki permission eksplisit dan tes 401/403; tenant n/a, S09; tanpa outbound URL.
- A02 Misconfiguration / API8: not found — tanpa perubahan CORS, header, atau public surface.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — credential/crypto tidak berubah.
- A05 Injection: not found — tagged SQL, parameter terikat, sort tetap, `Prisma.raw` konstanta.
- A06 Insecure design / API6: found — C4; aggregate safety belum dijaga.
- A07 Authentication / API2: not found — middleware aplikasi tetap; token negatif `is_system=false`.
- A08 Data integrity: not found baru — mutasi memiliki activity log; projection tidak menulis override/Work Order.
- A09 Logging and alerting: not found baru — activity log diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: found — C4 mengembalikan angka overflow dengan 200.
- API3 Object properties: not found — body strict, actor dari token, DTO tanpa credential.
- API4 Resource consumption: not found baru — cap grup/member/take dan batching diperiksa; risiko M2/L3 mengikuti disposition.
- API9 Inventory: finalisasi docs/Postman masih T16; lookup belum tercantum dalam `api.md`.
- API10 Third-party APIs: n/a — tanpa outbound API baru.

Limitations: Review statis pada SHA `6fe108a1c999927b946e4fdccf6ef04d5eb5fbdb`. Tidak menjalankan tes, gate, migration, atau benchmark. Typecheck/conventions hijau dan 345 tes pass merupakan evidence orchestrator. Skenario C4 ditelusuri statis, belum dieksekusi. Semua file berubah berhasil dibaca; `RTK.md` tidak tersedia di root. Memori dipakai hanya sebagai pedoman review.


## Dispositions

C4 accepted (safety aggregate); be fix dispatch. Round 5 is the cap.
