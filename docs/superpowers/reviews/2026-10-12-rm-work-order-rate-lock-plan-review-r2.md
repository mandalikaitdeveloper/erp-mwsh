# RM Work Order rate lock — PLAN review round 2

- Source-code base commit: `6fa774bac343dfd830dea8db391f88912dba7d70`
- Reviewed documents: untracked snapshots, not part of the base commit
- Spec: `docs/superpowers/specs/2026-10-11-rm-work-order-rate-lock-design.md`
- Spec SHA256: `72597444f59a1b6c6f9a496d4cfc444fe36d3d181204e1af165263036a82ce06`
- Plan: `docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md`
- Plan SHA256: `086943ff7d12e7026b1c92d527750566d00f5aa01747d6141aa08595067a99e2`
- Author: Claude Code
- Reviewer: Codex CLI, `gpt-6.1-sol`, new ephemeral session with `--sandbox read-only`
- Reviewer session: `01a12beb-ca57-7cc1-abde-84326b4dc223`
- Review date: 2026-10-12 (Asia/Jakarta)
- Previous review: `docs/superpowers/reviews/2026-10-11-rm-work-order-rate-lock-plan-review-r1.md`, including author remediation
- CLI completed with exit code 0; host sandbox startup failed with `Operation not permitted`, then approved escalation launched the CLI with its own read-only sandbox.

## Full reviewer response

Verdict: REVISE

Ringkasan: [Certain] Review PLAN ronde 2 selesai terhadap source base `6fa774bac343dfd830dea8db391f88912dba7d70`. F2/F3/F4/F7 tertangani; F1/F5/F6 masih parsial, dengan gap baru pada assertion dan urutan verifikasi. Review mengikat snapshot SHA256, bukan approval formal dokumen committed.

Findings:

- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:543
  evidence: Test route membuat snapshot 2090, tetapi cleanup baru berjalan setelah seluruh assertion (:552–553), tanpa `finally`. Assertion gagal → cleanup dilewati → snapshot tetap tersimpan; cleanup base `buckets.routes.test.ts:36` dan preload tidak menghapus histori. Run berikutnya memakai snapshot Juli 2090, sehingga test approval yang mengharapkan snapshot Mei/Juni (:338, :418) gagal. Empat snapshot service (:338–341) juga dibuat sebelum batas `try`, sehingga kegagalan setup parsial meninggalkan histori.
  fix: Bungkus setup dan assertion dalam batas cleanup menyeluruh; catat setiap ID segera setelah create, lalu lepaskan FK milik fixture sebelum menghapus histori dalam `finally`. Pastikan cleanup berjalan saat RED maupun kegagalan setup.

- id: F5
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:776
  evidence: APPROVED + `locked_rate=null` + live snapshot unavailable → `rateForRow` mengembalikan null (:653); list menghasilkan string kosong (:777), panel melewati label (:875), print menghilangkan label (:977–980). Hasil hanya APPROVED dan pesan kurs unavailable, tanpa `belum terkunci`. Spec :108 dan finding lama meminta pembedaan approval tanpa lock; revisi baru memenuhi kasus live tersedia.
  fix: Tentukan label status lock terpisah dari ketersediaan angka kurs. Tampilkan `belum terkunci` saat APPROVED/null meski live unavailable; tambahkan kasus tersebut untuk list, Detail, dan print.

- id: F6
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:1023
  evidence: Whole-branch scope, build, security evidence nyata, dan pemeriksaan CI sudah ditambahkan. Namun executor tunggal (:19) hanya diperintah menjalankan skill review sendiri; reviewer berbeda dan handoff `requesting-code-review` belum ditetapkan, sedangkan cross-agent review tetap bersyarat. Eksekusi literal → laporan review dapat ditulis builder tanpa review independen yang diminta remediation F6 dan workflow §10.
  fix: Jadwalkan reviewer yang tidak membangun perubahan; tetapkan base/head SHA, seluruh scope, bukti gate, disposition, dan re-review setelah fix. Catat review unavailable sebagai pending.

- id: F8
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:590
  evidence: Fixture base `candidates.totals.test.ts:10–15` membuat `usdRow` berstatus APPROVED; Task 2 hanya menambah `locked_rate:null`. Input tersebut → helper revisi (:654) menghasilkan `live-unlocked`, tetapi assertion :590 dan :604 mengharapkan `live`. Perubahan expectation list :755 juga mengharapkan `kurs live 31/8/2026`, padahal fixture base list :75 mewarisi APPROVED sehingga menghasilkan `kurs live (belum terkunci) 31/8/2026`.
  fix: Pisahkan fixture DRAFT dari APPROVED/null. Cocokkan assertion dengan lifecycle masing-masing; pertahankan pengujian kedua label.

- id: F9
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:315
  evidence: Task 2 menjadikan `locked_rate` required dan mengunci kontraknya. Task 3 menjanjikan seluruh `candidates.service.test.ts` PASS sebelum mapper ditambahkan di Task 4 (:529). Existing test kategori memanggil list; mapper base `candidates.service.ts:188–210` belum mengirim field tersebut → response parse gagal. Implementasi approval Task 3 tidak memperbaiki kegagalan ini, sehingga checkpoint GREEN :412 tidak dapat tercapai sesuai urutan.
  fix: Jalankan regresi approval secara terarah pada Task 3; pindahkan checkpoint seluruh service suite setelah mapper Task 4 selesai. Nyatakan dependency dan status integration pending secara eksplisit.

