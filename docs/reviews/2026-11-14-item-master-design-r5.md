# Item master — DESIGN review r5 (cap)

- Reviewed commit: `8a71827cc`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pada commit `8a71827cc`, F30, F33, dan F34 closed. F32 masih open setelah clean/retention. Dua temuan baru: job import melewati cutover dan dokumen integrasi setelah penghapusan role FG.

Findings:

- id: F30
  severity: medium
  rule: D14, S12, IM9
  path: docs/modules/inventory/item-master/flow.md:80
  evidence: CLOSED. Predicate mencakup PO ordered/cancelled/remaining, QC terbuka, serta event reversible termasuk settlement. Baris 86 mencakup amend/cancel setelah item lock. BF-P11 memakai predicate sama (`data.md:154`). Sesuai jalur `amend.service.ts:97–126,234` dan `issue.service.ts:609–631`.
  fix: -

- id: F32
  severity: high
  rule: D13, H06, IM1
  path: docs/modules/inventory/item-master/data.md:54
  evidence: STILL OPEN, sebagian diperbaiki. Unique code dan IM1a melindungi item yang masih tersimpan, termasuk Trash. Namun clean/retention menghapus item, role, dan legacy refs (`data.md:126`). Tombstone hanya memiliki PK FG id; code menjadi indeks biasa (`data.md:58`). Tidak ada reservasi code lintas item dan tombstone. Skenario: FG A berkode X tanpa referensi dibersihkan; FG B memakai X; dokumen offline A kemudian teresolusi ke B berdasarkan `api.md:73`. Unique pada items tidak menegakkan “never reused” setelah hard delete.
  fix: Tetapkan reservasi code permanen yang bertahan setelah clean/retention. Lindungi seluruh create, import, dan edit dengan constraint serta protokol concurrency. Tambahkan acceptance case reuse setelah hard delete.

- id: F33
  severity: medium
  rule: D02, schema-design §1
  path: docs/modules/inventory/item-master/data.md:58
  evidence: CLOSED untuk temuan r4. Filter code/name dan keyset kini memiliki kolom bertipe serta indeks. `api.md:72` mewajibkan filter dan merge sebelum batas halaman. Ini mencakup filter existing pada `apps/api/src/lib/integration-catalog.ts:27–31`.
  fix: -

- id: F34
  severity: low
  rule: IM9, IM17
  path: docs/modules/inventory/item-master/flow.md:86
  evidence: CLOSED. Quantity bulat pada dokumen terbuka tidak menghalangi Add FG. AC15 (`README.md:123`) menetapkan lot 10 diterima, lot 2.5 ditolak. Guard Add FG dan BF-P11 memakai predicate sama.
  fix: -

- id: F35
  severity: medium
  rule: K10, IM8
  path: docs/modules/inventory/item-master/flow.md:46
  evidence: NEW. Release menghentikan proses lalu menyalakan worker baru, tanpa kebijakan job tertunda atau preview Redis lama. Worker RM stock membaca cache saat execute (`apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.ts:30–41`). Import menetapkan saldo absolut (`stock/import/bulk/bulk.upsert.ts:6,110–112`). Skenario: pasangan memiliki FG 100 dan RM 0; job import RM 0 masih tertunda. Backfill menghasilkan saldo item 100 (`data.md:177`). Setelah restart, job lama menetapkan saldo gabungan menjadi 0. Rekonsiliasi sebelum restart tetap lolos.
  fix: Hentikan enqueue baru dan drain job memakai build lama sebelum backup. Alternatif: batalkan job terkait dan invalidasi preview lama. Tentukan perlakuan retry serta tambahkan skenario cutover tersebut.

- id: F36
  severity: medium
  rule: H06, IM7
  path: docs/modules/inventory/item-master/api.md:75
  evidence: NEW. Stock documents mensyaratkan FG role aktif. Namun Remove FG tidak memeriksa kewajiban integrasi (`flow.md:75`). Skenario: POS menyimpan sale X secara offline; role FG item dual-role dihapus; sale kemudian ditolak walaupun code dan item tetap ada. Kontrak existing menerima FG terhapus (`docs/integration/README.md:198`) dan dokumen terlambat hingga enam bulan (:203). Resolver existing juga menerima Trash (`apps/api/src/modules/integration/stock-document/stock-document.service.ts:118–126`). Belum ada aturan drain atau pengecualian posting historis.
  fix: Pisahkan eligibility katalog dari penerimaan dokumen historis. Pertahankan penerimaan identitas yang pernah FG, atau tetapkan guard dan prosedur drain sebelum removal. Tambahkan acceptance case dokumen offline setelah removal.

Coverage: Kelima dokumen item-master, ADR 0006, seluruh impact checklist, vocabulary product-context, AGENTS.md, CLAUDE.md, serta review r1–r4 diperiksa. SOP decisions dicocokkan dengan katalog backend/frontend, rules/data.md, schema-design, checklist auth/security, dan DESIGN bagian Screen Patterns. Aturan pengganti FG, paired-FG-stock, anchor-group, QC handover, dan Prodev dibaca. Klaim schema/FK, ledger, issuance, supplier guard, Prodev adoption, recipe, stock projection, cache, sheet, form, katalog integrasi, PO amend, dan QC reversal dicocokkan dengan sumber.

- Idempotency: not found — replay dokumen integrasi dan QC diperiksa; implementasi baru belum tersedia.
- Race conditions: found — F32; protokol item lock dan reservasi identitas diperiksa.
- N+1: not found — sumber katalog, issuance, projection, dan recipe yang dibuka diperiksa.
- A01 Access control / API1 / API5 / API7: not found — matriks permission, fragrance guard, dan Prodev diperiksa; tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — kriptografi tidak berubah.
- A05 Injection: not found — tagged SQL dan filter katalog diperiksa.
- A06 Insecure design / API6: found — F32, F35, F36.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F32, F35.
- A09 Logging and alerting: not found — activity log tercakup; alerting tidak berubah.
- A10 Exceptional conditions: found — F35, F36.
- API3 Object properties: not found — strict body, stripping supplier/price, dan IM19 diperiksa.
- API4 Resource consumption: not found — perbaikan filter/index tombstone dan pagination diperiksa pada desain.
- API9 Inventory: not found — endpoint baru/removed dan pembaruan Postman tercantum.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga baru.

Limitations: Tidak mengubah file atau menjalankan tes, gate, migrasi, browser, maupun query database. Angka produksi dan empat key Q3 belum diverifikasi live. `RTK.md` dan index CodeGraph tidak tersedia; pemeriksaan memakai sumber langsung. HEAD berubah menjadi `a8cef1c57` selama review; bukti target dikunci ulang melalui `git show 8a71827cc`. Verdict hanya berlaku untuk `8a71827cc`, bukan commit berikutnya.
## Dispositions (author)

Closed by the reviewer: F30, F33, F34.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F32 | high | accepted | `item_sku_registry` (PK `sku`, never deleted, no FK) reserves every SKU after clean Trash and retention; create, import, and SKU edit insert it in the same transaction (DB-enforced, no check-then-act); AC16 |
| F35 | medium | accepted | Release runbook: stop the API, drain the queues with the old worker, then stop it, delete the import preview keys, and obliterate old jobs before the backup; AC17 |
| F36 | medium | accepted | IM23: stock documents accept every item that ever had the FG role; catalog eligibility is separate; AC16 |

The review cap (5) is reached with all findings fixed. Next: one fix-only verification round (r6) on `8a71827cc..<fix SHA>`, which also contains the SKU naming commit `a8cef1c57` (user request).
