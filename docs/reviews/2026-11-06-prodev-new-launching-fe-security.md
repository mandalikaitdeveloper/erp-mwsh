# Frontend security evidence — Prodev new launching, track fe

Skill: frontend-security-review
Scope: `git d495e1df..HEAD` on `feature/prodev-new-launching-fe` (first review at HEAD 8b81c337; re-review at HEAD 61a5b7c6; F4 scope re-check at HEAD 7894fd8b), `apps/web/src/features/prodev`, `apps/web/src/app/(application)/prodev`, the T22 files under `apps/web/src/features/forecast/rm/components` and `apps/web/src/features/purchase/po`, `apps/web/src/components/ui/stepper.tsx`, `sidebar.config.ts`, `permission-scopes.ts`.
Tier: Full, track `fe`, job `feature`. The backend routes are not in this worktree: route-side items say "verify after merge".

Findings:
1. **Medium** — `apps/web/src/features/purchase/po/candidates/candidates.service.ts:85` parses the bulk approve response with `ResponsePurchaseRmCandidateBulkApproveSchema`. `PurchaseRmCandidateBulkApproveCode` (`packages/shared/src/purchase/po/candidates/candidates.schema.ts:88`) has no `SELF_APPROVAL`; `candidates.schema.test.ts:234` says T15 adds it. After the merge, a Prodev row that the creator ticks comes back as `FAILED` with `SELF_APPROVAL` (BR21). If the enum lacks the code, the parse throws and the user sees a generic failure while the other rows were approved on the server (FS09, FF05). The new Prodev bucket makes this path reachable. [Certain] for the current enum; the effect depends on the T15 merge.
   - Disposition (orchestrator, 2026-11-06): accepted, not fixed in the fe track. `SELF_APPROVAL` comes from T15 (be). The orchestrator verifies after the merge. Status: verify after merge.
   - Disposition, closed (CODE review r1, s3 F1, 2026-11-06): fixed. The contract change `372006dc` adds `SELF_APPROVAL` to `PurchaseRmCandidateBulkApproveCode`, so the parse no longer throws. Three fe tests prove it: the service parses an `APPROVED` row next to a `FAILED` row with `SELF_APPROVAL` (`candidates.bulk.service.test.ts`); the hook keeps the failed row selected and sets its message (`use.candidates.bulk.test.tsx`); the row shows the message in an alert (`bulk-approve.test.tsx`). Status: closed.
2. **Low** (design decision, needs owner confirmation) — Projection names and new-launch FG names reach every user with PO read, without `prodev:read`: `po-prodev-note.tsx:9` (from `prodev-sources`) and `candidates.source.ts:11` (candidate bucket `work_order_source`). `api.md` sets this behavior; the browser cannot enforce it (FS01). The names of unreleased products are commercially sensitive. [Likely]
   - Disposition (orchestrator, 2026-11-06): rejected. The Projection label for PO readers is intended by BR11. No change.
3. **Low** — `po.service.ts:44` sends up to 100 PO line slugs in a GET query string (`use.po.ts`, `MAX_PRODEV_SOURCE_SLUGS`). A PO detail with about 100 lines can give a URL near 8 KB; a proxy limit then drops the call, and the label silently goes missing (FS11, FA02). The lines page sends at most 25 slugs per call. [Guessing] on the real proxy limit and slug length.
   - Disposition (orchestrator, 2026-11-06): accepted. Fixed in `ac297999`: `MAX_PRODEV_SOURCE_SLUGS` is 50. A page of 50 lines or fewer keeps one call (the lines page holds 25). Tests with exact `apiFetch` call lists: 50 slugs give one call; 101 slugs give calls of 50, 50, and 1.
4. **Low** — error toasts show `error.message` of any `Error`, not only `ApiClientError`: `finish-action.tsx:30`, `discard-draft.tsx:31`, `corrections-dialog.tsx:60`, `work-order-dialog.tsx:74` (the same pattern as `forecast-tab.tsx` from T20). A network or parse error can show an internal text (FS06). [Certain]
   - Disposition (orchestrator, 2026-11-06): accepted. Fixed in `e13dbd77`: `toastMessage` (`prodev.errors.ts`) returns `error.message` only for `ApiClientError`. Any other error shows the fixed Indonesian text of the action. The four named files use it. Tests in `recommendation.test.tsx` cover a plain `Error` in each of the four and keep the 403 message.
   - Disposition, residual (orchestrator, 2026-11-06): accepted. Fixed in `7894fd8b`: the same `toastMessage` covers `forecast-tab.tsx:43`, `forecast-adjust-dialog.tsx:67`, `projection-modal/form-dialog.tsx:85,122`, and `projection-modal/step-bom.tsx:100` (T19 and T20 code). The `step-bom.tsx` text shows inline in the BOM step, not in a toast; it follows the same rule. Tests in `detail.test.tsx` and `projection-modal.test.tsx` cover a plain `Error` in each place and keep the `ApiClientError` message.

