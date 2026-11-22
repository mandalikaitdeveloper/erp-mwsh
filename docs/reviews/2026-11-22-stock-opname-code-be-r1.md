# Stock opname — CODE review track be r1

- Reviewed commit: `b391d6b759eee0b59037cdc2cfffeb6820298518` (`feature/stock-opname-gudang-be`, fork `a8445ff8f`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`, five slices in parallel
- Author: claude:sonnet worker (Orca)
- Diff: `/tmp/stock-opname/code-be-r1/review-b391d6b759eee0b59037cdc2cfffeb6820298518.diff`

## Slice S1

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan terbuka pada slice S1. Freeze guard, urutan lock, alokasi nomor, dan penghapusan import sesuai bukti serta aturan yang diperiksa.

Findings:
- None.

Coverage: `stock-ledger.ts:1-438`; `stock-document-number.ts:1-27`; `reject.service.ts:1-150, 236-269, 291-331`; `receipt.service.ts:1-130, 275-485`; `warehouse.service.ts:1-150, 214-241, 285-299`; `warehouse.route.ts:1-77`; `queue.ts:1-34`; `worker.ts:1-131`; FG `stock.route.ts:1-32`; RM `stock.route.ts:1-23`. Saya juga meninjau hunk terkait pada diff tersimpan, bukti keamanan, aturan, dan konteks test yang relevan. Berkas import yang dihapus hanya diperiksa melalui diff.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya tidak memverifikasi ulang hasil tes yang tercatat di bukti keamanan.

## Slice S2

Verdict: REVISE  
Summary: [Certain] Ada tiga temuan medium: pembaruan toleransi memiliki race dengan perubahan status gudang, replay persetujuan melewati pemeriksaan izin terbaru, dan CSV tidak dapat membedakan beberapa bahan baku tanpa barcode. Satu temuan low membuat filter hasil mengabaikan urutan yang diminta.

Findings:
- id: F1
  severity: medium
  rule: D14, BR24
  path: apps/api/src/modules/application/warehouse/stock-opname/tolerance/tolerance.service.ts:15
  evidence: Layanan membaca `stock_role` dan `deleted_at`, lalu memperbarui gudang tanpa transaksi atau lock (baris 15–21). Jika perubahan peran gudang ke `QC_INCOMING` selesai di antara operasi itu, pembaruan toleransi tetap berhasil pada gudang QC.
  fix: Kunci baris gudang dengan `FOR UPDATE` dalam transaksi, baca ulang peran dan status hapus setelah lock, lalu perbarui dengan transaksi yang sama.

- id: F2
  severity: medium
  rule: S14
  path: apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:87
  evidence: Cabang replay mengembalikan hasil pada baris 87–90 sebelum `currentAuthority` dan `assertApprover` dipanggil pada baris 92. Skenario: token approver masih memuat izin, izin di Role sudah dicabut, lalu aktor mengirim ulang key persetujuan yang sama; layanan tetap mengembalikan detail opname.
  fix: Periksa otoritas terkini dan status PJ sebelum mengembalikan replay persetujuan.

- id: F3
  severity: medium
  rule: BR11, AC16
  path: apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:136
  evidence: `loadItemIdentities` mengubah barcode RM null menjadi string kosong (`stock-opname.shared.ts:208`), lalu preview memetakan item dengan kunci `entity_type|code` (baris 136–138). Jika dua RM tidak memiliki barcode, baris template keduanya berkode kosong dan peta menimpa satu item; unggahan tidak dapat menghitung keduanya secara terpisah.
  fix: Beri setiap baris CSV identitas unik, seperti `item_id`, dan gunakan identitas itu saat preview mencocokkan item.

- id: F4
  severity: low
  rule: D10
  path: apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts:212
  evidence: `listItemsInMemory` selalu mengurutkan berdasarkan `difference_pct` pada baris 212–214. Permintaan `outside_only: true` dengan `sortBy: "code"` tetap diurutkan berdasarkan persentase, padahal query mendukung urutan kode.
  fix: Terapkan `query.sortBy` pada pengurutan dalam memori dan tambahkan tie-breaker unik agar urutan halaman stabil.

Coverage: `stock-opname.shared.ts` 1–237; `plan/plan.service.ts` 1–260; `plan/plan.schema.ts` 1; `count/count.service.ts` 1–197; `count/count.schema.ts` 1; `count/count-csv.utils.ts` 1–64; `decision/decision.service.ts` 1–164; `decision/decision.schema.ts` 1; `tolerance/tolerance.service.ts` 1–28; `tolerance/tolerance.schema.ts` 1–2.  
Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Pemeriksaan caller dan cakupan endpoint mengandalkan konteks modul serta bukti security tersimpan.

## Slice S3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka pada slice route dan controller yang ditinjau. Otorisasi, validasi, scope, logging, dan penanganan replay didukung oleh tes route yang tersedia.

Findings: none

Coverage: `stock-opname.route.ts:1-15`; `plan/plan.route.ts:1-58`; `plan/plan.controller.ts:1-49`; `count/count.route.ts:1-58`; `count/count.controller.ts:1-49`; `decision/decision.route.ts:1-45`; `decision/decision.controller.ts:1-47`; `tolerance/tolerance.route.ts:1-20`; `tolerance/tolerance.controller.ts:1-17`; `stock.routes.test.ts` FG:1-223; `stock.routes.test.ts` RM:1-220.

Limitations: Tes, gate, dan security scan tidak dijalankan sesuai instruksi. Saya membaca security evidence yang tersedia.

## Slice S4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Satu temuan low: test slug kedua bergantung pada data yang dibuat test pertama.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/test/warehouse/warehouse.slug.test.ts:22-25
  evidence: Test kedua mengharapkan `stock-opname-3`, tetapi tidak membuat slug `stock-opname-2`. Slug itu hanya dibuat test pertama pada baris 16-19. Jika test kedua dijalankan sendiri, prasyaratnya tidak tersedia.
  fix: Buat slug `stock-opname-2` di dalam test kedua sebelum memanggil `create`, lalu bersihkan fixture tersebut.

Coverage: `stock-ledger.opname-freeze.test.ts` 1-167; `stock-document-number.test.ts` 1-54; `receipt.service.test.ts` 1-465; `handover.opname-freeze.test.ts` 1-72; `setup.ts` 1-208; `warehouse.opname-guard.test.ts` 1-61; `warehouse.slug.test.ts` 1-27; `warehouse.routes.test.ts` 1-289; `warehouse.schema.test.ts` 1-94; `integration-managed.test.ts` 1-199.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Pemeriksaan implementasi di luar slice terbatas pada caller reversal receipt untuk mengonfirmasi guard dan urutan lock.

## Slice S5

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka pada slice test S5. Test memakai database nyata dan mencakup idempotensi, race, lock order, otorisasi, jalur error, serta AC40.

Findings:
- none

Coverage: `count.races.test.ts` 1–130; `count.service.test.ts` 1–393; `decision.races.test.ts` 1–127; `decision.service.test.ts` 1–361; `fixtures.ts` 1–91; `plan.service.test.ts` 1–365; `rate-limit.mount.test.ts` 1–45; `reset.test.ts` 1–28; `stock-opname.routes.test.ts` 1–374; `tolerance.service.test.ts` 1–45.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Pemeriksaan mencakup berkas slice, baris plan yang ditentukan, diff, dokumentasi BR10/AC40 dan lock order, serta bukti security yang tersedia.

## Dispositions

- S2 F1 (medium): accepted. `tolerance.service.ts:15-21` reads the role and then updates without a transaction or a row lock. Fix: one transaction, Warehouse row `FOR UPDATE`, re-read `stock_role` and `deleted_at`, then update.
- S2 F2 (medium): accepted. The approve replay answers before `currentAuthority` (`decision.service.ts:87-92`). Fix: check the current authority and the PJ rule before the replay answer; test the revoked-key replay → 403.
- S2 F3 (medium): accepted. The RM code is `barcode ?? ""` (`stock-opname.shared.ts:208`); `raw_materials.barcode` is nullable (`schema.prisma:887`). Two RM without a barcode collide in the preview map. Fix: the template adds an `item_id` column; the preview matches by `item_id`, and by `entity_type` + `code` only for a row without it; an RM without a barcode shows its name and an empty code. `api.md` → Count CSV is updated in T23.
- S2 F4 (low): accepted. In-memory sort honours `sortBy` with a unique tie-breaker.
- S4 F1 (low): accepted. The second slug test creates its own `stock-opname-2` fixture.
- Evidence file line `Status: CLOSED` → `Status: PASS` (orchestrator spec error).

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| S1 lib and cross-module | r1 APPROVED | `b391d6b75` | to be checked in r2 if touched |
| S2 services | r1 REVISE | `b391d6b75` | fix dispatch |
| S3 routes | r1 APPROVED | `b391d6b75` | to be checked in r2 if touched |
| S4 tests | r1 APPROVED (1 low) | `b391d6b75` | fix dispatch |
| S5 tests | r1 APPROVED | `b391d6b75` | to be checked in r2 if touched |

Candidate lessons: none new. S2 F3 is a data edge (nullable identity) the design did not name; recorded here.
