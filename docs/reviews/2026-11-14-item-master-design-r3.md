# Item master — DESIGN review r3

- Reviewed commit: `5bcaa4005`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Raw output: `/tmp/item-master/design-r3.out`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review DESIGN commit `5bcaa4005`: 10 temuan r2 closed; F13, F17, dan F22 masih open. Dua temuan baru: aktivasi FG terhadap kewajiban pecahan dan referensi precondition yang keliru.

Findings:

- id: F2
  severity: high
  rule: D01, D03, D13
  path: docs/modules/inventory/item-master/data.md:85
  evidence: CLOSED. Urutan sekarang mengisi role, melepas FK master dan rantai QC, meremap child, lalu memasang serta memvalidasi FK. Checklist:89 sudah membedakan composite FK dari sync log.
  fix: -

- id: F5
  severity: medium
  rule: D07, H06, IM18, IM21
  path: docs/modules/inventory/item-master/README.md:89
  evidence: CLOSED. IM21 menetapkan namespace serta urutan lookup. BF-P9 memblokir benturan canonical slug dengan legacy alias item lain. Kesalahan referensi AC12 dilaporkan sebagai F31.
  fix: -

- id: F13
  severity: high
  rule: S05, IM19
  path: docs/modules/inventory/item-master/README.md:87
  evidence: STILL OPEN. Guard fragrance hanya berlaku saat role RM aktif. `flow.md:78` mempertahankan child setelah role dihapus. Actor dengan FG write, RM write, dan RM delete, tanpa akses fragrance, dapat menghapus role RM, mengubah nama melalui FG, lalu mengaktifkan kembali RM. Pilih item tanpa resep, PO, atau QC agar guard removal lolos. Supplier fragrance tetap terhubung. Guard existing memeriksa hubungan supplier tersebut (`apps/api/src/modules/application/inventory/rm/rm.service.ts:44–49`), tanpa predicate role aktif.
  fix: Terapkan guard berdasarkan hubungan fragrance yang masih tersimpan. Lindungi juga removal dan reaktivasi RM agar rangkaian operasi tersebut tidak melewati IM19.

- id: F16
  severity: medium
  rule: IM13, H06
  path: docs/modules/inventory/item-master/flow.md:112
  evidence: CLOSED. History engine, safety, dan Riwayat Pemakaian kini memakai own issuance ditambah konsumsi BOM FG lain. Self recipe diabaikan. Ini mengatasi early return tanpa recipe pada `rm-forecast.bom.shared.ts:33`.
  fix: -

- id: F17
  severity: high
  rule: H04, H06, IM22
  path: docs/modules/inventory/item-master/data.md:58
  evidence: STILL OPEN. Tombstone hanya menyimpan FG id, code, dan deleted_at. Kontrak wajib memuat slug, name, gender, status, serta atribut lain (`packages/shared/src/integration/catalog/fg/fg.schema.ts:5–8`). Clean menghapus item, role, dan legacy refs tanpa archive (`data.md:126`); archive retention juga dipurge. FG yang dibuat setelah cutover tidak tersedia di tabel lama. Tombstone kemudian tidak dapat mempertahankan identitas publik dan nilai baseline yang diwajibkan `api.md:75`.
  fix: Simpan snapshot katalog lengkap yang bertahan setelah clean dan purge archive. Gunakan snapshot tersebut untuk projection, filter, serta pagination incremental dengan wire shape tetap.

- id: F19
  severity: medium
  rule: IM17, H06
  path: docs/modules/inventory/item-master/data.md:185
  evidence: CLOSED. RC2 sekarang memakai item live yang di-join dengan role aktif. KA-0.4MM tidak dikurangi lagi dari hitungan live FG.
  fix: -

- id: F21
  severity: medium
  rule: FD05, J02, IM20
  path: docs/modules/inventory/item-master/flow.md:120
  evidence: CLOSED. Job membandingkan role sebelum dan sesudah mutation. Role hilang mendapat delete; role aktif mendapat upsert. Rekey kedua sheet saat release sudah ditetapkan.
  fix: -

