# Review CODE branch r1 — item stock S7f

Reviewed SHA: `cfeda3c84` (base `544e00c24`) · Reviewer: codex:gpt-6-luna effort medium, cli row · Scope: integration facts (apps/web = fe tree `efe277018`, apps/api + packages/shared = be tree `fa4a9ae2c`, both APPROVED) and the unreviewed files `scripts/parity/allowlist.ts` and the Postman collection

Verdict: REVISE  
Summary: [Certain] Entri allowlist cocok dengan desain dan hanya mencakup route FE `/outlet/item-stock`. Saya menemukan satu ketidakcocokan pada deskripsi request Postman untuk penerimaan Retur di Gudang. Ledger mencatat review FE dan BE sebagai APPROVED tanpa temuan terbuka berprioritas tinggi atau sedang.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:4123
  evidence: Deskripsi request `POST /api/app/warehouse/item-stock/fg/outlet-return` menyatakan kebutuhan permission `fg:outlet-return` dan respons 201/200, tetapi request itu sudah retired berdasarkan BR83 dan menjawab 409 `STOCK_OUTLET_RETURN_RETIRED`. Bagian awal deskripsi menyebut status retired, tetapi detail kontrak lama tetap tampil dan bertentangan.
  fix: Hapus detail alur aktif, permission, dan status lama. Pertahankan deskripsi bahwa endpoint retired dan menjawab 409 `STOCK_OUTLET_RETURN_RETIRED`.

Coverage: `/tmp/item-stock-outlet/review-branch.diff`; `scripts/parity/allowlist.ts`; dokumen `ui.md`, `README.md`, `api.md`, dan plan ledger S7f; route outlet item-stock dan route transfer.  
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak memeriksa file lain di luar cakupan review yang diberikan.
## Dispositions

- F1 (medium): **accepted**. The retired create request description now states only the retired behavior (fixed in the next commit).
