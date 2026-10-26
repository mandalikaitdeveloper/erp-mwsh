# CODE review r1 — POS stock documents plan 2, slice B (branch feature/pos-stock-documents-plan2)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (user roster choice). Builder: Claude Code (claude-opus-5-5). Reviewed commit: `5e556610` (base `79e860fe`). Slice B: 29 files (`/tmp/pos-stock-documents-plan2/sliceB.txt`).

Verdict: REVISE
Summary: [Certain] Ditemukan dua masalah medium: kegagalan pencarian outlet disamarkan sebagai hasil kosong, dan panduan penggunaan awal melewatkan prasyarat cutover. Guard backend yang diperiksa menjaga assignment dan riwayat stok.

Findings:

- id: F1
  severity: medium
  rule: FD03, FU04
  path: apps/web/src/features/integration-client/use.integration-client.ts:33
  evidence: '[Certain] Hook membuang isError dan error. Ketika pencarian gagal tanpa cache, options menjadi []; stock-outlet-picker.tsx:69 menampilkan “Outlet tidak ditemukan”. Admin tidak dapat membedakan kegagalan layanan dari pencarian kosong.'
  fix: Teruskan status error dan aksi retry. Tampilkan pesan kegagalan terpisah dari hasil kosong. Tambahkan tes kegagalan request.

- id: F2
  severity: medium
  rule: BR10, flow.md#cutover-runbook
  path: docs/integration/README.md:219
  evidence: '[Certain] Panduan sebelum dokumen pertama langsung mengarahkan admin menetapkan outlet. Panduan melewatkan import saldo 0 dan pengiriman ledger lengkap. Contoh: saldo ERP 42 ditambah total ledger POS 50 menghasilkan 92. Setelah assignment, guard justru melewati import untuk menolkan saldo.'
  fix: Tambahkan prasyarat cutover awal dari flow.md, termasuk saldo 0 sebelum assignment dan ledger lengkap. Bedakan cutover awal dari upgrade plan 2.

- id: F3
  severity: low
  rule: Plan N5
  path: apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:113
  evidence: '[Certain] Warning memakai row.location_id dan row.fg_id, sedangkan N5 mensyaratkan kode outlet dan FG. Operator menerima UUID yang tidak dapat langsung dicocokkan dengan kode pada file import.'
  fix: Gunakan kode outlet dan FG dalam warning. Ambil pemetaan secara batch agar tidak menambah query per baris.

- id: F4
  severity: low
  rule: FS01
  path: docs/testing/integration-stock-document-fe-uit.md:30
  evidence: '[Certain] Actor A3 tidak memiliki inventory:fg-stock:read. U-12 meminta actor membuka halaman adjust, tetapi route inventory/fg/stock/index.tsx:11 mensyaratkan permission tersebut. Skenario berhenti sebelum menguji pesan 409.'
  fix: Tambahkan inventory:fg-stock:read pada permission A3.

- id: F5
  severity: low
  rule: FQ03
  path: apps/web/src/test/integration-client/integration-client-detail.test.tsx:17
  evidence: '[Certain] Tes komponen baru memalsukan integration-client.service, bukan modul hook. Penambahan tes dialog juga memakai batas tersebut pada integration-client-form-dialog.test.tsx:12. FQ03 menetapkan modul hook sebagai batas mock tes komponen.'
  fix: Mock use.integration-client pada tes komponen. Pertahankan pengujian QueryClient, request, dan invalidation pada tes hook serta service.

Coverage: Seluruh 29 file dalam sliceB.txt dibuka. Diff 1.788 baris dibaca lengkap. Lima dokumen modul, seluruh plan, N1–N10, requirement map, ledger, dan kedua catatan keamanan diperiksa. Fokus mencakup T7–T9, T11–T14, replay, assignment, clean trash, kontrak frontend, permission, serta tes terkait.

### Coverage (owasp.md)

- Idempotency: not found: replay adjust, reject create, dan reverse diperiksa; risiko N10 yang diterima tidak dilaporkan ulang.
- Race conditions: not found: lock outlet sebelum FG, pembacaan assignment setelah lock, serta proteksi clean diperiksa.
- N+1: not found: tidak ada HTTP per outlet; pengecualian import N5 dihormati; pemetaan clean memakai query batch.
- A01 Access control / API1 / API5 / API7: not found: permission route terkait dan scope assignment diperiksa. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi transport, CORS, atau header.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan kriptografi atau penyimpanan credential.
- A05 Injection: not found: SQL tambahan memakai tagged template; nama outlet dan pesan dirender sebagai teks React.
- A06 Insecure design / API6: found: F2 melewatkan prasyarat cutover saldo awal.
- A07 Authentication / API2: n/a: mekanisme autentikasi tidak berubah.
- A08 Data integrity: not found: guard writer, replay, preservation movement, dan assignment history diperiksa.
- A09 Logging and alerting: not found: controller terkait mempertahankan activity log dan pengecualian replay; alerting tidak berubah.
- A10 Exceptional conditions: found: F1 menyamarkan kegagalan pencarian outlet.
- API3 Object properties: not found: DTO berasal dari @erp/shared; form memperluas schema request.
- API4 Resource consumption: not found: picker meminta 20 hasil; detail dibatasi 500 outlet; tidak ada request per chip.
- API9 Inventory: not found: perubahan Postman dan dokumentasi endpoint terkait diperiksa.
- API10 Third-party APIs: n/a: tidak ada perubahan konsumsi API pihak ketiga.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi. Hasil eksekusi hanya dinilai dari evidence builder. Review ini mencakup slice B; bagian relevan slice lain dibaca sebagai dependensi.

## Dispositions

The user accepted the proposed dispositions on 2026-10-26. Fixes in `ea328331`; each test failed first, then passed.

- F1: accept. `useIntegrationStockLocationOptions` drops `isError`; the picker shows "Outlet tidak ditemukan" on a failed request. Fix: the hook returns `isError` and `refetch`; the picker shows "Gagal memuat outlet" with a "Coba lagi" button; a UI test with a failed request fails first.
- F2: accept. The consumer guide section "Mulai memakai dokumen stok" skips the cutover runbook: the ERP import of QTY 0 must run before the outlet is set, because the import skips a client outlet afterwards. Fix: list the runbook order (full POS ledger, QTY 0 import, then the outlet, then the relay) and separate the first cutover from the plan-2 upgrade of an outlet that already runs.
- F3: accept. Collect the skipped rows and map outlet and FG ids to codes with two batch reads after the row loop (no per-row read); update the import test to expect codes.
- F4: accept. Add `inventory:fg-stock:read` to actor A3 in the UIT document (the FG stock route guard needs it).
- F5: accept in part. The new detail test mocks the service; switch it to the hook module (FQ03). The dialog test mocked the service before plan 2 (`79e860fe`); the plan-2 cases follow that file's boundary, and rewriting the file is outside this change (AGENTS.md coding guideline 6).

Verification after the fixes (commit `ea328331`): `bun run --cwd apps/api gate` 0 error; `bun test --serial src/test/integration-client src/test/integration src/test/inventory/fg src/test/outlet src/test/lib` 774 pass, 0 fail; `bun run --cwd apps/web gate` 1787 pass, 0 error, 1 warn (F003, not this branch); `test:ui src/test/integration-client` 9 pass; verify-greps no hit. Mutation proofs: without the PUT `requirePerm` the 403 test fails; without `isError` in the hook the hook test fails.
