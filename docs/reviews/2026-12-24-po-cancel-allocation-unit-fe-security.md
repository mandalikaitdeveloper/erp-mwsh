# Frontend Security Review — PO cancel allocation unit (fe track, T17)

Scope: apps/web/src/features/purchase/po (cancel dialog, page command slot, service, hooks), apps/web/src/features/purchase/po/components/actions, apps/web/src/features/purchase/po/components/po-detail.tsx, apps/web/src/features/purchase/po/components/po-detail-page.tsx (diff fb904f107c..HEAD -- apps/web)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: `fb904f107c..20379ef8e4` for apps/web (`ec28091b4f`, `5fd334e4f6`, evidence `20379ef8e4`), findings none → `bun run check:security -- --base fb904f107c --head HEAD` on `20379ef8e4`: exit 0, `security-quality: PASS (20 changed files, 1 security scope(s))`
Re-review: `c945067f6a..3a64096612` for apps/web, the fixes of CODE review r1 (`3a64096612`: Manual and bucket bounds, reload after a 409 applied at once, saved quantities of a sent line, stale marks after "Periksa Data", the field wrapper), findings none: no new request, route, permission key, storage access, redirect, or HTML sink; the only API call is still `cancelPurchaseOrder` with `expected_version` and no key (A30); the new `conflictRefresh` ref and `queryClient.query` read stay in memory and in the Query cache, and the dialog blocks a bucket above its room before the request (UX only, the server decides) → `bun run check:security -- --base fb904f107c --head HEAD` on `3a64096612`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `8680b0b26b..56afa17aeb` for apps/web, the fixes of CODE review r2 (`56afa17aeb`: a close ignores the WO room, the form quantity schema decides the close and the message of a negative value, every allocation shows its result, the stale marks run at once on a 409, the page keeps the cancel dialog after a failed non-access read), findings none: no new request, route, permission key, storage access, redirect, or HTML sink; the page reads `error` of the detail query only to tell a refused read (401, 403, 404) from another failure, and a refused read still takes the dialog away (access-loss handling kept, tested); the only API call is still `cancelPurchaseOrder` with `expected_version` and no key (A30) → `bun run check:security -- --base fb904f107c --head HEAD` on `56afa17aeb`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `084c8bcc69..be0e7d94af` for apps/web, the low fixes of CODE review r3 (`be0e7d94af`: the cancel dialog shows "Gagal memuat PO." with "Coba lagi" while a background read failed and no recovery notice of its own shows), findings none: the page passes only a retry callback (`refetch`) and a busy flag to the dialog, with no new request, route, permission key, storage access, redirect, or HTML sink; a refused read (401, 403, 404) still takes the dialog away → `bun run check:security -- --base fb904f107c --head HEAD` on `be0e7d94af`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `ca12e6c227..02b6d24d9a` for apps/web, the fix of CODE review r4 (`02b6d24d9a`: "Coba lagi" in the cancel dialog reads the PO through the cancel command refresh and applies it as the view, so the bounds and `expected_version` follow the newest detail), findings none: the page now passes only a boolean to the dialog; the retry uses the same GET of the detail as the 409 recovery, with no new request, route, permission key, storage access, redirect, or HTML sink; the version guard stays the authority (A30, BR11) → `bun run check:security -- --base fb904f107c --head HEAD` on `02b6d24d9a`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `84560d3908..963480ae3a` for apps/web, the fix of CODE review r5 (`963480ae3a`: the cancel dialog locks the save, the inputs, and its handler while the "Coba lagi" read runs, and starts no read while a save or resend runs), findings none: this is client-side sequencing only, with no new request, route, permission key, storage access, redirect, or HTML sink; a save never sends quantities that the dialog does not show, and the resend keeps its original body (A30, FS12) → `bun run check:security -- --base fb904f107c --head HEAD` on `963480ae3a`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `1857aff24c..a4cd67f527` for apps/web, the fix of CODE review r6 (`a4cd67f527`: the "Coba lagi" read reads the command slot, not the last render, before it starts, so no read starts after a save claimed the slot), findings none: client-side sequencing only, with no new request, route, permission key, storage access, redirect, or HTML sink; the resend keeps its original body and the version guard stays the authority (A30, FS12) → `bun run check:security -- --base fb904f107c --head HEAD` on `a4cd67f527`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `b748584be0..37fa9f6796` for apps/web, the low fix of CODE review r7 (`37fa9f6796`: a bounded wait loop and a call-count assertion in one dialog test), findings none: a test-only change, no production source touched, so no request, route, permission key, storage access, redirect, or HTML sink changed → `bun run check:security -- --base fb904f107c --head HEAD` on `37fa9f6796`: exit 0, `security-quality: PASS (21 changed files, 1 security scope(s))`
Re-review: `7bad3dbd9e..28e992bbd8` for apps/web, the fixes of CODE branch review r1 (`28e992bbd8`: the cancel dialog locks "Periksa Data" and "Kirim Ulang" while either runs, and `PoConflictNotice` no longer says that another user changed the PO), findings none: the lock is client-side sequencing with no new request, route, permission key, storage access, redirect, or HTML sink, and the resend keeps its original body and `expected_version` (A30, FS12); the notice text is a static string with no user data; the other changes are tests, the fixture, and the Postman example → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `28e992bbd8`: exit 0, `security-quality: PASS (94 changed files, 2 security scope(s))`
Re-review: `28e992bbd8..17776d1297` for apps/web, the low fixes of CODE branch review r2 (`17776d1297`: the cancel dialog lists the quantities of the saved payload that "Kirim Ulang" sends, read from the command slot and shown as static text with the SKU and the formatted quantity; the other changes are a test and the C11 URL of a Postman example), findings none: display only, with no new request, route, permission key, storage access, redirect, or HTML sink, and the resend keeps its original body and `expected_version` (A30, FS12) → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `17776d1297`: exit 0, `security-quality: PASS (95 changed files, 2 security scope(s))`
Re-review: `17776d1297..3125bef839` for apps/web, the fixes of the QA final review r1 (`3125bef839`: the "Akan dikirim ulang" list of the cancel dialog shows the unit name of the PO line instead of the `LINE` marker, read from the loaded PO line and shown as static text; the other changes are tests, one Postman example text, and no apps/api production code), findings none: display only, with no new request, route, permission key, storage access, redirect, or HTML sink, and the resend keeps its original body and `expected_version` (A30, FS12) → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `3125bef839`: exit 0, `security-quality: PASS (98 changed files, 2 security scope(s))`
Re-review: `3125bef839..4c44cec99b` for apps/web, the low fix QA2-F3 of the QA final review r2 (`4c44cec99b`: the "Akan dikirim ulang" list of the cancel dialog reads the line, with its unit name, from the view stored with the payload, not from the reloaded view; shown as static text), findings none: display only, with no new request, route, permission key, storage access, redirect, or HTML sink, and the resend keeps its original body and `expected_version` (A30, FS12) → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `4c44cec99b`: exit 0, `security-quality: PASS (99 changed files, 2 security scope(s))`
Re-review: `5309a0ad7c..e1e1444d4b` for apps/web, the fix of the live QA finding LQ-F1 (`e1e1444d4b`: after a 409 and a successful reload, the cancel dialog shows one static warning message that the PO changed and the form was reset; it goes away when the user edits an input or closes the dialog; the other changes are tests), findings none: display only, with static text and no user data, no new request, route, permission key, storage access, redirect, or HTML sink, and the version guard stays the authority (A30, BR11) → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `e1e1444d4b`: exit 0, `security-quality: PASS (101 changed files, 2 security scope(s))`
Re-review: `e1e1444d4b..bb2be6a7a0` for apps/web, the low fixes of CODE branch review r3 (`bb2be6a7a0`: the message after the reload of a conflict uses the `Alert` component with its warning variant, and says that no open quantity is left when every line has Open 0; the other change is a test), findings none: display only, with static text and no user data, no new request, route, permission key, storage access, redirect, or HTML sink, and the version guard stays the authority (A30, BR11) → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `bb2be6a7a0`: exit 0, `security-quality: PASS (102 changed files, 2 security scope(s))`
Re-review: `bb2be6a7a0..1fab034fbb` for apps/web, the low fix R4-F1 of CODE branch review r4 (`1fab034fbb`: the title of the conflict notice has `line-clamp-none`, so it wraps in a narrow dialog; the other change is a test), findings none: display only, with static text and no user data, no new request, route, permission key, storage access, redirect, or HTML sink, and the version guard stays the authority (A30, BR11) → `bun run check:security -- --base 72f15a9da9 --head HEAD` on `1fab034fbb`: exit 0, `security-quality: PASS (103 changed files, 2 security scope(s))`
Status: PASS

