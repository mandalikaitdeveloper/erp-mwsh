# RM Work Order rate lock — PLAN review round 1

- Source-code base commit: `6fa774bac343dfd830dea8db391f88912dba7d70`
- Reviewed documents: untracked snapshots, not part of the base commit
- Spec: `docs/superpowers/specs/2026-10-11-rm-work-order-rate-lock-design.md`
- Spec SHA256: `ea87e25309eb3aae432ca48164a21f37f952399dbf91bf7a3559098e1ffd8933`
- Plan: `docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md`
- Plan SHA256: `c11765aababb38316e92b0b461e023759280877dfc819cc17f65ec3d9d8531c2`
- Author: Claude Code
- Reviewer: Codex CLI, `gpt-6.1-sol`, new ephemeral session with `--sandbox read-only`
- Reviewer session: `01a12bda-0405-7a82-8fd8-9ad1d6e58123`
- Review date: 2026-10-11

## Full reviewer response

Verdict: REVISE

Ringkasan: [Certain] Review substansi PLAN ronde 1 selesai terhadap kode base `6fa774bac343dfd830dea8db391f88912dba7d70`. Ada masalah lifecycle lock, pemilihan snapshot, dependensi print, fallback, serta isolasi fixture dan kelengkapan verifikasi. Dokumen belum masuk commit; verdict ini berlaku untuk snapshot yang diverifikasi.

Findings:

- id: F1
  severity: high
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:164
  evidence: Fixture menjalankan UPDATE seluruh WO APPROVED tanpa pembatas ownership, lalu menghapus seluruh histori bertanggal 2030 (:176). Test empty-history juga memakai `deleteMany({})` (:330). WO milik fixture lain dapat berubah atau penghapusan gagal karena FK RESTRICT. Assertion `before-any` (:192) juga salah bila sudah ada snapshot 2026: approval Februari 2030 akan mendapat snapshot tersebut, bukan null. Preload base mereset banyak tabel tetapi tidak menghapus exchange-rate history (`apps/api/src/test/setup.ts:11`); plan tidak menyediakan backup/restore.
  fix: Jalankan kasus global backfill/empty-history dalam database disposable atau transaksi rollback yang benar-benar terisolasi. Tetapkan histori awal secara deterministik, cleanup berdasarkan ID milik test, gunakan `finally`, dan catat backup/restore serta pelepasan slot DB/Redis.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:351
  evidence: Approval dan backfill (:137) hanya mengecek `jpy_sell IS NOT NULL`, sedangkan kontrak baru mewajibkan keempat rate positif (:258). Row tersimpan dengan USD=0 dan JPY=108 lolos pemilihan dan dikunci; mapper (:423) mengirimnya ke `ResponsePurchaseRmCandidateBucketSchema.array().parse`, sehingga seluruh response list gagal. Schema/migrasi base tidak memiliki CHECK positivity; `getLatest` juga belum memberi jaminan tersebut.
  fix: Samakan definisi snapshot valid antara approval, backfill, mapper, dan kontrak: seluruh rate harus positif. Lewati snapshot invalid menuju snapshot valid sebelumnya; jika tidak ada, gunakan fallback null. Tambahkan kasus latest-invalid/older-valid dan seluruh histori invalid.

- id: F3
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:423
  evidence: Mapper mengecek keberadaan relation saja, tanpa status APPROVED. Base `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:244` mengembalikan WO APPROVED ke DRAFT ketika kuantitas berubah, melalui update row yang sama. Rencana tidak membersihkan FK pada jalur ini. Skenario approve dengan snapshot A → ubah kuantitas → list menghasilkan DRAFT dengan `locked_rate=A`, bertentangan dengan spec :78 yang mewajibkan null untuk DRAFT.
  fix: Tangani jalur perubahan kuantitas: bersihkan FK ketika approval dibatalkan, dan guard mapper berdasarkan status. Tambahkan test approve A → edit kuantitas → DRAFT/null → approve ulang dengan snapshot B.

