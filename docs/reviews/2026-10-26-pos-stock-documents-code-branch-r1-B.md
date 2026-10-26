# CODE review r1 — POS stock documents plan 1, slice B (branch feature/pos-stock-documents)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (user roster choice). Builder: Claude Code (claude-opus-5-5). Reviewed commit: `6de35b0f` (base `297ba6b6`). Slice B: 24 files (`/tmp/pos-stock-documents/sliceB.txt`).

Verdict: REVISE
Summary: [Certain] Saldo negatif dari backend ditolak oleh schema bersama, sehingga tampilan stok outlet gagal memuatnya. Ada dua temuan low tambahan pada dokumentasi dan deklarasi props.

Findings:

- id: F1
  severity: medium
  rule: H01, H06, T01, BR19, AC8
  path: apps/api/src/modules/application/outlet/stock/stock.service.ts:154; packages/shared/src/inventory/stock-condition/stock-condition.schema.ts:36; apps/web/src/features/outlet/stock/stock.service.ts:59
  evidence: "`FGStockBalanceQuantitySchema` masih memakai `.min(0)`. Skenario tes baru menghasilkan item GOOD −1, tetapi hanya memeriksa pasangan kode/qty. Frontend memvalidasi respons dengan `ResponseOutletStockDetailSchema`, lalu melempar `ApiClientError(502)` karena `good_qty` negatif. Ringkasan outlet dengan agregat negatif juga ditolak. Schema respons FG memakai primitive yang sama."
  fix: "Izinkan nilai bertanda pada field respons GOOD, physical, dan available yang relevan. Pertahankan batas nonnegatif untuk REJECT, RM, dan input ERP. Tambahkan validasi schema pada tes saldo negatif serta tes frontend outlet."

- id: F2
  severity: low
  rule: FT06
  path: apps/web/src/features/integration-client/components/integration-docs.tsx:84
  evidence: "Komponen baru `EndpointHeading` mendeklarasikan props melalui tipe objek inline. FT06 mewajibkan tipe atau interface props bernama."
  fix: "Deklarasikan `EndpointHeadingProps`, lalu gunakan pada parameter komponen."

- id: F3
  severity: low
  rule: BR8, BR9
  path: docs/integration/README.md:191
  evidence: "Panduan menyatakan setiap penggunaan ulang `movement_id` mendapat 422. Namun `stock-document.service.ts:84` hanya memeriksa baris nonzero. Dokumen A dengan movement M dan qty 0, kemudian dokumen B dengan M dan qty 1, dapat diterapkan."
  fix: "Nyatakan bahwa keunikan lintas dokumen berlaku pada movement nonzero. Jelaskan bahwa baris nol tidak mencadangkan ID movement."

Coverage: Seluruh 24 file dalam `/tmp/pos-stock-documents/sliceB.txt` dibuka, termasuk tes dan generated OpenAPI. Diperiksa pula lima dokumen modul, seluruh plan, N1–N8, requirement map, ledger, kedua catatan keamanan, katalog aturan, DESIGN.md, dan testing policy. Fokus implementasi: T6–T9, BR19, AC8–AC9, parser GET/POST, scope label, serta kontrak saldo bersama. `sku_count > 0` sesuai definisi hitungan SKU bersaldo positif yang terdokumentasi; tidak dilaporkan sebagai cacat.

### Coverage (owasp.md)

- Idempotency: not found: pemeriksaan replay dan konflik pada service pendukung serta kontrak respons diperiksa; slice B tidak menambah posting.
- Race conditions: not found: pembaca tidak menulis; pembaca integrasi memakai snapshot RepeatableRead.
- N+1: not found: tiga pembaca memakai query batch; panel dokumentasi tidak memanggil API per baris.
- A01 Access control / API1 / API5 / API7: not found: route pembaca memiliki permission/scope; guard, Can, dan sidebar integrasi diperiksa. Tenant n/a, S09.
- A02 Misconfiguration / API8: not found: tidak ada perubahan CORS, konfigurasi keamanan, atau route dokumentasi publik.
- A03 Supply chain: n/a: tidak ada perubahan dependensi dalam slice.
- A04 Cryptography: n/a: slice tidak mengubah penyimpanan credential atau kriptografi.
- A05 Injection: not found: SQL memakai tagged template dan sort map; panel merender teks React.
- A06 Insecure design / API6: not found: keputusan plan 1 dan pengecualian SOP dicocokkan dengan implementasi terkait.
- A07 Authentication / API2: not found: scope route dan tes 401/403 pembaca integrasi diperiksa; mekanisme identitas tidak berubah.
- A08 Data integrity: not found: pembaca tidak mengubah data; tidak ada jalur edit movement dalam slice.
- A09 Logging and alerting: n/a: slice tidak menambah logging atau alerting.
- A10 Exceptional conditions: found: F1 mengubah respons backend yang sah menjadi error frontend 502.
- API3 Object properties: not found: tidak ditemukan tambahan field credential atau authority dalam respons pembaca.
- API4 Resource consumption: not found: pagination tetap dibatasi; perubahan filter tidak menambah query per baris.
- API9 Inventory: not found: POST terdaftar dalam builder, generated OpenAPI, dan panel; ketidakakuratan panduan dicatat sebagai F3.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API pihak ketiga.

Limitations: Tes, gate, git, dan browser tidak dijalankan sesuai instruksi. Hasil eksekusi bersumber dari ledger penulis; bukti visual masih belum tersedia. Slice A tidak direview menyeluruh.
## Dispositions

- F1: accepted, fixed in `46bdbb1e`. New `FGStockSignedBalanceQuantitySchema` (`packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`) for `good_qty`, `physical_qty`, `available_qty` in the outlet stock and FG stock responses; `reject_qty` stays nonnegative. Two old assertions that locked the nonnegative GOOD contract (`available_qty: -1` refused) now assert `reject_qty: -1` refused. Shared tests failed first, then pass; the BR19 backend tests parse their result with the shared response schema; a web service test parses a negative GOOD detail without 502.
- F2: accepted, fixed in `46bdbb1e` (`EndpointHeadingProps`).
- F3: accepted, fixed in `46bdbb1e` (`docs/integration/README.md`: only nonzero lines reserve a `movement_id`; case does not matter).

Verification after the fixes (commit `46bdbb1e`): shared gate 926 pass; `bun run --cwd apps/api gate` 0 error; `bun test --serial src/test/inventory src/test/qc src/test/integration src/test/outlet` 1432 pass, 0 fail; web gate 1779 pass; web UI `integration-client` + `outlet` 8 pass; `check:parity --strict` 0 error.
