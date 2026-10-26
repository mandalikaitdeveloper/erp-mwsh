# PLAN review r4 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `b075b15c`. Earlier rounds: `…-plan-r1.md` to `…-plan-r3.md`.

## Reviewer reply

Verdict: REVISE

Summary: [Certain] Perbaikan gate dari R3 sudah masuk di `## Gates`. T5 belum menguji izin untuk `visibility: "all"`, walau desain mewajibkan pemeriksaan itu.

Findings:
- id: F1
  severity: medium
  rule: S01, S05, T02
  path: docs/plans/2026-10-26-open-issues-batch-2.md:47-49,104
  evidence: Desain mensyaratkan `hidden` dan `all` perlu `system:division:manage` atau `is_system`. Verifikasi T5 hanya menguji actor tanpa permission untuk `visibility: "hidden"`; jalur `"all"` bisa tanpa guard dan tetap lolos tes yang direncanakan.
  fix: Tambahkan tes service untuk actor tanpa permission pada `visibility: "all"` yang menghasilkan 403, serta tes `is_system` untuk jalur tersebut.

Coverage: `AGENTS.md` (instruksi lengkap dari konteks dan baris 1–150 lokal), `CLAUDE.md`, `docs/product-context.md`, seluruh plan dan review R1–R3. Kode terkait: `router.tsx`, `route-error.tsx`, application shell, DataTable/grid, schema dan route/controller/service Division, reject route/service, purchase sequence allocator, activity-log processor/queue, model Prisma Division/StockConditionDocument/StockDocumentAttachment/PurchaseDocumentSequence. Katalog backend/frontend, OWASP, DESIGN, discovery §5, testing policy; checklist backend/frontend code review, security review, dan auth; N1, N2, #114, #136; urutan task, ownership, kontrak, dependency, serta gates.

### Coverage (owasp.md)
- Idempotency: found: T9 merencanakan replay paralel, request key sama, dan gap setelah posting gagal.
- Race conditions: found: T9 merencanakan alokasi paralel; T11 mengunci dokumen; N2 menetapkan rollout tanpa overlap allocator lama dan baru.
- N+1: found: N6 membatasi purge 200 row per run dan satu batch read; operasi S3/update per row perlu dicek saat implementasi.
- A01 Access control / API1 / API5 / API7: found: #114 menetapkan service authorization untuk `hidden` dan `all`; celah tes `all` ada di F1. S09 menyatakan tenant n/a; tidak ada URL outbound dari input pengguna.
- A02 Misconfiguration / API8: n/a: tidak merencanakan perubahan konfigurasi keamanan atau route publik.
- A03 Supply chain: n/a: tidak merencanakan perubahan dependency.
- A04 Cryptography: n/a: tidak merencanakan perubahan autentikasi atau kriptografi.
- A05 Injection: found: N2 menetapkan tagged SQL dan regex backfill; SQL implementasi belum tersedia untuk diperiksa.
- A06 Insecure design / API6: found: T9 mencakup batas sequence dan replay; T11 total cap; T12 kegagalan S3 dan retry.
- A07 Authentication / API2: found: T5 menetapkan tes 401/403; implementasi belum tersedia.
- A08 Data integrity: found: constraint unik, sequence backfill, serta tombstone dan `object_purged_at` ditetapkan dalam desain.
- A09 Logging and alerting: found: N6 mensyaratkan log jumlah purge; aturan alerting tidak tersedia di katalog.
- A10 Exceptional conditions: found: T9 mencakup exhaustion/gap; T12 mencakup kegagalan delete S3.
- API3 Object properties: found: T5 menetapkan mapped DTO dan otorisasi actor; implementasi belum tersedia.
- API4 Resource consumption: found: N6 membatasi purge 200 row; T5 mencantumkan batas query melalui kontrak Division.
- API9 Inventory: found: T13 memperbarui Postman collection; tidak ada route publik/integrasi baru.
- API10 Third-party APIs: found: T12 menguji kegagalan S3 dan retry.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Migration SQL, implementasi, hasil runtime, keamanan aktual, dan bukti visual belum tersedia pada tahap PLAN.

## Dispositions

- F1 (medium, S01/S05/T02): accepted. T5 now tests the 403 for `visibility: "all"` and for `"hidden"` without `system:division:manage`, the `is_system` bypass for both, and the `"active"` default for any RBAC read key, in the service and the route tests.
