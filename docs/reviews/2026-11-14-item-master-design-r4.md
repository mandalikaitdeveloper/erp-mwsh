# Item master — DESIGN review r4

- Reviewed commit: `61165f766`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Note: the first r4 launch stopped when the session ended; this is the rerun on the same commit

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review DESIGN commit `61165f766`: F13, F17, F22, dan F31 closed; F30 masih open. Tiga temuan baru: identitas SKU integrasi, filter tombstone, dan guard QC yang berbeda antar dokumen.

Findings:

- id: F13
  severity: high
  rule: S05, IM19
  path: docs/modules/inventory/item-master/README.md:87
  evidence: CLOSED. Guard kini berdasarkan stored fragrance supplier link, termasuk setelah RM role dihapus. Removal dan reaktivasi juga dilindungi (`flow.md:74–76`, AB15). Ini sesuai predicate relasi supplier pada `apps/api/src/modules/application/inventory/rm/rm.service.ts:44–49,209–215`.
  fix: -

- id: F17
  severity: high
  rule: H04, H06, IM22
  path: docs/modules/inventory/item-master/data.md:58
  evidence: CLOSED untuk kekurangan snapshot r3. Tombstone menyimpan seluruh field katalog, tanpa FK, dan tidak dipurge (`data.md:120,126`). Snapshot KA-0.4MM ditetapkan pada backfill. Field sesuai `packages/shared/src/integration/catalog/fg/fg.schema.ts:5–8`. Masalah filter dilaporkan terpisah sebagai F33.
  fix: -

- id: F22
  severity: high
  rule: S01, IM5, IM12
  path: docs/modules/inventory/item-master/data.md:153
  evidence: CLOSED. BF-P10 mewajibkan member Prodev OPEN tetap FG-only setelah mapping. Finish memeriksa ulang invariant tersebut setelah item lock (`flow.md:25`). Ini menutup gap legacy adoption pada `apps/api/src/modules/application/prodev/projection/projection.service.ts:367–393`.
  fix: -

- id: F30
  severity: medium
  rule: D14, S12, IM9
  path: docs/modules/inventory/item-master/README.md:77
  evidence: STILL OPEN, sebagian diperbaiki. Add FG dan BF-P11 sekarang memeriksa kewajiban pecahan, tetapi aturan PO hanya mencakup “every new PO line”. Amend mengubah quantity baris PO terbuka (`apps/api/src/modules/application/purchase/po/amend/amend.service.ts:97–126,234`). Skenario: remainder 2 lolos aktivasi FG; amend menjadi 2.5 tidak tercakup; penerimaan akhirnya tertahan IM9. Guard juga belum menjelaskan event QC SETTLED yang masih dapat dibalik. Settlement reversal membuka kembali pinjaman tanpa posting stok (`qc/issue/issue.service.ts:609–631`), sehingga event pecahan historis dapat menghasilkan kewajiban pecahan setelah aktivasi FG.
  fix: Cakup perubahan quantity PO existing, termasuk amend dan cancellation, setelah item lock. Definisikan kewajiban QC berdasarkan event yang masih dapat dibalik. Terapkan pada Add FG dan BF-P11.

- id: F31
  severity: low
  rule: IM17, AC12
  path: docs/modules/inventory/item-master/README.md:118
  evidence: CLOSED. AC12 sekarang menunjuk BF-P9. Diagram release mencakup BF-P1 sampai BF-P11 (`flow.md:48`).
  fix: -

- id: F32
  severity: high
  rule: D13, H06
  path: docs/modules/inventory/item-master/data.md:54
  evidence: NEW. Code hanya unik pada item live; `api.md:26` juga memasukkan code sebagai field editable. Kontrak integrasi mempertahankan SKU FG dan menerima FG di Trash (`docs/integration/README.md:73,198`). Resolver sekarang mencari berdasarkan code, termasuk Trash (`apps/api/src/modules/integration/stock-document/stock-document.service.ts:118–126`). Skenario: FG A berkode X masuk Trash; FG B dibuat memakai X; dokumen offline milik A datang dengan `fg_code=X`. Payload tidak dapat membedakan A dari B. Memilih item live memposting ke B; membaca keduanya menghasilkan resolusi ambigu. Legacy mapping baru menjelaskan resolusi slug, bukan konflik SKU ini.
  fix: Tetapkan binding SKU integrasi yang permanen dan unik untuk item yang pernah menjadi FG. Larang reuse atau pemindahan binding tersebut melalui edit FG/RM. Tambahkan acceptance case dokumen offline setelah Trash dan percobaan reuse code.

