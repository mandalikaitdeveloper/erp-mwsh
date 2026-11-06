# Review — integration purchase order — CODE track fe round 1

Reviewed commit: `b4e5a093` (`apps/web` equal to `fd0070bd`; diff `30541e92..b4e5a093 -- apps/web`)
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `medium`, `codex exec -s read-only` (roster: code reviewer)
Author: Claude Code, `claude-opus-5-5`
Result: REVISE — 2 medium, 1 low. All accepted (user go-ahead 2026-11-06).

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Contoh parameter pada dokumentasi PO menghasilkan request yang ditolak kontrak. Cakupan BR12 belum menguji kontrak API secara langsung; implementasi grup dan parser mendukung perilaku utama yang direncanakan.

Findings:

- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/integration-client/integration-docs.content.ts:14
  evidence: "`PARAM_HINTS.take.example` berisi `take=500`. `ParamTable` menampilkannya untuk PO melalui `integration-docs.parts.tsx:77`. Namun, OpenAPI menetapkan maksimum 100 (`docs/integration/openapi.v1.json:585`). Skenario: developer mengikuti contoh `/purchase-orders?take=500` → 422.
  fix: Gunakan contoh yang valid untuk seluruh endpoint, misalnya `take=50`. Tambahkan assertion contoh PO terhadap batas kontraknya.

- id: F2
  severity: medium
  rule: BR12, L007
  path: packages/shared/src/integration/client/client.schema.test.ts:24
  evidence: Tes scope hanya menolak array kosong, permission user, dan duplikat. Tes grup frontend menggunakan `IntegrationClientFormSchema` dengan `purchase_order_enabled`. Belum ada assertion kontrak client menerima subset PO tanpa field grup. Regresi yang mewajibkan field grup pada shared schema dapat lolos tes frontend karena `.extend()` menambahkan field tersebut.
  fix: Tambahkan tes shared request create/update dengan satu, dua, dan tiga scope PO tanpa `purchase_order_enabled`. Pertahankan kasus client tanpa scope PO.

- id: F3
  severity: low
  rule: FU07
  path: apps/web/src/features/integration-client/components/integration-client-form-dialog.tsx:34
  evidence: Mapping enum `PURCHASE_ORDER_CATEGORY_LABELS` dideklarasikan dalam komponen. FU07 mewajibkan mapping enum berada dalam `<feature>.labels.ts`.
  fix: Pindahkan mapping bertipe `Record<PurchaseOrderCategoryDTO, string>` ke `integration-client.labels.ts`.

Coverage:

- Membaca AGENTS.md, CLAUDE.md, product context, empat dokumen modul, dan seluruh plan beserta ledger browser.
- Membaca seluruh diff serta sepuluh file slice, termasuk empat file tes.
- Memeriksa katalog FA/FT/FD/FF/FU/FS/FQ, referensi architecture/react/anti-patterns, checklist review/security/auth/forms, testing policy, dan DESIGN.md.
- Memeriksa FD01 SOP decision, Forms, wireframes, BR11–BR12, dan AC5–AC9. BR11 serta AC5–AC9 memiliki tes logika/UI; kekurangan BR12 tercatat pada F2.
- Memeriksa scope registry, shared client/PO schemas, re-export backend, enum kategori, konfigurasi Vitest, guard kedua route, `<Can>`, sidebar, serta rantai mutation.
- Parser menerima seluruh bentuk GET 200 yang dikomit: empat halaman dan satu objek detail. POST stok dicatat sebagai write endpoint sesuai desain.
- Ledger mencatat web gate, tes UI terkait, security PASS, dan pemeriksaan browser B1–B8.

### Coverage (owasp.md)

- Idempotency: n/a: schema client tidak memiliki `idempotency_key`; perubahan tidak menambah posting stok, uang, atau dokumen.
- Race conditions: not found: double submit diperiksa melalui pending state dan backend. Create menangani konflik kode; update memakai transaksi dan row lock.
- N+1: not found: panel membaca dokumen statis; grup tidak menambah request per kategori. Service tetap satu panggilan per operasi.
- A01 Access control / API1 / API5 / API7: not found: guard read, `<Can>` manage, sidebar read, dan backend requirePerm cocok. Tidak ada URL fetch pengguna. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: konfigurasi transport, CORS, header, dan autentikasi tidak berubah.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: penyimpanan token dan kriptografi tidak berubah.
- A05 Injection: not found: teks dirender melalui React; tidak ada HTML mentah atau eksekusi string baru.
- A06 Insecure design / API6: not found: field grup tidak dikirim; backend tetap memvalidasi scope dan permission.
- A07 Authentication / API2: n/a: login, refresh, dan credential handling tidak berubah.
- A08 Data integrity: not found: converter mengirim DTO client; tidak mengirim field grup, actor, atau nilai terhitung.
- A09 Logging and alerting: n/a: perubahan tidak menambah logging atau alerting.
- A10 Exceptional conditions: not found: grup kosong menghasilkan pesan; error mutation ditangani; bentuk GET 200 yang tidak didukung ditolak dengan nama operasi.
- API3 Object properties: not found: request memakai kontrak shared; re-export backend tersedia; field formulir tidak bocor ke body.
- API4 Resource consumption: not found: batas shared tetap berlaku; tidak ada request tambahan. Contoh parameter yang melampaui batas tercatat pada F1.
- API9 Inventory: not found: kedua path PO tersedia dalam OpenAPI dan panel. Audit Postman berada di luar slice FE.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga baru.

Limitations: Tidak menjalankan git, tes, gate, atau browser sesuai instruksi. Bukti eksekusi berasal dari ledger penulis. Review backend dibatasi pada kontrak dan jalur penyimpanan yang mendukung FE; bukan audit keseluruhan backend.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F1 (medium) | Accepted | `integration-docs.content.ts:14` example `take=500`; PO `take` maximum 100 (`openapi.v1.json`). | Example `take=50`; logic test checks the example against every endpoint's `take` maximum (red with 500, green with 50). Commit `a01d762f`. |
| F2 (medium) | Accepted | `client.schema.test.ts` had no PO subset case. | Shared test: create and update accept one, two, or three PO scopes, or none, and drop `purchase_order_enabled`; a mutation that makes the group field required fails 3 cases. Commit `a01d762f`. Plan N7 records the file. |
| F3 (low) | Accepted | FU07: enum labels belong in `<feature>.labels.ts`. | `PURCHASE_ORDER_CATEGORY_LABELS` moved to `integration-client.labels.ts` (contract-owned, plan N7). Commit `a01d762f`. |
