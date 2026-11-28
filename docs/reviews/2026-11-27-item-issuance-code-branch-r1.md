# Item issuance S1b — CODE review branch r1

- Reviewed SHA: cb3cfa874 (`git diff c91971fc8..cb3cfa874`, 146 files; 3 slices on top of the per-track reviews)
- Reviewer: Codex (Orca workers), `gpt-6-luna`, effort `medium`; run `run_f92dbd16853f`; review worktree `../item-issuance-review` clean before and after
- Dispatches: w1 ctx_7129041d7d2e (BE↔FE integration), w2 ctx_7d2d85ff9779 (records, workflow docs), w3 ctx_4658cfe16736 (late deltas, Postman)
- Verdicts: w1 REVISE (1 medium), w2 REVISE (1 medium, 1 low), w3 APPROVED

## Dispositions

- w1 F1 (medium, S01): a user with only `:write` (Catat) or only `:import` (import page) gets 403 on the channel lookup. `PERMISSION_PREREQUISITES` is used only by the role editor (`apps/api/src/modules/application/rbac/permission/permission.service.ts:94`, `apps/web/src/features/rbac/role/permission-selection.ts`), so such a role can exist. **Accepted:** the channel lookup also takes the item issuance write and import keys (be fix dispatch ctx_28387af8ae76).
- w2 F1 (medium): the new review-loop line ("one detached review worktree per reviewed SHA") read as a conflict with the L274 line ("a separate detached review worktree"). **Accepted:** both files now say the slices of one SHA share one review worktree, a second SHA gets its own, and the L274 line means apart from every build worktree (commit 4be649932).
- w2 F2 (low, writing standard): an L333 sentence over 25 words. **Accepted:** split; L334 sentences over 25 words split too (commit 4be649932).

## Replies (verbatim)

## worker_done msg_56fac5bacf6c ctx_4658cfe16736 CODE review approved: issuance slice w3
Verdict: APPROVED
Summary: [Certain] Saya meninjau delta S18, kedua bukti keamanan, penambahan Postman, dan konteks modul serta rencana. [Certain] Statistik diperbarui setelah seed; Re-review dan satu baris Status valid; 14 request per tipe cocok dengan endpoint, metode, serta payload api.md. Tidak ada temuan terbuka; tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- none

Coverage: AGENTS.md; docs/modules/item/issuance/{README,ui,api,data,flow}.md; baris task dan ledger terkait di docs/plans/2026-11-27-item-issuance.md; delta penuh untuk 4 berkas; rule catalog dan skill backend; docs/conventions/testing-policy.md; cek skenario idempotensi, race, N+1 dari evidence; 28 request Postman terhadap api.md.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi review; mengandalkan evidence ledger untuk hasil eksekusi.
## worker_done msg_176aa42007c0 ctx_7d2d85ff9779 CODE review: REVISE
Verdict: REVISE
Summary: [Certain] Catatan records sesuai dengan implementasi terkait dan rencana T20. [Certain] Dua masalah workflow baru perlu diperbaiki: instruksi worktree saling bertentangan, dan kalimat lesson melampaui batas penulisan.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/orchestrator/references/review-loop.md:30
  evidence: Instruksi mengatakan mulai semua slice paralel, satu worker per slice, dalam satu worktree per SHA. Namun `.agents/skills/orchestrator/references/transports.md:262-267` mengharuskan setiap reviewer memakai worktree terpisah. Dengan beberapa slice pada SHA yang sama, panduan tidak menyatakan apakah worker berbagi satu worktree atau memakai worktree sendiri.
  fix: Selaraskan kedua instruksi dan tegaskan aturan satu worktree per reviewer atau per SHA.
- id: F2
  severity: low
  rule: AGENTS.md writing standard
  path: docs/lessons/L333-orca-parallel-review-slices.md:8
  evidence: Kalimat deskriptif ini melebihi batas 25 kata: “The fe track diff ... practice ...”. Batas juga berlaku pada lesson baru.
  fix: Pecah kalimat menjadi beberapa kalimat deskriptif yang masing-masing maksimal 25 kata.

