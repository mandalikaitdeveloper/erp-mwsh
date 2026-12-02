# CODE review be r1 — item stock opening import (S7d)

Reviewed SHA: 6ee794dee (track `feature/item-stock-opening-import-be`, diff `e29d616db..6ee794dee -- apps/api`)
Reviewer: codex:gpt-6-luna, effort high (Orca workers, detached review worktree ERP-FLAMBOYAN-s7d-review-be, `git status` clean before and after)
Stage: CODE (be track) · Round: 1 · 7 slices of at most 5 files

## Slice 1

Verdict: APPROVED
Summary: [Certain] No actionable findings in this slice. The CSV cap and delimiter behavior, worker registration, route mount, and stated UI import messages align with the reviewed scope.

Findings:
- None.

Coverage: apps/api/src/lib/csv.ts and its full test file; apps/api/src/config/queue.ts; apps/api/src/worker.ts; apps/api/src/modules/application/warehouse/item-stock/item-stock.route.ts; import-pipeline and backend-jobs skills; backend code/security review checklists and backend-dev-flow rules; compared import route behavior and relevant ui.md messages.
Limitations: Read-only review only; no tests or gates run as instructed. This slice review does not assess the other six slices or full endpoint/service/worker behavior.

## Slice 2

Verdict: APPROVED
Summary: [Certain] Saya meninjau lima berkas slice pada commit 6ee794dee dan tidak menemukan bug atau pelanggaran yang perlu direvisi. Pemeriksaan dibatasi pada cakupan yang ditentukan dan tidak menjalankan tes atau gate.

Findings:
- No findings.

Coverage: import.schema.ts, import-messages.shared.ts, import.messages.test.ts, import-preview.shared.ts, import.template.test.ts dibaca penuh; diff slice; checklist backend-code-review dan backend-security-review; import-pipeline, backend-jobs, backend-dev-flow rules; dokumen data.md dan baris Import terkait di api.md, ui.md, flow.md; plan Tasks T7–T14 serta verifikasi.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; tidak meninjau berkas di luar slice kecuali referensi langsung yang diperlukan untuk validasi konteks.

## Slice 3

Verdict: APPROVED
Summary: [Certain] Saya meninjau seluruh empat berkas pada commit `6ee794dee`, termasuk batas unggahan, parse CSV, klasifikasi, fingerprint, status, dan cakupan tes. Saya tidak menemukan temuan yang memenuhi kriteria revisi.

Findings:
- Tidak ada.

Coverage: `import.service.ts` seluruhnya; `import.preview.test.ts`, `import.limits.test.ts`, dan `import.fingerprint.test.ts` seluruhnya; aturan backend A/E/D/H/S/J/T serta checklist backend-code-review, backend-security-review, import-pipeline, dan backend-jobs yang berlaku; bagian preview API dan UI yang dirujuk.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak meninjau berkas di luar cakupan slice ini.

(Reply text read from the worker transcript: the worker ended its turn without worker_done.)

## Slice 4

Verdict: REVISE
Summary: [Likely] Review menemukan lifecycle lock yang dapat membiarkan import paralel ke Warehouse/type yang sama setelah TTL. Status membaca semua lima berkas dan meninjau aturan arsitektur, keamanan, antrean, dan tes.

Findings:
- id: S4-F1
  severity: high
  rule: J03, D12
  path: apps/api/src/modules/application/warehouse/item-stock/import/import-state.shared.ts:53
  evidence:  hanya memperpanjang lock saat dipanggil, tetapi fungsi  menetapkan TTL 900 detik dan tidak memperpanjang lock ketika execute diulang untuk import yang sama (). Dokumentasi menyebut worker memperbarui lock setelah setiap chunk, tetapi untuk import berstatus , execute mengembalikan status lama tanpa menambahkan job (tes execute “a repeat answers the stored RUNNING or DONE state”). Jika worker mati atau terhenti lebih dari 15 menit dan lock kedaluwarsa, import lain dapat mengambil lock Warehouse/type itu sementara job pertama masih berjalan atau akan retry; kedua worker dapat memproses bersamaan. Nilai lock hanya ID import dan tidak memagari transaksi DB.
  fix: Pastikan lock hidup sepanjang semua retry/eksekusi worker, misalnya TTL diperbarui saat pemilik melanjutkan, worker memegang heartbeat yang aman, atau protokol fencing/lock DB menjamin hanya satu importer. Tambahkan skenario worker terhenti melewati TTL lalu import lain mencoba mengambil lock.

Coverage: Semua isi , , , , ; diff slice; aturan A/E/D/H/S/J/T dan checklist backend code/security/import-pipeline/backend-jobs; referensi API dan docs import untuk TTL, renewal, status, retry, dan lock.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa berkas di luar slice kecuali dokumentasi yang dirujuk untuk perilaku dan konteks.

## Slice 5

Verdict: REVISE
Summary: [Certain] Chunk posting and retry lookup follow the documented ordering and use real database-backed tests. The import’s retained status after a retryable failure does not accurately report already committed chunks, and final failure handling can also report stale counts when the failure occurs before the attempt record is set.

Findings:
- id: S5-F1
  severity: medium
  rule: J03, T08
  path: apps/api/src/modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.ts:197
  evidence: Failure handler uses ATTEMPT_OF_ERROR only when the error came from the current processItemStockImportJob invocation; otherwise it uses stored status counts. If a chunk committed and the process then dies before writing updated status (or a transient error occurs during status/lock renewal), the next retry resets counts to baseline and starts over. If that retry fails before its first chunk commits, final status uses that retry’s baseline, while the earlier chunk’s movement remains committed. The documented promise that FAILED status keeps counts of the last attempt then understates posted rows; no worker test simulates a committed chunk followed by failure/retry and final failure.
  fix: On retry, reconcile committed rows by idempotency key and request hash before setting final status, or persist progress atomically enough to reconstruct committed chunk outcomes; add a real Redis/Postgres test for committed first chunk, retry failure, and final status consistency.
