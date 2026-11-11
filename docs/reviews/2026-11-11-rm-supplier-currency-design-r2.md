# DESIGN review r2 — rm-supplier-currency

- Reviewed commit: 8357d6ecbb2883a9ead9f534c4496d0c8cef9869
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Perbaikan F1 dan F2 diterapkan: trigger dibuat sebelum backfill dan `NOT NULL`, sementara BR8 serta AC10a mencakup draft compare. Satu klaim alur masih menyamakan persetujuan Work Order dengan pemilihan draft PO, padahal kode tidak menghubungkan keduanya.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/inventory/rm-supplier-currency/flow.md:45
  evidence: Dokumen menyebut `findMergeDrafts` dipanggil oleh “bulk approve of Work Orders”. Pencarian kode menemukan pemanggilan hanya dari aksi add-to-draft dan supplier compare. `approveWorkOrdersBulk` mengunci dan menyetujui Work Order (`candidates.service.ts:166-179`); fungsi itu tidak memilih atau membuat draft PO.
  fix: Hapus bulk approval dari daftar pemanggil dan selaraskan judul serta cakupan README BR8, api.md, dan flow.md dengan aksi PO yang benar. Jika ada alur persetujuan lain yang memang memilih draft, sebutkan rute dan implementasinya secara spesifik.

Coverage: README, data, flow, api, ui, serta disposition r1; AGENTS.md, CLAUDE.md, product-context.md, PRD Purchase; katalog backend dan frontend; seluruh baris OWASP di bawah; Prisma Supplier/SupplierMaterial/PurchaseOrder; writer RM form, FG builder, RM import, PO save/amend, supplier form/import; reader RM, sheet, candidate, compare, forecast RM/recipe; shared RM dan candidate schemas; komponen RM supplier, PO editor, dan PO line editor.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan master harga tidak menambah POST stok, uang, atau dokumen.
- Race conditions: found — AC13 menjelaskan celah insert selama migrasi; AC5 dan AC8–9 tidak menyatakan uji race harga yang tersinkron dengan PO.
- N+1: not found — query reader yang diperiksa menggunakan include/batch; implementasi belum ada untuk audit pola final.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada endpoint atau scope baru yang dirancang.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan token atau kredensial.
- A05 Injection: not found — raw SQL yang ditinjau memakai tagged template.
- A06 Insecure design / API6: found — alur bulk approval Work Order disebut sebagai pemilih draft PO tanpa dukungan kode.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — migrasi mengisi currency sebelum menetapkan `NOT NULL`; harga dan PO tidak berubah.
- A09 Logging and alerting: not found — aturan menyebut activity log untuk penulisan harga master dari PO.
- A10 Exceptional conditions: not found — desain mempertahankan error untuk link supplier yang tidak terdaftar.
- API3 Object properties: not found — currency memakai enum bersama dan field request opsional.
- API4 Resource consumption: n/a — tidak ada endpoint atau beban baru.
- API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Implementasi perubahan desain belum tersedia untuk ditinjau.
## Dispositions

- F1: accepted. Confirmed: `findMergeDrafts` has two callers, add-to-draft (`candidates.service.ts:547`) and the supplier compare (`suppliers.service.ts:75`). `approveWorkOrdersBulk` (`candidates.service.ts:166-179`) does not touch PO drafts. Removed Work Order approve from README Scope and BR8, flow.md, and api.md. BR8 narrows to its true scope; its meaning for Add To PO is unchanged.

- Author self-correction in the same fix commit: api.md listed `/report/csv` and `/report/print` as GET; they are POST (`apps/api/src/modules/application/inventory/rm/rm.route.ts:22`, `:29`). `/export/print` added (`rm.route.ts:49`).
