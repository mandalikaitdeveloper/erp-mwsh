## Frontend security review of the QC sampling standard

Skill: frontend-security-review
Scope: apps/web (apps/web/src/features/qc/sampling-standard, apps/web/src/features/qc/incoming, apps/web/src/features/qc/use.qc-session.ts, apps/web/src/app/(application)/qc/sampling-standard, apps/web/src/components/layout/sidebar.config.ts)
Findings:
1. medium — `apps/web/src/features/qc/sampling-standard/sampling-standard.queries.ts:16` — FS01. A mounted standard page can display cached notes and actor emails after read permission changes. Scope and retire all three reads. Gate their rendering on current read access.
   - Disposition: rejected.
   - QA decision (2026-12-06, Q1): REOPENED and fixed in T46. A mounted page throws the route denial when the read grant goes, and `watchSamplingStandardScope` removes every cached standard read on a session or grant change (T46.1, T46.2).
   - Coordinator decision (superseded): REJECTED. The standard has no row scope per session: each account with `qc:incoming:read` reads the same rows (`api.md`). A page that stays open after a grant removal shows only rows that the API already gave to that account. The next read answers 403, and the route shows "Akses Ditolak" (`ui.md` → States, "No permission"). The route guard stops a loaded account without the key before the page renders, as the shared `requirePermission` does. Plan note N16 scopes the Incoming detail alone, because its rows depend on the PO category grant.
2. medium — `apps/web/src/features/qc/sampling-standard/use.sampling-standard.ts:66` — FS12. A grant removal and restoration before React renders leave the previous attempt eligible for resend. Track every scope transition and retire the old attempt.
   - Disposition: accepted and fixed in `db8b44a09`.
   - Coordinator decision: ACCEPTED. `ui.md` → States: "Each other change of the session (account, act-as, or grants) does the same", so each change drops the key and the payload. A change that returns inside one render keeps them today.
3. medium — `apps/web/src/features/qc/sampling-standard/components/sampling-standard-page.tsx:84` — FS12. A forbidden recovery read unmounts the attempt owner. Preserve the slot behind an access-only notice. Apply this to the list at `sampling-standard-list-page.tsx:34` too.
   - Disposition: rejected.
   - Coordinator decision: REJECTED. Plan note N15: "A route refusal unmounts the page, and the attempt ends with it." `ui.md` → States: "No permission: the route shows "Akses Ditolak" (`RouteError`)". The start bundle approved this behavior. The list and the version page show the true state after the next good read.
4. medium — `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:149` — D12. A refresh can attach newer versions to a decision that still displays the previous HOLD balance. Bind both expected versions to the reviewed snapshot. Require review when that balance changes.
   - Disposition: accepted and fixed in `10bee1ee2`.
   - Coordinator decision: ACCEPTED. A T24 regression: the code before T24 followed each reload with the balance and the version together. The plan owner changed note N7 and added case T24.24 (lesson L496). The plan file of this worktree holds the old text; the text below is the valid one.
   - Approved N7 update: The sent `expected_lot_version` of each lot also comes from the confirmed lots. A lot whose `version` or HOLD quantity differs from its confirmed lot needs the same review as a changed plan (T24.24; plan change 2026-12-05, L496). The Incoming `expected_version` stays the value of the latest reload.
5. low — `apps/web/src/features/qc/sampling-standard/components/sampling-standard-page.tsx:186` — FS06. An unrecognized refusal shows the server message. Map known causes and field errors to approved Indonesian text. Use a generic fallback.
   - Disposition: rejected.
   - Coordinator decision: REJECTED. Rule FS06 forbids a stack trace and asks a generic Indonesian text for an unknown error. Each fallback of the diff shows that generic text for an error that is not an `ApiClientError`. The message of an `ApiClientError` is the present pattern of the ERP feature code (`error.message` in more than 100 files under `apps/web/src/features/`).