## Frontend Security Review — PO cancel dialog in the line unit (T17, plan 2026-12-24-po-cancel-allocation-unit)

Commits reviewed: `ec28091b4f` (dialog, schema, command kind, page wiring) and `5fd334e4f6` (test split). Base is the contract lock
`fb904f107c`. The change moves the cancel from the old `useActionPurchaseOrder().cancel` mutation to the page command slot (kind
`cancel`). It adds a request-level form schema and a converter, the PO-level `cancel_capacity` map as the source of rooms, and the
marker `cancel_unit: "LINE"` on every row (BR16).

A grep of the added lines for `localStorage`, `sessionStorage`, `navigate(`, `window.location`, `dangerouslySetInnerHTML`,
`import.meta.env`, `console.`, `eval`, `new Function`, `new Date`, `Math.random`, `crypto`, `error.stack`, and `setTimeout` has no
hit. The only `apiFetch` call is the existing `cancelPurchaseOrder` in `po.service.ts`.

Entry points reviewed: 2
- "Batalkan Sisa" in the PO detail menu (`po-detail-actions.tsx`, `showMoreCancel` needs `canOrder` = `has(poPermission(po.category, "order"))`)
  → `setEditor("cancel")` → `CancelDialog` → `useActionPurchaseOrderCommand({ kind: "cancel" })` → `po.service.ts` `cancelPurchaseOrder`
  → `PATCH /api/app/purchase/po/:slug/cancel` with `requireAnyPerm(orderPermissions)` (`po.route.ts:102`) and, after the be track, the
  category permission of the locked supplier (api.md → Endpoints).
