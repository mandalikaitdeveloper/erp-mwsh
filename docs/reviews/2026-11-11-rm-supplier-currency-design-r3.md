# DESIGN review r3 — rm-supplier-currency

- Reviewed commit: 987db12d639ee583b60cd622f7cd0cfa78309da8
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE

Summary: [Certain] Perbaikan r1 dan r2 menutup kedua temuan sebelumnya. Dua celah masih terbuka: jaminan konsistensi saat penulis lama mengirim harga tanpa mata uang, dan query berulang dalam penulisan baris supplier.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/inventory/rm-supplier-currency/README.md:128
  evidence: AB5 menyatakan row lock membuat pasangan harga dan mata uang berasal dari satu penulis. Namun BR3 (`README.md:91`) mewajibkan permintaan tanpa `currency` mempertahankan mata uang tersimpan, sementara `syncSuppliers` tetap memperbarui `unit_price` (`apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:77-82`). Jika PO mengubah link IDR menjadi USD, lalu form lama menyimpan harga yang dimasukkan dalam IDR tanpa `currency`, row lock hanya mengurutkan penulisan: harga IDR dapat tersimpan dengan mata uang USD. SOP decisions juga tidak menetapkan protokol D14 atau urutan lock.
  fix: Tetapkan perlindungan terhadap payload harga lama setelah perubahan mata uang, dokumentasikan urutan lock dan transaksi untuk semua penulis, lalu uji skenario stale-write tersebut.
- id: F2
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:50-83
  evidence: `syncSuppliers` menjalankan `resolveSupplierBySlug` atau `getOrCreateSupplier`, lalu `upsert`, di dalam loop setiap baris supplier. Desain memasukkan RM form dan FG builder sebagai penulis link (README BR3), tetapi tidak mencatat atau menangani query berulang ini.
  fix: Rencanakan resolusi supplier secara batch dan penulisan link tanpa query per baris, atau dokumentasikan alasan pengecualian terhadap D09.

Coverage: AGENTS.md, CLAUDE.md, product-context.md, README/data/flow/api/ui, disposition r1 dan r2, purchase business flow, backend/frontend rule indexes, backend data/security detail, serta kode Prisma `Supplier`/`SupplierMaterial`/`PurchaseOrder`; RM form, FG builder, RM import, PO save/amend/candidates/supplier compare, RM list/export/sheet, forecast RM/recipe, shared RM/candidate schemas, dan komponen RM/PO. Writer dan reader `supplier_materials` serta penggunaan `suppliers.currency` diperiksa dengan pencarian repositori.

### Coverage (owasp.md)
- Idempotency: not found — alur Add To PO yang ada memakai key dan hash; desain tidak mengubah kontrak replay/conflict.
- Race conditions: found — F1; lock saja tidak mencegah harga lama disimpan dengan mata uang baru.
- N+1: found — F2; `syncSuppliers` melakukan query per baris.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada scope baru, route publik, atau URL outbound baru.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan token atau kredensial.
- A05 Injection: not found — SQL penulis yang diperiksa memakai tagged template.
- A06 Insecure design / API6: found — F1 menunjukkan risiko perubahan denominasi pada penulis lama.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F1; harga lama dapat dipasangkan dengan mata uang baru.
- A09 Logging and alerting: not found — keputusan pengguna mensyaratkan activity log untuk sync harga PO; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found — desain mempertahankan kegagalan saat link supplier tidak tersedia.
- API3 Object properties: not found — desain memakai enum mata uang bersama dan field request opsional.
- API4 Resource consumption: found — F2; penulisan berulang mengikuti jumlah baris supplier.
- API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga baru.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Implementasi desain pada commit ini belum tersedia untuk ditinjau.
## Dispositions

- F1: accepted. Confirmed: `syncSuppliers` writes `unit_price` for every row (`rm-write.shared.ts:77-82`), so an optional currency lets a stale or old-bundle request pair a price with another currency. Fix changes approved rule BR3, so it went to the user first (L022). User decision 2026-11-11: `currency` is required on every RM form and FG builder supplier row; an old tab gets 422 until reload. Updated BR3, BR5, BR11, AC3, AC4, AC4a (new), AB5, H06, D14 (lock order), Scope, api.md, ui.md, flow.md.
- F2: accepted. Confirmed at `rm-write.shared.ts:50-83`. New SOP decision D09: `syncSuppliers` resolves suppliers in one query and writes links in one statement. No business rule changed.
- Author self-corrections: ui.md wireframe used one supplier twice; now two suppliers. FG builder route guard is `inventory:fg:write` (`apps/web/src/app/(application)/inventory/fg/builder/index.tsx:7`); builder create returns 201 (`builder.controller.ts:70`).