Remediation:
1. Fixed in `372006dc` (contract: `SELF_APPROVAL` in `PurchaseRmCandidateBulkApproveCode`) and the fe tests in the commit "fix(prodev): s3 F1 test the SELF_APPROVAL bulk approve row in the service, hook, and row UI". Closed.
2. Rejected by the owner (BR11). No change.
3. Fixed in `ac297999`: `MAX_PRODEV_SOURCE_SLUGS` in `use.po.ts` is 50.
4. Fixed in `e13dbd77` and `7894fd8b`: `toastMessage` shows `error.message` only for `ApiClientError`, in the four Recommendation files, the forecast tab, the forecast adjust dialog, the Projection modal, and the BOM step.

Also fixed in this launch (not a security finding): FD04 in `7400fcfc` (Recommendation tab state in the `/prodev/$id` URL search) and FU07 in `61a5b7c6` (Work Order status labels in `prodev.labels.ts`). The two edits do not change a permission layer, a token, a redirect, or a request body. The URL search holds paging numbers, RM search text, and a month and year; `parseProdevDetailSearch` rejects any other value, so a crafted URL cannot reach the API with an invalid value.

Entry points reviewed: 14
- `/prodev` list → `useProdevProjectionQuery` → `projection.service.list` → `GET /prodev/projections` (`prodev:read`; verify after merge).
- `/prodev/$id` detail and tabs → `useProdevProjection`, `useProdevSales`, `useProdevBom`, `useProdevForecast`, `useProdevRecommendation` → `GET /prodev/projections/:id[/sales|/bom|/forecast|/recommendation]` (`prodev:read`; verify after merge).
- Projection modal → `useFormProdevProjection` → `POST /prodev/projections`, `PUT /prodev/projections/:id` (`prodev:manage`; verify after merge).
- Delete → `useActionProdevProjection.remove` → `DELETE /prodev/projections/:id` (`prodev:manage`; verify after merge).
- Run and forecast adjust → `useActionProdevProjection.run`, `adjustForecast` → `POST /run`, `PATCH /forecast` (`prodev:manage`; verify after merge).
- Corrections → `CorrectionsDialog` → `saveCorrections` → `PUT /recommendation/corrections` (`prodev:manage`; verify after merge).
- Draft Work Orders → `WorkOrderDialog` → `useFormProdevWorkOrder` → `POST /work-orders` (`prodev:manage`; verify after merge).
- Discard → `DiscardDraft` → `discardWorkOrders` → `DELETE /work-orders` (`prodev:manage`; verify after merge).
- Finish → `FinishAction` → `finish` → `POST /finish` (`prodev:finish`; verify after merge).
- Option lookups → `use.option.ts` → `GET /prodev/fg-options`, `/reference-groups`, `/reference-fg/:slug/bom`, `/rm-options` (`prodev:manage`; verify after merge).
- Forecast RM "Cadangan Prodev" → existing list read, additive field `prodev_reservation`.
- PO Candidate list, panel, compare dialog → existing candidate routes; `work_order_source` additive; approve and add-to-draft keyed by `work_order_id`.
- PO lines page → `usePurchaseOrderProdevSources` → `GET /purchase/po/prodev-sources?po_item_slugs=` (PO read permissions; verify after merge).
- PO detail and items dialog → the same hook, one call for the lines of the PO.

Checked, no issue:
- Authorization: `/prodev` and `/prodev/$id` call `requirePermission(..., PERMISSIONS.prodev.read)` in `beforeLoad`; the sidebar entry has `perm: PERMISSIONS.prodev.read`; every write control (edit, delete, run, adjust, corrections, draft Work Orders, discard) renders only when `useCanEditProjection` holds (`prodev:manage` and status `OPEN`); the finish button renders only with `prodev:finish` on an `OPEN` Projection. Keys come from `PERMISSIONS`. These are UX layers; the backend `requirePerm` is the authority (verify after merge).
- Tokens and storage: no `localStorage`, `sessionStorage`, cookie, or token in the diff (grep of the added lines found none). No write to `jotaiStore` on the server.
- Transport: every call goes through a `*.service.ts` and `apiFetch`; no new `fetch`.
- Rendering: no `dangerouslySetInnerHTML`, `eval`, `new Function`, or `target="_blank"`. Projection, FG, and RM names render as React text.
- Redirects: the only new `navigate` is `to: "/prodev"` with a fixed search object.
- Env: no `import.meta.env` use in the diff.
- Client trust: the request bodies carry ids, quantities, and concurrency tokens (`version`, `expected_work_order_id`, `expected_version`). No owner, status, role, approval, or total goes to the API as an authority. The finish and the discard have no body field that the user could forge to skip a server rule (a `DRAFT` Work Order blocks finish on the server; 409 shows a toast).
- Idempotency: `WorkOrderDialog` mounts per open and calls `useFormProdevWorkOrder(true)`: one `crypto.randomUUID()` per open, a new key when the payload changes, a reset after success (tests in `use.projection.test.tsx`). The body holds user input and fixed values only.
- Destructive actions: delete, discard, and finish use `ConfirmDialog`.
- Personal data in URLs: none. The new query strings hold slugs (`po_item_slugs`), ids, paging, and search text for RM names.
- HTTP N+1: the recommendation tab makes one list call per page; the PO tables make one `prodev-sources` call per fetched page (25 lines) or one per detail (chunks of 50 slugs at most), asserted with exact call lists in `po-prodev-label.test.tsx` and `use.po-prodev-sources.test.tsx`.
- Dependencies: no package added or changed, so `bun audit` is not needed.

