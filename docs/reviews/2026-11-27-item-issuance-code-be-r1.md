# Item issuance S1b — CODE review be r1

- Reviewed SHA: a88a25ef1 (`git diff df20e5df4..a88a25ef1 -- apps/api`, slices s1–s4; s5 = contract `2cf09ce31..fd2a31538`)
- Reviewer: Codex (Orca workers), `gpt-6-luna`, effort `medium`; run `run_86d8db2d4400`; review worktree `../item-issuance-review-be` clean before and after
- Dispatches: s1 ctx_0fff03e90433, s2 ctx_ce91ff56e189, s3 ctx_55f0b21810f7, s4 ctx_08381a719880, s5 ctx_cc71393b6758
- Verdicts: s1 REVISE (1 medium, 1 low), s2 REVISE (1 medium), s3 REVISE (2 medium), s4 APPROVED, s5 APPROVED
- Fix commits: c293d870e (s2 F1), f82ea1d29 (s3 F1), 44ac3a96f (s3 F2), 4669dc09a (S06 test timeout); fix dispatch ctx_6ffa1b243649

## Dispositions

- s1 F1 (medium, D14): "channel.id is a UUID string, so `a.id - b.id` is NaN". **Rejected:** `IssuanceChannel.id` is `Int @id @default(autoincrement())` (`apps/api/prisma/schema.prisma:2403`); the comparator at `issuance.service.ts:382` sorts numbers.
- s1 F2 (low, T02): 401 for the report and import routes. **Rejected:** covered in `apps/api/src/test/item/issuance/issuance-report.test.ts:83-91` (eight report routes) and `import/import.routes.test.ts:131-139` (four import routes).
- s2 F1 (medium, S15): the report limiter buckets by account or IP, not both. **Accepted:** S15 (`backend-dev-flow/references/rules.md:154`) names export and requires per account and per IP; add an IP bucket next to the account bucket, with a unit test of the identity (NODE_ENV=test skips the limiter, L190).
- s3 F1 (medium, S11, J03): a concurrent execute that loses SET NX answers 202 even when the winner then fails to enqueue and removes the status. **Accepted:** on a lost SET NX, re-read the status and ensure the deterministic job (jobId = import_id) exists before 202.
- s3 F2 (medium, D14, BR6): the worker reads `is_active` without a lock, so a deactivation between the read and the insert still writes to an inactive channel. **Accepted:** lock the channel rows `FOR SHARE` in id order inside the batch transaction; held-lock race test.
- Orchestrator addition: the S06 413 test (`issuance-report.test.ts:309`) timed out once in the parallel full suite (T11 ledger). Build the oversized body once and give the test its own timeout.

## Replies (verbatim)

## worker_done msg_bb7cbb0e846d ctx_ce91ff56e189 CODE review: REVISE
Verdict: REVISE
Summary: [Certain] Report limits, CSV handling, SELECTED membership, authorization, and read-only snapshot are implemented as specified. One medium S15 finding remains because the limiter buckets by account or IP, but not both.

Findings:
- id: F1
  severity: medium
  rule: S15
  path: apps/api/src/modules/application/item/issuance/issuance.route.ts:32
  evidence: The rateLimiter uses its default rateLimitIdentity, which returns account:<sub> for a valid Bearer token and uses IP only when no valid token exists; this does not enforce a per-IP quota alongside the per-account quota. Requests from one IP using distinct valid accounts can each consume 30 costly reports per minute.
  fix: Enforce both account and trusted-IP quotas for each report request, with a test showing separate accounts from one IP share the IP limit.

Coverage: Read AGENTS.md, issuance module README/ui/api/data/flow docs, plan T8 and notes, backend rule catalog and security/auth review checklists, testing policy, the four requested files and their diff; checked S18 cap-before-render, SELECTED stale membership, CSV formula escaping/default active channel columns, bodyLimit before validate, report authorization and logging, rate limiting, read-only RepeatableRead transaction, and bounded batch reads. Idempotency: report endpoints are read-only and do not post effects; races: snapshot uses RepeatableRead; N+1: row fetches use batches of 1,000 IDs.
Limitations: Did not run tests or gates as instructed; the noted parallel-suite timeout for the 413 test was not independently reproduced.
## worker_done msg_504d460c18c8 ctx_08381a719880 CODE review approved: item issuance BE S4
Verdict: APPROVED
Summary: [Certain] Jalur permanen memetakan penolakan FK ke 409 ITEM_HAS_ISSUANCE, Clean Trash mengunci snapshot dan melewati item ber-issuance, serta retention mengecualikan item tersebut. [Certain] Kedua urutan race Clean Trash/restore diuji, reset menghapus item issuance sebelum item dan channel, dan tidak ada temuan high atau medium terbuka.

Findings:
- none

