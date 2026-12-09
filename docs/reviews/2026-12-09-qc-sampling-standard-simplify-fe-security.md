## Frontend security review of the QC sampling standard simplification (fe track, T19)

Skill: frontend-security-review
Scope: apps/web (apps/web/src/features/qc/sampling-standard, apps/web/src/features/qc/incoming, apps/web/src/app/(application)/qc/sampling-standard, apps/web/src/components/layout/sidebar.config.ts)
Range: `git diff 1b7a57979..HEAD -- apps/web` on `feature/qc-sampling-standard-simplify-fe` at `47a312301` (T16 `08f4ddd37`, T17 `8b0855c9d`, T18 `47a312301`). Continuation: `b53ca77f4` (FE-continuation, the accepted fixes).
Reviewer: claude:claude-opus-5-5, FE self-review of its own code (gate protocol: a self-review does not close the gate).
Findings:
1. low — `apps/web/src/features/qc/incoming/components/incoming-sampling-standard-combobox.tsx:27` — API4, FD06. The combobox sends its search to the server without a debounce. Each keystroke starts one `GET /api/app/qc/sampling-standard?status=PUBLISHED&search=…` read. A term of 100 characters gives up to 100 trigram list reads. Each open lot combobox ("Ubah standar") keeps its own search, so the reads add up per lot. The server limits the term length and the list window, so the risk is load, not data.
   - Proposed fix: debounce the term with `useDebounce(search.trim(), 300)` from `@/shared/hooks`, as `inventory/fg/components/form/forecast-group-fields.tsx:37` and `rbac/division/components/org-chart-panel.tsx:27` do. Pass the debounced term to `useSamplingStandardPublishedSearch`. Add a UI case: type three characters, advance the timer, and assert one list call.
   - Disposition: accepted by the coordinator (FE-continuation, item F1) and fixed in `b53ca77f4`.

Remediation: finding 1 is fixed in `b53ca77f4`. `incoming-sampling-standard-combobox.tsx` reads `useDebounce(search.trim(), 300)` from `@/shared/hooks` and passes that term to `useSamplingStandardPublishedSearch`. A burst of keystrokes now starts one list read with the trimmed term. The spinner follows the debounced term, so it shows only while the empty-term list loads. UI case `T18.16 FD06 sends one list read with the trimmed term after a burst of keystrokes` (`incoming-decision-dialog.test.tsx`) types "k", "kr", "kri", and "kri ". It asserts no new read at 299 ms, then exactly one read with `search: "kri"`. No high or medium finding is open.

Re-review: finding 1 was checked again on `b53ca77f4`. RED before the fix: T18.16 failed with four list reads, one per keystroke ("k", "kr", "kri", "kri "). GREEN after the fix: the table below. The scan on `b53ca77f4` printed `security-quality: PASS (79 changed files, 1 security scope(s))`. FE-fix-r1 (`dde53b51c`, CODE review r1 findings F1–F4 and F6–F9) was checked again. T18.16 still sends one list read per pause in typing. F6 keeps the chosen-version reads idle while the dialog is closed (FD06). F7 shows the server list without a local filter (FU06). F9 adds the personal-data hint to both reason fields (C10). The scan on `dde53b51c` printed `security-quality: PASS (80 changed files, 1 security scope(s))`. The final fe track checks of FE-fix-r1 are in its worker report. FE-fix-r2 (`f98d1bfc9`, CODE review r2 findings F1–F6 and the BR19 legacy draft item) was checked again. After a 409, "Simpan" waits until the detail and each chosen version answered (BR14). The API stays the authority through its 409 and 422 answers. The new `SelectFilter` props `selectedLabel` and `emptyText` render text through React only. The read-only cells of a refilled legacy draft are UX only; the API refuses other cells with 422 (BR19). No token, storage, URL, or `VITE_` change. The scan on `f98d1bfc9` printed `security-quality: PASS (82 changed files, 1 security scope(s))`. The final fe track checks of FE-fix-r2 are in its worker report. FE-fix-r3 (`79b547dac`, CODE review r3 findings F1–F4) was checked again. One refresh state covers the detail read and each chosen version read. "Simpan" and "Tampilkan Rencana Terbaru" are enabled only when every read answered (BR14). The dialog takes a confirmed snapshot at one point. It clears the failed choice reads and settles each choice against the default, so a default choice sends no `sampling_standard_slug` and no reason (BR13, L461). The API stays the authority through its 409 and 422 answers. The paused-search line and the read-only matrix cells render text through React only. No token, storage, URL, or `VITE_` change. The scan on `79b547dac` printed `security-quality: PASS (85 changed files, 1 security scope(s))`. The final fe track checks of FE-fix-r3 are in its worker report. FE-fix-r4 (`d8758b5b7`, CODE review r4 findings F1–F5) was checked again. After a 409 such as `STALE_VERSION`, the page keeps the dialog through a 503 detail read. A 403 or 404 still closes the dialog and hides the detail and the typed values (L472). The next "Simpan" sends the version of the latest detail, and the API stays the authority through its 409 and 422 answers. The picker wait line and the matrix cells render text through React only. A read-only cell is UX only. No token, storage, URL, or `VITE_` change. The scan on `d8758b5b7` printed `security-quality: PASS (86 changed files, 1 security scope(s))`. The final fe track checks of FE-fix-r4 are in its worker report.

