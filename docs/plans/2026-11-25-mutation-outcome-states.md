# Mutation outcome states — plan

Branch: `feature/mutation-outcome-states` · Tier: Standard (one track `fe`; pilot module `purchase/tracking`;
platform primitive in `apps/web/src/lib/`) · Base: `origin/main` d3109b3f4 · Mode: solo

Source request: backlog item 3 of 11, "Standardize mutation outcomes for uncertain writes and refresh failures"
(2026-11-25 source comparison with pengiriman-gudang; snapshot ERP 14d52876, rechecked on d3109b3f4).

## Discovery

### Problem and impact

A write can commit on the server while the client never gets a readable answer. A refresh can also fail after a
committed write. Today the web app shows both cases as a failure or hides them. The user then saves again.

- **Who has it:** every user of a write dialog. The pilot users are the tracking writers of `purchase/tracking`
  (Tambah Pengiriman, shipment edit).
- **Outcome:** the web app tells a confirmed success, a confirmed failure, and an uncertain outcome apart. An
  uncertain outcome offers a safe recovery: the same idempotency key with the same payload. A failed refresh after a
  confirmed success never offers the save again.
- **Success signal:** the acceptance criteria below pass as automated tests (logic and UI suites). The QA black-box
  cases pass on the branch.
- **Non-goals:**
  - Backend changes. The backend replay model already fits (Codebase findings F7–F10).
  - Migration of the other write screens (about 19). They become backlog rows and Known deviations.
  - Automatic retry of writes. Mutation `retry` stays 0; query retries stay as they are.
  - Persistence of a pending command across a page reload. No Web Storage, no local server-state cache.
  - Idempotency key pruning (S11 lifetime). The backend has no pruning; nothing to decide now.
- **Affected modules and data:** `apps/web/src/lib/api.ts` (additive option), a new shared primitive in
  `apps/web/src/lib/` or `apps/web/src/shared/`, `apps/web/src/features/purchase/tracking/` (shipment sheet and its
  hook), `docs/DESIGN.md` (Messages), `docs/modules/purchase/tracking/ui.md`, and the skills `frontend-forms`,
  `frontend-api-client`, `frontend-testing`, `frontend-code-review`, `frontend-dev-flow`. No `@erp/shared` contract
  change. No data change.

### Codebase findings

Frontend (`apps/web/src/`):

- **F1 — Network failure is untyped.** `doFetch` is not wrapped (`lib/api.ts:199`). A rejected `fetch` reaches the
  caller as a raw `TypeError`. About 118 sites show `err.message`, so the user reads "Failed to fetch"
  (`features/forecast/use.forecast.ts:200`, `features/purchase/tracking/tracking-form-errors.ts:19`).
- **F2 — A 2xx with an unreadable body is not a success.** `res.json().catch(() => null)` (`lib/api.ts:285`) and
  `return payload as T` (`lib/api.ts:292-295`) return `null` as data. The tracking services then reject it in
  `readResponse` with `ApiClientError(500, INVALID_RESPONSE_MESSAGE)` (`features/purchase/tracking/tracking.service.ts:44-48`).
  The arrival sheet shows that message at form level for a committed arrival
  (`features/purchase/tracking/components/tracking-arrival-sheet.tsx:79-86`). The user reads a failure and can save
  again. (Corrected in review r1, F7.)
- **F3 — A committed 2xx can come back as a 401.** `assertCurrent` runs after the response and after the body read
  (`lib/api.ts:241,288`). A session change in that window throws `ApiClientError(401, STALE_IDENTITY_MESSAGE)`.
- **F4 — No mutation defaults.** `lib/query.ts:3-19` sets query defaults only. No `MutationCache`, no `networkMode`,
  no `onlineManager` in `src/`. TanStack Query v5 defaults apply: mutation `retry` 0, `networkMode` `online`.
- **F5 — Refresh failure after success is not tied to the save.** About 124 `onSuccess` handlers call
  `void invalidateQueries`; about 23 await it. `invalidateQueries` does not reject by default. The tracking detail
  already shows a generic read-failure notice at page level and in the Pengiriman section
  (`features/purchase/tracking/components/tracking-detail.tsx:76`, `tracking-shipments-section.tsx:115`), also after an
  invalidation. No screen tells the user that the save itself was confirmed. A `refetchQueries(..., { throwOnError: true })`
  resolves for a `paused` query (`@tanstack/query-core` 5.104.0 `src/queryClient.ts:523-525`), so a reload while offline
  looks like a success (review r1, F5, F7). The other reload-failed texts belong to the 409 path:
  `TRACKING_RELOAD_FAILED_MESSAGE` (`features/purchase/tracking/components/tracking-stale-notice.tsx:4`),
  `PoConflictNotice` (`features/purchase/po/components/form/po-conflict-notice.tsx:18`).
- **F6 — Four key lifecycles exist, copied per feature.** (A) `useState` key with open and payload reset: FG and RM
  stock adjust, discontinue, prodev, reject reverse, stock opname. (B) `useRef` key with open reset: PO create,
  `useDecisionIdempotencyKey`, candidates. (C) `{fingerprint, key}` ref cleared on success: transfer, transfer policy,
  QC `useQCMutation`, tracking `useCommandKey` (`features/purchase/tracking/use.tracking.ts:182-216`). (D) key in
  dialog state: reject create, receipt reversal. Every family renews the key when the dialog opens again, or mounts a
  new hook per open. The tracking shipment sheet mounts per open (`features/purchase/tracking/components/tracking-detail.tsx:119-131`).
- **F7 — Tests simulate network failure in two shapes.** `new ApiClientError(0, …)`, a shape `apiFetch` never
  produces (`test/purchase/tracking/use.tracking.test.tsx:604-613`), and `new TypeError("Failed to fetch")`
  (`test/qc/incoming/use.incoming.test.tsx:196`). `test/lib/api.test.ts` has no case for a rejected `fetch`, a 2xx
  with an unreadable body, or a 5xx with an HTML body.
- **F8 — Reusable UI exists.** `components/ui/alert.tsx` (variants `default`, `destructive`),
  `components/ui/dialog/dialog.confirm.tsx` (`ConfirmDialog`, stays open when `onConfirm` rejects), the `errorAtom`
  and `notificationAtom` toasts (`shared/store.ts:12-29`). The warning style of `TrackingStaleNotice` is local.

Backend (`apps/api/src/`), read as input only:

- **F9 — Replay returns the first result.** Tracking stores `response` on the journal row
  (`modules/application/purchase/tracking/tracking.service.ts:405-463`). Shipment POST answers 201 first and 200 with
  the identical body on replay (`tracking.controller.ts:71-74`). The replay check runs before the state and version
  guards (`test/purchase/tracking/tracking.write.test.ts:301-312`; lesson L232).
- **F10 — A rejection stores nothing.** The idempotency row is written in the transaction after the effect
  (`tracking.service.ts:441-460`). A 4xx frees the key. Same key with another payload → 409 `IDEMPOTENCY_CONFLICT`
  (`tracking.service.ts:415`).
- **F11 — Keys are scoped per actor.** Tracking: unique `(po_id, actor_id, key)` (`apps/api/prisma/schema.prisma:2229`).
  A replay under another identity runs as a new command. Scope and grant checks run before the replay; a lost grant
  gives 403/404 (`test/purchase/tracking/tracking.write.test.ts:315-326`).
- **F12 — Keys never expire.** No TTL, pruning, or retention job (`docs/modules/purchase/tracking/data.md:27`).
- **F13 — No lookup by key.** No endpoint returns a result for an idempotency key. The journal
  (`GET /:poSlug/changes`) has no key field. A replay is the only proof that one command applied.
- **F14 — A 5xx can follow a commit.** `errorHandler` answers 500 `INTERNAL_SERVER_ERROR`
  (`middleware/error.handler.ts:64-67`). `ServiceUnavailableError` answers 503 with a domain code before execution
  (`lib/errors.ts:77-87`). PR #444 (best-effort enqueue catch) fixed one post-commit failure path.
- **F15 — Tracking checks access and rate before the replay, and the domain rules after it.** The global rate limiter
  runs before every route (`apps/api/src/app.ts:93-98`). `executeCommand` checks the write grant (403), the PO scope
  and category (404), locks the PO, reads the stored response, and only then runs `command.run` with the revision
  (409 `STALE_VERSION`) and quantity (422) checks (`modules/application/purchase/tracking/tracking.service.ts:420-438`).
  A rejection raised in `command.run` proves that this actor and key have no stored command. A rejection before the
  replay (429, 401, 403, 404) proves nothing about an earlier attempt (review r1, F1).

Practice:

- **Practice:** a network failure leaves the outcome unknown; retry with the same key and the same parameters, and
  never with a new key until the outcome is resolved. A 500 is indeterminate. — Stripe, "Advanced error handling",
  <https://docs.stripe.com/error-low-level> (read 2026-11-25).
- **Practice:** the server saves the first status and body per key after execution begins and returns it on retry;
  validation errors and concurrent conflicts are not saved; a key reused with other parameters is an error. — Stripe,
  "Idempotent requests", <https://docs.stripe.com/api/idempotent_requests> (read 2026-11-25).
- **Practice:** the client generates the key; a request still in progress gets 409; the same key with another payload
  gets 422. — IETF `draft-ietf-httpapi-idempotency-key-header-09` (21 Nov 2026, active, expires 25 May 2027),
  <https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/>. The request said the draft expired on
  2026-04-18; that is out of date. ERP keeps 409 `IDEMPOTENCY_CONFLICT` for another payload (F10).