6. low — `apps/web/src/features/qc/handover/use.handover.ts:81` — FD06. A handover spanning several uncached Incoming records starts one full detail request per distinct receipt. Batch the authorized lot-version lookup.
   - Disposition: rejected.
   - Coordinator decision: REJECTED for this change. `use.handover.ts` reads one detail per distinct Incoming at the fork SHA a0b848780. T40 changed only the scope arguments of that call. A batch read needs a backend endpoint and is its own change (`AGENTS.md` → Coding guidelines 6).
7. low — `apps/web/src/hooks/use-command-outcome.ts:182` — FS12. The shared mutation cache retains private write arguments after a scope change. Retire outgoing QC mutations and their cached responses when the effective identity changes.
   - Disposition: rejected.
   - Coordinator decision: REJECTED for this change. `apps/web/src/hooks/use-command-outcome.ts` has no change in this track, and the track must not write `apps/web/src/hooks/`. The orchestrator reports it to the user as a follow-up for the shared layer.

Remediation:
- Finding 2: `db8b44a09` uses the QC session revision for every standard write and clears session-specific page state.
- Finding 4: `10bee1ee2` compares lot version, HOLD, and plan key. Decisions use the reviewed lot version and the latest Incoming version.
- Findings 1, 3, 5, 6, and 7: none needed (rejected with evidence).

Re-review: Checked findings 2 and 4 against both fixes. Repeated checklist sections 1 and 8.
- Section 1: Compared both route guards, the sidebar, write controls, and Incoming category permissions with the endpoint table in `api.md`.
- Section 8: Reviewed decision construction, explicit review, attempt ownership, revision changes, the offline send guard, and draft cleanup.
- T24.24 reproduced six failures before remediation. The Incoming-only version control already passed. All seven clauses passed after remediation.
- Four UI cases retained the old slot before remediation. Four offline resends reached the mocked service. All eight cases passed after remediation.
- Each final command below exited 0. All test suites reported zero failures.

| Command | Result |
|---|---|
| `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx` | 1 file, 58 passed |
| `bun run --cwd apps/web test:ui src/test/qc/sampling-standard` | 4 files, 182 passed |
| `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/auth src/test/rbac src/test/layout` | 95 files, 1,416 passed |
| `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx` | 21 files, 457 passed |
| `bun run --cwd apps/web typecheck:heap` | zero diagnostics |
| `bun run --cwd apps/web check:conventions` | zero errors, one existing F005 warning |
| `bun run --cwd apps/web check:arch` | 4 files, 10 passed |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | zero hits across 4,758 added lines |
| `bun run --cwd apps/web build` | web build passed with bundler warnings |
| `bun run check:parity` | zero errors, two warnings for the missing backend module |

Committed scan: `bun run check:security -- --base 8fbfa9104 --head HEAD` (exit 0).

```text
$ bun scripts/check-security-quality.ts --base "8fbfa9104" --head HEAD
security-quality: PASS (145 changed files, 1 security scope(s))
```

Status: PASS

### Entry points reviewed

Eight entry points use the following chains. The API prefix is `/api/app/qc`. The paths below are relative to that prefix.

| Entry point | Client chain | Planned route and permission |
|---|---|---|
| Sidebar and list | Sidebar filter → list route guard → list page → list query → standard service | GET `/sampling-standard`, including the draft probe. `qc:incoming:read`. verify after merge |
| Display a version | Version route guard → version page → detail query → standard service | GET `/sampling-standard/:slug`. `qc:incoming:read`. verify after merge |
| Create a draft | List header or empty state → useActionSamplingStandardCreate → service.create | POST `/sampling-standard`. `qc:sampling-standard:manage`. verify after merge |
| Edit and save | Version page → edit form → useFormSamplingStandardSave → service.save | PUT `/sampling-standard/:slug`. Same manage key. verify after merge |
| Publish | Version confirmation → useActionSamplingStandardPublish → service.publish | POST `/sampling-standard/:slug/publish`. Same manage key. verify after merge |
| Delete a draft | Destructive ConfirmDialog → useActionSamplingStandardDelete → service.remove | DELETE `/sampling-standard/:slug`. Same manage key. verify after merge |
| Lot plan, history and Langkah Hitung | Incoming route and useIncomingDetail → scoped detail query → incomingService.detail → lot cells and popover | GET `/incoming/:slug`. `qc:incoming:read` and PO category read. verify after merge |
| Keputusan Kualitas and page recovery | ScopedIncomingDetail → decision dialog or page resend → useIncomingDecide → incomingService.decide | POST `/incoming/:slug/decisions`. `qc:incoming:decide` and PO category read. verify after merge |