- id: F33
  severity: medium
  rule: D02, schema-design §1
  path: docs/modules/inventory/item-master/data.md:58
  evidence: NEW. Tombstone menyimpan code, slug, dan name hanya dalam snapshot Json; indeks yang ditentukan hanya `deleted_at`. Namun `api.md:71` mewajibkan filter serta pagination yang sama dengan katalog live. Filter existing memakai code dan name (`apps/api/src/lib/integration-catalog.ts:27–31`). Ini mengharuskan filter field Json atau pembacaan seluruh snapshot sebelum pagination. `schema-design.md:38` melarang Json yang difilter per field; D02 mewajibkan indeks pencarian.
  fix: Simpan field filter dan keyset sebagai kolom bertipe dengan indeks sesuai query. Pertahankan snapshot immutable untuk field lain. Filter dan gabungkan tombstone sebelum menerapkan batas halaman.

- id: F34
  severity: low
  rule: IM9, IM17
  path: docs/modules/inventory/item-master/flow.md:73
  evidence: NEW. Tabel menolak Add FG ketika terdapat “an open QC lot”, tanpa syarat pecahan. README:77 dan BF-P11 (`data.md:154`) hanya menolak open QC lot dengan quantity pecahan. Lot terbuka berquantity 10 mempunyai dua hasil berbeda.
  fix: Selaraskan predicate guard. Nyatakan apakah lot terbuka berquantity bulat mengizinkan Add FG, lalu tambahkan acceptance case.

Coverage: Kelima dokumen item-master, ADR 0006, seluruh impact checklist sebagai coverage list, vocabulary product-context, AGENTS.md, CLAUDE.md, serta review r1–r3 diperiksa. Katalog backend/frontend, rules/data.md, schema-design, checklist auth/security, dan DESIGN bagian Screen Patterns diterapkan. SOP decisions dicocokkan dengan katalog. Aturan pengganti FG, paired-FG-stock, anchor-group, QC handover, dan Prodev dibaca. Bukti schema/FK, ledger, issuance, fragrance, Prodev adoption, recipe, stock condition, cache, sheet, form, katalog integrasi, dokumen stok, dan PO amend dicocokkan dengan sumber.

- Idempotency: not found — kontrak dan replay dokumen stok/QC diperiksa; implementasi baru belum tersedia.
- Race conditions: found — F30; item lock dan urutan lintas dokumen diperiksa.
- N+1: not found — pembacaan batch pada sumber yang dibuka diperiksa.
- A01 Access control / API1 / API5 / API7: not found — permission matrix, fragrance guard, dan Prodev diperiksa; tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — kriptografi tidak berubah.
- A05 Injection: not found — primitive tagged SQL dan filter katalog diperiksa.
- A06 Insecure design / API6: found — F30, F32.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F30, F32.
- A09 Logging and alerting: not found — activity log tercakup; alerting tidak berubah.
- A10 Exceptional conditions: found — F30, F34.
- API3 Object properties: not found — stripping supplier/price dan IM19 diperiksa.
- API4 Resource consumption: found — F33.
- API9 Inventory: not found — endpoint baru/removed dan pembaruan Postman tercantum.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga baru.

Limitations: Tidak mengubah file atau menjalankan tes, gate, migrasi, browser, maupun query database. Angka produksi dan empat key Q3 belum diverifikasi live. `RTK.md` dan index CodeGraph tidak tersedia; pemeriksaan memakai sumber langsung. Review menilai desain, bukan keberhasilan implementasi. HEAD akhir tetap `61165f766`; worktree bersih.


## Dispositions (author)

Closed by the reviewer: F13, F17, F22, F31.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F30 | medium | accepted | flow.md "Fractional obligation": one predicate covering PO create, amend, cancel, open QC lots, counts, handovers, and reversible QC issue events (settlement included); IM9 covers every PO line write; BF-P11 and Add FG use the predicate |
| F32 | high | accepted | Regression of the r1 design: `items.code` becomes unique over all items, Trash included (as `finish_goods.code` and `raw_materials.barcode` today); IM1a keeps the FG code immutable (`fg.service.ts:373`, `docs/integration/README.md:73`); AC14 |
| F33 | medium | accepted | Tombstones get typed `code`, `slug`, `name`, `deleted_at` columns with the live-catalog indexes; the reader filters and merges in keyset order before the page limit |
| F34 | low | accepted | One predicate: a whole quantity in an open document does not block Add FG; AC15 |
