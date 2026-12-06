# Review CODE contract+be r1 (slice c, contract) — item stock S7g

Reviewed SHA: `c8649e73a` · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE
Summary: Ada dua celah kontrak terhadap aturan yang ditetapkan. Skema preview juga menerima baris `SKIPPED` dengan kuantitas selain nol.
Findings:
- id: F1
  severity: medium
  rule: S11
  path: packages/shared/src/warehouse/item-stock/outlet-sales/outlet-sales.schema.ts:115
  evidence: Skema execute hanya menerima `import_id`; migrasi hanya menyimpan kunci idempotensi pembatalan, tanpa `request_hash` (migration.sql:24–26, 80). S11 mewajibkan kunci dan hash request pada efek yang sama untuk setiap request yang memposting stok atau dokumen.
  fix: Tambahkan kunci idempotensi pada request execute dan simpan scope, key, serta hash request dalam transaksi posting. Simpan juga hash pembatalan agar replay dengan payload berbeda dapat ditolak sesuai S11.
- id: F2
  severity: low
  rule: H01
  path: packages/shared/src/warehouse/item-stock/outlet-sales/outlet-sales.schema.ts:100
  evidence: `superRefine` hanya memvalidasi baris `ERROR` dan `VALID`. Karena tidak memeriksa `SKIPPED`, skema menerima, misalnya, `{ result: "SKIPPED", qty: 5, kind: "SALE" }`, padahal BR89 menetapkan bahwa baris yang dilewati memiliki QTY 0.
  fix: Validasi bahwa baris `SKIPPED` memiliki `qty: 0`, tanpa `kind`, `good_qty`, atau pesan.
Coverage: Diff lengkap pada `/tmp/item-stock-outlet-sales/review-be-c.diff`; migration dan schema Prisma S7g; shared sales-import schema dan tesnya; outlet card schema dan tesnya; enums dan permission files serta tes; modul `item-stock` S7g (README, data, api, flow); plan T4; backend code-review dan security-review checklists; testing policy.
Limitations: Tidak menjalankan tes, sesuai instruksi. Tidak meninjau implementasi backend di luar cakupan slice contract+BE yang ditentukan.

Dispositions: F1 execute part rejected (import_id is the server-made owner-only key and header PK; S7d precedent `api.md:148-150`; the body has no other payload); F1 cancel part accepted (`a416bd482`, `9c6505329`); F2 accepted (`a416bd482`).
