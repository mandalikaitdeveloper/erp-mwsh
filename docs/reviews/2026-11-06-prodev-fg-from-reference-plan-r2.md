# Prodev FG from reference — PLAN review r2

Date: 2026-11-06
Stage: PLAN
Reviewed commit: c3a6a583 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous round: [r1](2026-11-06-prodev-fg-from-reference-plan-r1.md)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Plan sudah menerima perbaikan r1. Kepemilikan kontrak masih tumpang tindih antara track `contract` dan `be`.

Findings:
- id: F1
  severity: medium
  rule: feature-plan ownership, L117
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:68-69
  evidence: Track `contract` boleh menulis `packages/shared/src/prodev/` pada baris 68. Track `be` juga mencantumkan path yang sama “after the contract SHA” pada baris 69. Aturan ownership menyatakan, “Two tracks never share a file.”
  fix: Hapus path tersebut dari `May write` milik `be` untuk rencana ini. Jika perubahan kontrak lanjutan diperlukan, tetapkan satu pemilik dan satu task, lalu jeda `fe` sampai SHA kontrak baru tersedia.

Coverage:
- Dokumen: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, flow §6, seluruh plan, lima dokumen Prodev, `feature-plan`, `prompt-review`, review r1, dan fix diff.
- Kriteria: BR1, BR17, BR23–BR27; AC1, AC2, AC22–AC32; AB1, AB15–AB19; urutan task, REQUIRED SKILL, Verification, kontrak BE ↔ FE, ownership, serta disposition F1–F3 r1.
- Kode dan cakupan path: utilitas slug dan sheet queue beserta importernya; service/controller Projection, opsi dan route; shared schema; service/form/hook FE; inventaris file task dan pencarian fixture/body Projection di dalam serta luar test Prodev. Perbaikan r1 untuk fixture `finish.service.test.ts` dan `use.projection.test.tsx` tercantum di T6 dan T7.
- Rule catalog: backend index dan aturan architecture, data, API, security, jobs; frontend rules; testing policy. Catatan N1–N7 diperiksa terhadap E03, D09, D12–D14, J02, A02, A08, dan H06.

### Coverage (owasp.md)
- Idempotency: not found; perubahan ini tidak menambah posting stok, uang, atau dokumen. Work Order upsert tetap memakai kunci idempotensi.
- Race conditions: not found; rencana mencakup constraint kode unik, lock grup/FG, serta skenario paralel AB16 dan AB18.
- N+1: not found; rencana menyebut batch slug, query per halaman tetap, dan assertion panggilan API FE.
- A01 Access control / API1 / API5 / API7: not found; route memakai `prodev:manage` dan tes 401/403. Tidak ada URL dari pengguna atau isolasi tenant.
- A02 Misconfiguration / API8: not found; body limit dan validasi ketat tercantum. Konfigurasi security headers tidak berubah.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan autentikasi, rahasia, atau kriptografi.
- A05 Injection: not found; SQL lock memakai tagged query dan pemetaan P2002 mengikuti E03.
- A06 Insecure design / API6: not found; abuse cases dan batas anggota Proyeksi tercakup dalam verifikasi.
- A07 Authentication / API2: not found; autentikasi tidak berubah dan pengujian akses tercantum.
- A08 Data integrity: not found; task T5/T6 memeriksa log aktivitas dan J02 menetapkan enqueue setelah commit dengan pemulihan resync.
- A09 Logging and alerting: not found; log aktivitas serta kegagalan enqueue tercantum. Tidak ada perubahan alerting.
- A10 Exceptional conditions: not found; konflik P2002 dan kegagalan enqueue tercakup.
- API3 Object properties: not found; body ketat dan atribut FG dihitung/disalin server tercantum.
- API4 Resource consumption: not found; batas 20 anggota, pagination, dan body limit 512 KiB tercantum.
- API9 Inventory: not found; task T11 memperbarui Postman.
- API10 Third-party APIs: n/a; tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes, gate, atau Git sesuai instruksi. Karena Git tidak dijalankan, saya tidak dapat mengonfirmasi bahwa working tree identik dengan commit `c3a6a583`.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | rejected, text clarified | `.agents/skills/feature-plan/SKILL.md` → Ownership rules: "`contract` owns `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/<module>/` ... until the contract SHA exists. After that, `be` owns them. A contract change after the lock goes through `be` and pauses `fe`." The handoff is in time, not shared: `be` (T3) depends on T2 and starts after the contract track ends. The plan now says so in the `be` row and under the table. |
