# User Signatures — BE Code Review, Round 1

- Reviewed commit: `7a3a6e71` (diff `284e1931..7a3a6e71 -- apps/api`, plus `ba9dc5ef`, `804bb169`)
- Reviewer: fresh read-only subagent (OpenCode `ask`, session `ses_ecbf19785ffeycz4Ls9ooJqw9V`); builder: OpenCode (cc/claude-opus-5-5)
- Skill: `backend-code-review`

## Verdict

REVISE — 1 medium finding (C1), 2 low findings (C2, C3).

## Findings

### C1 — medium — CONFIRMED
- Path: `apps/api/docs/application/me/README.md` (models line 6; Checklist Tambah Fitur lines 398-399), `apps/api/docs/application/me/frontend-integration.md:155-165`
- Evidence: the module checklist requires updating the README sections and `frontend-integration.md`, and the DoD (`ai-development-flow.md:436-438`) requires current documentation. The diff does not touch `apps/api/docs/**`. The README still lists `User, Address, Account, RefreshToken`, and the endpoint table has no `/me/signature`. The plan's File Map also omits these docs.
- Fix proposed: update the README (models, scope, endpoints, error matrix 401/404/409/413/422, tests) and `frontend-integration.md` (endpoints + `ResponseSignatureDTO` from `@erp/shared`).
- Disposition: **FIXED** (user-approved). `apps/api/docs/application/me/README.md` (models, scope, architecture + history notes, response schema, routing #11–13, `UserSignature` model + index coverage, error catalog, tests) and `frontend-integration.md` (§1.4 shared import, endpoint rows 11–13, edge cases) updated.

### C2 — low — PLAUSIBLE
- Path: `signature.service.ts:19,41-43`; `signature.route.test.ts:36-40`
- Evidence: Bun derives `File.type` from the filename extension, so the allowlist is really an extension check. A valid JPEG named `.jfif` or with no extension → 422; GIF/TIFF renamed `.png` → accepted and re-encoded. Low risk; same behavior as `/me/photo`. The fixture deviation is judged valid.
- Fix proposed: document it (C1) or harden with a content-format check through `sharp().metadata()`. This duplicates security finding S1.
- Disposition: **FIXED** together with S1 (magic-byte content check, 422).

### C3 — low — PLAUSIBLE
- Path: `signature.service.ts:57-77`
- Evidence: if the user is hard-deleted between `resolveUserId` and the transaction, the FK violation (P2003) surfaces as 500 instead of 401. Unlikely: hardDelete requires SUSPENDED, and `requireActive` blocks such accounts.
- Fix proposed (optional): map P2003/P2025 → `UnauthorizedError("Account not found")` after best-effort `deleteObject`.
- Disposition: **REJECTED** (user-approved). Hard delete requires SUSPENDED status and `requireActive` blocks suspended accounts before the handler runs, so the race needs an admin to suspend and hard-delete the account within one in-flight upload. The 500 response leaks nothing, and the S3 object is still cleaned up through the transaction-failure path.

## Builder deviations (reviewer assessment)

- Hand-written migration: acceptable. The 4 statements match spec §4, and the pre-existing drift is correctly recorded as a handoff.
- `ttd.<subtype>` fixture: valid for the test; the production implication should be documented (C2).

## Coverage / Limitations (reviewer)

Full diff read and cross-checked against spec §2/§4/§6/§8, the plan, module helpers, and the module docs. Read-only: no tests or probes were run; the Bun `File.type` claim was taken from the Evidence Log.