- id: F4
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:638
  evidence: Gating diubah hanya pada list. Wrapper base `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx:32` tetap mengaktifkan query live untuk setiap foreign row; tombol Cetak (:64) menunggu `rateQuery.isLoading`. Semua row USD terkunci pun tetap meminta kurs live dan print tertahan saat request berlangsung. Test renderer tanpa live snapshot (:787) tidak mencakup wrapper ini.
  fix: Tambahkan perubahan `candidates-card.tsx`: query live dan loading tombol mengikuti kebutuhan row yang belum terkunci. Verifikasi melalui card bahwa semua foreign row terkunci dapat dicetak tanpa request live; mixed rows tetap mengambil live rate.

- id: F5
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:586
  evidence: Spec :105 mewajibkan label `kurs live (belum terkunci)` untuk APPROVED tanpa snapshot. Helper rencana hanya menghasilkan `kurs live <tanggal>`; list, panel, dan print menggunakannya tanpa membedakan DRAFT dari APPROVED/null. Approval saat histori kosong lalu kurs tersedia akan terlihat memakai label live biasa, tanpa penjelasan bahwa approval tersebut belum memiliki lock.
  fix: Bawa konteks APPROVED/null ke label per row pada ketiga surface. Tambahkan assertion fallback dengan live tersedia maupun belum tersedia.

- id: F6
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:850
  evidence: Ini gap rencana bukti, bukan kegagalan gate yang sudah diamati. Step security menetapkan `Findings 0, Status PASS` sebelum hasil review tersedia. Daftar final gate (:854) tidak menjalankan build; pre-push base hanya menjalankan `gate`, yang juga tidak mencakup build. Step review (:852) hanya menyebut dua service dan feature FE, tanpa review seluruh perubahan termasuk migration, shared contract, dan test sebagaimana `docs/ai-development-flow.md:374`.
  fix: Jadikan findings/status hasil review nyata, dengan disposition dan re-review bila perlu. Tambahkan build API/web, whole-branch review oleh reviewer yang tidak membangun perubahan, serta pemeriksaan CI setelah PR. Catat bukti unavailable sebagai pending, bukan PASS.

- id: F7
  severity: low
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:591
  evidence: Rencana meminta existing tests tetap pass, tetapi summary baru selalu menambah `rateSources` dan `needsLiveRate`. Base `apps/web/src/test/purchase/po/candidates/candidates.totals.test.ts:69` memakai `toEqual` persis untuk empty list tanpa dua field tersebut. Implementasi rencana membuat assertion ini gagal.
  fix: Perbarui expectation empty list menjadi termasuk `rateSources: []` dan `needsLiveRate: false`.

Coverage: Kedua snapshot dibaca penuh; hash cocok dengan nilai coordinator dan dokumen asli. Diperiksa schema/FK/index/backfill, approval transaction dan kontrak 400/404/409, route/service RBAC, audit log, snapshot writer/reader, reset dan perubahan kuantitas, invalidation serta pemilihan ulang detail berdasarkan slug, helper/totals/list/detail/print/card, fixture service/routes/migration, preload, hooks Git, dan script gate. Checklist penuh seluruh skill review/security/type-safety/RBAC yang diminta, `backend-database`, `writing-plans`, serta AGENTS/CLAUDE/workflow/product/backend/frontend/testing conventions dibaca dan diterapkan.

Limitations: Commit target tidak memuat kedua dokumen; formal commit binding belum ada. Review mengikat spec SHA256 `ea87e25309eb3aae432ca48164a21f37f952399dbf91bf7a3559098e1ffd8933` dan plan SHA256 `c11765aababb38316e92b0b461e023759280877dfc819cc17f65ec3d9d8531c2`, bukan approval dokumen pada commit tersebut. Tidak menjalankan test, gate, browser, migrasi, atau aksi GitHub; tidak mengubah file. `RTK.md` dan `docs/DESIGN.md` tidak ditemukan. Temuan berasal dari inspeksi statis; keberadaan data invalid atau fixture tertentu pada DB aktual tidak diperiksa.

