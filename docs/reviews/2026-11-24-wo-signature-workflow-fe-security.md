# Frontend security evidence — WO signature workflow change (fe track)

Skill: frontend-security-review (checkpoint of the `fe` track, plan `docs/plans/2026-11-23-wo-recommendation-signature.md` → "Workflow change (2026-11-24)", tasks T36–T38, contract SHA `983c62d26`)
Scope: apps/web/src/features/forecast/rm (sign-off/, components/), apps/web/src/features/forecast/discontinue (sign-off/, components/), apps/web/src/features/forecast/components/forecast-print.ts, apps/web/src/features/prodev/sign-off, apps/web/src/features/prodev/components/recommendation, apps/web/src/features/purchase/po/candidates (candidates-units.*, candidates.errors.ts, components/), apps/web/src/components/signature, apps/web/src/lib/utils/print-signature.ts
Findings: none
Remediation: not needed
Re-review: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (3858 logic tests passed); `bun run --cwd apps/web test:ui` → exit 0 (287 files, 2793 passed); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, no hit (4879 added lines); `bun run check:parity` → exit 0, 0 error, 0 warn. Commits reviewed: `67e88f1a7`, `69819886d`, `bfb053492`.
Status: PASS

Checked:
- Authorization (FS01): no route file, sidebar entry, or `routeTree.gen.ts` changed. Approver buttons need any mapped `purchase:po:<category>:candidate-approve` key through `usePermissions().hasAny` (`approverSignKeys`, `components/signature/unit-stage.ts`). Keys come from `PERMISSIONS`; no raw string. Stage pills, `all_approved`, and the lock hints narrow the UX only. The server stays the authority (403, 409, 422). Verify after merge: the six approver routes of `api.md` carry `requirePerm` with the same keys and the act-as guard (403 `ACT_AS_BLOCKED`).
- Tokens and session (FS02, FA07): no Web Storage, cookie, token, or server-side store write.
- Transport (FA02, FD03): approver sign and revoke go through `*.service.ts` and `apiFetch`; responses parse with the shared schemas. No new `fetch`.
- Env and bundle (FS05): no `VITE_*` value and no dependency added.
- Rendering (FS03): no `dangerouslySetInnerHTML`. "Diketahui Oleh" comes from `approver_sign_off`: its name and note go through `escapeHtml` in the prints and are React text on screen. The image `src` still passes `safeSignatureSrc`, unchanged. The "Status unit" region renders `unit.label` as React text.
- Redirects (FS04): none added.
- Errors (FS06): `signOffErrorMessage` and `addToDraftErrorMessage` map known codes to fixed Indonesian text and otherwise show the `ApiClientError` message or a generic text. No `error.stack`, no `console.*`.
- Client trust (FS09, FS10, FF05): the approver sign sends only the maker `fingerprint` from the last view response, as a precondition that the server compares (409 `SIGN_OFF_STALE` keeps the dialog open). It sends no name, stage, `all_approved`, or approval flag. The request schemas have no `idempotency_key`; the confirm button is disabled while the mutation runs (UX), and the server stops a replay (409 or 404). "Tambah ke PO" disabled for a non-released unit is UX; the server answers 422 `RECOMMENDATION_NOT_RELEASED`.
- URLs (FS11): paths hold a group, a Projection id, a month, and a year only.
- Uploads and downloads: not touched.

### Coverage (owasp.md)
- Idempotency: not found — no `idempotency_key` in the contract for these requests; the replay guard is server side. Confirm button disabled while pending.
- Race conditions: n/a for the browser — two approvers signing at once is decided by the database; the client shows the 409 text and refetches.
- N+1: not found — the "Status unit" region and the panel reuse the one approvers query per category card; the unit view is read only after a dialog opens. Tests assert the exact call lists.
- A01 Access control / API1 / API5: not found in the UI layer; route-side items are "verify after merge".
- A02, A03, A04: n/a — no config, dependency, or token change.
- A05 Injection: not found — print sinks for "Diketahui Oleh" (name, note, `src`) are escaped and covered by the existing escape tests.