### Must fix

Findings 2 and 4 are fixed. The coordinator rejected findings 1 and 3.

### Should fix

The coordinator rejected findings 5, 6, and 7 for this change. Finding 7 remains a shared-layer follow-up.

### Checklist

1. **Authorization — finding 1.** Both standard routes call `requireSamplingStandardRead` after the authenticated shell. It permits pending user bootstrap and the shared `isSuperAdminAtom` bypass. It throws 403 for a loaded ordinary user without `PERMISSIONS.qc.incomingRead`. The ordinary `requirePermission` redirects on denial. Both check the same read permission as the planned GETs. The sidebar uses that key. Create, edit, publish, delete and recovery entry controls use `Can`. The edit form and confirmation also require current manage access at their parent. A reader sees neither those forms nor their submit buttons. Published versions hide draft actions. The registry and permission editor classify the manage key. The Incoming decision requires decide and category read. See the route table for server checks.
2. **Tokens and session — no issue in token handling.** The access token stays in the browser auth store. Reload uses `resolveAuthToken` and the httpOnly refresh cookie. The new watcher runs only in the browser. The guards read the store. No feature token enters Web Storage, URLs, query keys, router state or console output. Table preferences can use existing nonsensitive UI storage. Finding 7 concerns in-memory business data.
3. **Transport and auth errors — no issue.** Services use `apiFetch` with Bearer authorization and included credentials. Ordinary 401s refresh once and retry once. Act-as 401 ends that session. Refresh 429 preserves the session. Inactive-account 403 clears the session and opens `/login?notice=inactive`. Permission 403 preserves it. Query retries exclude 401, 403 and 429. No cookie-only application call was added. The refresh cookie attributes and Origin enforcement are server checks. verify after merge
4. **Environment and bundle — no issue.** The diff introduces no environment read, public variable, secret or client reference to server-only configuration. The shared transport retains server-side origin resolution.
5. **Rendering — no issue.** Document code, revision, basis, notes, audit labels, lot identifiers, quantities, units and decision notes render as React text or input values. The production diff adds no HTML sink, print builder, export builder, dynamic evaluation, string timer or user-derived external link. No new target opens a separate window.
6. **Redirects — no issue.** The generated routes, row link, create navigation, popover link, version back link and delete destination use fixed route patterns. The list updates its own validated search. The server supplies only the typed slug parameter. No changed navigation accepts a target URL or a new `next` parameter.
7. **Error messages — finding 5.** Draft-exists 409 reports “Draft standar sampling sudah ada.” Stale 409 requests a reload. Published 409 announces publication and reloads the version. Changed-plan 409 asks the operator to inspect the latest plans. Draft 422 issues map to fields or cells. Incomplete publish shows its first cause. A past effective date gets an Indonesian notice. A first-send hidden-key 422 says “Keputusan tidak dapat disimpan. Muat ulang halaman, lalu coba lagi.” A generic resend 422 preserves uncertainty. A standard read 403 shows “Akses Ditolak”. A version read 404 shows “Standar sampling tidak ditemukan”. Incoming read 403 shows “Gagal memuat Incoming.” Its 404 shows “Incoming tidak ditemukan atau tidak dapat diakses.” A terminal Incoming read during uncertain recovery shows only “Periksa Akses” and the uncertain notice. No new console output logs bodies or credentials.
8. **Client trust and integrity — findings 2, 3, 4 and 7.** The form converter sends editable standard fields, ranges, configured sample sizes and Ac values. Re is a preview. Decisions include the reviewed detail's `plan_key` as `sampling_plan_key`, lot slug, expected versions, entered quantities and optional text. A missing plan key blocks submission. No write sends an owner, permission, approval status, computed lot sample size, Ac or Re as authority. Version checks are preconditions. All five writes use the shared outcome layer. See the lifecycle table below. Shared validation and mutation errors both have handlers. Delete uses a destructive confirmation and an action hook. A disabled button complements the synchronous attempt slot. Check server replay, validation and locked invariants after integration. verify after merge
9. **Uploads and downloads — N/A.** The track adds no file input, upload, filename path, download, Blob handler, print flow or CSV builder. The existing Incoming attachment controls keep their own services.
10. **Dependencies — N/A.** The web manifest and `bun.lock` have an empty diff against the fork. This checkpoint adds no package, duplicate library or audit requirement.