Coverage: Membaca AGENTS.md, rencana dan ledger T20, seluruh dokumen modul issuance serta delta modul item, table-reports.md, PRD, review-loop.md, transports.md, L333, L334, indeks lessons, aturan backend dan checklist review/security/auth, serta testing policy. Membandingkan error import, batas report, jawaban execute, izin, alur dan status docs dengan route, service, import, tes yang disebut ledger, serta tiga kelas integritas: pengiriman execute berulang → respons 202/job yang sama; save paralel → upsert terkunci/409; preview import → query batch, bukan query per baris. Tidak menjalankan tes atau gate sesuai instruksi.
Limitations: Tidak menjalankan tes/gate. Peninjauan kode difokuskan pada klaim dokumentasi dan skenario integritas dalam scope; bukti eksekusi diambil dari ledger T20.
## worker_done msg_7514c12aa2a7 ctx_7129041d7d2e CODE review: revise channel lookup authorization
Verdict: REVISE
Summary: [Certain] Frontend service paths and payloads match the backend routes and shared schemas, and the route keys match their page actions. The channel lookup rejects write-only Catat and import-only users, although those routes allow them.

Findings:
- id: F1
  severity: medium
  rule: S01
  path: apps/api/src/modules/application/inventory/issuance/channel/channel.route.ts:17
  evidence: A user with only item:fg-issuance:write is allowed into the Catat route (apps/web/src/app/(application)/item/issuance/fg/catat.tsx:9), and only item:fg-issuance:import is allowed into the import route (apps/web/src/app/(application)/item/issuance/fg/import.tsx:9). Both screens use useItemIssuanceActiveChannels (apps/web/src/features/item/issuance/use.issuance.ts:62-66), which calls /inventory/issuance/channels. That API allows only issuance read keys or channel manage, so these valid users receive 403 for required channel data.
  fix: Permit the corresponding FG/RM write and import keys on the channel list lookup, or require read alongside those page actions and update the documented permission matrix.

Coverage: Read AGENTS.md, all five item issuance module docs, plan T7/T12/T13/T16/T17 and notes N3/N7/N8, backend rule catalog and auth/security/code-review instructions, testing policy, the requested diff, route/controller and shared schema files, FE service and route-guard tests, API route tests, permission registry/scopes, sidebar, and parity-strict output (0 error, 0 warn). Reviewed idempotency (absolute save and import job key), race handling (save/lock guarded transaction), and N+1 protections (batch lookup/import patterns and plan evidence); no findings in those areas.
Limitations: Did not run tests or gates, as instructed; relied on inspected code and the plan ledger evidence.

## Round 2 (delta)

- Reviewed SHA: ed4509ae8 (delta `git diff cb3cfa874..ed4509ae8`, 10 files)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_4782c310b5b7`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_3e29b768b5a9 ctx_4782c310b5b7 CODE review r2: APPROVED
Verdict: APPROVED
Summary: [Certain] Delta memperbaiki seluruh finding yang diterima pada round 1. [Certain] Perubahan route, tes, dokumen API/UI, ledger, dan catatan review selaras tanpa defect baru.

Findings:
- none

Coverage: Delta cb3cfa874..ed4509ae8; seluruh disposisi round 1; route dan tes channel; api.md, ui.md, ledger plan; review record; review-loop.md, transports.md, lessons L333/L334; rule S01 dan T02 serta writing standard.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; check:security PASS dan 147 files dilaporkan dalam task.


## Final delta after the last approvals (round 3)

- Reviewed SHA: ed6b169c0 (commits df5ab8138, ae2f15f25, f7a789956, and the lesson renumbering of the staging merge 4e9e59f9e)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_0cfe22c0fb34`; review worktree clean before and after
- Verdict: **REVISE** (1 medium, 2 low; all accepted, fixed in ed7bd772a)
- Dispositions: F1 accepted (every L335–L342 sentence now at most 20 words by a strict counter; `lessons.ts check` ignores quoted text). F2 accepted: L342 now says the screenshot is in the gitignored local QA folder (`docs/qa/README.md` keeps screenshots under `.design-board/qa/`). F3 accepted: "exceeded the 60-second request timeout".

## worker_done msg_db00b5d06950 ctx_0cfe22c0fb34 CODE review: REVISE
Verdict: REVISE
Summary: Perubahan kode DRY mempertahankan format locale dan presisi RM/FG. Beberapa lesson melanggar batas panjang kalimat; bukti screenshot L342 tidak ada di checkout.