| Command (on `b53ca77f4`) | Exit | Result |
|---|---|---|
| `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx` | 0 | 1 file, 76 passed (T18.16 included) |
| `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/qc/incoming` | 0 | 15 files, 378 passed |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | 0 | zero diagnostics |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui --base 1b7a57979` | 0 | no hit (6a-6i, 2,741 added lines) |
| `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | `security-quality: PASS (79 changed files, 1 security scope(s))` |

The T19 checkpoint checks ran on `47a312301` before the T19 evidence commit:

| Command (on `47a312301`) | Exit | Result |
|---|---|---|
| `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/qc/incoming src/test/rbac src/test/layout/sidebar.permissions.test.ts` | 0 | 32 files, 671 passed |
| `bun run --cwd apps/web test:ui src/test/qc/sampling-standard src/test/qc/incoming` | 0 | 13 files, 451 passed |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | 0 | zero diagnostics |
| `bun run check:parity` | 0 | 0 error, 0 warn |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --base 1b7a57979` | 1 | 3 FD05 hits in 2,720 added lines; no security grep hit (see "Outside this gate") |
| `git diff --stat 1b7a57979..HEAD -- apps/web/package.json bun.lock package.json apps/web/.env.example` | 0 | empty |

Status: PASS

### Entry points reviewed

Twelve entry points. The API prefix is `/api/app/qc`. The fe worktree has no be merge yet, so every route-side item reads "verify after merge" against `api.md`.

| Entry point | Client chain | Planned route and permission |
|---|---|---|
| Sidebar and list | Sidebar `perm: samplingStandardRead` → route `beforeLoad: requireSamplingStandardRead` → `SamplingStandardListPage` (`useRequireSamplingStandardRead`) → `samplingStandardQueries.list` → `service.list` | GET `/sampling-standard`, `read`. verify after merge |
| Version page | Same route guard → `SamplingStandardPage` (mounted guard) → `samplingStandardQueries.detail` → `service.detail` | GET `/sampling-standard/:slug`, `read`. verify after merge |
| Buat Versi Baru | `<Can perm={write}>` button → `SamplingStandardCreateDialog` (rendered only with `write`) → `useActionSamplingStandardCreate` → `service.create` | POST `/sampling-standard`, `write`. verify after merge |
| Nilai AQL refill | Edit form (rendered only with `write`) → `useSamplingStandardIsoMatrix` → `service.isoMatrix` | GET `/sampling-standard/iso-matrix?aql`, `write`. verify after merge |
| Simpan | Edit form → `useFormSamplingStandardSave` → `service.save` | PUT `/sampling-standard/:slug`, `write`. verify after merge |
| Terbitkan | `<Can perm={publish}>` → `ConfirmDialog` → `useActionSamplingStandardPublish` → `service.publish` | POST `/sampling-standard/:slug/publish`, `publish`. verify after merge |
| Hapus Draft | `<Can perm={write}>` → destructive `ConfirmDialog` → `useActionSamplingStandardDelete` → `service.remove` | DELETE `/sampling-standard/:slug`, `write`. verify after merge |
| Jadikan Default, Arsipkan, Pulihkan | `<Can perm={publish}>` → `runTransition` (`has(writeKey(kind))`) → `useActionSamplingStandard{SetDefault,Archive,Restore}` → `service.{setDefault,archive,restore}` | POST `/sampling-standard/:slug/{set-default,archive,restore}`, `publish`. verify after merge |
| Standar sampling combobox | `IncomingDecisionDialog` `canChoose` (`incomingSamplingChoose` and `samplingStandardRead`) → `SamplingStandardCombobox` → `useSamplingStandardPublishedSearch` → `service.list` with `status=PUBLISHED` | GET `/sampling-standard?status&search&page&take`, `read`. verify after merge |
| Plan refresh | Dialog `choose()` → `useIncomingSamplingPlans.read` → `incomingQueries.samplingPlans` (scoped read) → `incomingService.samplingPlans` | GET `/incoming/:slug/sampling-plans?standard`, `qc:incoming:sampling-choose` + `qc:incoming:read` + PO category grant. verify after merge |
| Keputusan Kualitas | `<Can allOf={decisionKeys}>` → dialog submit → `useIncomingDecide` → `incomingService.decide` | POST `/incoming/:slug/decisions`, `qc:incoming:decide` + PO category grant; a chosen version also `qc:incoming:sampling-choose`. verify after merge |
| Plan cell and Riwayat | `IncomingSamplingPlan`, `SamplingDecisionSummary`; "Lihat Standar" link in `<Can allOf={[samplingStandardRead]}>` | GET `/incoming/:slug`, `qc:incoming:read` + PO category grant (unchanged) |

### Must fix

None.

### Should fix

None. Finding 1 is low and fixed in `b53ca77f4`.

### Checklist

1. **Authorization (FS01) — no issue.** Both standard routes keep `requireSamplingStandardRead`; it now checks `PERMISSIONS.qc.samplingStandardRead` (BR15, AC23). The mounted guard throws the route denial when the grant goes. The sidebar entry uses the same key. Create, Ubah, and Hapus Draft sit in `<Can perm={write}>`. Terbitkan, Jadikan Default, Arsipkan, and Pulihkan sit in `<Can perm={publish}>`. Each handler checks `has(writeKey(kind))` again before it sends. The edit form and the create dialog render only with `write`. `writeKey` maps each resend to the key of its first send. The decision dialog shows the combobox only with `qc:incoming:sampling-choose` and `qc:sampling-standard:read`, the registry prerequisite (`permission-dependencies.ts:167`). Without them it shows the text "Standar sampling: <nama> (Default)", and the form holds no version (AC15). A grant change moves the QC session revision. `ScopedIncomingDetail` then remounts with a new key, so a choice never outlives the grant. "Lihat Standar" shows only with the standard read key. No runtime use of `qc:sampling-standard:manage` stays in `apps/web/src`. Every key comes from `PERMISSIONS`. No new super-admin logic. The backend `requirePerm` per route: verify after merge.
2. **Tokens and session (FS02, FA07) — no issue.** The range adds no token handling, no Web Storage, and no `store.set` on the server. `watchSamplingStandardScope` runs only in the browser (`router.tsx:57`).
3. **Transport and auth errors (FS07, FS08, FD03) — no issue.** The five new calls go through `apiFetch` in `sampling-standard.service.ts` and `incoming.service.ts`. Both services encode the slug with `encodeURIComponent`. The three new writes opt in to `throwOnUnknownOutcome` through the shared `write` helper. No new `fetch`, no retry change, no cookie-only call.
4. **Env and bundle (FS05) — no issue.** No `import.meta.env` read in the range. `.env.example` has no change.
5. **Rendering (FS03) — no issue.** Version name, AQL, reason (`chosen_reason`), actor, and toast titles render as React text. No `dangerouslySetInnerHTML`, print builder, `eval`, string timer, or user-derived `href`.
6. **Redirects (FS04) — no issue.** Navigation targets are fixed route patterns with typed slug params. `reloadPage` calls `window.location.reload()` with no argument. No `next` parameter is new.
7. **Errors (FS06) — no issue in new code.** New codes map to Indonesian notices: `SAMPLING_STANDARD_NAME_TAKEN` → "Nama versi sudah dipakai", `SAMPLING_STANDARD_IS_DEFAULT`, `SAMPLING_STANDARD_NOT_PUBLISHED`, `SAMPLING_STANDARD_NOT_ARCHIVED`, and `IDEMPOTENCY_REPLAY_UNAVAILABLE` → "Muat ulang halaman untuk memeriksa hasil". The server-message fallback in `refuse` and in the create failure was there at `1b7a57979`. The coordinator decided this pattern on 2026-12-04 (finding 5 of `2026-12-04-qc-sampling-standard-fe-security.md`). No `console.*` call is new.
8. **Client trust and integrity (FF05, FS09, FS10, FS11, FS12) — finding 1 only touched load; fixed in `b53ca77f4`.** See the lifecycle table below. Create sends only `name`, `aql`, and `default_level` from the form. Save sends the contract fields of the draft. Neither sends `is_default`, `iso_based`, `status`, Re, or a version number. The decision sends `sampling_standard_slug` and `sampling_reason` only for a lot with an applicable default plan and a non-default choice (BR12, AC29). Its `sampling_plan_key` comes from the read that the dialog showed (L461). A chosen lot without a confirmed plan stops the submit before the request. The shared schema validates the reason (1–500, AC16). The server recomputes the plan and checks the key: verify after merge. URLs and query keys hold slugs, AQL values, status, paging, and a version-name search term only (FS11).
9. **Uploads and downloads — N/A.** The range adds no file input, upload, download, Blob, print, or CSV path.
10. **Dependencies — N/A.** `apps/web/package.json`, `package.json`, and `bun.lock` have no diff in the range.

### Write lifecycle (FS10, FS12)

| Write | Key and payload | Lost answer |
|---|---|---|
| create | The list page owns the slot. `useCommandKey` makes one UUID per attempt and a new one when the body changes. A confirmed refusal (`acknowledge`) discards the key. The dialog unmounts on close, so a new open starts a blank form. While uncertain, the fields are read-only and "Kirim Ulang" resends the stored body | Post-replay codes `SAMPLING_STANDARD_DRAFT_EXISTS`, `SAMPLING_STANDARD_NAME_TAKEN` (`flow.md`) |
| save | The version page owns one slot for its six writes. `ownsAttempt` matches the slug and the command kind | `SAMPLING_STANDARD_NOT_FOUND`, `STALE_VERSION`, `SAMPLING_STANDARD_PUBLISHED`, `SAMPLING_STANDARD_NAME_TAKEN` |
| publish, delete | Confirmation snapshots `expected_version` and the session scope | publish: `…NOT_FOUND`, `STALE_VERSION`, `…PUBLISHED`, `…INCOMPLETE`; delete: `…NOT_FOUND`, `STALE_VERSION`, `…PUBLISHED` |
| set default, archive, restore | No confirmation (DS-M03). The body is `expected_version` of the shown version. `slot.get()` blocks a second click | set default: `…NOT_FOUND`, `STALE_VERSION`, `…NOT_PUBLISHED`; archive: adds `…IS_DEFAULT`; restore: `…NOT_FOUND`, `STALE_VERSION`, `…NOT_ARCHIVED` |
| decision | Unchanged owner and key rules. The payload now holds the slug and the reason, so a choice or a reason change makes a new key. Choice controls are disabled while uncertain | Existing list plus `SAMPLING_PLAN_CHANGED` |

- Each per-command list equals `flow.md` → Post-replay codes. `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` is gone from the publish list.
- `IDEMPOTENCY_REPLAY_UNAVAILABLE` is not a post-replay code. The outcome stays uncertain, `canResend` turns false, and the page offers "Muat Ulang" (BR20, AC32). No write runs twice from the browser.
- An identity change after the send releases the attempt in the shared layer (`use-command-outcome.ts:149`).

### Coverage (owasp.md)

- Idempotency: not found. Checked the key lifecycle of the seven standard writes and the decision: one key per attempt, a new key on a payload change, the key and payload kept while uncertain, release only on a listed post-replay code. Server replay, hash, and the old request shape (BR20): verify after merge.
- Race conditions: not found. The shared slot claim blocks a parallel click on the version page and on the list. Plan reads are scoped to the session, and a late answer of another scope throws. Server table lock and `expected_version`: verify after merge.
- N+1: not found as a per-row loop. The plan refresh reads once per chosen version, not per lot (`useQueries` over distinct versions). All comboboxes with an empty term share one query key. Finding 1 covered repeated reads per keystroke; `b53ca77f4` debounces the term.
- A01 Access control / API1 / API5 / API7: not found. Three UI layers per screen, keys from the registry, a mounted guard, and a session-scoped remount of the decision dialog. Route `requirePerm` and the per-item choose check: verify after merge. Tenant isolation: n/a under S09.
- A02 Misconfiguration / API8: not found in the FE change. No transport, header, or build configuration change.
- A03 Supply chain: n/a. The dependency diff is empty.
- A04 Cryptography: not found. Keys come from the existing `crypto.randomUUID()` path of the shared layer.
- A05 Injection: not found in the FE change. All values render as React text. No HTML, print, or CSV builder. Path slugs are encoded.
- A06 Insecure design / API6: not found. The browser computes no plan; it sends the key of the plan that the server returned. Server plan computation: verify after merge.
- A07 Authentication / API2: not found in the FE change. Session bootstrap, refresh, and inactive handling have no change.
- A08 Data integrity: not found. Requests carry no authority field. Default moves mark the Incoming detail cache stale (BR11). Server immutability of published and archived versions: verify after merge.
- A09 Logging and alerting: not found in the FE change. No new console output.
- A10 Exceptional conditions: not found as new. A failed plan read shows "Rencana sampling gagal dimuat" with "Coba Lagi", and "Simpan" waits. A gone version (404 or `SAMPLING_STANDARD_NOT_PUBLISHED`) falls back to the default with "Rencana berubah" (AC18).
- API3 Object properties: not found in request construction. The converters pick contract fields only.
- API4 Resource consumption: found (finding 1), fixed in `b53ca77f4`: one list read per 300 ms pause in typing. Server list window and search length limit: verify after merge.
- API9 Inventory: not found. The five new endpoints of `api.md` each have one consumer: `iso-matrix`, `set-default`, `archive`, `restore`, `incoming/:slug/sampling-plans`.
- API10 Third-party APIs: n/a. The track calls only the ERP API.

### Outside this gate

Not security findings. They go to the continuation launch or the CODE review.

- FD05 (`verify-greps` 6d): `apps/web/src/features/qc/incoming/use.incoming.ts:140` and `apps/web/src/features/qc/sampling-standard/use.sampling-standard.ts:67` call `fetchQuery`; `apps/web/src/test/qc/sampling-standard/sampling-standard.queries.test.ts:70` calls `fetchInfiniteQuery`. Proposed fix: use `client.query({ ...options, staleTime })` and `client.infiniteQuery(...)`, as `features/prodev/use.option.ts:60` does. Fixed in `b53ca77f4` (FE-continuation, item F2); `verify-greps` has no hit.

### Checked, no issue

- Authorization: route guard, mounted guard, `<Can>`, and sidebar `perm` for two screens; the choose control needs both prerequisite keys.
- Tokens: no Web Storage, no server-side store write.
- Integrity: no authority fields in requests; key lifecycle per write; no personal data in URLs or query keys.
- Rendering: no `dangerouslySetInnerHTML`; no print builder in the range.
- Browser: not run (FQ06). Evidence is source review, Vitest, and the type check. No backend, database, or Redis ran.