### Coverage (owasp.md)
- Idempotency: found: the draft Work Order upsert sends one key per dialog open (FS10); corrections, discard, and finish carry version tokens and have no key in their schema.
- Race conditions: found: stale `version`, `expected_work_order_id`, and `expected_version` return 409; the fe shows a toast, closes the dialog, and reloads. The server locks (BR18) are verify after merge.
- N+1: not found: one call per page, never per row (FD06, FQ07).
- A01 Access control / API1 / API5 / API7: three UI layers present; the backend `requirePerm` is verify after merge; finding 2 (name disclosure to PO readers).
- A02 Misconfiguration / API8: n/a: no env, header, or CORS change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: `crypto.randomUUID()` for keys only.
- A05 Injection: not found: no HTML sink; the query string is built by `apiFetch` with `URLSearchParams`.
- A06 Insecure design / API6: finding 1 (bulk approve parse of `SELF_APPROVAL`), closed; the self-approval rule itself is server-side (BR21, verify after merge).
- A07 Authentication / API2: n/a: no auth or session code changed.
- A08 Data integrity: version tokens on every edit; the response, not the browser, is the saved value.
- A09 Logging and alerting: n/a: no `console.*` in the added code; the activity log is backend.
- A10 Exceptional conditions: finding 4 (error text of a non-API error); 409 and 422 are handled on every mutation.
- API3 Object properties: bodies are built from shared request schemas; the form schemas extend them (`.extend()`), so no extra field reaches the API.
- API4 Resource consumption: finding 3 (URL size); the recommendation tab is paged, 20 rows by default; the bulk dialogs cap at 100 rows by the shared schema.
- API9 Inventory: n/a: the new `prodev-sources` endpoint is listed in `api.md`.
- API10 Third-party APIs: n/a.

Re-review: done on 2026-11-06 over `git 53ce7af9..61a5b7c6`, for findings 3 and 4 and for the two extra edits.
- Finding 3: the diff changes one constant and two comments. `usePurchaseOrderProdevSources` still makes no call for an empty page and one call per chunk. Closed.
- Finding 4: the four files import `toastMessage`; no `instanceof Error ? error.message` remains in them. The 409 path still shows the backend message through `ApiClientError`. Closed for the four files. The residual files closed in `7894fd8b` (see the next entry).
- Finding 4 residual: the five places import `toastMessage`; no `instanceof Error ? error.message` remains under `apps/web/src/features/prodev/components`. The remaining `error.message` reads in `forecast-adjust-dialog.tsx`, `corrections-dialog.tsx`, and `work-order-dialog.tsx` sit behind an `ApiClientError` 409 check. Closed.
- FD04 edit: `validateSearch` falls back to defaults on a bad value and never throws; the search values reach the existing `recommendation` query only through `QueryProdevRecommendationDTO`. No new entry point. No finding.
- Finding 1: verify after merge (see its disposition). Finding 2: rejected.
- Dependencies: no package changed, so `bun audit` is not needed.

Re-review after CODE review r1 (2026-11-06), fe fixes `c2500461`, `75b3f061`, `59dc24d6`, `b42ae96d`, and the s3 F1 test commit:
- Finding 1: closed by `372006dc` and three fe tests (see its disposition). No permission layer, token, redirect, or request body changed.
- s1a F1: the modal state moves into `ProdevProjectionScreen`. No auth, request, or permission change.
- s2 F1: the reference BOM now loads from the step entry through `useBomCopy`. It calls the same `useProdevReferenceBomLoader` (`GET /prodev/reference-fg/:slug/bom`, `prodev:manage`); the number and the shape of requests do not change.
- s2 F2: `noValidate` only turns off the browser bubble. The Zod schema and the backend still validate every field.
- s2 F3: focus handling only. No security effect.

Status: PASS
