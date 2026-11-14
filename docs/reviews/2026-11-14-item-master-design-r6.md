# Item master — DESIGN review r6 (scope: fix-only)

- Reviewed commit: `185b530dd` (diff `8a71827cc..185b530dd`, saved to `/tmp/item-master/review-185b530dd.diff`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] F32 closed: registry permanen ber-PK SKU, reservasi dalam transaksi, dan backfill ditetapkan (`README.md:71`; `data.md:59,122,168`). F35 closed: drain worker lama, pembuangan job tersisa, dan invalidasi preview mendahului backup (`flow.md:46–57`). F36 still open; perluasan penerimaan ke FG setelah hard delete juga menambah masalah medium.

Findings:

- id: F36
  severity: medium
  rule: IM23, H06
  path: docs/modules/inventory/item-master/api.md:74
  evidence: Aturan baru menerima “an active or removed FG role”. Namun baris 76, terlihat dalam konteks diff, tetap menyatakan “stock documents read and post item_stocks for items with an active FG role”. Setelah Remove FG, resolver menerima dokumen tetapi aturan posting masih menolaknya. Ini bertentangan dengan IM23 dan AC16.
  fix: Pisahkan aturan outlet stock dari stock documents. Tetapkan bahwa posting dokumen menerima riwayat FG, termasuk role removed, tanpa mensyaratkan role aktif.

- id: F37
  severity: medium
  rule: IM23, D11
  path: docs/modules/inventory/item-master/README.md:95
  evidence: Penambahan menjanjikan penerimaan “a cleaned FG through its registry row and tombstone”. Registry hanya menyimpan `item_id` tanpa FK dan bertahan setelah item dihapus (`data.md:59`, dalam diff). Konteks model menetapkan FK `stock_movements.item_id → items` (`data.md:64`), sedangkan clean menghapus parent (`data.md:128`). Skenario: clean FG tanpa histori → dokumen offline pertama tiba → identitas ditemukan, tetapi parent untuk posting tidak tersedia. Tidak ada aturan mempertahankan atau membentuk kembali parent.
  fix: Tetapkan parent identitas permanen atau rehidrasi atomik dengan UUID sama sebelum posting. Pertahankan status terhapus dan tombstone. Tambahkan acceptance case dokumen pertama setelah clean.

Coverage: Seluruh diff tersimpan `8a71827cc..185b530dd`, disposisi r5, dan konteks lima dokumen modul. Rename SKU diperiksa pada model, API aplikasi, adapter integrasi, UI, import aliases, ADR, dan checklist. Tidak ditemukan masalah high/medium tambahan pada rename.

Limitations: Verifikasi desain statis untuk commit `185b530dd`. Tidak menjalankan git, tes, gate, migrasi, atau akses database. Tidak mengubah, membuat, atau menghapus file. Implementasi dan perilaku produksi belum diverifikasi.
## Outcome

The fix-only round closes the loop (review-loop step 7). F36 and F37 (medium) stay open and go to the user for a decision.

## Dispositions (author, after the user decisions)

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F36 | medium | accepted (user: fix the text) | api.md: outlet stock lists active FG roles; stock documents accept every item of IM23 (`c3fb8d09d`) |
| F37 | medium | resolved by user decision: keep today's behavior | IM23 no longer accepts a cleaned FG. A stock document for a cleaned SKU answers 422, as today (`stock-document.service.ts:118-126`); clean Trash removes only items without posted history (`fg.service.ts:715-759`); the SKU registry keeps the SKU reserved. AC16 updated |

Loop closed at the cap. No high or medium finding stays open. The user approves the design next.
