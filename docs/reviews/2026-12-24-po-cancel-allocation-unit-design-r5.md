# DESIGN review r5 — PO cancel allocation unit fix

- Reviewed SHA: e8a9f73a5d (delta from 57ed383500)
- Reviewer: codex:gpt-6.2-sol (CLI, CODEX_HOME=~/.codex), effort high, read-only detached checkout; tree clean before and after
- Author: claude:opus-5-5 (Orca worker)

## Slice D1

Verdict: REVISE  
Summary: [Certain] RB1 menghasilkan nilai tersimpan yang benar pada tiga kasus r25 dan pada penutupan tanpa alokasi yang tertutup penuh. DD3 masih keliru menjelaskan kapan dialog lama mengirim request. Prosedur DD5 belum menjelaskan cara mengulang verifikasi setelah nama migrasi berubah.

Findings:

- id: D1-R5-F1  
  severity: medium  
  rule: DD3, BR16, AB10, H06  
  path: docs/modules/purchase/po-cancel-allocation-unit/api.md:150  
  evidence: Dokumen menyebut dialog lama mengirim entri alokasi bernilai 0 dan mendapat 400 dari API. `cancel-dialog.tsx:163–177` menjalankan `RequestPurchaseOrderSchema.parse` sebelum `cancel.mutate`. Schema menolak 0 karena minimumnya 0,01 (`po.schema.ts:27–28,147–155`). Dialog menampilkan galat `root` lokal dan tidak mengirim request. Pada penutupan AC8, dialog lama benar-benar mengirim `cancel_qty: 2`, satu entri alokasi `min(100, 2) = 2`, dan `manual_cancel_qty: 2 − 2 = 0`, tanpa marker. Body itu lolos parse lokal dan mendapat 422 dari API baru.  
  fix: Selaraskan `api.md`, AB10, dan `flow.md`. Catat bahwa entri 0 memblokir submit lokal dan bahwa request HTTP langsung dengan entri 0 mendapat 400. Gunakan body penutupan AC8 untuk membuktikan 422 `root`. Pertahankan kontrol 200 untuk dialog lama tanpa alokasi dan kontrol API untuk split kosong tanpa marker.

- id: D1-R5-F2  
  severity: medium  
  rule: DD5, BR12, L138  
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:195  
  evidence: Runbook melarang rename setelah deploy dan meminta pemeriksaan checksum T5 diulang setelah rename. T5 sudah menjalankan `migrate deploy` pada database dev dan test trek (`docs/plans/2026-12-24-po-cancel-allocation-unit.md:83`). Jika staging mendapat migrasi lebih baru setelah T5, database itu masih mencatat nama D9 lama. Deploy dengan nama baru mencoba menjalankan `ADD COLUMN cancelled_line_qty` lagi dan gagal karena kolomnya sudah ada.  
  fix: Batasi larangan rename pada migrasi yang sudah dirilis ke database persisten. Ulangi deploy dan pemeriksaan checksum T5 pada database disposable yang baru atau salinan sebelum D9. Gunakan nama final untuk T13, rehearsal, dan recovery.

Coverage: Saya memeriksa lima dokumen D1, BR1–BR16, AC1–AC36, AB1–AB10, Coverage, Clarifications, delta r5, seluruh slice r4, DD1–DD10, dan bagian D9 dari sumber Recommendation. Saya mencocokkan pembaca dan penulis kedua kolom, body dialog lama, kontrak API, urutan permission dan versi, backfill, repair, audit, serta urutan deploy. Untuk pasangan `(cancelled_line_qty, cancelled_qty)`, hasil tiga kasus r25 adalah `[(0.01, 0.03), (0, 0), (0, 0)]`, `[(0.01, 0.02), (0, 0), (0, 0)]`, dan `[(0.01, 0.01), (0, 0.01), (0, 0), (0, 0)]`. Reservasi tersisa masing-masing 0,17, 0,10, dan 0,08 kg. Untuk baris 0,03 unit pada rasio 10 kg/unit dengan alokasi 0,20 dan 0,10 kg serta penerimaan 0,02 unit, penutupan 0,01 unit berada di bawah kapasitas alokasi pertama sebesar 0,02 unit. Tidak ada alokasi yang tertutup penuh. Nilai tersimpan adalah `[(0.01, 0.10), (0, 0)]`, pembatalan baris 0,01 unit, dan reservasi tersisa 0,20 kg.

Limitations: Review statis atas checkout dan delta yang diberikan. Saya menjalankan `bun run team:whoami`. Skrip itu memanggil Git secara internal dan gagal mengakses `origin/staging`, sehingga instruksi tanpa Git terlanggar secara tidak langsung. Tidak ada file yang saya ubah. Tes, gate, dan rehearsal tidak dijalankan. SQL D9 final dan dump produksi belum tersedia untuk verifikasi deploy.
## Dispositions (orchestrator, 2026-12-25)

Rule: every finding is ACCEPTED. Duplicates share one fix. No new business rule.
Directions labels: DE1–DE5

Directions:
- DE1 Allocation entries are not strict (P2-R5-F1): `allocations[]` entries use a plain `z.object()` (`po.schema.ts:412-424`), so
  an extra key is stripped, not refused. T5 asserts that the parsed entry has no `active_line_qty` key (stripped) and keeps the
  refusal assertion only for the strict item object. Do not make the allocation entry strict (H06, L034).
- DE2 Real old-dialog bodies (D1-R5-F1, P1-R5-F3): the old dialog runs `RequestPurchaseOrderSchema.parse` before `cancel.mutate`
  (`cancel-dialog.tsx:163-177`); an entry of 0 fails the 0.01 minimum in the browser and sends no request. Remove every "HTTP
  400 from the old dialog" claim. Recompute AC7(3) and AC8 for an old tab from the real code: AC8 sends `cancel_qty: 2` with one
  allocation entry `min(100, 2) = 2` and no marker → 422 stale message; AC7(3) is refused in the browser (no PATCH).
- DE3 Rename after a track deploy (D1-R5-F2, P1-R5-F2): a rename is allowed only before the first staging deploy. When a rename
  happens after T5 deployed to the track databases, the orchestrator recreates the track dev and test databases empty and
  redeploys; T5 then records the checksum under the new name. Write this in N2 and the runbook; never run the renamed folder on
  a database that holds the old name.
- DE4 Evidence lines (P1-R5-F1, P2-R5-F2): T26 compares only the newest `Re-review:` line of each evidence file with the
  integration head; older lines are history and never trigger an update.
- DE5 Check order proof (P1-R5-F4): T9 adds the cases that pin `flow.md:228-231`: an allocated body without the marker on an old
  IMPORT PO answers the BR15 404 (not 422), and the same body with a stale version answers the version error first. Fix every
  low too.
- PS Rerun the sweep.