- "Buka Form" of the page notice (`po-detail-page.tsx:97`): `disabled` unless `has(poPermission(category, "order"))` for the kinds
  `submit` and `cancel` → `openEditor("cancel")` → the same chain. It reopens the dialog with the sent lines (`savedForms`).

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: not found — the cancel has no `idempotency_key` by design (A30). The version guard `expected_version` (BR11) makes a resend
  safe. The command slot keeps the attempt and the body while the outcome is uncertain, and "Kirim Ulang" sends the same body
  (FS12; `use.po-command.test.tsx` cancel tests, `cancel-dialog.test.tsx` AC23). `throwOnUnknownOutcome: true` turns a lost answer
  into an uncertain state, not a failed save (`po.service-outcome.test.ts`). The post-replay code is only
  `STALE_PURCHASE_ORDER_VERSION`. Verified after merge: the 409 before 422 order of the backend (BR11, T9, M9-7).
- Race conditions: not found — the submit returns early while `isSaving`, `uncertain`, `isStale`, or `isReloading` (UX only). A double
  click or a second tab sends the same `expected_version`. The backend version lock is the guard (T9). Verified after merge.
- N+1: not found — one `PATCH` per submit and one detail `GET` after a 409. `use.po-command.test.tsx` asserts the exact call
  lists (FQ07, FD06). The converter and the room functions run on arrays in memory with no API call per row.
- A01 Access control / API1 / API5 / API7: not found — both entry points use the `order` key of the PO category from `poPermission`.
  The `cancel` kind maps to `order`, not `amend` (M17-10 proves it). No guard, `<Can>`, or sidebar entry changed. The UI layers are UX
  only. The backend `requirePerm` and the category lock are the boundary (verify after merge: T9 AB4). No URL, redirect, or `next`
  value is built from user input.
- A02 Misconfiguration / API8: n/a — no config, env, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, cookie, or storage change. The access token stays in memory.
- A05 Injection: not found — every value renders as React text (the line name, SKU, WO id, quantities, and server messages). No
  HTML sink and no print builder changed. The `reason` goes to the API as JSON only.
- A06 Insecure design / API6: not found — the browser sends `cancel_qty`, the buckets, `reason`, `expected_version`, and the fixed
  marker `cancel_unit: "LINE"`. It sends no owner, status, total, price, or permission. Rooms from `cancel_capacity` bound the
  inputs for display. The server recomputes the bounds (BR3, BR6, BR13) and refuses a body without the marker (BR16). The sums run
  in whole cents (BR9, AC32). `Number("1e999")` gives `Infinity`, and the form schema `.finite()` refuses it.
- A07 Authentication / API2: n/a — no auth flow touched. A scope change while a resend is queued gives zero `PATCH` calls
  (`purchaseOrderCommandIdentity`, tested in `use.po-command.test.tsx`).
- A08 Data integrity: not found — `savedForms` is a module-level `WeakMap` keyed by the command object. It holds the form values and
  the PO view in memory only. It writes nothing to Web Storage and never leaves the tab. The slot releases the command on a scope
  or slug change, so the entry is collectable.
- A09 Logging and alerting: n/a — no logging added.
- A10 Exceptional conditions: not found — a failure maps to a field (`mapPath` reads the sent body by optional chaining and maps the
  index back by `item_slug`), to the form root with `error.message` (backend text), or to the generic "Permintaan PO gagal. Coba
  lagi." (`poFailureMessage`). No `error.stack` and no object dump is rendered. The 422 of BR16 shows the reload message in the
  form root (`cancel-stale-tab-error.test.ts`). A 409 marks the form stale and runs one detail reload.

### ✅ Checked, no issue
- Authorization: 2 entry points, key `order` of the PO category; the backend key matches `requireAnyPerm(orderPermissions)`.
- Tokens: no Web Storage, no server-side store write, no new `fetch`; the call goes through `apiFetch` in a service (FA02).
- Integrity: no authority field in the request; the key lifecycle is the version guard (A30), not a new key per click.
- Rendering: no `dangerouslySetInnerHTML`; no print builder changed.
- Verify after merge: the backend order of checks (BR11, BR16), the category permission on the cancel route (AB4), and the
  `cancel_capacity` map (T8). None of them can be read from the `fe` worktree.
