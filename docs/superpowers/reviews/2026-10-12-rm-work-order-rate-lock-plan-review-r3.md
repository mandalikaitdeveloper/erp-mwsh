# RM Work Order rate lock — PLAN review round 3 (final round)

- Source-code base commit: `6fa774bac343dfd830dea8db391f88912dba7d70`
- Reviewed documents: untracked snapshots, not part of the base commit
- Spec: `docs/superpowers/specs/2026-10-11-rm-work-order-rate-lock-design.md`
- Spec SHA256: `84a201a1afdd6531595727524223caa2b8a0817b9eb4409468ac91861371962c`
- Plan: `docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md`
- Plan SHA256: `7ff3fb1925e647480b8578849566f0524b10d2537969516f97432fad9082852b`
- Author: Claude Code
- Reviewer: Codex CLI, `gpt-6.1-sol`, new ephemeral session with `--sandbox read-only`
- Reviewer session: `01a12bf8-640a-7e43-9ded-f2e6e192d005`
- Review date: 2026-10-12 (Asia/Jakarta)
- Prior reports: `2026-10-11-rm-work-order-rate-lock-plan-review-r1.md` and `2026-10-12-rm-work-order-rate-lock-plan-review-r2.md`, including author remediation
- CLI exit code: 0. Host escalation used the previously approved working context; CLI sandbox remained read-only.
- Round limit: 3 of 3, per `.agents/prompt-review.md`. Remaining findings are reported to the user; no additional round or implementation is included.

## Full reviewer response

Verdict: REVISE

Ringkasan: [Certain] Masih ada 3 temuan medium dan 1 low: cleanup route, filter test, dependency checkpoint, serta catatan total campuran. Ini ronde 3 FINAL; temuan tersisa dieskalasikan ke user, tanpa memaksakan approval.

Findings:

- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:557
  evidence: Instruksi :561 membungkus seluruh body test lama dalam `try`. Body lama mendeklarasikan `const { body, rm }` di `buckets.routes.test.ts:450`; akibatnya `rm` tidak tersedia di `finally`, tetapi cleanup memakai `rm.id`. Eksekusi literal menghasilkan error scope; cleanup history dilewati, meninggalkan snapshot Juli 2090 yang mengganggu test approval berikutnya.
  fix: Cleanup gunakan ownership predicate yang tersedia di luar `try`, atau simpan ID pada variabel luar. Tempatkan setup dan pencatatan snapshot dalam batas cleanup; pastikan kegagalan setup maupun assertion tetap melepas FK dan menghapus history.

- id: F9
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:316
  evidence: Filter `"approve"` juga cocok dengan test existing `"keeps an approved Work Order candidate visible..."` (`candidates.service.test.ts:108`). Test tersebut memanggil `listCandidates` (:122). Pada checkpoint Task 3, kontrak sudah mewajibkan `locked_rate`, tetapi mapper baru diperbaiki Task 4; response parse tetap gagal. Pemindahan full-suite checkpoint belum membuat checkpoint terarah ini GREEN.
  fix: Gunakan regex khusus dua test baru, misalnya `^purchase PO candidate service approve (locks|with no valid snapshot)`, sesuai nama lengkap test. Pertahankan full-suite checkpoint setelah Task 4.

- id: F11
  severity: medium
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:859
  evidence: Test card Task 6 meminta popup HTML berisi `"kurs terkunci 9/10/2026"`, lalu :865 menjanjikan GREEN seluruh candidate suite. Card memakai renderer print nyata; base `candidates-print.ts:59–62` hanya memakai snapshot live dan belum menghasilkan label lock. Renderer baru berubah Task 8. Semua row terkunci → live query dimatikan → assertion HTML gagal pada Task 6.
  fix: Task 6 verifikasi tombol aktif dan tidak ada request live. Pindahkan assertion isi popup beserta checkpoint integrasinya setelah Task 8, atau selesaikan renderer sebelum checkpoint tersebut.

- id: F12
  severity: low
  path: docs/superpowers/plans/2026-10-11-rm-work-order-rate-lock.md:1039
  evidence: Input USD APPROVED dengan lock + CNY DRAFT tanpa kurs live menghasilkan `rateSources` berisi USD, tetapi `idrTotal=null`. Cabang :1042 mencetak hanya `"Kurs CNY belum tersedia"`; sumber dan tanggal lock USD hilang dari grand-total note. List :820 juga menyembunyikannya. Spec :18 dan :104 meminta tanggal lock pada catatan total dan seluruh `rateSources`.
  fix: Render sumber kurs yang tersedia secara independen dari kelengkapan total IDR; tampilkan pesan missing-rate bersamanya. Tambahkan kasus campuran locked + missing.