### Attempt lifecycle and direct test evidence

`useCommandKey.keyFor` creates a UUID when the first submission claims an attempt. It compares the serialized payload for subsequent submissions. Rendering and resending do not generate keys.

| Write | Owner, payload and renewal | Lost answer and scope evidence |
|---|---|---|
| Create | The list owns the slot. Header and empty-state actions share it. The body has only the UUID. | T20.8 “resends the original key and opens the replayed slug” and “drops the old key after a scope change and keeps the page notice”. |
| Save | The version page owns the slot. Save clones the edited body with the reviewed version. | T22.11 “replays the exact PUT successfully after the published read” and “removes the key and the typed draft when the manager session changes”. |
| Publish | The version page snapshots the version and effective date on confirmation open. Submission sends the expected version and UUID. | T21.10 “$kind survives a changed read and completes the original replay”. T21.13 “drops the publish key and payload after the resend ends the act-as session”. |
| Delete | Delete shares the version slot. The API request query contains the UUID and expected version. Neither enters the browser location. | T21.10 covers delete with the same query. T19.3 “identity change before resend sends zero additional requests” includes delete. |
| Decide | The Incoming page owns the slot. The first send captures selected decisions and versions. A fresh dialog resets an idle key. An uncertain reopen preserves it. | T24.14 “replays exactly once with the original key and payload”. T24.22 covers account, act-as, grants and returning grants. T24.23 covers an actual act-as 401. |

- T19.6 “resend preserves the original slug, key and request fields” covers every standard write. A success or acknowledged confirmed rejection ends its key. A later submission gets a fresh key. T19.3 also checks an offline resend against identity.
- Decision success resets the key. Changed input gets a new key. An ordinary initial refusal can retain its key for identical input. A confirmed plan change or initial idempotency conflict releases it. Acceptance of new plans discards the old attempt.
- Standard replays recognize six domain codes. They cover a missing standard, stale version, existing draft, published standard, incomplete standard and past effective date. Decision replay recognizes only `SAMPLING_PLAN_CHANGED`. Generic 404, 422 and 429 cannot prove the first write failed. An access refusal blocks resend. Refresh failure after a known commit is a separate state.
- T24.17–18 verify closed-dialog recovery. T24.21 hides private values on unchanged-scope 403/404 and preserves the original attempt. T24.22 inspects every committed render. T24.23 checks session termination. The new returning-grants cases cover all four standard writes and their offline resends.
- `samplingStandardCreatedSlug` contains the returned route slug. This nonsecret identifier selects the initial display mode. The routed version supplies the data. Browser location and history contain no credentials, form payload, decision notes or recovery key. Scoped Incoming query keys hold nonsecret identity metadata and grants.

### Coverage (owasp.md)

