# QC Incoming — frontend security evidence

Scope: apps/web — `apps/web/src/features/qc/**` (data layer Q13 and UI Q14–Q16), `apps/web/src/app/(application)/qc/**`, `apps/web/src/features/purchase/po/{po-permissions.ts,components/po-detail.tsx,components/po-receipt-history.tsx,components/po-item-view-table.tsx,components/po-list-table.tsx}`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/components/layout/sidebar.config.ts`, and the related tests.

Skill: frontend-security-review (checklist §1–§7), with rbac-permissions Checklist B for §1. Branch `feature/qc-incoming-po-fe`. Range: `git diff c2946324..50e7e864 -- apps/web` (Q13 `5d1f836d`, `595f86e9`, `5c5d9b54`; Q14 `58336769`; Q15 `63864548`; Q16 `50e7e864`). Contract commit `ebf5e014`.

Reviewer: FE executor (claude-opus-5-5), task `task_cd8912db7b9e`, dispatch `ctx_69a69ac9c60f`. Task Q16R Step 1: findings and proposed fixes only; no fix in this launch.

## Review

| Area | Check | Evidence | Result |
|---|---|---|---|
| §1 Authorization | Route guard, write-control gate, sidebar `perm:`, BE `requirePerm` | Six routes call `requirePermission` in `beforeLoad`: `app/(application)/qc/{incoming,issue,handover}/index.tsx:17` and `.../$slug/index.tsx:9`. Sidebar QC group and items have `perm:` (`sidebar.config.ts:559`, `:565`, `:571`, `:577`). Write actions show only when `usePermissions().has(...)` (same `isSuperAdminAtom` source as `<Can>`) holds the QC key of the API route; upload buttons use `<Can>`. Actions that touch a PO also need the Purchase category key (`po-permissions.ts` `qcIncomingCreatePermissions`; `incoming-detail.tsx` `categoryReceive`, `poPermission(category, "reverse")`). Handover approve/reject hide for the creator and for the QC approver at the RM stage (`handover-forms.ts` `handoverActions`, tested). Each API route has `requirePerm` (`apps/api/src/modules/application/qc/*/*.route.ts`). The FE gates are UX; the API stays the boundary. | Pass |
| §2 Token storage | No credential in Web Storage | The range adds no `localStorage` or `sessionStorage` use. All requests go through `apiFetch`. | Pass |
| §3 Redirect safety | Navigation targets | `navigate()` goes only to typed internal routes with server slugs (`/qc/incoming/$slug`, `/qc/issue/$slug`, `/qc/handover/$slug`). List search params pass `Query*Schema.safeParse` with a default fallback. The signed download URL opens only after a `new URL()` protocol check (`use.attachment.ts:44`), in a tab whose `opener` is `null` (`attachment-list.tsx:49`). | Pass (see F3) |
| §4 Content rendering | No unescaped HTML | Zero `dangerouslySetInnerHTML` or `innerHTML`. React renders API text as text nodes. The print HTML (`print-report.ts` `renderDocumentPrintHtml`, `handover-print.ts`) escapes every free-text value; tests prove it for fields, rows, signatures, watermark, notes, and supplier names (`src/test/lib/print-report.test.ts`, `src/test/qc/handover/handover-print.test.ts`). | Pass (see F2) |
| §5 Client-trust boundary | Form validation is UX; mutation errors are handled | Dialogs check the body with the shared route picks (`Request*Schema.pick(...).superRefine(validate*)`) and still handle every API error: `showQCApiError` maps 400/422 details to fields and shows unmapped issues and 403/404/409/413/5xx on the dialog root (`qc-form.ts`, tested). Components never send `idempotency_key`; the hooks own it. Services parse every response with the shared schema and throw `ApiClientError(502)` on mismatch. | Pass (see F1) |
| §6 Auth error handling | Standard 401/429 path | All calls use `apiFetch`; the range adds no ad-hoc refresh and no change to the query client retry rules. | Pass |
| §7 Env and secrets | No new `VITE_*` | The range adds no `VITE_*` variable and no secret. | Pass |
| Automated scan | `bun run check:security -- --base c2946324 --head HEAD` (before this file) | 0 code findings; the only error was the missing evidence file. | Pass |

Command: `git diff c2946324..HEAD -- apps/web | grep -nE "^\+" | grep -E "localStorage|sessionStorage|dangerouslySetInnerHTML|VITE_|window\.location|navigate\(|href=|window\.open|innerHTML|eval\(|document\.write"` returned only internal `navigate` calls, the guarded attachment `window.open`, and the print `window.open` + `document.write` of escaped HTML.

Findings:

1. **Low — Attachment dialogs can hide an API validation issue.** (§5)
   - Location: `apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx:68`, `apps/web/src/features/qc/attachment/components/attachment-delete-dialog.tsx:51`; cause in `apps/web/src/lib/utils/error.ts:85`.
   - Description: `handleApiFormError` uses the raw wire path when `mapPath` returns `null`. A 400 issue on `expected_version` (or any path other than `title`/`reason`) is set on a field that the form does not render, and `handled` is `true`. The dialog shows no message, and the user does not know why the upload or delete failed.
   - Proposed Fix: Replace the local `handleApiFormError` block in both dialogs with `showQCApiError(error, form.setError, (path) => (path === "title" ? "title" : null))` (upload) and the `reason` equivalent (delete) from `apps/web/src/features/qc/qc-form.ts`. That helper sends unmapped issues to the dialog root; `src/test/qc/qc-form.test.ts` covers the behavior.
2. **Low (defense in depth) — The handover print window keeps `window.opener`.** (§4)
   - Location: `apps/web/src/features/qc/handover/components/handover-print.ts:83`.
   - Description: `printHandover` opens a same-origin `about:blank` window and writes the print HTML, which has an inline script. Escaping is in place and tested, but if an escape ever fails, a script in that window can reach the app window through `window.opener`.
   - Proposed Fix: Set `win.opener = null` directly after `window.open(...)` and before `win.document.write(...)`. Add a test with a fake window object that asserts `opener` is `null` and the written HTML is the escaped output.
3. **Informational — The download hook also accepts `http:` signed URLs.** (§3)
   - Location: `apps/web/src/features/qc/attachment/use.attachment.ts:44`.
   - Description: A signed URL carries a short-lived credential in its query string. Over `http:` it can be read on the network. Production storage is expected to use `https:`.
   - Proposed Fix: Accept `https:` only, and accept `http:` only when `window.location.protocol === "http:"` (local development). Extend `src/test/qc/attachment/use.attachment.test.tsx` with an `http:` case under an `https:` origin.

Coordinator disposition (receiving-code-review, 19 October 2026):

| Finding | Decision | Scope for the continuation launch |
|---|---|---|
| 1 Low, attachment dialogs hide an API issue | Accept, fix | Use `showQCApiError` with the proposed path maps; add a dialog-level test for an unmapped 400 issue. |
| 2 Low, print window keeps `window.opener` | Accept, fix | Set `win.opener = null` before `document.write`; add the fake-window test. |
| 3 Info, download accepts `http:` | Accept, fix | Accept `http:` only on an `http:` origin; add the test. |
| Open item, QC warehouse choice needs `warehouse:read` | Accept as a role configuration note | Show a clear empty-state message when no QC warehouse choice exists. Record in the UIT and the PR: roles that create arrivals need `warehouse:read`. |
| Open item, surrendering officer needs `user:read` | Accept as a role configuration note | Keep the fallback to approval actors. Record in the UIT and the PR. |
| BE review r1 F1 follow-up | Accept, fix | The count form hides `matches_sj` for an item with more than one lot (BE returns 400 `QC_QUANTITY_MISMATCH`). |

Remediation:
Per Task Q16R Step 1, the first launch recorded all findings with proposed fixes. The coordinator disposed each finding in Step 2. The continuation launch (task `task_e7c71d47601f`, dispatch `ctx_f5a56611ee57`, base `60e981ae`) applied every accepted fix with a RED → GREEN test:

| Finding | Status | Commit | Test (RED before the fix, GREEN after it) |
|---|---|---|---|
| 1 Low, attachment dialogs hide an API issue | Fixed | `969513f0` | `src/test/qc/attachment/attachment-dialogs.test.tsx`: "AttachmentUploadDialog > shows an API issue without a form field on the dialog", "AttachmentDeleteDialog > shows an API issue without a form field on the dialog" |
| 2 Low, print window keeps `window.opener` | Fixed | `9214b8d6` | `src/test/qc/handover/handover-print.test.ts`: "printHandover > cuts the link to the app window before it writes the escaped print HTML" |
| 3 Info, download accepts `http:` | Fixed | `f6d45d5c` | `src/test/qc/attachment/use.attachment.test.tsx`: "useAttachmentDownload > plain http: link > rejects it on an https: page, so the signed link never goes over plain http"; "accepts it on an http: page (local development)" stays GREEN |
| Open item, QC warehouse choice needs `warehouse:read` | Fixed (empty-state message) | `f37438e6` | `src/test/qc/incoming/use.qc-warehouse-options.test.tsx`: "emptyMessage > asks for a QC_INCOMING warehouse when the master has none", "emptyMessage > names the missing warehouse:read access when the fallback has no warehouse" |
| Open item, surrendering officer needs `user:read` | Role configuration note | — | No code change. The fallback to approval actors stays. Record in the UIT and the PR. |
| BE review r1 F1 follow-up | Fixed | `9f1dbc7d` | `src/test/qc/incoming/incoming-forms.test.ts`: "canMatchSJ > allows sesuai SJ only for an item with one lot" |

The Q16R Step 3 code review (frontend-code-review) found more defects. Those fixes are in `db50b083`, `b0119547`, `314cd4a1`, `bdb0235d`, `1f83986c`, `8bdd1a99`, and `4d552db7`. None of them changes a security control. The report `.superpowers/pipeline/qc/reports/p2-fe-cont-report.md` lists them.

Re-review:
Initial frontend security review of Tasks Q13–Q16 at HEAD `50e7e864`. Gates (apps/web) ran on `534a447f`: `bun run gate` exit 0 (conventions 0 error 0 warn; arch 9 tests; tsc; logic 235 files, 1652 tests), `bun run test:ui` exit 0 (147 files, 1060 tests), `bun run build` exit 0. `50e7e864` amends `534a447f` with the `routeTree.gen.ts` footer that `bun run build` generated (blank lines only); its pre-commit hook re-ran `@erp/web` check with exit 0. Automated scanner `bun run check:security -- --base c2946324 --head HEAD` reported 0 code findings before this evidence file. No high or medium finding is open.

Continuation re-review at HEAD `4d552db7`: findings 1–3 are closed by the commits above, and no new security finding is open. Gates (apps/web) ran on `4d552db7`: `bun run gate` exit 0 (conventions 0 error 0 warn; arch 9 tests; tsc; logic 236 files, 1669 tests), `bun run test:ui` exit 0 (150 files, 1066 tests), `bun run build` exit 0.

Status: PASS