- id: F22
  severity: high
  rule: S01, IM5, IM12
  path: docs/modules/inventory/item-master/data.md:151
  evidence: STILL OPEN. Runtime adoption dan Add RM sudah dibatasi, tetapi backfill belum menjamin member Prodev OPEN tetap FG-only. Legacy adoption tidak menolak paired RM (`apps/api/src/modules/application/prodev/projection/projection.service.ts:367–393`). Pasangan tersebut menjadi dua role aktif melalui merge matrix:161–162 dan dapat lolos BF-P1–P9. Finish lalu mengubah status RM dengan pengecualian permission yang mengasumsikan FG-only (`flow.md:25`).
  fix: Tambahkan precondition hasil mapping: setiap member Prodev OPEN wajib FG-only. Hentikan release bila gagal; tegaskan pemeriksaan invariant tersebut sebelum finish.

- id: F23
  severity: medium
  rule: FU10, DS-F04
  path: docs/modules/inventory/item-master/README.md:152
  evidence: CLOSED; penolakan diterima. Sembilan field produk dan beberapa group sudah ada (`apps/web/src/features/inventory/fg/components/form/fg-form-fields.tsx:37–115`, `create.tsx:83–96`). Desain tidak menambah field; role kedua memakai row action. Penyimpangan lama sudah dicatat sebagai pekerjaan terpisah, sesuai batas perubahan AGENTS.md.
  fix: -

- id: F26
  severity: low
  rule: IM9, DS-F04, Q6
  path: docs/plans/2026-11-14-item-master-impact-checklist.md:250
  evidence: CLOSED. Whole-number check mencakup setiap item dengan FG aktif. Baris:445 memakai row action; :448 menetapkan category lookup tanpa editor.
  fix: -

- id: F27
  severity: high
  rule: D13, IM9, IM10, IM17
  path: docs/modules/inventory/item-master/data.md:151
  evidence: CLOSED untuk invariant hasil backfill r2. BF-P8 memeriksa quantity stock/issuance berdasarkan role hasil mapping dan kepemilikan HOLD. Pembulatan otomatis dilarang.
  fix: -

- id: F28
  severity: medium
  rule: H04, H06, IM8, IM10
  path: docs/modules/inventory/item-master/api.md:15
  evidence: CLOSED. Projection GOOD/HOLD/REJECT, physical total, dan available sudah ditentukan. Kontrak FG mendapat hold_qty; UI:84 dan AC13 mencakup kolom serta pencegahan salah klasifikasi.
  fix: -

- id: F29
  severity: medium
  rule: D12–D14, IM7
  path: docs/modules/inventory/item-master/flow.md:75
  evidence: CLOSED. Removal FG ditolak untuk komitmen PO tujuan FG serta QC/handover FG terbuka. Creation dokumen memerlukan role aktif setelah item lock (:78).
  fix: -

- id: F30
  severity: medium
  rule: D14, S12, IM9
  path: docs/modules/inventory/item-master/flow.md:73
  evidence: NEW. Add FG hanya memeriksa stock dan issuance pecahan. RM dengan PO terbuka 2,5, tanpa stock/issuance, lolos aktivasi. Receive kemudian harus memposting HOLD 2,5 dan ditolak IM9. PO quantity saat ini Decimal (`apps/api/prisma/schema.prisma:1548`); aturan whole QC lama mengikuti destination_kind, bukan role item. Pinjaman QC pecahan juga dapat tertahan ketika dikembalikan (`qc/issue/issue.service.ts:465–477`).
  fix: Definisikan pemeriksaan kewajiban pecahan terbuka pada aktivasi FG dan backfill. Validasi quantity dokumen baru berdasarkan FG role. Cakup race dengan PO/QC writer.