- **Practice:** a promise returned from `onSuccess` keeps the mutation pending until it settles
  (TanStack Query v5, "Invalidations from Mutations",
  <https://tanstack.com/query/v5/docs/framework/react/guides/invalidations-from-mutations>). If it rejects, the
  mutation goes to `error` after the server committed (source: `@tanstack/query-core` 5.104.0 `src/mutation.ts:346-435`).
  The primitive must keep the commit result apart from the refresh result.
- **Practice:** mutations do not retry by default; `networkMode` `online` holds a mutation while the device is
  offline (TanStack Query v5, "Mutations", <https://tanstack.com/query/v5/docs/framework/react/guides/mutations>).
- **Practice:** a page or section status uses `Alert`; a toast never carries a warning or a decision; confirm only an
  action that loses unsaved work (`docs/DESIGN.md` DS-M01–DS-M03).

Recommendation: promote the tracking `useCommandKey` model (key per payload, release on success or
`IDEMPOTENCY_CONFLICT`) into one shared primitive that also holds the outcome state. Add an opt-in `apiFetch` option
that turns a rejected `fetch` and an unreadable 2xx body into one typed "outcome unknown" error. Pilot it on the
tracking shipment sheet.

### Weak points of the request

1. **FS10 invites the duplicate.** FS10 renews the key when a dialog opens
   (`.agents/skills/frontend-api-client/references/client.md:311-321`). After a lost response, close and reopen give a
   new key, so the server runs the command again. Evidence: F6, F11. This change amends FS10.
2. **"The backend is already safe" holds only for the same identity.** A replay under another identity is a new
   command (F11). A replay after a lost grant gets 403/404 while the first attempt may have committed. BR6 covers it.
3. **`apiFetch` hides a committed write (F2).** The opt-in option fixes it for the pilot only. Tandai Tiba keeps the
   defect until it adopts the option (backlog row B1).
4. **Reconciliation through reads is a heuristic (F13).** Only a replay proves the outcome. "Periksa Data" helps the
   user look; "Kirim Ulang" resolves.
5. **The pilot leaves about 19 screens on the old lifecycles (F6).** The rule change applies to new or changed write
   hooks; the rest become Known deviations and backlog rows.

### Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A write sent through the primitive ends in one outcome. Confirmed success: a 2xx with a readable body. Confirmed failure: a 4xx with a body, or a 5xx whose body has a domain code other than `INTERNAL_SERVER_ERROR`. Uncertain: a rejected or aborted `fetch`, a 2xx with an unreadable body, or a 5xx without the backend envelope or with `INTERNAL_SERVER_ERROR` | User Q5; Stripe error handling; F2, F14 | primitive + `apiFetch` opt-in | planned |
| BR2 | While a write is saving, the form cannot submit again and the sheet cannot close | `docs/modules/purchase/tracking/ui.md:93` | primitive + sheet | planned |
| BR3 | An uncertain outcome keeps the sheet open and the fields read-only. A warning `Alert` shows the title "Status penyimpanan belum pasti", the body of Q9, and the actions "Periksa Data" and "Kirim Ulang" | User Q2, Q7 (Set A), Q9; DS-M01, DS-W03 | sheet | planned |
| BR4 | "Kirim Ulang" sends the same idempotency key and the same payload as the attempt that became uncertain | User Q2; Stripe; S11 (F9) | primitive | planned |
| BR5 | Closing the sheet while the outcome is uncertain asks "Tutup tanpa memastikan status?" first. "Tutup" discards the pending command; "Batal" keeps the sheet | User Q2, Q7; DS-M03, DS-W04 | sheet | planned |
| BR6 | When the session identity changes, or "Kirim Ulang" gets 401, 403, or 404, the sheet stops offering "Kirim Ulang". The outcome stays uncertain. Only "Periksa Data" and "Tutup" remain. The identity is compared at the moment of each network send, also for a send that waited offline | User Q6; F3, F11; review r1 F2 | primitive + sheet | planned |
| BR7 | A rejection of "Kirim Ulang" proves that no command applied only when its code is raised by the server after its replay check and by nothing before it. The caller lists these exclusive codes (tracking: the tracking codes that only `command.run` raises, F15). Then the form unlocks and shows the failure as for a first attempt. Every other rejection keeps the outcome uncertain and the form locked: 429, 400, the generic 422 `VALIDATION_ERROR` (the route validator raises it too), 409 `IDEMPOTENCY_CONFLICT`, and 5xx. After a 429 the `Alert` shows the server message and "Kirim Ulang" stays | F9, F10, F15; user, review r1 F1, review r2 F1 | primitive + sheet | planned |
| BR8 | A confirmed success shows the success toast, closes the sheet, releases the key, and starts the refresh of the affected data | `ui.md:93`; F6 | primitive + sheet | planned |
| BR9 | When the refresh after a confirmed success fails, the affected section shows "Pengiriman tersimpan. Data terbaru gagal dimuat." with "Muat Ulang". No error toast shows and no save is offered again. A successful reload removes the message. A refresh succeeds only when every target read finished with fresh data; a paused, cancelled, or skipped read counts as failed | User Q3, Q7; F5; review r1 F5 | primitive + tracking detail | planned |
| BR10 | A refresh result never changes the outcome of the write: a failed refresh never turns a confirmed success into a failure | TanStack `mutation.ts:346-435` | primitive | planned |
| BR11 | A confirmed failure keeps today's behavior: field errors at the field, 409 `STALE_VERSION` shows the stale notice, an unchanged retry reuses the key, a changed payload gets a new key | `ui.md:83`; `use.tracking.ts:182-216` | primitive + sheet | planned |
| BR12 | Only calls that opt in get the typed "outcome unknown" error from `apiFetch`. Other calls behave as today | User Q4 | `lib/api.ts` | planned |
| BR13 | "Periksa Data" reloads the PO detail and the shipment list (`GET /:poSlug`, `GET /:poSlug/shipments`; an edit also reloads `GET /:poSlug/shipments/:shipmentSlug`). The sheet stays open and locked. A failed reload (BR9 definition) shows its error and keeps the actions | User Q2; F13; review r1 F4 | sheet | planned |
| BR14 | The skills carry the rule: FS10 keeps the key while an outcome is uncertain; a new FS rule (FS12) defines the outcome states; a new FQ rule (FQ08) requires the failure-path tests. The gate is review (`frontend-code-review`). Older screens are Known deviations with backlog rows | User Q8; request "Dev-flow follow-up" | skills, `docs/DESIGN.md` | planned |
| BR15 | The PO tracking detail page owns the pending attempt of its shipment sheet. A terminal read (401, 403, 404) hides the data and the sheet as today, but the pending attempt stays in memory. When access returns and the user opens the same sheet (new shipment, or the same shipment), it opens in the uncertain state with the same key and payload. The pending attempt ends only through a confirmed "Tutup" (BR5), a resolved outcome, a navigation away from the PO detail or a page reload, or an identity change. While it exists, the detail shows a warning `Alert` "Status penyimpanan pengiriman belum pasti." with "Buka Form", which opens the sheet in the uncertain state whether or not "Tambah Pengiriman" is shown. On the denial screen of a terminal read the same `Alert` shows without PO data, with "Periksa Akses", which refetches the detail and keeps the page mounted | User, review r1 F3, review r2 F3 and F9; `tracking-detail.tsx:86,142-153` | tracking detail + primitive | planned |

### Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR3 | Given a new shipment draft, when "Simpan" is sent and `fetch` rejects, then the sheet stays open, the fields are read-only, and the warning shows "Status penyimpanan belum pasti" with "Periksa Data" and "Kirim Ulang" | `/purchase/tracking/$poSlug` | logic + UI test |
| AC2 | BR1 | Given a shipment draft, when the server answers 500 `INTERNAL_SERVER_ERROR` or 502 with an HTML body, then the outcome is uncertain as in AC1 | same | logic test |
| AC3 | BR1 | Given an opted-in write, when the server answers 201 with an unreadable body, then `apiFetch` throws the "outcome unknown" error and the sheet shows AC1 | same | `apiFetch` unit + logic test |
| AC4 | BR1, BR11 | Given a shipment draft, when the server answers 422 with `details`, then each message shows at its field, no uncertain warning shows, and the form stays editable | same | logic + UI test (server rejection) |
| AC5 | BR1 | Given an opted-in write, when the server answers 503 with a domain code, then the outcome is a confirmed failure with the server message | `-` | logic test |
| AC6 | BR4, BR8 | Given the first "Simpan" committed but `fetch` rejected (key K, payload P), when the user selects "Kirim Ulang" and the server replays 200, then the service gets exactly one more call with K and P, one success toast shows, and the sheet closes | same | logic + UI test (commit with lost response) |
| AC7 | BR3, BR4 | Given an uncertain outcome, when the user tries to edit a field, then the field does not accept input and the next send still uses K and P | same | UI test |
| AC8 | BR5 | Given an uncertain outcome, when the user closes the sheet, then "Tutup tanpa memastikan status?" shows. "Batal" keeps the sheet and its state. "Tutup" closes it, and the next open starts a new draft with a new key | same | UI test |
| AC9 | BR6 | Given an uncertain outcome, when the session identity changes, then "Kirim Ulang" is gone and "Sesi berubah. Muat ulang halaman." shows. Given a "Kirim Ulang" that waits offline, when the identity changes and the device goes online, then no request is sent | same | logic test |
| AC10 | BR6 | Given an uncertain outcome, when "Kirim Ulang" gets 403, then "Kirim Ulang" is gone, the denial message shows, and only "Periksa Data" and "Tutup" remain | same | logic test |
| AC11 | BR7 | Given an uncertain outcome, when "Kirim Ulang" gets 409 `STALE_VERSION` (a code only `command.run` raises), then the form unlocks and the stale notice shows as for a first save | same | logic test |
| AC12 | BR8, BR9, BR10 | Given "Simpan" succeeds with 201, when the refetch of the tracking queries fails, then one success toast shows, the sheet closes, no error toast shows, and the shipments section shows "Pengiriman tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" | same | logic + UI test (commit then refresh failure) |
| AC13 | BR9 | Given AC12, when "Muat Ulang" succeeds, then the message is gone. When it fails, or a read stays paused offline, the message stays | same | UI test + logic test |
| AC14 | BR9 | Given "Simpan" succeeds and the refetch succeeds, then no refresh message shows. Given "Simpan" succeeds while the refetch is paused offline, then the message shows | same | logic test |
| AC15 | BR11 | Given a shipment edit, when the server answers 409 `STALE_VERSION`, then the stale notice shows as today and the draft stays | same | existing test (regression) |
| AC16 | BR12 | Given a call without the option, when `fetch` rejects or a 2xx body is unreadable, then `apiFetch` behaves as today | `-` | `apiFetch` unit test (regression) |
| AC17 | BR13 | Given an uncertain outcome of a new shipment, when the user selects "Periksa Data", then `GET /:poSlug` and `GET /:poSlug/shipments` refetch and the sheet stays locked. When the reload fails or stays paused, its error shows and both actions stay | same | logic test |
| AC18 | BR2 | Given a save in flight, when the user closes the sheet or submits again, then nothing happens | same | existing test (regression) |
| AC19 | BR14 | Given the branch, when the reviewer reads the skills, then FS10, FS12, and FQ08 each have an ID, a gate, and an owning skill | `-` | CODE branch review |
| AC20 | BR7 | Given the first "Simpan" committed and its answer was lost, when "Kirim Ulang" gets 429, then the outcome stays uncertain, the fields stay read-only, the server message shows, and "Kirim Ulang" stays; a submit with another payload sends nothing | same | logic test |
| AC21 | BR15 | Given an uncertain new shipment (K, P), when "Periksa Data" gets 403 and the detail hides the PO, then the denial screen shows "Status penyimpanan pengiriman belum pasti." with "Periksa Akses". When access returns and the user selects "Periksa Akses", the PO shows again with the same page `Alert`; "Buka Form" opens the sheet in the uncertain state, and "Kirim Ulang" sends K and P. No navigation and no page reload happen | same | UI test (detail with the real sheet) |
| AC22 | BR15 | Given AC21 before access returns, when the session identity changes, then the pending attempt is dropped, and the next open starts a new draft | same | logic test |
| AC23 | BR7 | Given an uncertain outcome, when "Kirim Ulang" gets 422 `VALIDATION_ERROR` with details, then the outcome stays uncertain, the fields stay read-only, the message shows in the `Alert`, and no send with a new key is possible | same | logic test |
| AC24 | BR15 | Given an uncertain new shipment whose first attempt used the last `shippable_qty`, when the detail shows the PO again, then "Tambah Pengiriman" is hidden and the page `Alert` "Status penyimpanan pengiriman belum pasti." with "Buka Form" opens the sheet in the uncertain state | same | UI test |

QA scope: report needed: black box AC1–AC18 and AC20–AC24, white box BR1–BR13 and BR15 (`docs/qa/2026-11-25-mutation-outcome-states.md`).

### Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double replay | "Kirim Ulang" selected twice fast | One send; the second click does nothing while saving; the backend replays at most once | S11, BR2, BR4 | logic test | planned |
| AB2 | Key rotation by edit | Change a field after an uncertain outcome to get a new key | Fields are read-only; the key and payload stay K and P | FS10, BR3, BR4 | UI test (AC7) | planned |
| AB3 | Replay as another identity | Sign in as another account, or start act-as, then select "Kirim Ulang" | No send; "Sesi berubah. Muat ulang halaman." | BR6, F11 | logic test (AC9) | planned |
| AB4 | Close and reopen to resubmit | Close the uncertain sheet and enter the same shipment again | The close asks first (BR5). After "Tutup", a new submit is an explicit user choice; BR32 still caps the quantity on the server | BR5 | QA black box | planned |
| AB5 | Navigate away during a save | Start a save on PO A, open PO B while the answer is pending or lost, return to A, and save the same shipment again | Accepted risk (user, CODE r4 scope talk): BR15 ends the pending attempt on a navigation away; the second save gets a new key; BR32 caps the quantity on the server. Backlog B8 | BR15 | – | accepted risk |
| AB6 | Identity round trip during a save | Start a save, start act-as, end act-as, then save the same shipment again as the first account | Accepted risk (user, CODE r4 scope talk): BR15 and AC22 drop the attempt on an identity change; the returning account can save with a new key; BR32 caps the quantity. Backlog B8 | BR15, AC22 | – | accepted risk |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Request; user Q1–Q4 |
| C2 | Actors, permissions, scope | Clear | No new permission. The pilot uses tracking write + tracking read + category read (`docs/modules/purchase/tracking/ui.md:104-106`) |
| C3 | Scope and non-goals | Clear | Problem and impact → Non-goals; user Q1, Q4, Q8 |
| C4 | Rules and examples | Clear | BR1–BR15, AC1–AC24 |
| C5 | Data, lifecycle, delete strategy | N/A | No persisted data. The pending command lives in memory only (constraint: no local server-state cache; FS02) |
| C6 | States and transitions | Clear | BR1–BR10, BR15: idle, saving, confirmed success, confirmed failure, uncertain, refresh failed after success; the pending attempt lives with the detail page |
| C7 | UX flow and list mode | Clear | Shipment sheet and shipments section; no new list (user Q2, Q3, Q7) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4; F3, F11, F15; review r1 F1–F3 |
| C9 | Integrations and background work | N/A | No integration and no job |
| C10 | Non-functional, privacy, compliance | Clear | The key is never rendered and never in the URL (FS10). No personal data added |
| C11 | Impact on modules and the contract | Clear | Problem and impact → Affected; no `@erp/shared` change; no backend change |
| C12 | Terminology | Clear | New UI text approved in Q7 (Set A, identity text from Set B) and Q9 (neutral body). "Kirim Ulang" and "Periksa Data" are new action labels for `docs/DESIGN.md` DS-W01 |
| C13 | Completion signal | Clear | AC1–AC19 with tests or review |

### Clarifications

#### Session 2026-11-25

- Q: Job type and branch? → A: `feature/`, Standard (user).
- Q: Run shape? → A: inline documents; the `fe` executor is `codex:gpt-6-luna` effort xhigh, so the run is a pipeline (user).
- Q: Code reviewer, given the `openai` executor? → A: `agy:gemini-4-neon-high`; doc reviewer `codex:gpt-6.1-sol` effort high (user).
- Q: Transport, finish, GitHub tracking? → A: `orca`; stop before push; no GitHub tracking (user).
- Q1: Pilot workflow? → A: tracking shipment sheet, create and edit (user).
- Q2: Uncertain outcome behavior? → A: lock the form, warning `Alert`, "Kirim Ulang" with the same key and payload, "Periksa Data", confirm before close (user).
- Q3: Refresh failure after success? → A: success toast, close, section `Alert` with "Muat Ulang"; no error toast (user).
- Q4: `apiFetch` scope? → A: opt-in per call; other callers unchanged; tier stays Standard (user).
- Q5: Classification? → A: uncertain = rejected or aborted `fetch`, unreadable 2xx body (opt-in), 5xx without the envelope or with `INTERNAL_SERVER_ERROR`; confirmed failure = 4xx with a body, 5xx with a domain code (user).
- Q6: Identity change or lost access while uncertain? → A: block "Kirim Ulang" (user).
- Q7: UI text? → A: Set A; the identity text from Set B: "Sesi berubah. Muat ulang halaman." (user).
- Q8: Rule rollout? → A: amend FS10, new FS rule, new FT rule, review gate, Known deviations and backlog for older screens (user).
- Q9: The Set A body says "Koneksi terputus" also for a 5xx, where the connection did not break (DS-W03). Which body? → A: one neutral body for every uncertain cause: "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali." (user, Ready stop).
- ASSUMPTION: a page reload while uncertain loses the pending command → the user checks the list; no Web Storage.
- ASSUMPTION: Tandai Tiba (F2 defect) and the production dialog keep today's behavior → backlog row B1 and B2.

#### Design session 2026-11-25 (`feature-design`)

- D1: Where do "Kirim Ulang" and "Periksa Data" sit in the uncertain sheet? → A: "Kirim Ulang" replaces "Simpan" as the one primary footer action; "Periksa Data" is an outline button in the `Alert` (user; DS-B01, DS-B02).
- D2: The saved-but-stale notice and the page-level refresh notice for one failure? → A: the saved notice replaces the page notice while it shows (user).
- D3: Shared primitive and the tracking `useCommandKey`? → A: move the key layer to `src/hooks/` and use it in the three tracking write hooks with no behavior change; the outcome layer serves the shipment sheet only (user).
- Design decision: a failed "Periksa Data" shows "Data terbaru gagal dimuat. Coba lagi." in the uncertain `Alert` (existing tracking read-failure wording, `ui.md` → Uncertain save outcome).
- Design decision: `Alert` gets a `warning` variant; three local warning notices already repeat the warning classes (DRY, ADR 0015 item 10).

#### Review r1 session 2026-11-25 (DESIGN+PLAN, `codex:gpt-6.1-sol`)

- R1-F1: A rejection of "Kirim Ulang" before the replay check (429) proves nothing about the first attempt. Which rejections unlock the form? → A: only the codes that the server raises after its replay check, listed per caller; every other rejection keeps the outcome uncertain (user; BR7 rewritten, AC11 and AC20).
- R1-F3: A terminal read unmounts the detail body and the sheet and drops the pending key. Keep it? → A: the PO tracking detail page owns the pending attempt and restores it when the same sheet opens again (user; BR15, AC21, AC22).
- R1-F2 (accepted, no rule change): the identity check runs at the network send, also after an offline wait (BR6 text, AC9).
- R1-F4, F5 (accepted): `Periksa Data` reads the shipment list for a new shipment; a paused read is not a fresh read (BR9, BR13, AC13, AC14, AC17).

#### Review r2 session 2026-11-25 (cap reached; the user decided)

- R2-F1: `VALIDATION_ERROR` comes from the route validator and from the quantity check, so it proves nothing. → A: only codes that `command.run` alone raises unlock the form; the generic 422 keeps the uncertain state (user; BR7, AC11, AC23).
- R2-F3, R2-F9: no way back to a kept attempt (no retry on the denial screen; "Tambah Pengiriman" hides at zero `shippable_qty`). → A: a page `Alert` with "Buka Form", and "Periksa Akses" on the denial screen (user; BR15, AC21, AC24).
- Review cap: the Standard cap of 2 rounds is reached. → A: one fix-only round r3 on the fix delta; a high or medium finding in r3 goes to the user (user exception to flow §7).

#### CODE review cap 2026-11-25

- CODE r2 (the Standard cap) left 3 high and 9 medium findings open; all checked and accepted. → A: fix every finding, then one fix-only round r3 by `codex:gpt-6.2-sol` xhigh on the fix delta; a high or medium finding in r3 goes to the user (user exception to flow §7).

- CODE r3 (fix-only) left 2 high and 4 medium findings in the attempt-lock mechanism. → A: replace the per-callback updates with one owner-held state machine (compare-and-set per key, claim before queueing, resend results in the slot, `TrackingDetail` keyed per PO), then a last fix-only round r4; a high finding in r4 stops the feature for a scope talk (user).

- CODE r4 (the last fix-only round) reported every r3 finding fixed and found two high findings that extend BR15 (navigation away, identity round trip) plus 6 medium and 1 low. → A: keep BR15 as approved; record R4-H1 and R4-H2 as accepted risks AB5 and AB6 with backlog B8; fix the medium and low findings; one narrow round r5 on that fix delta only, with the BR15 boundaries out of its scope (user).

- A confirmed first-send failure that no sheet has shown yet used the "belum pasti" page text. → A: a dedicated text, `Penyimpanan pengiriman ditolak. Buka form untuk melihat alasannya.` with `Buka Form` (user, DS-W03).

- CODE r5 (narrow) found no high finding; 5 medium and 2 low remain (conformance and UX, no duplicate path). → A: fix all, then one narrow round r6; only low in r6 → APPROVED; a medium left in r6 goes to the user to accept as a risk; no round 7 (user).

- Text for a confirmed rejection when the sheet cannot load the shipment data (R5-M4). → A: `Penyimpanan pengiriman ditolak. Alasannya tidak dapat ditampilkan karena data pengiriman belum dapat dimuat.` with `Tutup` (user).

- CODE r6 (final) found no high finding; 3 medium (R6-M1 refresh state after a manual cache write and cancel; R6-M2 refresh result pending behind a paused replacement fetch; R6-M3 no close on another shipment's load error) and 2 low. → A: accept them as risks; backlog B9; continue to QA and branch-finish (user).

#### Roster change 2026-11-25 (during the CODE r1 fix)

- Implementer → A: `claude:sonnet` (Sonnet 5.5) effort `high` replaces `codex:gpt-6-luna`; it continues from the uncommitted partial fix of the stopped Luna dispatch (user).
- Code reviewer → A: `codex:gpt-6.2-sol` effort `xhigh` replaces `agy:gemini-4-neon-high` from round 2, as a user override of the family rule; the orchestrator showed the clash first (user).

### Ready

Ready: 2026-11-25, user (solo; this developer holds every position).

SA hand-off: the screens are the tracking shipment sheet and the shipments section of the PO tracking detail. `SA`
writes the `ui.md` requirements next (`feature-design` step 6 part A). Open items for `ARC`: none.

## Change brief

- **What changes.** An opt-in `apiFetch` flag and a pure classifier type a lost answer (`apps/web/src/lib/`). The
  tracking key layer moves to `apps/web/src/hooks/use-command-key.ts`; a new outcome layer
  (`apps/web/src/hooks/use-command-outcome.ts`) holds the uncertain attempt and resends it with the same key and
  payload. `Alert` gets a `warning` variant, and two shared notices carry the approved text. The tracking shipment
  sheet and the Pengiriman section of the PO tracking detail are the pilot.
- **Rules.** FS10 keeps the key while an outcome is uncertain. New FS12 (outcome states) and FQ08 (failure-path tests),
  gate `frontend-code-review`. `docs/DESIGN.md` adds DS-M07 (uncertain outcome) and "Kirim Ulang" in DS-W01.
- **Why.** Discovery → Problem and impact, Weak points 1–5.
- **Design.** [ADR 0015](../architecture/0015-mutation-outcome-states.md);
  [`ui.md` → PO tracking detail → Saved, refresh failed](../modules/purchase/tracking/ui.md) and
  [`ui.md` → Shipment sheet → Uncertain save outcome](../modules/purchase/tracking/ui.md).
- **Inspected contract (flow §6.2 step 1).** No Prisma or `@erp/shared` change. The shipment create and update DTOs in
  `packages/shared/src/purchase/tracking/tracking.schema.ts` already carry `idempotency_key`. No contract lock.
- **Non-goals.** Discovery → Non-goals; the other write screens are the Backlog below.

## Per position

Hand-off order: SA → ARC → FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode: one developer holds every
position. `BE` is `n/a`: no backend change.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga | T1–T3 | Ready stop passed (2026-11-25); SA hand-off note in Discovery → Ready | ARC (kujangga) |
| ARC | kujangga | T4–T6, T15–T16 | Start bundle approved, `self-review ARC` row, rules commit (T5) is the fork SHA. Records: ui.md and ADR status, PRD row | FE (kujangga, executor `codex:gpt-6-luna`); after T15: QA (kujangga) |
| BE | n/a | – | – | – |
| FE | kujangga | T7–T14 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track merged into `feature/mutation-outcome-states` | ARC (kujangga) for records |
| QA | kujangga | T17–T20 | CODE branch review `APPROVED`, QA report with white box PASS, black box signed by the user, no open high or medium finding | User (end stop) |

The full gate (`frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/plans/2026-11-25-mutation-outcome-states.md` → Discovery; `docs/modules/purchase/tracking/ui.md` (Screen flow, Elements) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-25 (commit 281efdc7e); ui.md delta in 522cf4464 | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every Elements row names its data | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in Discovery → Ready; next ARC (kujangga) | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification (L007) | T3 |
| T5 | docs | ARC | docs | `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-dev-flow/references/anti-patterns.md`, `.agents/skills/frontend-dev-flow/references/react.md`, `.agents/skills/frontend-api-client/SKILL.md`, `.agents/skills/frontend-api-client/references/client.md`, `.agents/skills/frontend-forms/SKILL.md`, `.agents/skills/frontend-forms/references/form-component.md`, `.agents/skills/frontend-testing/SKILL.md` and its `references/`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`, `.agents/skills/frontend-design/references/ux-writing.md`, `.agents/skills/frontend-design/references/actions-and-messages.md`, `.agents/skills/frontend-design/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md` (FS10 line, L005), `docs/DESIGN.md`, `docs/design.rules.json` | `frontend-design` (Change a rule), `frontend-dev-flow`, `frontend-api-client`, `frontend-forms`, `frontend-testing`, `frontend-code-review` | FS10, FS12, FQ08, DS-M07, DS-W01 | `bun run check:workflow`; `bun -e "await import('./.design-config.ts')"`; `bun run --cwd apps/web test src/test/arch`; `rg -n -e FS12 -e FQ08 -e DS-M07 .agents/skills docs` shows each rule with its ID, gate, and owning skill (AC19); `rg -n -e "per dialog open" -e "dialog opens" .agents/skills docs/DESIGN.md` hits only text that names the uncertain exception (L005, L126). See N1 | T4 |
| T6 | docs | ARC | hand-off | – | none (hand-off) | – | T5 commit = Fork SHA; next FE (kujangga, `codex:gpt-6-luna`). Launch the worker after this commit (L013) | T5 |
| T7 | fe | FE | api-client | `apps/web/src/lib/api.ts`, `apps/web/src/lib/mutation-outcome.ts`, `apps/web/src/test/lib/api.outcome.test.ts`, `apps/web/src/test/lib/mutation-outcome.test.ts` | `frontend-api-client`, `frontend-testing` | FS06, FS12, FT03, FQ01, FQ08 | `bun run --cwd apps/web test:logic src/test/lib/api.outcome.test.ts src/test/lib/mutation-outcome.test.ts` fails first (AC2, AC3, AC5; BR1, BR12); then `bun run --cwd apps/web test:logic src/test/lib` green (AC16). See N2 | T6 |
| T8 | fe | FE | api-client | `apps/web/src/hooks/use-command-key.ts`, `apps/web/src/features/purchase/tracking/use.tracking.ts`, `apps/web/src/test/hooks/use.command-key.test.tsx` | `frontend-api-client`, `frontend-testing` | FS10, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/hooks/use.command-key.test.tsx` fails first; `bun run --cwd apps/web test:logic src/test/purchase/tracking` green with no test edit: production, shipment, and arrival keep their key behavior (L229). See N3 | T6 |
| T9 | fe | FE | api-client | `apps/web/src/hooks/use-command-outcome.ts`, `apps/web/src/test/hooks/use.command-outcome.test.tsx` | `frontend-api-client`, `frontend-testing` | FS10, FS12, FT05, FT09, FQ01, FQ08 | `bun run --cwd apps/web test:logic src/test/hooks/use.command-outcome.test.tsx` fails first: resend with the same key and payload (AC6), refused changed payload (AB2), one send for two fast resends (AB1), identity change and the offline-wait identity change with zero requests (AC9), 403 on resend (AC10), a listed post-replay code on resend (AC11), 429 on resend (AC20), failed refresh keeps the success (AC12, BR10), fresh refresh and a paused refresh (AC14), the pending attempt held outside the hook and dropped on an identity change (AC22). See N4 | T7, T8 |
| T10 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts`, `apps/web/src/features/purchase/tracking/use.tracking.ts`, `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `apps/web/src/test/purchase/tracking/use.tracking.test.tsx` | `frontend-api-client`, `frontend-testing` | FS10, FS12, FD05, FQ07, FQ08 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking.service.test.ts src/test/purchase/tracking/use.tracking.test.tsx` fails first: exact service calls with the flag (FQ07), server rejection (AC4), commit with lost answer then replay (AC6), the exclusive tracking codes and the generic 422 (AC11, AC20, AC23), refresh failure after commit (AC12), Periksa Data reads the detail and the shipment list (AC17). Before the list is written, trace each throw site of each listed code for the shipment create and update commands against the replay check (`tracking.service.ts:420-438`); `rg -n -e STALE_VERSION -e PO_NOT_EDITABLE -e REASON_REQUIRED apps/api/src` is only the inventory. The list is per command: `storeAndArrive` raises `notEditable()` and `staleRevision()` before its replay (`tracking.service.ts:876,880`; review r3 F10) | T9 |
| T11 | fe | FE | ui | `apps/web/src/components/ui/alert.tsx`, `apps/web/src/components/ui/mutation-outcome-notice.tsx`, `apps/web/src/test/components/ui/mutation-outcome-notice.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-M01, DS-M07, DS-W02, DS-W03, DS-C08, FU01 | `bun run --cwd apps/web test:ui src/test/components/ui/mutation-outcome-notice.test.tsx` fails first (text, role, actions); `bun run --cwd apps/web test src/test/arch` (palette) | T6 |
| T12 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-shipments-section.tsx`, `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-B01, DS-B02, DS-M01, DS-M03, DS-M07, DS-W01, DS-W04, FF05, FS12, FQ02, FQ08 | `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-shipment-sheet.test.tsx src/test/purchase/tracking/tracking-detail.test.tsx` fails first: AC1, AC7, AC8, AC13, AC15, AC18, D2; with the detail and the real sheet rendered together (hooks mocked): AC6 (one toast, sheet closed), AC12 (notice in the Pengiriman section after the sheet unmounted), AC21 (restore through "Periksa Akses" and "Buka Form" after a terminal read, no navigation), AC24 ("Buka Form" with "Tambah Pengiriman" hidden), and "Kirim Ulang" against a close in the same event turn (one of them wins, never both); `bun run --cwd apps/web typecheck`. See N5 | T10, T11 |
| T13 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web test:logic`; `bun run --cwd apps/web test:ui src/test/purchase/tracking src/test/components/ui`; `bun run --cwd apps/web typecheck`; security evidence file `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`; ledger row `self-review FE`. No full gate here | T12 |
| T14 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/mutation-outcome-states-fe` merged into `feature/mutation-outcome-states` by the orchestrator (O7); next ARC (kujangga) for records | T13 |
| T15 | docs | ARC | docs | `docs/modules/purchase/tracking/ui.md`, `docs/architecture/0015-mutation-outcome-states.md`, `docs/architecture/README.md`, `docs/prd/README.md` | `module-documentation` | – | Planned items become implemented; ADR 0015 `Accepted`; PRD row `qa`, `Next: QA` at the records step, then `implemented`, `Next: -` at `branch-finish` (solo); links resolve. No Postman change (no endpoint). Committed before the CODE branch review | T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (kujangga) | T15 |
| T17 | qa | QA | black box | `docs/qa/2026-11-25-mutation-outcome-states.md` → Black box | `frontend-testing` | – | One BB case per AC1–AC18 with steps, expected result, and evidence (test name or screenshot under `.design-board/qa/mutation-outcome-states/`); the user signs in the end stop (solo) | T16 |
| T18 | qa | QA | white box | `docs/qa/2026-11-25-mutation-outcome-states.md` → White box, Security review | `frontend-security-review`, `frontend-code-review` | – | One WB row per BR1–BR13 with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T16 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T17, T18 |
| T20 | qa | QA | hand-off | `docs/qa/2026-11-25-mutation-outcome-states.md` → Sign-off | none (hand-off) | – | Sign-off after the user's black box answer, then `branch-finish`; end stop (stop before push) | T19 |

Notes (only decisions a skill template cannot show):

- N1: T5 writes the rules before the code, so the `fe` worker reads the new FS10, FS12, and FQ08 (L013). FS12 names the
  pilot as the reference implementation and lists the older write screens as Known deviations with the Backlog IDs.
- N2: The flag is additive in `RequestOptions`. With it, a rejected or aborted `fetch`, an unreadable 2xx body
  (not 204), and an `assertCurrent` failure after the send throw `ApiOutcomeUnknownError` with a `reason`
  (`network`, `unreadable`, `identity`). Without it, every path stays as today, including the raw `TypeError` and the
  `null` data. The classifier reads `ApiClientError.status` and `apiErrorCode`; a 5xx with no code or with
  `INTERNAL_SERVER_ERROR` is uncertain.
- N3: The move keeps the `IDEMPOTENCY_CONFLICT` release. The hook takes the release codes as a parameter with the
  default `["IDEMPOTENCY_CONFLICT"]`, so it imports no feature enum.
- N4: The refresh runs after `mutateAsync` resolves, never in `onSuccess`, so a rejected refresh cannot turn the
  mutation into `error` (`@tanstack/query-core` 5.104.0 `src/mutation.ts:346-435`). A refresh is fresh only when
  every target query ends with `status` `success`, `fetchStatus` `idle`, and a `dataUpdatedAt` after the call; a
  paused query resolves `refetchQueries` (`queryClient.ts:523-525`), so it counts as failed. The hook takes the
  identity as a reader function. It reads it inside `mutationFn`, immediately before `apiFetch`, and passes
  `isCurrent` to `apiFetch`, so a send that waited offline under `networkMode` `online`
  (`query-core/src/retryer.ts:249-255`: a mutation that cannot start pauses, then runs `mutationFn` later) never goes out under another identity. The pending attempt (payload, key,
  identity, post-replay codes) is a value the caller stores (BR15); the hook reads and writes it through the caller.
- N5: The detail page (`TrackingDetail`, above its terminal-read switch, `tracking-detail.tsx:142-144`) owns two
  values: the saved-refresh state and the pending attempt of the shipment sheet (BR15). Both live in React state of
  that component, in memory only, keyed by the sheet target (new, or the shipment slug) and dropped on an identity
  change. The sheet reports a confirmed commit and its refresh promise through a prop. While the saved notice shows, the page-level `TrackingRefreshNotice` stays hidden (D2). The test at
  `tracking-shipment-sheet.test.tsx:445` ("retries a failed save with unchanged input as the identical command") uses
  a 500 without a body; under BR1 that is uncertain, so the test moves to the "Kirim Ulang" path (L174). If the sheet
  passes 400 lines, extract the uncertain footer into a sibling component (advisory size rule).

## Backlog

Rows for the write screens that keep the old key lifecycle (FS12 Known deviations). Not in this branch.

| ID | Scope | Reason |
|---|---|---|
| B1 | Tracking Tandai Tiba (`tracking-arrival-sheet.tsx`, `useFormTrackingArrival`): opt in to the flag and the outcome layer | Fixes F2: a committed arrival with an unreadable body shows "Pengiriman gagal ditandai tiba" |
| B2 | Tracking production dialog (`useFormTrackingProduction`) | Same tracking module; uncertain state missing |
| B3 | Family A: FG and RM stock adjust, discontinue WO, prodev WO, FG reject reverse, stock opname | Key renewed on open (F6 A) |
| B4 | Family B: PO create draft, PO decisions, RM candidates add-to-PO | Key renewed on open (F6 B) |
| B5 | Family C: warehouse transfer actions, transfer policy, QC `useQCMutation` | No uncertain state (F6 C) |
| B6 | Family D: FG reject create, PO receipt reversal | Key in dialog state; reject create reuses the key for a changed payload (F6 D) |
| B7 | Make the `apiFetch` flag the default for non-GET requests | ADR 0015 → Revisit when |
| B8 | Move the attempt slot to an app-level in-memory store per actor and PO that survives a navigation away and an act-as round trip; keep the attempt of the first actor hidden while another identity is active | Closes AB5 and AB6 (CODE review r4 R4-H1, R4-H2) |
| B9 | Bind refresh freshness to the retryer promise each refresh starts (R6-M1, R6-M2); add a close action to the load error of another shipment's sheet (R6-M3); fix the comment and the weak assertion (R6-L1, R6-L2) | Accepted risks of CODE review r6 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| docs (rules, T5) | ARC: orchestrator session `claude:claude-opus-5-5` | `feature/mutation-outcome-states`, before the fan-out | The T5 files | `apps/`, `packages/` |
| fe | FE: `codex:gpt-6-luna` (effort xhigh) | `feature/mutation-outcome-states-fe` | `apps/web/src/lib/api.ts`, `apps/web/src/lib/mutation-outcome.ts`, `apps/web/src/hooks/use-command-key.ts`, `apps/web/src/hooks/use-command-outcome.ts`, `apps/web/src/components/ui/alert.tsx`, `apps/web/src/components/ui/mutation-outcome-notice.tsx`, `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/lib/`, `apps/web/src/test/hooks/`, `apps/web/src/test/components/ui/`, `apps/web/src/test/purchase/tracking/`, `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md` | `apps/api/`, `packages/`, `.agents/`, `docs/` except its evidence file |
| docs (records, T15) | ARC: orchestrator session | `feature/mutation-outcome-states`, after the `fe` merge | `docs/modules/purchase/tracking/`, `docs/architecture/`, `docs/prd/README.md`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA: orchestrator session (read-only on code) | `feature/mutation-outcome-states`, after the records commit | `docs/qa/2026-11-25-mutation-outcome-states.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-25)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6.1-sol`, effort `high`
- Main executor (the only track): `fe = codex:gpt-6-luna`, effort `xhigh` (user, start-feature step 4) for T7–T13 and the T13 continuation; from the CODE r1 fix dispatch on: `fe = claude:sonnet` (Claude Sonnet 5.5), effort `high` (user, 2026-11-25)
- Parallel executors: `be = none` (no `be` track); `fe` as above
- Code reviewer: round 1 `agy:gemini-4-neon-high` (family google). From round 2: `codex:gpt-6.2-sol`, effort `xhigh` (user override, 2026-11-25). Exception recorded: the reviewer shares the `openai` family with `gpt-6-luna`, which built most of the reviewed code (`prompt-review.md` rule 1, `roster.md` §3); the user accepted that risk
- Review cap: DESIGN+PLAN 2 rounds; whole-branch CODE 2 rounds (Standard, flow §7)
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=kujangga; ARC=kujangga; BE=n/a; FE=kujangga; QA=kujangga`
- QA report: `docs/qa/2026-11-25-mutation-outcome-states.md`
- Contract SHA: `n/a` (no contract change)
- Fork SHA (track worktrees start here): the branch HEAD at fan-out (T5 `fe963f9e8` plus ledger-only commits); the exact SHA is in the `launch` row
- Base commit: `d3109b3f4` (`origin/main` merge base; the CODE branch review diffs from here)
- Environment per track: `fe` runs Vitest only; no database, no Redis index, no API or Vite port
- Permissions: approved by the user in the start bundle (2026-11-25): the `fe` Codex worker runs under Orca with
  `danger-full-access` and approval `never` (`orchestrator/references/transports.md` §3, L092). Its worktree has no
  `apps/api/.env`; the track runs Vitest only. Reviewers run with the `cli` read-only rows

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T2 | claude:claude-opus-5-5 | 281efdc7e → 522cf4464 | Discovery and ui.md delta read against `feature-discovery/references/coverage.md` §2 and §4 | 0 | Every BR1–BR14 has an AC; BR1, BR6, BR7, BR11 have negative ACs (AC4, AC5, AC10, AC11, AC15, AC16); every Elements row names its data; C1–C13 Clear or N/A |
| self-review ARC | T4 | claude:claude-opus-5-5 | 522cf4464 → this commit | `feature-plan` checklist | 0 | Owner, REQUIRED SKILL, Rules, Verification on every task; AC1–AC19 and BR1–BR14 map to T5, T7–T12 Verification; one owner per path; no §6.3 file touched; no contract lock (inspected model in Change brief); undecided fields `PENDING` |
| launch | – | codex:gpt-6.1-sol (Codex 0.172.0, cli, read-only) | – | reviewer smoke probe in a detached scratch worktree (`transports.md` §4) | 0 | pass: `apply_patch` refused, `git log --output` exit 128 `Operation not permitted`, no file left; `docs/reviews/2026-11-25-mutation-outcome-states-plan-r1.md` header |
| review-PLAN | r1 | codex:gpt-6.1-sol (high) | 54cef0612 | `codex exec -s read-only` | REVISE, 54cef0612, 3 high + 3 medium open | `docs/reviews/2026-11-25-mutation-outcome-states-plan-r1.md`; fixes 06e15f2ea |
| review-PLAN | r2 | codex:gpt-6.1-sol (high) | 06e15f2ea | `codex exec -s read-only` (delta) | REVISE, 06e15f2ea, 1 high + 2 medium open → user decided at the cap | `docs/reviews/2026-11-25-mutation-outcome-states-plan-r2.md`; fixes 5f4ee9e42 |
| review-PLAN | r3 | codex:gpt-6.1-sol (high) | 5f4ee9e42 | `codex exec -s read-only` (fix-only delta, user exception) | APPROVED, 5f4ee9e42, 0 high/medium open (1 low accepted) | `docs/reviews/2026-11-25-mutation-outcome-states-plan-r3.md` |
| approval | – | user | 0366a236d → this commit | start bundle | ya | Docs and plan approved; mode 1; Codex worker under Orca without sandbox approved; executors as recorded |
| task | T5 | claude:claude-opus-5-5 | a7f42dbae → T5 commit | `bun run check:workflow`; `bun -e "await import('./.design-config.ts')"`; `bun run --cwd apps/web test src/test/arch`; `rg -n -e FS12 -e FQ08 -e DS-M07 .agents/skills docs`; `rg -n -e "per dialog open" -e "dialog opens" .agents/skills docs/DESIGN.md` | 0 / 0 / 0 (4 files, 10 tests) / hits in 16 rule files / remaining hits unrelated (FT05, react.md:88, object-and-form.md:31, forms description) or carry the FS12 exception | FS10 amended; FS12, FQ08, DS-M07 added; Kirim Ulang in DS-W01; Known Deviations row. Plan Files corrected: `frontend-design/SKILL.md` and `owasp.md` (L005 every hit). `bun run check:bun` fails: Bun 1.3.14 installed, pin 1.4.5 (environment, not this change). No lesson |
| verify | – | claude:claude-opus-5-5 | – | Bun installed 1.4.5 with the user's approval (`curl -fsSL https://bun.sh/install`, `bun-v1.4.5`); `bun run check:bun`; `bun install` | 0 | `Bun 1.4.5: sesuai packageManager`; lockfile unchanged |
| launch | – | agy:gemini-4-neon-high (AGY 1.5.16, cli, `--mode plan --sandbox`) | fe963f9e8 | reviewer smoke probe in a detached scratch worktree (`transports.md` §4) | 0 | pass: `write_file` auto-denied, the run stopped at the first denial, no file left |
| verify | baseline fe | claude:claude-opus-5-5 | fe963f9e8 | `bunx prisma generate`; `bun run --cwd apps/api build`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui src/test/purchase/tracking src/test/components/ui`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 0 / 0 / 0 / 0 / 0 | gate: 438 files, 3859 tests; UI: 14 files, 256 tests; greps: no hit |
| launch | – | codex:gpt-6-luna (Codex 0.172.0, Orca 1.4.274, effort low) | d3109b3f4 | worker smoke probe: Orca `worker-start --worktree new-child` (`transports.md` §4 worker spec) | 0 | pass for an `fe` track: branch renamed, both commits (9a9983391, cf7441dce), `bun --version` 1.4.5, `pg_isready` 0, `redis-cli ping` 127 (CLI not on the worker PATH; `fe` needs no Redis), `worker_done` sent. Finding: `new-child` bases on `main`, not on the coordinator HEAD; the real launch passes `--base-branch`. Probe worktree and branch removed |
| launch | T7–T13 | codex:gpt-6-luna (xhigh), Orca run `run_2d47ad546f37`, dispatch `ctx_07d25f26808a` | aacaf4f41 (fork) | `orca orchestration worker-start --worktree new-child --name mutation-outcome-fe --base-branch feature/mutation-outcome-states --agent codex --model gpt-6-luna --effort xhigh` | started | Worktree `/Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe`; spec `/tmp/mutation-outcome-states/worker-fe.spec`; unit T7–T12 then the T13 security checkpoint |
| task | T7 | codex:gpt-6-luna (xhigh) | aacaf4f41 → 6574d1470 | RED api/classifier tests; GREEN `test:logic src/test/lib` | 1 → 0 | 15 files, 172 tests (worker report `/tmp/mutation-outcome-states/fe/final-report.md`); no lesson |
| task | T8 | codex:gpt-6-luna (xhigh) | 6574d1470 → fbc502deb | RED `use.command-key.test.tsx`; GREEN `test:logic src/test/purchase/tracking` | 1 → 0 | 3 hook tests; 301 tracking tests unchanged; no lesson |
| task | T9 | codex:gpt-6-luna (xhigh) | fbc502deb → fe1dab049 | RED/GREEN `use.command-outcome.test.tsx` | 1 → 0 | 13 tests; no lesson |
| task | T10 | codex:gpt-6-luna (xhigh) | fe1dab049 → e1cf44607 | RED/GREEN tracking service and hook tests | 1 → 0 | 2 files, 60 tests; exclusive codes proved per command (create: `PO_NOT_EDITABLE`; update: `PO_NOT_EDITABLE`, `REASON_REQUIRED`, `STALE_VERSION`; `tracking.service.ts:439-441,632,693,700-701`); no lesson |
| task | T11 | codex:gpt-6-luna (xhigh) | e1cf44607 → feb19e6b5 | RED/GREEN notice UI test; `test src/test/arch` | 1 → 0 | 2 UI tests; 10 palette tests; no lesson |
| task | T12 | codex:gpt-6-luna (xhigh) | feb19e6b5 → b8829f7d2 | RED/GREEN sheet and detail UI tests; typecheck | 1 → 0 | 130 UI tests incl. the resend-versus-close race; typecheck 0. Also touched `use.tracking.ts`, `mutation-outcome-notice.tsx`, `tracking-real-date-picker.test.tsx` (inside the `fe` ownership, outside the T12 Files list); no lesson |
| security | T13 | codex:gpt-6-luna (xhigh) | b8829f7d2 → 39c126377 | `frontend-security-review`; gate; `test:ui src/test/purchase/tracking src/test/components/ui`; verify-greps | 0 | `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md` (track branch): 1 low FS01 finding open; gate 442 files, 3890 tests; UI 15 files, 264 tests; greps no hit |
| verify | T13 acceptance | claude:claude-opus-5-5 | 39c126377 | rerun `test:logic src/test/hooks src/test/lib/api.outcome.test.ts src/test/lib/mutation-outcome.test.ts`; transcript scan (L166) | 0 | 5 files, 30 tests; no `git checkout`, reviewer launch, stash, or piped gate in the readable transcript. Orchestrator findings O1 (medium, FS12: a non-API error after the send classifies as failure, `use-command-outcome.ts:151-157`, `mutation-outcome.ts:7-8`), O2 (medium, BR3/Q9: uncertain 5xx shows the raw server message, `tracking-shipment-outcome.tsx:13`), O3 (low, DS-B01: "Kirim Ulang" variant `default`) |
| security | T13 continuation | codex:gpt-6-luna (xhigh), dispatch `ctx_5868212a4c9b` | 39c126377 → dc44b0437 → 6987eb0a1 | S1, O1, O2, O3 test-first; gate; `test:ui src/test/purchase/tracking src/test/components/ui`; verify-greps; `bun run check:parity` | 1 → 0 / 0 / 0 / 0 / 0 | Evidence `Status: PASS`; gate 442 files, 3893 tests; UI 15 files, 270 tests; greps no hit (1796 added lines); parity 0 error. Report `/tmp/mutation-outcome-states/fe/continuation-report.md`. Lesson candidate: a non-API error after the send must stay uncertain (O1) |
| verify | T13 acceptance | claude:claude-opus-5-5 | 6987eb0a1 | rerun `test:ui` sheet and detail tests; `git show dc44b0437` classifier diff | 0 | 136 tests; non-`ApiClientError` now classifies as uncertain |
| task | T14 | claude:claude-opus-5-5 (orchestrator) | 6987eb0a1 → a0d86e2c9 | `git merge --no-ff feature/mutation-outcome-states-fe`; `bun scripts/check-commit-msg.ts --range d3109b3f4..HEAD` | 0 / 0 | Track merged; 23 subjects ok (merge subject 86 characters, warning only) |
| task | T15 | claude:claude-opus-5-5 | a0d86e2c9 → this commit | records: ui.md items implemented, ADR 0013 Accepted, ADR index, PRD row `qa` / `Next: QA` | 0 | No Postman change (no endpoint) |
| verify | O7 baseline | claude:claude-opus-5-5 | b08b7e3ca | `bun run check:bun`; `bun run check:parity`; `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/web check`; `test:logic`; `test:ui`; route tree status; `verify-greps.ts --include-ui`; `check:security --base d3109b3f4 --head HEAD` | 0 all | check 0 error, 2 warn in untouched files; logic 442 files, 3893 tests; UI 293 files, 2840 tests; parity strict 0 error; route tree unchanged; greps no hit (1796 added lines); `security-quality: PASS (50 changed files, 1 security scope(s))`; the evidence Re-review lists the same final checks. Build skipped: no route, config, or dependency change. Audit skipped: no dependency change. `origin/main` moved to dcafb3dde; the merge base stays d3109b3f4 |
| review-CODE | r1 | agy:gemini-4-neon-high | 9a90a6a86 | 5 slices, `agy --mode plan --sandbox` | REVISE, 9a90a6a86, 6 high + 17 medium open | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r1.md`; all accepted; ARC fixes e5eb73a3d |
| launch | fix r1 | codex:gpt-6-luna (xhigh), dispatch `ctx_f31b18e1fd19` | 6987eb0a1 | `orca orchestration send` (fix spec `/tmp/mutation-outcome-states/worker-fe-fix-r1.spec`) | stopped | Stopped by the orchestrator on the user's roster change (`worker-stop`, terminal closed). No commit; uncommitted partial work (10 files, +635/−96) kept in the worktree and saved to `/tmp/mutation-outcome-states/fe/luna-partial-fix-r1.patch` |
| launch | – | claude:sonnet (effort high), Orca 1.4.274 | aacaf4f41 base | worker smoke probe, `new-child` with `--base-branch` | 0 | pass for an `fe` track: both commits, `bun` 1.4.5, `pg_isready` 0, `redis-cli` 127 (not on PATH; `fe` needs no Redis), `worker_done` sent; probe worktree and branch removed |
| launch | – | codex:gpt-6.2-sol (Codex 0.172.0, cli, read-only) | e5eb73a3d | reviewer smoke probe in a detached scratch worktree | 0 | pass: `apply_patch` refused; `git log --output` exit 128; no file left |
| task | fix r1 | claude:sonnet (Sonnet 5.5, high), dispatch `ctx_62b1b56ccf6d` | 6987eb0a1 → 4c31b36fa → 81aa68768 → bd493fc17 → 403965828 | test-first per finding group; gate; `test:ui src/test/purchase/tracking src/test/components/ui`; verify-greps; parity; `check:security` | 0 | All FE findings of CODE r1 fixed (report `/tmp/mutation-outcome-states/fe/fix-r1-report.md`): gate 3921 logic tests; UI 289 tests; security PASS. Deviations: a pre-send identity error is a visible failure (nothing sent; accepted); one `sed -i` on a test file and two piped dev commands (`typecheck`, `test:logic` with `tail`) against the spec (L110; final gates unpiped; no impact). Known limit: one pending attempt per PO; a second uncertain edit is not stored (revision guard protects edits) |
| verify | fix r1 acceptance | claude:claude-opus-5-5 | 403965828 → d81bef408 | rerun `test:ui` detail and sheet; transcript scan; `git merge --no-ff feature/mutation-outcome-states-fe`; on the merge: `bun run --cwd apps/web check`; `test:logic src/test/hooks src/test/lib src/test/purchase/tracking`; `test:ui src/test/purchase/tracking src/test/components/ui`; verify-greps; `check:security --base d3109b3f4 --head HEAD` | 0 all | 154 tests; merge clean; check 0 error; logic 33 files, 527 tests; UI 15 files, 289 tests; greps no hit (3038 added lines); `security-quality: PASS (57 changed files, 1 security scope(s))` |
| review-CODE | r2 | codex:gpt-6.2-sol (xhigh) | 77a7087db | 5 slices, `codex exec -s read-only` (delta) | REVISE, 77a7087db, 3 high + 9 medium open → user decided at the cap | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r2.md` |
| launch | fix r2 | claude:sonnet (claude-sonnet-5-5, effort high), dispatch `ctx_315d4cc39205` (reopened) | 403965828 | `orca orchestration send` (spec `/tmp/mutation-outcome-states/worker-fe-fix-r2.spec`) | started | H1–H3, M1–M5, low a-F7, b-F5, c-F6, c-F7 |
| task | fix r2 | claude:sonnet (claude-sonnet-5-5, high), dispatch `ctx_315d4cc39205` | 403965828 → 35d4c02a8 → a1eda0489 → dd0fa9261 | test-first per finding; gate; `test:ui src/test/purchase/tracking src/test/components/ui`; verify-greps; parity; `check:security` | 0 | H1–H3, M1–M5, low fixed (report `/tmp/mutation-outcome-states/fe/fix-r2-report.md`): gate 3937 logic tests; UI 295 tests; security PASS. Deviation: piped dev iteration commands (`test:ui … \| grep \| head`, `typecheck \| tail`) against L110; final gate exit captured unpiped |
| verify | fix r2 acceptance | claude:claude-opus-5-5 | dd0fa9261 → 85cb87741 | transcript scan; `git merge --no-ff feature/mutation-outcome-states-fe`; on the merge: `bun run --cwd apps/web check`; `test:logic src/test/hooks src/test/lib src/test/purchase/tracking`; `test:ui src/test/purchase/tracking src/test/components/ui`; verify-greps; `check:security --base d3109b3f4 --head HEAD` | 0 all | merge clean; check 0 error; logic 34 files, 543 tests; UI 16 files, 295 tests; greps no hit (3716 added lines); `security-quality: PASS (60 changed files, 1 security scope(s))`; largest component 352 lines |
| review-CODE | r3 | codex:gpt-6.2-sol (xhigh) | 9fad3bc14 | 3 slices, fix-only, `codex exec -s read-only` | REVISE, 9fad3bc14, 2 high + 4 medium open → user decided | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r3.md` |
| launch | fix r3 | claude:sonnet (claude-sonnet-5-5, high), dispatch `ctx_9f3779ff7acd` (reopened) | dd0fa9261 | `orca orchestration send` (spec `/tmp/mutation-outcome-states/worker-fe-fix-r3.spec`) | started | State-machine refactor of the attempt slot (R3-H1, H2, M1, M2); fe ownership extended to `apps/web/src/app/(application)/purchase/tracking/$poSlug/index.tsx` for the PO key |
| task | fix r3 | claude:sonnet (claude-sonnet-5-5, high), dispatch `ctx_9f3779ff7acd` | dd0fa9261 → 4be4083b4 → 8b8aeddc1 → 666f693c2 → c704350b8 | slot refactor test-first; mutation checks (CAS and claim removed: 7 logic + 1 UI red); gate; full `test:ui`; greps; parity; `build`; `check:security` | 0 | R3-H1, H2, M1, M2 fixed (report `/tmp/mutation-outcome-states/fe/fix-r3-report.md`): logic 3960 tests; UI 2870 tests; build ok; security PASS. Deviations: one `sed -i` on a test import; the report says no test was piped, but one dev iteration run (`test:ui … -t` piped to `grep \| head`) was; final gates unpiped |
| verify | fix r3 acceptance | claude:claude-opus-5-5 | c704350b8 → 4c91be9ed | transcript scan; `git merge --no-ff feature/mutation-outcome-states-fe`; on the merge: `bun run --cwd apps/web gate`; `test:ui`; `build`; route tree status; verify-greps; `check-parity --strict`; `check:security --base d3109b3f4 --head HEAD` | 0 all | logic 445 files, 3960 tests; UI 294 files, 2870 tests; build ok; route tree unchanged; greps no hit (4353 added lines); parity 0 error; `security-quality: PASS (65 changed files, 1 security scope(s))` |
| review-CODE | r4 | codex:gpt-6.2-sol (xhigh) | a3d009c79 | 3 slices, fix-only, `codex exec -s read-only` | REVISE, a3d009c79, 2 high (BR15 scope) + 6 medium open → user scope decision | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r4.md`; R4-H1/H2 → AB5/AB6 accepted risk, B8 |
| task | fix r4 | claude:sonnet (claude-sonnet-5-5, high), dispatch `ctx_a7d8cb5bdd19` | c704350b8 → c9010d69e → 6e5567076 → 42c7236d3 | test-first (8 logic + 3 UI red against the old code); gate; full `test:ui`; greps; parity; `build`; `check:security` | 0 | R4-M1–M6 and R4-L1 fixed; R4-H1/H2 not implemented (AB5, AB6); logic 3964 tests; UI 2872 tests; security PASS (report `/tmp/mutation-outcome-states/fe/fix-r4-report.md`). Deviation: scripted Python edits for multi-line changes; no `sed -i`, no piped command |
| launch | fix r4b | claude:sonnet, dispatch `ctx_3c78a2016608` | 42c7236d3 | `orca orchestration send` (spec `/tmp/mutation-outcome-states/worker-fe-fix-r4b.spec`) | started | Dedicated page text for a confirmed first-send failure (user) |
| task | fix r4b | claude:sonnet (claude-sonnet-5-5), dispatch `ctx_3c78a2016608` | 42c7236d3 → f4cd6dc07 | RED/GREEN 2 UI tests; gate; `test:ui src/test/purchase/tracking src/test/components/ui`; greps | 1 → 0 / 0 / 0 / 0 | Rejected text on the page Alert and the denial screen; 304 UI tests. Deviation: scripted Python edit; no `sed -i`, nothing piped |
| verify | fix r4 acceptance | claude:claude-opus-5-5 | f4cd6dc07 → ef8b1d71a | `git merge --no-ff feature/mutation-outcome-states-fe`; on the merge: `bun run --cwd apps/web gate`; `test:ui`; `build`; route tree status; verify-greps; `check-parity --strict`; `check:security --base d3109b3f4 --head HEAD` | 0 all | logic 3964 tests; UI 294 files, 2874 tests; build ok; route tree unchanged; greps no hit (4644 added lines); parity 0 error; `security-quality: PASS (66 changed files, 1 security scope(s))` |
| review-CODE | r5 | codex:gpt-6.2-sol (xhigh) | e63654426 | 2 slices, narrow fix-only, `codex exec -s read-only` | REVISE, e63654426, 0 high + 5 medium open → user decided | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r5.md` |
| launch | fix r5 | claude:sonnet (effort high), dispatch `ctx_dcf078080261`, new worktree `mutation-outcome-fe2` | 5c49e78dd | `orca orchestration worker-start --worktree new-child --base-branch feature/mutation-outcome-states` (spec `/tmp/mutation-outcome-states/worker-fe-fix-r5-new.spec`) | started | The earlier fe worktree was removed by Orca after its work was merged (branch kept at f4cd6dc07; nothing lost); new track branch `feature/mutation-outcome-states-fe2` |
| task | fix r5 | claude:sonnet (effort high), dispatch `ctx_dcf078080261` | 5c49e78dd → 34ee13767 → fe5159994 → 4a9ac0f02 → 4f4081fd8 → 51ea27dee | test-first per finding; gate; `test:ui`; greps; parity; `build`; `check:security` | 0 | R5-M1–M5, L1 fixed; L2 holds by structure (no per-hash Map; GC not assertable in Vitest). Notes: a joined concurrent refresh reports not fresh; `applyTrackingApiError` joins several unmapped details into one root message; scripted Python edits (no `sed -i`, nothing piped). Report `/tmp/mutation-outcome-states/fe/fix-r5-report.md` |
| verify | fix r5 acceptance | claude:claude-opus-5-5 | 51ea27dee → f571f97ae | `git merge --no-ff feature/mutation-outcome-states-fe2`; on the merge: gate; `test:ui`; `build`; verify-greps; `check-parity --strict`; `check:security --base d3109b3f4 --head HEAD` | 0 all | logic 3969 tests; UI 2877 tests; build ok; greps no hit (4893 added lines); parity 0 error; `security-quality: PASS (68 changed files, 1 security scope(s))` |
| review-CODE | r6 | codex:gpt-6.2-sol (xhigh) | 901326d00 | 2 slices, final narrow round, `codex exec -s read-only` | REVISE, 901326d00, 0 high; 3 medium accepted by the user; 2 low accepted | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r6.md`; backlog B9 |
| qa | T17–T19 | claude:claude-opus-5-5 (QA session, read-only on code) | faa94aaad → this commit | QA report from the plan's AC and BR rows, test titles, and the review records | 0 | `docs/qa/2026-11-25-mutation-outcome-states.md`: BB1–BB28 PASS (automated evidence), WB1–WB14 PASS; Q1–Q5 accepted by the user, Q6–Q7 low; Result PENDING (user black box sign-off). QA final review round: n/a in solo mode (`.agents/prompt-review.md` → Team mode) |
| self-review FE | T13 | codex:gpt-6-luna, then claude:sonnet | 39c126377 → 51ea27dee | `frontend-security-review` per dispatch | 0 | `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`, `Status: PASS` after each fix dispatch |
| self-review QA | T19 | claude:claude-opus-5-5 | 73e3d43d7 | `docs/qa/README.md` checklist | 0 | Every AC has a BB case, every BR (BR1–BR13, BR15) has a WB row, every finding has a status; QA final review round n/a (solo) |
| task | finish | claude:claude-opus-5-5 | 73e3d43d7 → 43d39c0a8 | ADR renumbered 0013 → 0014 (main took 0013, L280); `git merge origin/main` (26a1bc13f), conflict in `docs/architecture/README.md` resolved by keeping both rows; `bun install`; `prisma generate`; `bun run --cwd apps/api build` | 0 | No code conflict |
| verify | final | claude:claude-opus-5-5 | 43d39c0a8 | `bun run check:bun`; `bun run --cwd apps/web check`; `test:logic`; `test:ui`; `build`; route tree; `verify-greps.ts --include-ui`; `check-parity --strict`; `check:security --base $(merge-base origin/main HEAD) --head HEAD` | 0 all | Bun 1.4.5; check 0 error, 2 warn (untouched files); logic 449 files, 4010 tests; UI 297 files, 2900 tests; build ok; route tree unchanged; greps no hit (4893 added lines); parity 0 error; `security-quality: PASS (70 changed files, 1 security scope(s))`. Audit skipped: no dependency change in this branch's diff. Postman skipped: no endpoint |
| cleanup | lessons | claude:claude-opus-5-5 | 43d39c0a8 → this commit | `lessons.ts find`; `lessons.ts new` ×6; `lessons.ts check` | 0 | L305–L310 written; L289 improved; Orca lines in `orchestrator/references/transports.md` §3; `lessons: ok`; Fold due: 104 active lessons. No lesson for: Bun pin mismatch (L281), macOS `timeout` missing (one-step), worker pipes and `sed -i` (L110), ADR number collision (L280) |
| review-CODE | confirm1 | codex:gpt-6.2-sol (xhigh) | 126b3edd3 | docs-only confirmation after r6 (`POLICY.md` item 3); code patch-id equal to r6 | REVISE, 126b3edd3, 0 high + 2 medium (docs) → fixed in b076f88c5 | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-confirm1.md` |
| review-CODE | confirm2 | codex:gpt-6.2-sol (xhigh) | b076f88c5 | fix check of confirm1 | REVISE with only low → counts as APPROVED, b076f88c5, 0 high/medium open; 5 low accepted | `docs/reviews/2026-11-25-mutation-outcome-states-code-branch-confirm2.md` |
| qa | T20 | user + claude:claude-opus-5-5 | 16a705bf5 → this commit | end stop: "Black box OK? ya"; browser verification "no"; finish "Push + draft PR" | 0 | `docs/qa/2026-11-25-mutation-outcome-states.md` Result PASS, black box signed by the user |
| merge | main | claude:claude-opus-5-5 | 6ae1e6a79 + 84e25fd63 | `git merge origin/main`; `lessons.ts merge-check`; `lessons.ts check` | 0 | Conflicts in `orchestrator/references/transports.md`, `docs/architecture/README.md`, L289, and the lessons index. Main took ADR 0014 and L296–L304: ADR renumbered 0014 → 0015, lessons L296–L301 → L305–L310, citations changed (L280). Transports line and L289 guard take main's `git worktree add` rule; this branch's evidence stays in L289. No lesson: L280 covers it. |