- id: S5-F2
  severity: low
  rule: T08
  path: apps/api/src/test/warehouse/item-stock/import/import.worker.test.ts:129
  evidence: This test manually writes a RUNNING status and calls the processor twice successfully. It does not simulate a BullMQ retry after a committed chunk or the plan’s listed conflict cases (stored different request_hash and mutated preview fingerprint), despite the flow’s explicit tests at flow.md:267.
  fix: Add integration cases for a conflicting stored key hash and changed cached preview, plus a retry failure after a committed chunk; assert no duplicate movements and truthful final counts.

Coverage: Read all four requested files; checked chunk ordering, row locking, idempotency key/hash logic, worker payload parsing, retry/failure handling, registration setup referenced in worker, and related flow/ui import sections.
Limitations: Did not run tests or gates as instructed; review is limited to slice 5 files and the supplied design/docs context.

## Slice 6

Verdict: REVISE
Summary: [Likely] The race coverage has one nondeterministic lock-wait assertion that can observe an unrelated PostgreSQL session. Other reviewed retry and failure assertions are coherent with the stated scenarios.

Findings:
- id: S6-F1
  severity: medium
  rule: T07
  path: apps/api/src/test/warehouse/item-stock/import/import.race.test.ts:66
  evidence: lockWaiters() counts every pg_stat_activity row in current_database() with wait_event_type = Lock, and line 178 treats any count >= 1 as proof this import is blocked. Another concurrent test session can satisfy that condition before this worker reaches the held Warehouse row; releasing then makes the intended race untested and can fail the status assertions nondeterministically.
  fix: Identify the importing backend session (for example via application_name or a test-specific transaction marker) and count only its lock wait, or otherwise correlate the waiter with this transaction.

Coverage: Read all four slice files at HEAD: import.fixture.ts, import.race.test.ts, import.worker.failure.test.ts, and import.worker.retry.test.ts. Checked their diffs and relevant failure/retry/race setup, cleanup, and assertions against the requested test and worker rules.
Limitations: Did not run tests or gates as instructed; did not independently re-review implementation files outside this slice.

## Slice 7

Verdict: REVISE
Summary: [Certain] Route permissions, owner-scoped handlers, expected response codes, and tested workflows align with the API/UI contract. One route body cap contradicts the documented multipart allowance and rejects some valid maximum-size CSV uploads.

Findings:
- id: S7-F1
  severity: medium
  rule: S06
  path: apps/api/src/modules/application/warehouse/item-stock/import/import.route.ts:37-40
  evidence: The route sets bodyLimit to 5 MiB + 64 KiB, while GetUploadedFile rejects Content-Length only above 10 MiB + 1 MiB in apps/api/src/lib/get.file.ts:5,14-15, and api.md:90-92 documents 5 MiB plus 64 KiB multipart allowance. Actual browser multipart framing can exceed 64 KiB (for example, many small parts/fields), so a valid 5 MiB CSV can be rejected at the route limit before the file-size check.
  fix: Align both limits to one shared, documented multipart overhead budget, or constrain multipart fields/parts so the 64 KiB allowance is guaranteed; add a boundary case for a max-size file with realistic overhead.

Coverage: Read all four assigned files at HEAD; checked route/controller against api.md import endpoint/request rules and ui.md wizard/messages; reviewed applicable S/A/J/T rules and backend-code-review, backend-security-review, import-pipeline, and backend-jobs checklists; reviewed the supplied slice diff.
Limitations: Did not run tests or gates as instructed; did not inspect other slices or run runtime multipart experiments.

## Dispositions (orchestrator)

- S4-F1 (high, lock TTL lets two imports overlap): REJECTED as a defect of correctness. The approved design (DESIGN r3 APPROVED) makes the Redis lock a BR45 one-at-a-time rule, not the integrity guard: `docs/modules/warehouse/item-stock/flow.md:252-254` ("It is not the guard of correctness. Two imports that overlap, because a lock expired, still post correctly: every chunk takes the Warehouse and item locks, then looks up the keys and runs BR43 under them"). The worker renews the lock after each chunk (flow.md:252), and a retry of the first import that meets another import's lock gets a retryable error, then FAILED. ACCEPTED as a low test gap: add a test where the lock expires (delete the key) and a second import of the same Warehouse and type runs over the same item: one posts, the other skips it by BR43, and no balance doubles.
- S5-F1 (medium, FAILED counts understate committed chunks): ACCEPTED. On the final failure, `posted` is the count of movements with `posting_group_id = import_id` (one query), so the result never understates posted rows; `skipped` and `failed` stay from the last attempt. ARC updates flow.md → Failure in T24.
- S5-F2 (low): ACCEPTED. Add the worker integration cases: a stored key with another request_hash, a changed stored preview fingerprint, and a retry failure after a committed chunk with the final status.
- S6-F1 (medium, race test lock-wait counter): ACCEPTED. Count only the lock wait of the importing session (application_name or a query marker).
- S7-F1 (medium, body limit 5 MiB + 64 KiB): REJECTED. The only client sends exactly two multipart parts (`apps/web/src/features/warehouse/item-stock/import/import.service.ts`: `file` and `location_slug`), so the framing overhead is a few hundred bytes, far below 64 KiB; api.md documents the allowance. A request with many extra parts is not a valid client and the 413 is the intended answer.
- S1, S2, S3: APPROVED with no finding.

Fix owner: be track, claude:sonnet high. Next: CODE be r2 (delta) with the same reviewer.
