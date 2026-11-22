# Stock opname — DESIGN review r1

- Reviewed commit: `1d88ac9ebbb93653e9cdc8561377142a173b3ec5`
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/modules/warehouse/stock-opname/` (commit-pinned copies in `/tmp/stock-opname/design-r1/`)

## Reply

Verdict: REVISE  
Summary: [Certain] Dua celah desain masih terbuka. Posting opname tanpa selisih akan gagal, dan slug Warehouse dapat bertabrakan dengan rute detail opname.

Findings:
- id: F1
  severity: medium
  rule: -
  path: `/tmp/stock-opname/design-r1/flow.md:100-114`
  evidence: Semua item dengan selisih 0 menghasilkan `entries` kosong karena flow hanya membuat entry untuk selisih ≠ 0. Flow tetap memanggil `postStockEntries`, yang melempar `RangeError` saat `entries.length === 0` (`apps/api/src/lib/stock-ledger.ts:240-246`). Skenario: saldo 10, hitungan 10 untuk semua item → posting gagal sebelum baris bulan dibuka atau opname berstatus `POSTED`.
  fix: Rancang jalur posting tanpa movement yang tetap membuka baris bulan hitung dan periode untuk semua item, lalu menyelesaikan opname dalam transaksi yang sama.
- id: F2
  severity: medium
  rule: -
  path: `/tmp/stock-opname/design-r1/data.md:112-114`
  evidence: Desain menyatakan generator melewati slug `stock-opname`, tetapi sumber hanya memeriksa apakah slug sudah dipakai (`warehouse.service.ts:115-124`). Skenario: Warehouse baru bernama “Stock Opname” saat slug itu belum ada → generator dapat membuat slug `stock-opname`, sehingga bentrok dengan `/warehouse/stock-opname`.
  fix: Nyatakan perubahan yang mengecualikan slug tersebut pada generator, atau tetapkan aturan rute yang mencegah benturan.

Coverage: Salinan README, ui, api, data, dan flow; AGENTS.md; docs/product-context.md; sumber ledger, Warehouse, reject, handover, Prisma, RBAC, RBAC module docs, dan RM stock exact-month rule. Saya memeriksa Codebase findings, konsumen endpoint, permission matrix, acceptance criteria, status dan transisi, idempotency, freeze serta lock order, N+1, dan hasil baris bulan untuk selisih nol maupun non-nol.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya menilai desain terhadap kode yang tersedia; perilaku implementasi yang belum dibuat tidak dapat diverifikasi.
## Dispositions

- F1 (medium): accepted. `postStockEntries` refuses an empty list (`apps/api/src/lib/stock-ledger.ts:240`).
  Fix: `flow.md` → Posting step 2 skips the call when no item has a difference; steps 3 and 4 still
  open the month rows and set `POSTED`. Commit `fa5e6f0c1`. Lesson L225.
- F2 (medium): accepted. `data.md` stated the reserved slug as present behavior. Fix: `data.md` → Data
  rules names it as a change of this plan; only create sets a slug (`warehouse.service.ts:171`).
  Commit `fa5e6f0c1`. No lesson: a wording slip, fixed at once.

Candidate lessons: L225 (F1).