- id: F10
  severity: low
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:975
  evidence: Spec :104 meminta tanggal lock pada sel `Status WO`. Task 8 hanya mengubah baris estimasi dan total; sel base `candidates-print.ts:74` tetap berisi status saja. APPROVED terkunci → tanggal muncul di Estimasi, tetapi tidak pada Status WO.
  fix: Tambahkan tanggal lock pada sel status beserta assertion spesifik sel, atau selaraskan spec bila lokasi tanggal memang sengaja berubah.

Coverage: Kedua frozen snapshot dibaca penuh; hash cocok dengan nilai permintaan dan dokumen asli. Disposisi lama: F1 **partial**—rollback global UPDATE/empty-history dan cleanup RESTRICT membaik, cleanup gagal belum lengkap; F2 **resolved**—predicate empat rate positif konsisten pada approval/backfill/mapper; F3 **resolved**—demotion membersihkan FK, mapper guard APPROVED, reapproval diuji; F4 **resolved**—list/card memakai kebutuhan live, print terkunci tidak menunggu live; F5 **partial**—label tersedia benar, unavailable belum; F6 **partial**—scope/build/evidence/CI diperbaiki, reviewer independen belum; F7 **resolved**—empty-summary expectation diperbarui. Diperiksa schema/FK/index/backfill, approval/audit/RBAC, quantity edit/reset, response parse, invalidation/detail berdasarkan slug, helper/totals/list/card/Detail/print, fixture/preload, hooks Git, serta jadwal test/gate. Seluruh skill dan konvensi wajib yang diminta dibaca beserta referensi checklist relevan.

Limitations: Review statis; tanpa perubahan file, test, gate, browser, migration, mutation Git/GitHub, atau child reviewer. CodeGraph MCP tidak tersedia; CLI `explore` gagal dengan `error: unknown command 'explore'`, lalu fallback `rg`. `RTK.md` dan `docs/DESIGN.md` tidak ditemukan. Dokumen masih untracked; tidak ada formal committed-document approval. Snapshot binding: spec SHA256 `72597444f59a1b6c6f9a496d4cfc444fe36d3d181204e1af165263036a82ce06`; plan SHA256 `086943ff7d12e7026b1c92d527750566d00f5aa01747d6141aa08595067a99e2`.

## Coordinator verification and disposition

The coordinator applied `receiving-code-review` and checked the findings against the frozen documents and source at the named base. No implementation or spec/plan rewrite was performed.

| Finding | Disposition | Verified basis |
| --- | --- | --- |
| F1 | Accepted; remediation pending | Route snapshot cleanup follows assertions without `finally`; base route cleanup and preload omit history. A failed RED run leaves a newer 2090 snapshot. Service snapshot setup also precedes `try`. |
| F5 | Accepted; remediation pending | Null row rate suppresses labels in list, panel and print, despite the APPROVED/null fallback-label requirement. |
| F6 | Accepted; remediation pending | Task 9 adds full diff scope and real evidence/build/CI steps, but omits an explicit independent reviewer and mandatory `requesting-code-review` handoff from workflow section 10. The optional extra CLI review does not replace that review. |
| F8 | Accepted; remediation pending | Totals `usdRow` inherits APPROVED and gains null lock; the helper returns `live-unlocked`, while assertions expect `live`. Existing list foreign-row fixture also inherits APPROVED. |
| F9 | Accepted; remediation pending | Task 2 requires `locked_rate`; base list validates the entire response array without providing that field. Task 3 full-service GREEN therefore depends on the Task 4 mapper. |
| F10 | Accepted; remediation pending | Spec explicitly names the Status WO cell for the lock date. Task 8 changes estimate and total only; base status cell contains status alone. |

Prior dispositions: F2/F3/F4/F7 resolved in the revised plan; F1/F5/F6 partially resolved. Counts this round: 5 medium, 1 low, no high. Verdict remains REVISE.

Source hashes matched at report creation. The review is snapshot-bound; commit binding remains pending. The reviewer ran no tests, gates, browser checks or migrations and made no Git/GitHub mutations. The coordinator created only this report. No automatic next round or implementation is included in this review request.

## Author remediation (plan + spec revised, 2026-10-12)

All six findings verified against the plan text and accepted.

- F1 — fixed. Every test that seeds `exchange_rate_history` (T3 approve, T3 quantity-edit, T4 mapper, T4 routes) pushes ids into a `seeded` array inside `try` and deletes them in `finally`; no snapshot is created outside the `try`.
- F5 — fixed. New `lockStatusLabel(row)` (`kurs terkunci <tanggal>` / `belum terkunci` / null) is rendered whenever no rate number is available: list row, Detail panel (`estimate.lockStatus`), and print; tests added for the no-live-rate case in list, panel, totals and print. The spec now states lock status is independent of rate availability.
- F6 — fixed. Execution Context names the reviewers: a fresh read-only subagent via `requesting-code-review` on `git diff main...HEAD` (never the builder) plus the user-run Codex cross-agent CODE review before merge; T9 Step 3 references it.
- F8 — fixed. Totals tests get an explicit `usdDraftRow` for `live` expectations; `usdRow` (APPROVED, no lock) expectations use `live-unlocked`; the list test expectation for the pre-existing `foreign supplier rows…` case reads `kurs live (belum terkunci) 31/8/2026`.
- F9 — fixed. T3 verification runs `--test-name-pattern "approve"` / `"quantity"`; the full `candidates.service.test.ts` checkpoint moves to T4 Step 5, after the mapper exposes `locked_rate`.
- F10 — fixed by aligning the spec: the lock date lives in the Estimasi cell sub-line (rate label) and the Status WO cell stays `APPROVED`/`DRAFT`; plan T8 unchanged in structure.

Round 3 of the plan review is requested before execution.