Coverage: Membaca AGENTS.md yang diberikan, README/ui/api/data/flow modul, baris T10/N6/T26 dalam plan, katalog backend serta checklist backend-code-review/backend-security-review/backend-auth dan testing-policy; menelaah seluruh sebelas file slice beserta diff commit df20e5df4..a88a25ef1. Meninjau idempotensi, race restore-vs-clean dan restore-vs-retention, akses 401/403, FK SQLSTATE, perilaku clean/permanent, filter retention, N+1, reset order, dan git diff --check; tidak menjalankan test atau gate sesuai instruksi.
Limitations: Tidak menjalankan test atau gate sesuai instruksi review; status runtime hanya berdasarkan bukti kode dan diff yang dibaca.
## worker_done msg_4933f25e69e0 ctx_0fff03e90433 CODE review: revise, channel ordering race
Verdict: REVISE
Summary: [Certain] Penyimpanan ulang memakai nilai absolut dan daftar membaca data secara batch. [Certain] Penyortiran channel memakai pengurangan atas UUID string, sehingga urutan tetap yang dimaksud tidak terbentuk dan transaksi bersamaan dapat deadlock.

Findings:
- id: F1
  severity: medium
  rule: D14, T07
  path: apps/api/src/modules/application/item/issuance/issuance.service.ts:382
  evidence: channel.id adalah UUID string (schema.prisma model IssuanceChannel); a.id - b.id menghasilkan NaN, sehingga comparator tidak mengurutkan. Dua save dengan daftar channel terbalik dapat mengambil konflik baris dalam urutan berbeda dan deadlock; mapper menangani deadlock sebagai 409 CONFLICT di baris 36–44.
  fix: Urutkan dengan perbandingan string deterministik atas UUID atau kode channel, lalu uji dua save paralel dengan key tumpang tindih dan urutan masukan berlawanan.
- id: F2
  severity: low
  rule: T02
  path: apps/api/src/test/item/issuance/issuance.routes.test.ts:75-88
  evidence: Klaim tes “every route” hanya mencakup enam endpoint dasar per tipe. Route report CSV/print dan rekap report di issuance.route.ts:39-61 tidak tercakup tes 401 pada file slice ini; pengujian import juga tidak ada di file route ini.
  fix: Tambahkan request tanpa token untuk tiap route baru atau tunjukkan tes ekuivalen pada suite report/import.

Coverage: Membaca AGENTS.md, docs/modules/item/issuance/{README,ui,api,data,flow}.md, baris tugas T6/T7 dan catatan plan, catalog backend dan checklist backend-code-review/backend-security-review/backend-auth, testing-policy, seluruh sembilan file slice yang ditetapkan; meninjau izin tiap route, pemetaan error, activity logging, transaksi save/lock, channel route, helper periode, idempotensi, skenario race, dan pola jumlah query list/rekap. Tidak menjalankan tes atau gate sesuai instruksi.
Limitations: Tidak memverifikasi runtime/database atau bukti ledger dengan menjalankan tes; endpoint report/import mungkin memiliki cakupan 401 di suite lain yang tidak termasuk file wajib slice. Pemeriksaan N+1 berbasis bentuk query di kode; tidak mengukur query count.
## worker_done msg_b7f7d035a0cc ctx_cc71393b6758 CODE review APPROVED: item issuance contract slice
Verdict: APPROVED
Summary: [Certain] Saya meninjau diff kontrak, dokumentasi modul, plan, skema, permission registry, dan migration test pada SHA a88a25ef1. [Certain] Tidak ada temuan yang memenuhi ambang revise; migration memuat tiga CHECK, FK komposit, sepuluh grant idempotent, dan tidak memuat DROP. [Certain] Tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- None.

Coverage: Seluruh file slice yang diminta; AGENTS.md; docs/modules/item/issuance/{README,ui,api,data,flow}.md; task T3/T26 dan notes N1; katalog rules backend, checklist backend-code-review, backend-security-review, backend-auth, dan testing-policy. Memeriksa kontrak wire, qty FG/RM, header import, preview/status DTO, level/dependencies permission, migration SQL, composite FK, serta migration test. Idempotency: grant memiliki guard NOT ANY dan test memutar fragment dua kali; race: constraint unique dan FK jadi penjaga database; N+1: tidak ada query runtime dalam slice kontrak ini.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Review ini tidak memeriksa implementasi layanan dan route di luar file slice.
## worker_done msg_431fe6932096 ctx_55f0b21810f7 CODE review: two medium import races
Verdict: REVISE
Summary: [Certain] Import review found two medium race conditions. Authorization, cache ownership, limits, batch query counts, AC16 fixture coverage, and the three integrity classes were reviewed.

