# QA: mutation-outcome-states

Date: 2026-11-25 · Branch: `feature/mutation-outcome-states` · Plan: [2026-11-25-mutation-outcome-states](../plans/2026-11-25-mutation-outcome-states.md)
Modules: [purchase/tracking](../modules/purchase/tracking/ui.md) (pilot), platform ADR [0015](../architecture/0015-mutation-outcome-states.md)
Head commit: `faa94aaad` · Team mode: solo · QA holder: kujangga (QA session: `claude:claude-opus-5-5`, read-only on code)
Result: PASS · Sign-off: kujangga (white box, QA session) and the user (black box), 2026-11-25

## Environment

- API: not started · Web: not started · Database: none (the `fe` track runs Vitest only; no backend change)
- Accounts per role: Vitest fixtures (tracking writer, tracking reader without the write grant, act-as session)
- Tools: Vitest 4 (`test:logic`, `test:ui`) with jsdom and the real TanStack Query client; `@tanstack/query-core`
  5.104.0. Browser verification: skipped — not requested (user, end stop 2026-11-25; FQ06).

## Black box

Each case runs the real screen components (TrackingDetail, the real shipment sheet, the real hook and slot) with only
the service mocked, unless the evidence names a hook-level test. Evidence paths are under `apps/web/src/test/`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | New shipment, Simpan; `fetch` rejects | Sheet open, fields read-only, `Status penyimpanan belum pasti` with `Periksa Data` and `Kirim Ulang` | As expected | PASS | `purchase/tracking/tracking-shipment-sheet.test.tsx` → "resends a bodyless 500 with the identical command and keeps the form read-only"; `purchase/tracking/use.tracking.test.tsx` → "a committed create with a lost answer replays the same payload and key" |
| BB2 | AC2 | negative | Server answers 500 `INTERNAL_SERVER_ERROR` / 502 HTML body | Uncertain state, approved body text | As expected | PASS | `lib/mutation-outcome.test.ts` → "classifies typed lost answers as uncertain"; sheet test "resends a bodyless 500 …" |
| BB3 | AC3 | boundary | Opted-in write answers 201 with an unreadable body | `ApiOutcomeUnknownError('unreadable')`, uncertain state | As expected | PASS | `lib/api.outcome.test.ts` → "wraps an unreadable successful body when opted in" |
| BB4 | AC4 | negative | Server answers 422 with `details` | Messages at the fields, no uncertain state, form editable | As expected | PASS | `purchase/tracking/tracking-shipment-sheet.test.tsx` → "maps a 422 item quantity issue to that row and keeps submit server-authoritative" |
| BB5 | AC5 | negative | Opted-in write answers 503 with a domain code | Confirmed failure with the server message | As expected | PASS | `lib/mutation-outcome.test.ts` → "classifies a 5xx domain error as a confirmed failure" |
| BB6 | AC6 | main | First Simpan committed, answer lost; Kirim Ulang; server replays 200 | One more call with K and P, one success toast, sheet closed | As expected | PASS | `purchase/tracking/tracking-detail.test.tsx` → "AC6, AC21: keeps an uncertain attempt through a terminal read, restores it through Periksa Akses, and Kirim Ulang resends it …"; `hooks/use.command-outcome.test.tsx` → "resends the same payload and key, refuses changed input, and serializes fast resends" |
| BB7 | AC7 | abuse | Try to edit a field while uncertain | Field takes no input; the next send uses K and P | As expected | PASS | sheet test "resends a bodyless 500 … keeps the form read-only"; hook test "resends the same payload and key, refuses changed input …" |
| BB8 | AC8 | main | Close the sheet while uncertain | `Tutup tanpa memastikan status?`; Batal keeps it; Tutup closes; next open has a new key | As expected | PASS | sheet test "Batal asks before dropping an uncertain attempt"; "a resend that starts first blocks close in the same event turn" |
| BB9 | AC9 | negative | Identity changes before a resend; also during an offline-paused resend | No send; `Sesi berubah. Muat ulang halaman.`; no Kirim Ulang | As expected | PASS | `use.tracking.test.tsx` → "a current-user identity change before resend drops the pilot attempt without another service call", "an act-as identity change while resend is paused offline sends no second command"; sheet test "shows the identity message and removes Kirim Ulang when resend identity changed" |
| BB10 | AC10 | permission | Kirim Ulang answered 403 | Denial text, no Kirim Ulang, Periksa Data and Tutup remain | As expected | PASS | sheet test "shows the access denial and removes Kirim Ulang after a 403 resend"; `tracking-detail-send-lock.test.tsx` → "a 403 of the running resend removes Kirim Ulang from the reopened sheet (R3-M1)" |
| BB11 | AC11 | negative | Kirim Ulang answered 409 `STALE_VERSION` (post-replay code) | Form unlocks, stale notice, draft kept | As expected | PASS | `tracking-detail-send-lock.test.tsx` → "REASON_REQUIRED of a running update resend unlocks the reopened edit …", "a listed post-replay code of the running resend unlocks the reopened form …"; hook test "unlocks after a listed post-replay code" |
| BB12 | AC12 | main | Simpan succeeds 201; refetch fails | One success toast, sheet closed, no error toast, `Pengiriman tersimpan. Data terbaru gagal dimuat.` with Muat Ulang | As expected | PASS | `tracking-detail.test.tsx` → "AC12: a save whose refresh failed shows one success toast and the saved-but-stale notice after the sheet is gone" |
| BB13 | AC13 | main | Muat Ulang succeeds / fails / stays paused | Notice gone / kept / kept | As expected | PASS | `tracking-detail.test.tsx` → "a fresh retry of every active PO read clears the notice …", "a failed retry keeps the notice and re-enables the action"; `use.tracking.test.tsx` → "a confirmed save whose refresh is paused offline reports refresh-failed" |
| BB14 | AC14 | main | Simpan succeeds and the refetch succeeds | No refresh notice | As expected | PASS | `tracking-detail.test.tsx` → "a save with a fresh refresh shows one success toast, no error, and closes the sheet" |
| BB15 | AC15 | regression | Edit answered 409 `STALE_VERSION` | Stale notice, draft stays | As expected | PASS | `use.tracking.test.tsx` → "keeps the cache untouched on STALE_VERSION …", "does not refetch tracking reads after a confirmed STALE_VERSION failure" |
| BB16 | AC16 | regression | Call without the flag; `fetch` rejects / 2xx unreadable | Behavior as before | As expected | PASS | `lib/api.outcome.test.ts` → "keeps rejected fetches and unreadable successful bodies unchanged without the option" |
| BB17 | AC17 | main | Periksa Data on a new shipment; reload fails or stays paused | Detail and shipment list refetch; sheet locked; error shows; actions stay | As expected | PASS | `use.tracking.test.tsx` → "Periksa Data refetches detail, the shipment list, and the edited shipment", "M3: Periksa Data does not fail when only the history read fails …"; sheet test "Periksa Data keeps the uncertain form locked when its reads fail" |
| BB18 | AC18 | regression | Close or resubmit while saving | Nothing happens | As expected | PASS | sheet test "does not start a command while one is pending, even with valid data", "two submits of valid data in one render send one create …" |
| BB19 | AC20 | negative | Committed first Simpan, lost answer; Kirim Ulang answered 429 | Still uncertain, read-only, server message, Kirim Ulang stays; changed payload sends nothing | As expected | PASS | `use.tracking.test.tsx` → "a 429 resend keeps a changed payload blocked in the tracking pilot" |
| BB20 | AC21 | main | Uncertain new shipment; Periksa Data 403; Periksa Akses after access returns; Buka Form; Kirim Ulang | Denial screen with the pending Alert; then restore and resend K and P; no navigation | As expected | PASS | `tracking-detail.test.tsx` → "AC6, AC21: …"; `tracking-detail-send-lock.test.tsx` → "a terminal read, then access back before the POST settles …" |
| BB21 | AC22 | negative | Identity changes before access returns | Pending attempt dropped; next open is a new draft | As expected | PASS | hook test "does not resend after an identity change and drops the caller-owned attempt"; `tracking-detail-send-lock.test.tsx` → "an act-as session ends during save A, then save B: the identity error of A leaves B untouched (R3-H1)" |
| BB22 | AC23 | negative | Kirim Ulang answered generic 422 `VALIDATION_ERROR` | Stays uncertain, read-only, no new key | As expected | PASS | hook test "R4-M1: acknowledge releases only the shown key, and only for a listed post-replay code" |
| BB23 | AC24 | boundary | First attempt used the last `shippable_qty` | Tambah Pengiriman hidden; page Alert with Buka Form restores the sheet | As expected | PASS | `tracking-detail.test.tsx` → "shows Buka Form even when no new shipment can be added" (shippable 0, terminal read, Buka Form opens the uncertain sheet with Kirim Ulang) |
| BB24 | BR15, H1 | abuse | While a save is pending, open another shipment (`Lihat`) and try to save | Read-only, no Simpan, no service call | As expected | PASS | `tracking-detail.test.tsx` → "H1: while a save is pending another shipment opens read-only …"; sheet test "H1: a sheet opened while another shipment holds the pending save is read-only" |
| BB25 | BR15, H3 | abuse | Terminal read during an in-flight POST, access back before it settles | No Tambah Pengiriman, one POST; lost answer resent with the same key | As expected | PASS | `tracking-detail-send-lock.test.tsx` → "a terminal read, then access back before the POST settles: no second add, no second POST …" |
| BB26 | R4-M2 text | main | A confirmed first-send failure while no sheet is open | Page Alert `Penyimpanan pengiriman ditolak. Buka form untuk melihat alasannya.`; denial screen variant with Periksa Akses | As expected | PASS | `tracking-detail-send-lock.test.tsx` → "a confirmed first-send failure that no sheet has shown shows the rejected text on the page …", "… on the denial screen, with Periksa Akses" |
| BB27 | R5-M4 text | main | Shipment read 404 while a first-send rejection waits | `Penyimpanan pengiriman ditolak. Alasannya tidak dapat ditampilkan …` with Tutup; page not locked | As expected | PASS | `tracking-detail-send-lock.test.tsx` → "R5-M4: a shipment read that fails with 404 while the detail is fine …" |
| BB28 | FS01 | permission | Reader without the tracking write grant in the uncertain state | No Kirim Ulang | As expected | PASS | sheet test "does not show Kirim Ulang to a read-only user" |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/web/src/lib/mutation-outcome.ts:6-19` | Uncertain for `ApiOutcomeUnknownError`, non-API errors, bodyless 4xx, 5xx without a code or `INTERNAL_SERVER_ERROR`; failure for a 4xx with a body and other 5xx codes | `lib/mutation-outcome.test.ts` (3 tests) | PASS | Fail-safe after O1 |
| WB2 | BR1, BR12 | `apps/web/src/lib/api.ts:264,273,304-305,334` | Flag on: network, unreadable, identity (incl. StaleSessionError); flag off: unchanged | `lib/api.outcome.test.ts` (6 tests) | PASS | |
| WB3 | BR2 | `apps/web/src/hooks/use-command-outcome.ts:164-214` | In-flight ref and slot claim refuse a second send | hook "H2" tests (2), "H3: a second hook on the slot …" | PASS | |
| WB4 | BR3, BR4 | `apps/web/src/hooks/use-command-outcome.ts:216-268` | Resend uses the slot key and payload; changed payload refused | hook "resends the same payload and key, refuses changed input …" | PASS | |
| WB5 | BR5 | `apps/web/src/hooks/use-command-outcome.ts:280` | `discard` refused while a send runs; drops the attempt otherwise | hook "clears an attempt on discard and blocks discard while a send is in flight" | PASS | |
| WB6 | BR6 | `apps/web/src/hooks/use-command-outcome.ts:95,103,110,223` | Identity read inside `mutationFn` and before a resend; `isCurrent` passed | hook "checks identity again when an offline resend resumes", "reads the live identity when an offline-paused resend resumes …", "R4-M4 …" | PASS | |
| WB7 | BR7 | `apps/web/src/hooks/use-command-outcome.ts:246,308`; `apps/web/src/features/purchase/tracking/use.tracking.ts:211-212` | Only listed post-replay codes unlock; `acknowledge(key)` checks key and code | hook "R4-M1 …", "unlocks after a listed post-replay code"; pilot "a 429 resend keeps a changed payload blocked" | PASS | Codes proved per command (ledger T10) |
| WB8 | BR8, BR10 | `apps/web/src/hooks/use-command-outcome.ts:126` | Refresh runs after the commit, outside the mutation; a commit-hook failure is a refresh failure | hook "M1: …" (2), "keeps a confirmed commit successful when its target refresh fails" | PASS | |
| WB9 | BR9 | `apps/web/src/lib/query-refresh.ts:37-50` | Fresh only when each started fetch settled with new data; missing, disabled, static, paused, or replaced targets are not fresh | `lib/query-refresh.test.ts` (11 tests) | PASS | Residual R6-M1/M2 accepted |
| WB10 | BR11 | `apps/web/src/hooks/use-command-key.ts:10-44` | Same payload reuses the key; changed payload rotates; success and release codes release | `hooks/use.command-key.test.tsx` (3); pilot "reuses a key after a confirmed failure, rotates for changed input, and resets it after success" | PASS | |
| WB11 | BR12 | `apps/web/src/features/purchase/tracking/tracking.service.ts:128,144` | Shipment writes opt in and pass `isCurrent` | `purchase/tracking/tracking.service.test.ts` → "the shipment writes pass the identity guard and opt in to unknown outcomes" | PASS | |
| WB12 | BR13 | `apps/web/src/hooks/use-command-outcome.ts:271` | Periksa Data reads its own targets; failure stays local | hook "M3 …", "does not report an uncertain Periksa Data failure as a saved refresh failure" | PASS | |
| WB13 | BR15 | `apps/web/src/hooks/use-command-attempt-slot.ts:51-104`; `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:171` | One slot per page; compare-and-set per key; claim before queueing | `hooks/command-attempt-slot.test.ts` (9), `hooks/use.command-attempt-slot.test.tsx` (3), hook "R3-H1 …", "R3-H2 …" | PASS | AB5, AB6 accepted risks |
| WB14 | BR15, H1 | `apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:90`; `tracking-detail.tsx:142,157` | Other shipment sheets read-only while the slot is taken | detail and sheet "H1 …" tests | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe | `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md` | 0 | PASS |

`bun run check:security -- --base d3109b3f4 --head f571f97ae` → `security-quality: PASS (68 changed files, 1 security scope(s))`.

CODE review (other model family for rounds 1; user override from round 2): `agy:gemini-4-neon-high` round 1, then
`codex:gpt-6.2-sol` xhigh rounds 2–6. Final round 6 verdict REVISE with 0 high; its 3 medium findings are accepted by
the user; record `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r6.md`. Rounds 3–6 ran as user-approved
exceptions to the Standard cap (plan → Clarifications).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | high | CODE r4 R4-H1 | A navigation away from the PO detail during a save ends the attempt; a later save can use a new key (AB5) | FE | accepted by the user (2026-11-25); backlog B8 |
| Q2 | high | CODE r4 R4-H2 | An identity round trip (act-as start and end) during a save ends the attempt (AB6) | FE | accepted by the user (2026-11-25); backlog B8 |
| Q3 | medium | CODE r6 R6-M1 | Refresh can read as fresh after a manual cache write and a cancel | FE | accepted by the user (2026-11-25); backlog B9 |
| Q4 | medium | CODE r6 R6-M2 | Refresh result waits behind a paused replacement fetch while offline | FE | accepted by the user (2026-11-25); backlog B9 |
| Q5 | medium | CODE r6 R6-M3 | No close action on another shipment's load error while a rejection waits | FE | accepted by the user (2026-11-25); backlog B9 |
| Q6 | low | CODE r6 R6-L1, R6-L2 | Comment wording in `query-refresh.ts:10`; one weak assertion | FE | accepted risk |
| Q7 | low | process | Workers used one `sed -i` and piped dev iteration commands against L110 in two dispatches; final gates were run unpiped and rerun by the orchestrator | FE | accepted; ledger rows |

## Sign-off

- [x] Every BB and WB row is PASS (automated evidence).
- [x] No high or medium finding is open (Q1–Q5 accepted by the user).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: kujangga (QA session), 2026-11-25 — white box. Black box sign-off (solo mode): the user, 2026-11-25 ("Black box OK? ya").
