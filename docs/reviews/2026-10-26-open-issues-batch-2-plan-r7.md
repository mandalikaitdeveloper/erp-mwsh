# PLAN review r7 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `1f5a7b54`. Earlier rounds: `…-plan-r1.md` to `…-plan-r6.md`.

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** T12 menutup F1 r6 dengan melempar error setelah kegagalan parsial dan menguji retry. Daftar file T12 belum menyediakan file tes queue yang diminta Verification.

Findings:
- id: F1
  severity: low
  rule: J05
  path: docs/plans/2026-10-26-open-issues-batch-2.md:111
  evidence: T12 Verification meminta “queue test” untuk memastikan `jobId`, `tz`, `attempts`, dan `backoff`. Daftar Files T12 hanya mencantumkan `purge.service.test.ts` dan `purge.processor.test.ts`; tidak ada queue test atau penetapan queue test ke file lain.
  fix: Tambahkan `purge.queue.test.ts` ke daftar Files, atau tetapkan secara eksplisit queue test di `purge.processor.test.ts`.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh plan dalam irisan baris 1–150, 70–150, dan 151–300, serta review r6. Periksa ketentuan backend, frontend, OWASP, testing, DESIGN, dan discovery §5. Periksa N2: batas 99999/100000, prefix backfill, alokasi sebelum posting, replay, dan rollout; #114: otorisasi `hidden`/`all`; #136: cap, purge, batch 200, dan retry; N1: `dvh`, `min-h-0`, scroll box, dan footer. **Coverage (owasp.md)**  
- Idempotency: found: N2 mempertahankan replay dan menoleransi gap; T9 menyebut replay paralel dan kegagalan posting setelah alokasi.  
- Race conditions: found: N2 menetapkan allocator transaksional dan stop-migrate-start; T9 menguji alokasi paralel.  
- N+1: found: N6 menetapkan satu query batch hingga 200 baris, lalu operasi S3 dan update per baris.  
- A01 Access control / API1 / API5 / API7: found: T5 menguji otorisasi service, 403, serta bypass `is_system`; tidak ada URL dari input pengguna.  
- A02 Misconfiguration / API8: n/a: plan tidak menambah route publik atau konfigurasi keamanan yang mengubah paparan.  
- A03 Supply chain: n/a: plan tidak mengubah dependency.  
- A04 Cryptography: n/a: plan tidak mengubah autentikasi atau kriptografi.  
- A05 Injection: found: N2 menetapkan regex dan enum cast untuk backfill; SQL migrasi belum tersedia pada tahap PLAN.  
- A06 Insecure design / API6: found: T9 memeriksa replay dan batas sequence; T11 memeriksa total cap; T12 memeriksa retry setelah purge parsial.  
- A07 Authentication / API2: n/a: plan tidak mengubah login, kredensial, atau refresh.  
- A08 Data integrity: found: N2 menetapkan unique document number dan backfill; T10–T12 menetapkan tombstone serta `object_purged_at`.  
- A09 Logging and alerting: found: N6 meminta pencatatan jumlah purge; alerting tidak dicakup rule catalog.  
- A10 Exceptional conditions: found: T9 menguji sequence habis; T12 menguji kegagalan S3 dan retry BullMQ.  
- API3 Object properties: found: T5 menetapkan pembatasan actor dan hasil list; implementasi belum tersedia untuk diperiksa.  
- API4 Resource consumption: found: T5 mencatat batas list 500; N6 membatasi purge 200 baris per run.  
- API9 Inventory: found: T13 memperbarui Postman collection; tidak ada route publik atau integrasi baru.  
- API10 Third-party APIs: found: T12 mencakup kegagalan S3 dan retry job.  

Limitations: Belum memeriksa seluruh file kode yang diminta atau keenam review r1–r5 satu per satu; batas respons perintah menampilkan sebagian hasil, dan waktu review tersisa terbatas. Karena itu, klaim implementasi kode tidak dibuat. Tes dan gate tidak dijalankan sesuai instruksi. Review dibatasi pada PLAN commit `1f5a7b54`.



## Dispositions

- F1 (low, J05): accepted. T12 Files now lists `purge.queue.test.ts`.