Findings:
- id: F1
  severity: medium
  rule: AGENTS.md Writing standard
  path: docs/lessons/L335-select-sentinel-not-a-domain-code.md:8
  evidence: Baris 8 memuat 36 kata dalam satu kalimat deskriptif; batasnya 25. Pelanggaran serupa ada di L336:8, L337:8, L338:12, L339:8, L340:12, L341:12, dan L342:12.
  fix: Pecah kalimat deskriptif yang melebihi 25 kata menjadi kalimat lebih pendek.
- id: F2
  severity: low
  rule: -
  path: docs/lessons/L342-orca-overlay-blocks-bottom-right-click.md:24
  evidence: Bukti menunjuk `.design-board/qa/item-issuance/ac10-lock-panel-qf1.png`, tetapi file maupun direktori `.design-board/qa/item-issuance` tidak ada di checkout.
  fix: Simpan screenshot pada path yang dirujuk, atau hapus rujukan screenshot dan pertahankan bukti log yang tersedia.
- id: F3
  severity: low
  rule: -
  path: docs/lessons/L336-analyze-after-bulk-test-seed.md:12
  evidence: Frasa “passed the 60 s request timeout” ambigu dan dapat terbaca bahwa query berhasil melewati batas timeout, bukan melampauinya.
  fix: Ganti dengan “exceeded the 60 s request timeout” atau nyatakan durasi timeout yang terjadi.

Coverage: Memeriksa perubahan df5ab8138 dan ae2f15f25; seluruh L335–L342 beserta bukti, panjang kalimat, dan referensi; renumbering L329–L334 pada merge 4e9e59f9e; serta log commit setelah ed4509ae8. Diff staging menjaga lesson L329 staging dan memindahkan lesson Orca ke L333–L334 dengan referensi yang diperbarui. Commit lain di rentang yang diperiksa berisi merge staging, perubahan QA yang sebelumnya disetujui, atau QA/review/ledger/lesson records.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi ulang hasil QA live dan log yang dikutip karena review ini hanya membaca checkout dan tidak mengulang pemeriksaan tersebut.


## Final delta round 4

- Reviewed SHA: 11e96cd52 (delta `git diff ed6b169c0..11e96cd52`)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_b7689f1ea911`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_9673bdc5a685 ctx_b7689f1ea911 CODE review round 4: APPROVED
Verdict: APPROVED
Summary: [Certain] F1, F2, and F3 are fixed. The lessons retain their prior meaning. The delta adds no defect.

Findings:
- none

Coverage: Checked every sentence in L335–L342 against the AGENTS.md limits; verified the F2 local gitignored QA folder wording and F3 timeout wording; compared lesson meaning with the prior versions; reviewed the full requested delta.
Limitations: Did not run tests or gates, as instructed; did not verify live QA evidence independently.


## Lesson renumbering after the second staging merge

- Reviewed SHA: 1e1ed4d79 (merge of origin/staging; this branch's lessons L330–L339 → L333–L342)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_89e103d3f60c`; review worktree clean before and after
- Verdict: **APPROVED** (1 low, accepted: the historical text of the first merge row is restored and the new move has its own ledger row)

## worker_done msg_84cd6b0a1395 ctx_89e103d3f60c APPROVED: lesson renumbering review
Verdict: APPROVED
Summary: [Certain] L330–L332 match origin/staging, and the branch lessons are present once as L333–L342 with matching titles and index entries. The requested citations use the updated branch IDs, and index rows are ordered without duplicates. One low historical ledger inaccuracy remains; no high or medium findings are open.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/plans/2026-11-27-item-issuance.md:174
  evidence: The historical merge row now says branch lessons were renumbered L329 → L333 and L333 → L334. Its parent version recorded the then-current transition L329 → L330 and L330 → L331, so the edited row misstates what happened at that merge.
  fix: Restore the historical transition as it was at that point, or append a separate note for the later L330–L339 → L333–L342 renumbering.

Coverage: Confirmed HEAD is 1e1ed4d79; compared the L330–L332 files to origin/staging (empty diff); checked lesson renames and ID-only edits, requested citation sites, index ordering, and whole-branch stats against the origin/staging merge-base stats. The branch diff contains the staging changes plus the expected renumbering edits in lesson-related files.
Limitations: Did not run tests, as instructed; relied on the provided author verification for code and gate evidence.

