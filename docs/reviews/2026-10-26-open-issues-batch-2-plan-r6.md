# PLAN review r6 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `0a6eb10a`. Earlier rounds: `…-plan-r1.md` to `…-plan-r5.md`.

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** R1–R5 sudah tertutup; N2, #114, dan N1 konsisten dengan kode yang diperiksa. T12 belum memastikan kegagalan purge memicu retry BullMQ.

Findings:
- id: F1
  severity: medium
  rule: J05
  path: docs/plans/2026-10-26-open-issues-batch-2.md:111
  evidence: Skenario T12 menyebut `deleteObject` gagal, row dibiarkan, proses lanjut, lalu jumlah hasil dikembalikan. Jika service selesai tanpa error, BullMQ menandai job sukses; `attempts: 3` dan exponential `backoff` tidak akan mengulang purge. Row baru dicoba saat jadwal harian berikutnya.
  fix: Lanjutkan proses untuk row lain, lalu gagalkan service atau processor bila ada delete gagal. Tambahkan tes bahwa processor menolak job setelah kegagalan parsial, sehingga BullMQ memakai retry yang dikonfigurasi.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan lengkap pada commit `0a6eb10a`, review PLAN R1–R5. Kode yang diminta: router, RouteError, shell route, DataTable, division schema/route/controller/service, reject route/service, purchase sequence allocator, activity-log processor/queue, model Prisma yang disebut. Katalog dan checklist backend, frontend, security, auth, jobs, testing, OWASP; `docs/DESIGN.md`, `docs/design.rules.json`, discovery §5. N2 batas dan backfill; otorisasi `visibility` S05; cap dan purge #136; rantai tinggi N1; dependencies, ownership, contract order, skills, verification. Tidak menjalankan tes atau gate.

### Coverage (owasp.md)
- Idempotency: found: T9 merencanakan replay paralel, kegagalan posting setelah alokasi, dan pemeriksaan batas; implementasi belum tersedia.
- Race conditions: found: T9 mencakup alokasi paralel dan replay; T11 mengunci dokumen untuk cap; N2 menetapkan rollout stop-migrate-start tanpa overlap versi.
- N+1: found: N6 menetapkan satu query batch hingga 200 row, lalu delete S3 dan update per row; implementasi belum tersedia untuk pemeriksaan.
- A01 Access control / API1 / API5 / API7: found: T5 menguji guard service untuk `hidden` dan `all`, 403, serta bypass `is_system`; T7 merencanakan gating UI. Tenant n/a (S09); tidak ada URL input pengguna.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi keamanan atau route publik dalam plan.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi atau kriptografi.
- A05 Injection: found: N2 menetapkan tagged SQL backfill dengan regex dan enum cast; SQL migration belum tersedia.
- A06 Insecure design / API6: found: T9 mencakup idempotency dan exhausted sequence; T11 cap lampiran; T12 kegagalan S3, tetapi belum membuktikan retry BullMQ setelah kegagalan parsial (F1).
- A07 Authentication / API2: n/a: tidak ada perubahan login, credential, atau refresh.
- A08 Data integrity: found: plan menetapkan unique document number, backfill sequence, tombstone, dan `object_purged_at`; implementasi belum tersedia.
- A09 Logging and alerting: found: N6 meminta log jumlah purge; aturan alerting tidak ada di katalog.
- A10 Exceptional conditions: found: T9 merencanakan sequence habis dan gap; T12 kegagalan S3, tetapi retry job belum terverifikasi (F1).
- API3 Object properties: found: T5 menetapkan actor authorization dan DTO; implementasi belum tersedia.
- API4 Resource consumption: found: N6 membatasi purge hingga 200 row per run; query Division sudah memiliki `take` maksimum 500.
- API9 Inventory: found: T13 memperbarui koleksi Postman; tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: found: T12 menguji S3 gagal; retry setelah kegagalan parsial belum dipastikan (F1).

Limitations: Review PLAN saja. SQL migration, implementasi, tes, security evidence, dan perilaku runtime belum tersedia. Gate dan tes tidak dijalankan sesuai instruksi.



## Dispositions

- F1 (medium, J05): accepted. The service continues past a failed S3 delete and returns `{ purged, failed }`; the processor throws when `failed > 0` after it releases the lock, so BullMQ applies `attempts` and `backoff`. T12 tests both.
