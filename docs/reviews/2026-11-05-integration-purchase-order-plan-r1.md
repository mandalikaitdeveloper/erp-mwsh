# Review — integration purchase order — PLAN round 1

Reviewed commit: `3c3bb7c2`
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only` (user roster choice, 2026-11-05)
Author: Claude Code, `claude-opus-5-5`
Target: `docs/plans/2026-11-05-integration-purchase-order.md` with the approved module docs `docs/modules/integration/purchase-order/`
Result: REVISE — 4 medium. All accepted.

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Ada empat temuan medium: contract lock mengizinkan typecheck merah, cakupan tes kontrak belum lengkap, verifikasi panel terlalu awal, dan smoke script belum terverifikasi.

Findings:

- id: F1
  severity: medium
  rule: H07; flow §6.2
  path: docs/plans/2026-11-05-integration-purchase-order.md:26
  evidence: T1 menyatakan “Web typecheck is red until T6”. N1 memerintahkan T6 setelah T1. Namun, flow §6.2:238 mensyaratkan typecheck API dan web lulus sebelum commit contract lock. Record pada integration-client.labels.ts:5 memang membutuhkan label setiap scope. Eksekusi sesuai rencana menghasilkan contract SHA dengan typecheck gagal.
  fix: Susun ulang persiapan label dan batas commit agar contract lock lulus typecheck kedua aplikasi sebelum T6 dimulai. Tambahkan perintah tersebut pada verifikasi T1.

- id: F2
  severity: medium
  rule: L007; BR3; BR5; T01; T02
  path: docs/plans/2026-11-05-integration-purchase-order.md:28
  evidence: T3 mencantumkan detail 404 dan pengembalian PO ke daftar, tetapi tidak mencantumkan detail RECEIVED dan CANCELLED yang berhasil. T4 hanya menambahkan AB1–AB6 serta AC1–AC2. Kontrak §5:185 mewajibkan kedua detail tertutup tersebut. Kontrak §5:192 juga mewajibkan client import-only menerima PO setelah perubahan source; AC3 hanya membuktikan hilangnya akses local-only. Implementasi yang menolak seluruh detail tertutup masih dapat memenuhi verifikasi tertulis.
  fix: Tambahkan tes service dan route untuk detail RECEIVED serta CANCELLED dengan status 200. Tambahkan assertion bahwa client import-only menerima PO berkategori IMPORT setelah perubahan source.

- id: F3
  severity: medium
  rule: L007; AC5; AC6
  path: docs/plans/2026-11-05-integration-purchase-order.md:32
  evidence: T7 memverifikasi panel secara visual sebelum T5 menghasilkan OpenAPI baru. Saat itu, dokumen yang diimpor panel belum memuat endpoint PO. Setelah T5, hanya test:logic yang dijalankan. vitest.logic.config.ts:7 mengecualikan tes komponen JSX biasa; tes yang direncanakan hanya memeriksa parser dan pemetaan scope. Ini belum membuktikan kedua endpoint tampil tanpa crash atau pill izin bekerja pada panel sebenarnya.
  fix: Tambahkan verifikasi panel setelah T5 menggunakan OpenAPI hasil generator. Petakan AC6 ke tes render melalui test:ui, termasuk client tanpa scope PO dan client dengan satu scope PO.

- id: F4
  severity: medium
  rule: feature-plan — Verification
  path: docs/plans/2026-11-05-integration-purchase-order.md:30
  evidence: T5 mengubah integration-smoke.ts, tetapi seluruh verifikasinya hanya memeriksa OpenAPI dan frontend. Script saat ini mengasumsikan response halaman pada baris 38–45 dan mengirim take=500 pada baris 43. Endpoint PO membatasi take hingga 100 dan detail mengembalikan satu objek. Semua pemeriksaan T5 dapat lulus sementara smoke menghasilkan 422 atau gagal membaca schema detail.
  fix: Nyatakan adaptasi smoke secara eksplisit: take yang valid, lookup po_number, response detail objek, serta SKIP hanya untuk daftar kosong yang berhasil. Tambahkan verifikasi script untuk daftar berisi, daftar kosong, dan lookup gagal.

Coverage: Plan lengkap; empat module docs lengkap; kontrak 1298812 lengkap, termasuk seluruh tes wajib §5. Berkas existing pada kolom Files diperiksa, termasuk generator, OpenAPI, smoke, scope, formulir, parser, panel, dan tes terkait. Postman diperiksa pada metadata dan bagian Integration Client. Neighbor catalog/fg, integration-catalog.ts, kedua helper coverage, purchase-order.shared.ts:75–120, kedua fixture, package.json, serta konfigurasi Vitest diperiksa. Ownership, dependency, REQUIRED SKILL, flow §6.2–§6.4 dan §7, katalog backend/frontend, serta checklist keamanan, auth, dan formulir diterapkan.

- Idempotency: n/a untuk S11; fitur tidak menambah posting stok, uang, atau dokumen.
- Race conditions: tidak ditemukan pelanggaran D12–D14 pada perubahan yang direncanakan; penutupan PO antarpages tercakup T3.
- N+1: tidak ditemukan pada rancangan; N3 menetapkan coverage set-based dan T3 mencatat review manual.
- A01 Access control / API1 / API5 / API7: scope kategori, 404, dan pemisahan identitas diperiksa; tanpa fetch URL pengguna.
- A02 Misconfiguration / API8: memakai middleware integrasi existing.
- A03 Supply chain: n/a; tanpa perubahan dependensi.
- A04 Cryptography: n/a; mekanisme key existing dipakai kembali.
- A05 Injection: SQL bertemplate dan validasi input diperiksa pada rancangan.
- A06 Insecure design / API6: AB1–AB6 dipetakan ke T4.
- A07 Authentication / API2: 401, suspended, dan scope diperiksa.
- A08 Data integrity: tanpa perubahan writer Purchase.
- A09 Logging and alerting: tanpa jalur logging baru yang direncanakan.
- A10 Exceptional conditions: 404 seragam dan validasi diperiksa.
- API3 Object properties: DTO strict tanpa uang atau actor tercakup.
- API4 Resource consumption: batas take dan query coverage batch tercakup.
- API9 Inventory: generator dan Postman memiliki owner.
- API10 Third-party APIs: n/a; tanpa integrasi keluar baru.

Limitations: Tidak menjalankan tes, gate, atau perintah tulis. Implementasi endpoint baru belum tersedia pada commit ini. Bagian Postman di luar metadata dan Integration Client tidak diaudit.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F1 (medium) | Accepted | Flow §6.2 step 4 runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` before the contract commit; `integration-client.labels.ts:5` is a `Record` over every scope. | T1 adds the three labels and runs both typechecks; the contract track owns `integration-client.labels.ts` (N1, Ownership); T6 no longer lists it. |
| F2 (medium) | Accepted | Contract `1298812` §5 tests 8 and 12. | T3 adds detail `RECEIVED`/`CANCELLED` and the import-only client after a `source` move; T4 adds detail 200 for `RECEIVED` and `CANCELLED`. |
| F3 (medium) | Accepted | `vitest.logic.config.ts:7` runs no JSX test; T7's visual check ran before T5 made the PO endpoints. Also found while fixing: `integration-docs.test.ts:116-128` needs copy for every documented parameter and operation. | T7 = parser and copy (before T5, N4). New T9 (after T5) = tag-to-three-scopes map and a `test:ui` render test against the generated document (AC6, pill with no PO scope and with one), plus the visual check. T8 depends on T9. |
| F4 (medium) | Accepted | `integration-smoke.ts:38-45` assumes a page; line 43 sends `take=500`. | N6 states the smoke rules; T5 Verification runs the smoke with a full key, a key without PO scope (lookup FAIL, exit 1), and an empty-category key (SKIP, or a ledger reason). |