Findings:
- id: F1
  severity: medium
  rule: S11, J03, AB5
  path: apps/api/src/modules/application/item/issuance/import/import.service.ts:279
  evidence: With two concurrent executes, request A can win SET NX; request B gets false and returns 202 here without enqueueing. If A then fails enqueue and removes status at lines 281–284, B has reported a queued job but no job exists. The later retry repair branch at lines 255–260 only runs on another client request.
  fix: On SET NX loss, re-read the owner-scoped status and ensure the deterministic job exists before returning 202; retain jobId = import_id so concurrent queue adds remain idempotent.
- id: F2
  severity: medium
  rule: D14, T07
  path: apps/api/src/modules/application/item/issuance/import/bulk/bulk.upsert.ts:62
  evidence: The worker reads is_active without a row lock, then inserts later at lines 112–124. If channel management deactivates the channel after this SELECT but before the insert, the batch still writes issuance for an inactive channel, contrary to BR6. The current test only deactivates before worker processing.
  fix: Lock the channel rows in a deterministic order while checking is_active, and add a held-lock race test for deactivation versus import.

Coverage: Read AGENTS.md; all item issuance module docs; plan task T9 and notes; backend rules and review/security/auth skill checklists; testing policy. Opened every requested slice file, both import test files, and the AC16 CSV fixture. Checked idempotency: jobId plus SET NX prevents duplicate jobs/effects, with F1 above for enqueue failure; race conditions: item and issuance row locks are used, with F2 above for the channel state; N+1: preview performs bounded bulk reads and the worker uses a fixed batch query sequence, covered by the query-count test. Reviewed header modes, period/channel cached in preview, owner-scoped cache reads, status, auth 401/403/scope tests, activity logging, and input limits.
Limitations: Did not run tests or gates as instructed. Did not perform live concurrency reproduction; findings follow from the read paths and transaction ordering.

## Round 2 (delta)

- Reviewed SHA: 44ac3a96f (delta `git diff a88a25ef1..44ac3a96f`, 8 files)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_53a8ca2d94b0`; review worktree clean before and after
- Verdict: **REVISE** (1 medium)

## worker_done msg_9529447f16fa ctx_53a8ca2d94b0 CODE review round 2: REVISE
Verdict: REVISE
Summary: [Certain] The accepted import races are closed by a deterministic channel lock and a queue repair after losing SET NX; the S06 test timeout adjustment is present. The S15 delta adds a separate trusted-IP limiter, but omits the required unit test for its identity function.

Findings:
- id: F1
  severity: medium
  rule: S15
  path: apps/api/src/modules/application/item/issuance/issuance-report.shared.ts:34
  evidence: The new clientIpIdentity derives its bucket from getConnInfo, but no test in the delta covers this function or proves that forwarded headers cannot select the bucket. The report limiter is skipped whenever NODE_ENV=test (rate.limit.ts:133), so the existing report route tests cannot verify the new IP bucket.
  fix: Add a unit test for clientIpIdentity using connection info and a spoofed forwarded header, asserting the trusted remote address determines the key.

Coverage: Reviewed only git diff a88a25ef1..44ac3a96f; checked round 1 dispositions s2 F1, s3 F1/F2, and S06 timeout, plus S15, S11, J03, D14, T07, backend-jobs, backend-testing, and testing policy requirements. Confirmed the account limiter remains alongside the IP limiter, import enqueue recovery uses import_id as the deterministic job id, and channel rows are locked in id order.
Limitations: Did not run tests or gates, as instructed; round 1 s1 rejections were accepted based on their recorded schema and test evidence.

### Disposition of round 2

- F1 (medium, S15): "no test covers `clientIpIdentity`". **Rejected:** the delta adds `apps/api/src/test/item/issuance/issuance-report-limiter.test.ts`. Lines 17–26 call `clientIpIdentity` through a Hono probe with a connection address and a spoofed `X-Forwarded-For`; they assert the key is `ip:<connection address>` for two different tokens and forwarded headers, and a different key for another address. Lines 28–30 cover the unknown-address fallback; lines 32–42 check that all eight report routes chain the per-account and the per-IP limiter. Sent to the reviewer as round 3 on the same SHA.

## Round 3 (same SHA, confirmation of the round 2 rejection)

- Reviewed SHA: 44ac3a96f
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_f0dc5cd5f1b2`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_5870a3416fd4 ctx_f0dc5cd5f1b2 CODE review round 3: F1 closed
Verdict: APPROVED
Summary: F1 is closed. The test invokes clientIpIdentity through a Hono probe with connection info and spoofed X-Forwarded-For values, and confirms the trusted remote address determines the key.

Findings:
- none

Coverage: Reviewed apps/api/src/test/item/issuance/issuance-report-limiter.test.ts, including its connection address, spoofed forwarded header, unknown-address fallback, and report-route limiter wiring.
Limitations: Did not run tests or gates, as instructed.

