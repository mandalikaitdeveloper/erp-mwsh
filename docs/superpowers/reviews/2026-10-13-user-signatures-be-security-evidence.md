# User Signatures — backend security evidence

Scope: apps/api/src/modules/application/me/{me.route.ts,signature/**}, apps/api/prisma (user_signatures model + migration 20261013090000_user_signatures), scripts/check-security-quality.ts (BSEC001 self-service exemption)
Skills: backend-security-review, backend-code-review, systematic-debugging.
Spec: docs/superpowers/specs/2026-10-13-user-signatures-design.md (D2: signature CRUD is self-service, no RBAC). Plan: docs/superpowers/plans/2026-10-13-user-signatures.md.
Full reports: 2026-10-13-user-signatures-be-security-review-r1.md, 2026-10-13-user-signatures-be-code-review-r1.md, 2026-10-13-user-signatures-be-review-r2.md.

Findings:
- S1 (low, CONFIRMED, review of `7a3a6e71`): the MIME allowlist trusted `File.type`, which Bun derives from the filename. A non-image named `.png` returned 500, and GIF/TIFF/SVG content reached the decoder. C2 (code review) duplicates it.
- S2 (low, PLAUSIBLE): `toWebp` uses sharp's default `limitInputPixels`, so a small decompression-bomb image can cost CPU/RAM. The helper is shared with `/me/photo`.
- C3 (low, PLAUSIBLE): an account hard-deleted between `resolveUserId` and the upload transaction surfaces as P2003 → 500 instead of 401.
- BSEC001 (static gate, Codex cross-review of `8e55687d`): `check:security` flagged every route in `me.route.ts` and `me/signature/signature.route.ts` for lacking `requirePerm`/`requireAnyPerm`. `/me` is self-service by design (D2): every handler resolves the user from the verified token's `accountId` and never accepts a caller-supplied user/account id; the module is mounted behind `authenticate` + `requireActive` (`app.routes.ts`). The pre-existing `/me` routes were flagged only because `me.route.ts` was touched to mount `/signature`; they predate the gate (last change 2026-09-14, gate added 2026-09-21).
- No raw request-body parsing, unsafe raw SQL, credential/token exposure, or user-controlled S3 key was found. S3 keys come from `generateKey("signatures", accountId, "webp")`; reads use presigned GET URLs only; multipart is bounded by `bodyLimit` (3 MB, 413) plus a 2 MB file check.

Remediation:
- S1/C2: FIXED in `0e1006e3`. A length-guarded PNG/JPEG/WebP magic-byte check runs before any decoder; mismatch → `ValidationError` 422. Order: MIME → size → magic → toWebp → S3. TDD: service tests (non-image `.png`, GIF renamed `.png`) and a route test (non-image `.png` → 422), RED then GREEN.
- S2: DEFERRED (user-approved). Adding `limitInputPixels` changes the shared `toWebp` used by `/me/photo` and needs its own decision; recorded in the plan's Handoff Notes.
- C3: REJECTED (user-approved). Hard delete requires SUSPENDED status and `requireActive` blocks suspended accounts before the handler runs; the 500 leaks nothing and the S3 object is still cleaned up by the transaction-failure path.
- BSEC001: user-approved option 1 — `scripts/check-security-quality.ts` exempts only `apps/api/src/modules/application/me/` from BSEC001 (`SELF_SERVICE_ROOT`). All other rules (BSEC002+) still apply to `/me` files. Regression tests in `scripts/__tests__/check-security-quality.test.ts`: `/me` routes pass without a permission middleware; `application/member/` (shared prefix) is still flagged; a `/me` controller using `c.req.json` is still flagged BSEC002. Accepted risk: a future `/me` route that reads another user's data would not be caught by the static scanner, so `/me` handlers must keep resolving the subject from the token; reviewers check this under backend-security-review.

Re-review:
- Round 2 (`0e1006e3`, fresh read-only subagent, backend-security-review + backend-code-review): APPROVED, no new findings; S1/C2 and C1 resolved, S2 deferral and C3 rejection judged adequate.
- Codex cross-review of `8e55687d`: no new backend bug; the only finding (B1) was this missing evidence artifact, which this file resolves.
- Scanner change: `bun test scripts/__tests__/check-security-quality.test.ts` → 23 pass, 0 fail (exit 0); RED before the change: 1 fail (the `/me` exemption test). `bun scripts/check-security-quality.ts --base origin/main` → 0 BSEC findings after the change (previously 8 BSEC001).
- Feature test evidence (80 pass, API gate exit 0) is recorded in the plan's Evidence Log for Tasks 0–5; not re-run for this documentation/scanner change.
Status: PASS
