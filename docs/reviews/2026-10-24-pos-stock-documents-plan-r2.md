# PLAN review r2 — scope-limited verification (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only`. Author: Claude Code (claude-opus-5-5). Reviewed commit: `76406a9f`. Scope: fix diff `b3fb6c04..76406a9f -- docs/plans`; record r1.

Verdict: REVISE
Summary: [Certain] Cakupan verifikasi masih memiliki celah, termasuk skenario race P4. Perbaikan juga menyisakan overlap ownership dan satu perintah dengan direktori keliru.

R1 status:
- P1: fixed — T5/N6 menetapkan guard logger dan tes 413 tanpa pembacaan body mentah; baris 29, 41, 64.
- P2: partly fixed — T2 menyatukan scope dan label serta menjalankan kedua typecheck; ownership masih berbagi file (Q4).
- P3: partly fixed — Matriks mencakup hash rekursif, parts, metadata, backlog 59, namespace client, all-zero, rollback, dan revoked key. Celah tersisa pada Q1–Q2.
- P4: partly fixed — T3/N5 menetapkan urutan insert berdasarkan key. Kasus race belum mensyaratkan FG berbeda (Q3).
- P5: fixed — T6/T8/T9 mencakup teks OpenAPI, panel, dan README; T6 memeriksa teks melalui assertion.
- P6: fixed — REQUIRED SKILL T7 sudah mencantumkan `backend-database`; baris 31.
- P7: fixed — T8 menambahkan pemeriksaan visual dialog/panel, teks, keyboard, dan fokus; browser memerlukan persetujuan pengguna.

Findings:
- id: Q1
  severity: medium
  rule: L007, T01, T02
  path: docs/plans/2026-10-24-pos-stock-documents.md:29
  evidence: "[Certain] Penggantian daftar kasus dengan requirement map menghapus verifikasi mismatch header → 422 dan pool timeout → 503. N3 menyebut perilakunya, tetapi matriks tidak mencantumkan tesnya."
  fix: "Tambahkan kasus mismatch header pada T5. Tambahkan kasus pool timeout, kode INTEGRATION_BUSY, Retry-After, dan ketiadaan perubahan data pada T4/T5."
  disposition: Accepted. The requirement map adds a T5 row for a missing or differing Idempotency-Key (422, nothing written) and a T4 row for P2028 (503 INTEGRATION_BUSY with Retry-After, nothing written).

- id: Q2
  severity: low
  rule: L007, T11
  path: docs/plans/2026-10-24-pos-stock-documents.md:74
  evidence: "[Certain] AB8 merujuk rate.limit.test.ts melalui N8. Perintah T5 hanya menjalankan tes route dan logger; gate API tidak menjalankan suite limiter."
  fix: "Tambahkan perintah yang menjalankan rate.limit.test.ts pada Verification T5. Pertahankan pemeriksaan bahwa route baru berada di bawah integrationRateLimit."
  disposition: Accepted. T5 verification runs src/test/middleware/rate.limit.test.ts; the AB8 row says so and the route test checks the mount under integrationRoutes.

- id: Q3
  severity: medium
  rule: D14, T07
  path: docs/plans/2026-10-24-pos-stock-documents.md:69
  evidence: "[Certain] Kasus reverse keys tidak mensyaratkan FG berbeda. Dengan FG yang sama, lockBalances menyerialkan transaksi sebelum insert movement; tes dapat lulus tanpa perbaikan urutan key."
  fix: "Nyatakan dua dokumen satu client dengan FG berbeda dan movement_id [a,b] versus [b,a]. Assert tanpa deadlock, satu berhasil, lainnya 422, dan rollback lengkap."
  disposition: Accepted. The race row now names two documents of one client with different FG and movement_id [a, b] versus [b, a]: no deadlock, one applies, the other gets 422 with a full rollback.

- id: Q4
  severity: low
  rule: feature-plan — Ownership rules
  path: docs/plans/2026-10-24-pos-stock-documents.md:85
  evidence: "[Certain] Contract memiliki satu entry integration-client.labels.ts. FE mengecualikan hanya entry tersebut, sehingga bagian lain file yang sama masih dimiliki FE. SOP melarang pembagian ownership satu file."
  fix: "Tetapkan seluruh integration-client.labels.ts kepada contract. Kecualikan seluruh file tersebut dari ownership FE."
  disposition: Accepted. The contract track owns the whole integration-client.labels.ts; the fe row excludes the file (May write and Must not write).

- id: Q5
  severity: low
  rule: testing-policy — Bounded execution and verification
  path: docs/plans/2026-10-24-pos-stock-documents.md:25
  evidence: "[Certain] T1 menetapkan direktori apps/api, lalu menjalankan bun run --cwd apps/api typecheck. Perintah tersebut mengarah ke apps/api/apps/api."
  fix: "Gunakan bun run typecheck dari apps/api, atau nyatakan kembali ke root sebelum perintah dengan --cwd."

Coverage: Diff r2, record r1, seluruh plan pada `76406a9f`, dan kelima dokumen modul. Diperiksa dependensi, ownership, requirement map, script package, katalog aturan terkait, logger, limiter, ledger, label, serta teks consumer.

Limitations: Review statis tahap PLAN dan terbatas pada perbaikan r1 beserta dampaknya. Tidak menjalankan tes, gate, browser, atau reproduksi race. Tidak mengubah file.
  disposition: Accepted. T1 runs `bun run typecheck` from apps/api.