## Coordinator verification and disposition

The coordinator applied `receiving-code-review` by checking each finding against the frozen documents and source at the base commit. Findings are accepted as plan defects; remediation remains with the author. This task did not authorize implementation or document rewrites.

| Finding | Disposition | Verified basis |
| --- | --- | --- |
| F1 | Accepted; remediation pending | Plan backfill SQL has no fixture ownership predicate; empty-history test deletes all history; existing preload does not clear exchange-rate history. A pre-2030 snapshot invalidates the expected null result. |
| F2 | Accepted; remediation pending | Plan selects by non-null JPY only, while the new response schema requires four positive rates. Mapper parses the entire bucket array. |
| F3 | Accepted; remediation pending | Base `rm-forecast.service.ts:244-250` changes the existing row to DRAFT on quantity edits; plan omits clearing the new FK and status gating in its mapper. |
| F4 | Accepted; remediation pending | Base `candidates-card.tsx:32-33,64` fetches live rates and blocks print loading for any foreign currency. Plan changes the list and print renderer but omits this wrapper. |
| F5 | Accepted; remediation pending | Spec requires an explicit not-locked label for APPROVED/null. Plan helper only differentiates locked/live. |
| F6 | Accepted; remediation pending | Plan pre-fills security success, omits build from final gates, and does not prescribe a complete independent branch review or CI inspection. |
| F7 | Accepted; remediation pending | Base empty-list test asserts the exact old object; the proposed summary adds two fields. |

The source spec and plan hashes were unchanged at final inspection. Neither document was committed. Commit the revised documents before requesting formal commit-bound approval. No test, gate, browser, migration, GitHub message, or production-source change was performed; the coordinator added only this review report.


## Author remediation (plan + spec revised, 2026-10-11)

All seven findings verified against base `6fa774ba` and accepted. Plan (`docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md`) and spec updated in place; both still untracked until the contract commit (Task 2 Step 6), because hook bypass is unavailable in this environment.

- F1 — fixed. Backfill test and the empty-history approval test run inside `prisma.$transaction` and roll back via a sentinel; fixtures use `fetched_at` in 2090 and `approved_at` 1990 so expectations hold regardless of real snapshots; every history row is deleted by id in `finally`; no `deleteMany({})` outside a rolled-back transaction. Global constraint added.
- F2 — fixed. One `VALID_SNAPSHOT_WHERE` (all four rates > 0) exported from `rm-work-order.shared.ts`, same predicate in the migration backfill, and a defensive `isValidSnapshot` guard in the list mapper; tests cover latest-invalid → older-valid, all-invalid → null, and an APPROVED row pointing at a zero-rate snapshot mapping to null.
- F3 — fixed. `rm-forecast.service.ts` save path clears `exchange_rate_history_id` when it demotes APPROVED → DRAFT; mapper guards on `status === "APPROVED"`; test approve(A) → edit quantity → DRAFT/null → approve(B).
- F4 — fixed. `candidatesNeedLiveRate(rows)` helper gates the live-rate query and the Cetak / PDF `disabled` state in `candidates-card.tsx` (and the list / dialog); card test asserts the button is enabled and `/master/exchange-rates` is not fetched when every foreign row is locked.
- F5 — fixed. `CandidateRateSource` gains `live-unlocked`; `formatRateSourceLabel` renders `kurs live (belum terkunci) <tanggal>`; tests in list, totals and print.
- F6 — fixed. Task 9 now runs both security reviews and both code reviews on `git diff main...HEAD` before writing evidence; Findings/Status recorded from actual results; `bun run build` for api and web added to the gates; CI run inspected via REST and reported honestly (billing-blocked as of today).
- F7 — fixed. Empty-list assertion updated to include `rateSources: []` and `needsLiveRate: false`.

Round 2 of the plan review is requested before execution.