- Idempotency: Finding 2 fixed. Four returning-grants tests confirm attempt retirement. N15 defines route refusal as the end of the attempt. All five writes preserve the original command for normal replay. Server uniqueness, hash and replay ordering: verify after merge.
- Race conditions: Findings 2 and 4 fixed. Offline sends stop after a session change. A changed lot requires review. Synchronous claims prevent parallel clicks in the same slot. Database locks, row versions and rollback: verify after merge.
- N+1: found. T23.8 “opens steps on five lots with exactly one detail read” checks five popovers and zero standard preloads. Finding 6 covers the separate handover consumer.
- A01 Access control / API1 / API5 / API7: found. Findings 1 and 7 concern outgoing session data. Typed route targets are fixed. Permissions and category scope: verify after merge. Tenant isolation: n/a under S09.
- A02 Misconfiguration / API8: not found in the FE change. The transport, build configuration and existing web-header policy retain their settings. Server body limits and security headers: verify after merge.
- A03 Supply chain: n/a. The dependency diff is empty.
- A04 Cryptography: not found. UUID creation uses platform randomness. The change introduces no credential storage or cryptographic implementation.
- A05 Injection: not found in the FE change. React renders fields as text. There is no HTML, SQL, CSV or print builder in the changed path.
- A06 Insecure design / API6: Finding 4 fixed. T24.24 confirms the displayed balance and the submitted lot version agree. Server-side plan computation and sensitive flow guards: verify after merge.
- A07 Authentication / API2: not found in the FE change. The existing session bootstrap, refresh and inactive-account handling remain in use. Server authentication and permission refusals: verify after merge.
- A08 Data integrity: Findings 2 and 4 fixed. Finding 3 follows the approved route behavior. Published immutability, replay records, atomic decisions and audit events: verify after merge. Outbox: n/a under J02.
- A09 Logging and alerting: not found in the FE change. There are no new credential or payload logs. Activity records, body omission and request logging: verify after merge. Alerting is outside this change.
- A10 Exceptional conditions: found. Findings 3 and 5 cover loss of recovery and display of unmapped server text.
- API3 Object properties: not found in request construction. Shared DTOs separate configuration inputs from decision results. Server strictness, response projection and authoritative computation: verify after merge.
- API4 Resource consumption: found. Finding 6 concerns parallel full-detail reads. Server pagination, list window, body, matrix and text limits: verify after merge.
- API9 Inventory: not found in the FE mapping. The eight documented endpoints have matching consumers. Route registration and response contracts: verify after merge.
- API10 Third-party APIs: n/a. The track calls only the ERP API.

### Checked, no issue

- The permission editor registers the manage key. The sidebar, guards and action controls use the shared permission registry.
- T23.8 proves the request count and the display response to a mocked 403. Its reader fixture uses the registry key `purchase:po:local:read` since CODE review r1 (finding F7). T24.20 checks the real category key for the decision. Route-side enforcement still needs integration evidence.
- The scoped Incoming query rejects late answers and removes outgoing query entries. T40 and T24 cover changes during reads and recovery.
- The final test counts and static checks appear under Re-review.
- N9 visual checks remain open. This checkpoint used source, shared contracts and Vitest. No browser, backend, database or server ran.

## Integration re-review (QA fixes, 2026-12-07)

Re-review: The QA final review (Q14) asked for the integration range. The frontend changes after this record: T42 (Incoming details marked stale after a publish), T46 (finding 1 fixed: page guard and scope watcher), T48 (AC39 fixture), T49 (plan cell alignment, sticky dialog footer, plan line without HOLD, list search kept on return), and the T22.15 test fix. Checklist sections 1 (permission layers), 3 (cache and session), and 8 (client trust) were repeated; finding 3 (FS12) stays accepted as QA Q2 (plan N15). Scan on the integration range: `bun run check:security -- --base 4703c3476 --head HEAD` printed 202 files on `b182049f6`.
QA rerun (Q14): after `b182049f6` the branch adds four files, all docs (lesson L500 and the three `qa-fix` review records).
No code changes. On `e62a8dace` the same command printed the line below.
security-quality: PASS (206 changed files, 2 security scope(s))

