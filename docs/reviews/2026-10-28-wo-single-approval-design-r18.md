# Design review r18 — wo-single-approval

Reviewed commit: 27ebaf54 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: Satu temuan medium: kontrak response dan acceptance criteria belum mencakup GET list/detail PO. Risiko S14 self-publish tetap sesuai keputusan pengguna; `publish` diberikan ke semua Role pemegang `order`, jadi tidak memisahkan aktor.

Findings:
- id: F1
  severity: medium
  rule: H01, T02
  path: docs/modules/purchase/wo-single-approval/api.md:10-28, README.md:111-114
  evidence: `ResponsePurchaseOrderSchema` dipakai untuk list dan detail (`packages/shared/src/purchase/po/po.schema.ts:512-514`), dan route GET keduanya ada (`apps/api/src/modules/application/purchase/po/po.route.ts:82,95`). Desain menambahkan `no_additional_charges` dan `vat_exempt` ke schema itu, tetapi tabel API hanya mencantumkan perubahan response pada endpoint mutasi, sedangkan AC20 juga tidak mencakup GET list/detail.
  fix: Cantumkan GET `/po` dan GET `/po/:slug` sebagai endpoint dengan response berubah. Tambahkan kriteria route test untuk memastikan kedua field tersedia di response list dan detail.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; purchase approval hierarchy; legacy `business-flow.md` §§2, 4, 5, 6; aturan backend/frontend dan format Codebase findings; klaim kode pada Prisma, helper Work Order, seluruh file candidates, approval service, PO service, amend route, shared PO schema, dan permission registry; review r1–r17 beserta disposisi. Cocokkan HEAD dengan `27ebaf54`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak tersedia; klaim kode diperiksa langsung. Implementasi dan topologi deploy belum diverifikasi.

## Dispositions

- F1 accepted (H01, T02): api.md lists `GET /po` and `GET /po/:slug` with the two new response fields; AC20 parses both responses.
- Summary note on S14: matches the user decision (BR16); no change.
