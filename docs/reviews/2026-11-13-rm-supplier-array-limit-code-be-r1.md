# rm-supplier-array-limit — CODE review, track be, r1

Reviewed commit: 16d28b4b (`git diff 4d2e6330..16d28b4b -- packages apps`)
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, new session (user choice, 2026-11-13)
Builder: Claude Code (claude-fable-5-2)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Saya menemukan satu pelanggaran H01 pada ekspor schema update. Pemeriksaan kode tidak menemukan masalah terbuka lain pada pemeriksaan integritas atau OWASP.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: packages/shared/src/inventory/rm/rm.schema.ts:69
  evidence: `RequestRMUpdateSchema` diekspor sebagai schema turunan `RequestRMSchema.partial()`. H01 melarang ekspor `RequestUpdate*` turunan; checklist backend-code-review juga menetapkan pola ini sebagai temuan.
  fix: Ekspor schema update dengan nama kontrak yang tidak memakai pola `RequestUpdate*`, lalu sesuaikan impor dan DTO di backend serta pemakaian kontrak terkait.

Coverage: Berkas yang diperiksa: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/modules/inventory/rm-supplier-limit/{README.md,api.md,ui.md}, plan, security record, diff, `rm.schema.ts`, `builder.service.ts`, `pair-invariant.shared.ts`, `rm.service.ts`, `write-body-limit.shared.ts`, backend-code-review skill, rules index, dan OWASP catalog. Persyaratan: urutan pemeriksaan RM update menempatkan `assertSupplierLinkLimit` setelah lock RM; FG builder hanya membuat supplier link untuk paired RM baru dan NEW recipe item, yang dibatasi schema; schema update mempertahankan field opsional dari `partial()`; body limit dipasang sebelum parse JSON pada tiga route. Idempotency: n/a, route ini tidak memposting stok, uang, atau dokumen. Race conditions: tidak ditemukan; pemeriksaan hitung berjalan dalam transaksi setelah lock RM, dan tes race held-lock mencakup update paralel serta update dengan import. N+1: tidak ditemukan; pemeriksaan baru memakai satu count dan tidak melakukan query per supplier. A01 Access control / API1 / API5 / API7: tidak ditemukan; route mempertahankan `requirePerm` dan security record mencatat tes 401/403. A02 Misconfiguration / API8: n/a, tidak ada perubahan konfigurasi atau CORS. A03 Supply chain: n/a, tidak ada perubahan dependensi. A04 Cryptography: n/a, tidak ada perubahan autentikasi atau pengelolaan rahasia. A05 Injection: tidak ditemukan; perubahan tidak menambah SQL mentah. A06 Insecure design / API6: tidak ditemukan; batas memakai data tersimpan dan aturan ini bukan alur bisnis yang memerlukan rate limit baru. A07 Authentication / API2: n/a, tidak ada perubahan autentikasi. A08 Data integrity: tidak ditemukan untuk cakupan perubahan; kegagalan validasi dibatalkan dalam transaksi. A09 Logging and alerting: tidak ditemukan; tidak ada perubahan logging. A10 Exceptional conditions: tidak ditemukan; jalur baru memakai `ValidationError` dan `PayloadTooLargeError`. API3 Object properties: satu temuan H01 tercantum di atas; response DTO tidak berubah. API4 Resource consumption: tidak ditemukan; schema membatasi jumlah supplier dan route membatasi body hingga 512 KB. API9 Inventory: n/a, tidak ada route baru atau perubahan inventaris endpoint. API10 Third-party APIs: n/a, tidak ada panggilan API eksternal baru. Batasan: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak membaca seluruh berkas implementasi dan katalog aturan yang tidak tercantum di atas; review berfokus pada diff serta jalur dan aturan yang berhubungan langsung dengan persyaratan review.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya mengandalkan bukti hasil tes dan gate dari author yang tercatat dalam permintaan dan security record.

## Dispositions

- F1: accepted. H01 (`backend-dev-flow/references/rules/api.md:37-40`) forbids a derived `RequestUpdate*` export; the consumer derives inline. Fix, test first: `rm.schema.test.ts` now tests `RequestRMSupplierRowsSchema` (RED: export not found; GREEN: 22 pass). `rm.schema.ts` exports the base pair `RequestRMSupplierRowsSchema` + `RequestRMSupplierRowsDTO` (cap 50, one preferred); `rm.route.ts` derives the update body inline; `rm.controller.ts`, `apps/web` `rm.service.ts` and `use.rm.ts` use `Partial<RequestRMDTO>` again. Module docs README (SOP H06, H01) and api.md (Contract changes) and plan N4 follow. Lesson L155 (written as L152, then L154; renumbered at each merge of `main`, which gained its own L152 to L154; L118). Rerun: shared gate exit 0 (1310 pass); `rm.routes.test.ts` + `rm.service.test.ts` 130 pass; API gate exit 0; web typecheck exit 0; web `test:logic src/test/inventory/rm/` 77 pass; parity 0 error.