- id: F31
  severity: low
  rule: IM17, AC12
  path: docs/modules/inventory/item-master/README.md:118
  evidence: NEW. AC12 meminta contoh benturan alias berhenti pada BF-P6. Canonical slug contoh tetap berbeda; pelanggarannya BF-P9 (`data.md:152`). Diagram release juga masih menyebut BF-P1..P7 (`flow.md:48`).
  fix: Ubah AC12 menjadi BF-P9. Sertakan seluruh precondition pada diagram release.

Coverage: Kelima dokumen item-master, ADR 0006, seluruh impact checklist sebagai coverage list, vocabulary product-context, review/disposisi r2, AGENTS.md, dan CLAUDE.md diperiksa. Katalog backend/frontend, D rules, schema-design, serta DESIGN bagian Screen Patterns diterapkan. Klaim schema, FK, ledger, issuance, supplier guard, Prodev, forecast RM, QC handover, integration catalog, cache, sheet, dan form dicocokkan dengan sumber. Aturan FG P1–P15/F1–F3, PS1–PS8, anchor BR5/BR8 beserta dependensinya, QC BR1–BR8, dan Prodev BR12 diperiksa.

- Idempotency: not found — kontrak ledger, issuance, dan QC diperiksa; implementasi baru belum tersedia.
- Race conditions: found — F30; protokol item lock dan document lock diperiksa.
- N+1: not found — pembacaan planning, projection, dan sheet memakai batch; implementasi baru belum tersedia.
- A01 Access control / API1 / API5 / API7: found — F13, F22. Tenant n/a sesuai S09; tidak ada URL fetch baru.
- A02 Misconfiguration / API8: n/a — konfigurasi tidak berubah.
- A03 Supply chain: n/a — tidak ada dependency baru.
- A04 Cryptography: n/a — kriptografi tidak berubah.
- A05 Injection: not found — reuse tagged SQL diperiksa; SQL migrasi baru belum tersedia.
- A06 Insecure design / API6: found — F13, F22, F30.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F17, F22, F30.
- A09 Logging and alerting: not found — activity log tercantum pada flow dan checklist; alerting tidak berubah.
- A10 Exceptional conditions: found — F30; dokumen valid dapat tertahan setelah aktivasi FG.
- API3 Object properties: found — F13.
- API4 Resource consumption: not found — pagination dan batch existing diperiksa; batas kontrak baru belum tersedia.
- API9 Inventory: found — F17; perubahan Postman sudah tercantum.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga baru.

Limitations: Tidak mengubah file atau menjalankan tes, gate, migrasi, browser, maupun query database. Skenario temuan berasal dari desain dan kode; keberadaannya pada produksi belum diperiksa. Angka produksi dan empat key Q3 belum diverifikasi live. `RTK.md` dan index `.codegraph/` tidak tersedia; pemeriksaan memakai sumber langsung. HEAD akhir tetap `5bcaa4005`; worktree bersih.
## Dispositions (author)

Closed by the reviewer: F2, F5, F16, F19, F21, F23 (rejection accepted), F26, F27, F28, F29.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F13 | high | accepted | IM19: the fragrance write guard keys on a stored fragrance supplier link, not on an active RM role; RM role removal and re-activation are guarded too; AB15 |
| F17 | high | accepted | `item_catalog_tombstones` stores an immutable `Json` catalog snapshot (all catalog FG fields); the adapter serves tombstones with the live row shape, filters, and pagination; KA-0.4MM snapshot from `finish_goods` at backfill |
| F22 | high | accepted | BF-P10: every OPEN Prodev member is FG-only after the mapping; finish re-checks under the item lock |
| F30 | medium | accepted | IM9 extended to new PO lines and QC quantities; Add FG refused with fractional open PO, QC lot, or QC issue; BF-P11; checklist IM-PO-W04, IM-QC-W04 |
| F31 | low | accepted | AC12 → BF-P9; release diagram lists BF-P1..BF-P11 |