Coverage: Spec 165 baris dan plan 1.110 baris dibaca penuh; laporan r1/r2, seluruh aturan dan skill wajib beserta referensi relevan diperiksa. Kode base diperiksa untuk schema/FK/index, backfill, writer histori kurs, approval/audit/RBAC, demotion/reset/reapproval, mapper/response parse, invalidation, helpers/totals, list/card/Detail/print, fixture/preload, scripts dan hooks. Disposisi: **F1 partial; F2 resolved; F3 resolved; F4 resolved; F5 resolved; F6 resolved; F7 resolved; F8 resolved; F9 partial; F10 resolved** melalui penyelarasan lokasi tanggal pada spec. F11/F12 temuan baru. CLI help mengonfirmasi `--test-name-pattern` memakai regex.

Limitations: Review statis, read-only; tanpa test, gate, migration, browser, mutation Git/GitHub, pembacaan secret `.env`, atau agent tambahan. CodeGraph MCP tidak tersedia; CLI menghasilkan `error: unknown command 'explore'`, lalu fallback `rg`. `RTK.md` dan `docs/DESIGN.md` tidak ditemukan. HEAD tetap `6fa774bac343dfd830dea8db391f88912dba7d70`; dokumen tetap untracked. Hash frozen/original cocok pada awal dan akhir: spec `84a201a1afdd6531595727524223caa2b8a0817b9eb4409468ac91861371962c`; plan `7ff3fb1925e647480b8578849566f0524b10d2537969516f97432fad9082852b`. Verdict mengikat snapshot tersebut saja, bukan approval formal dokumen committed.

## Coordinator verification and disposition

The coordinator applied `receiving-code-review`, verifying each finding against the revised snapshots and the named source base. Findings are accepted as plan defects; remediation is pending with the author. The review request does not authorize spec/plan rewrites or implementation.

| Finding | Disposition | Verified basis |
| --- | --- | --- |
| F1 | Accepted; remediation pending | The plan wraps the existing route-test body in `try`, including its block-scoped `rm` declaration. The `finally` references that variable outside its scope, before deleting the history row. |
| F9 | Accepted; remediation pending | Bun CLI help confirms a regex name filter. `approve` matches existing parameterized tests named `keeps an approved...`, which call the list mapper before Task 4 provides required `locked_rate`. |
| F11 | Accepted; remediation pending | The Task 6 card test uses the real print renderer and asserts a lock label that is implemented only in Task 8. Task 6 therefore cannot reach the stated GREEN checkpoint. |
| F12 | Accepted; remediation pending | The summary retains available rate sources but sets `idrTotal` to null if another row is missing a rate. List and print render source notes only in the complete-total branch, contrary to the spec's complete source/date note requirement. |

Prior findings: F1/F9 remain partially resolved; F2/F3/F4/F5/F6/F7/F8/F10 are resolved in the current plan/spec. F11/F12 are new. Counts: 3 medium, 1 low, no high. Verdict: REVISE, not approval.

HEAD and spec/plan hashes matched at report creation. Documents remain untracked, so this is a snapshot-bound review rather than formal committed-document approval. No tests, gates, migrations, browser checks, or Git/GitHub mutations ran. The coordinator inspected CLI help and static source, and created only this report. The three-round limit has been reached; remaining findings require an author/user decision, not automatic convergence rounds.

## Author remediation (plan revised, 2026-10-12)

All four findings verified and accepted. This round the author also re-read the whole plan end to end instead of patching by search-and-replace; the extra fixes from that pass are listed last.

- F1 — fixed. The routes test is now written out in full: `const { body, rm } = await draftFields(...)` and `snapshot` are declared before `try`, the original assertions sit inside `try`, and `finally` clears the lock by `rm.id` and deletes the snapshot by id.
- F9 — fixed. New backend tests are named `rate lock: approve …`, `rate lock: editing …`, `rate lock: bucket rows …`; T3 runs `--test-name-pattern "rate lock: approve"` / `"rate lock: editing"`, which cannot match the pre-existing `keeps an approved Work Order …` tests. Full-file checkpoint stays in T4 Step 5.
- F11 — fixed. The T6 card test asserts only enabled + one `document.write` + no `/master/exchange-rates` call; the `kurs terkunci 9/10/2026` HTML assertion moves to T8 Step 5, after the print renderer emits the label.
- F12 — fixed. `rateSourcesHtml` (print) and the list's rate-source line render whenever `rateSources.length > 0`, independent of `idrTotal`; tests cover a locked USD row next to an EUR row without a rate (list + print).
- Read-through extras: T7 test name corrected (APPROVED rows still load the live rate for the compare table); T8 fixture note corrected; T6 import line includes `lockStatusLabel`; T1 adds the `erp_v1`/production `prisma migrate deploy` handoff note (never run from the plan); T3 Step 5 pins `saveWorkOrder` and `RequestRmWorkOrderSaveDTO` from the actual code; CHANGELOG text mentions `belum terkunci`.

The reviewer's three-round limit is reached; the user decides whether to request a fourth round or approve the plan for execution.
