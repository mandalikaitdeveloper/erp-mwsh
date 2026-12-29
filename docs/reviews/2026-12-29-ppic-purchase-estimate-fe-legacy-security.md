# Security review: ppic-purchase-estimate, track fe-legacy (T31)

Date: 2026-12-30
Branch: `feature/ppic-purchase-totals-report-fe-legacy`
Diff reviewed: `git diff 4fd23bfb7f..HEAD -- apps/web scripts/parity` (T21 basis, T29, T30; 165 files, 395 added lines, 12937 removed lines).
Reviewer: the fe-legacy executor (self-review, FE position). A self-review never closes the gate (gate-protocol); the cross-family review follows.

Scope: apps/web/src/features/purchase/po, apps/web/src/features/forecast/rm, apps/web/src/features/forecast/recommendation, apps/web/src/features/forecast/discontinue, apps/web/src/features/prodev, apps/web/src/features/rbac/permission, apps/web/src/features/auth, apps/web/src/components/signature, apps/web/src/components/layout, apps/web/src/app/(application)/purchase/candidates, scripts/parity
Skill: frontend-security-review

## Verification run (T31)

| Check | Result |
| --- | --- |
| `bun run --cwd apps/web test:logic` | exit 0; 646 files, 8173 tests passed, 6 skipped |
| `bun run --cwd apps/web test:ui` | exit 0; 525 files, 7914 tests passed |
| `bun run --cwd apps/web typecheck:heap` | exit 0 |
| `bun scripts/base-branch.ts --fetch --require` | exit 0 |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` | exit 0; `no hit (6a-6i, 395 added line(s))` |

## Findings

Section result: no finding.

This change only removes code. It adds no endpoint call, no mutation, no form, no storage, no redirect, and no rendered HTML.

1. FS01 (no gate left on a removed key): PASS. The removed keys are the six `*:candidate-approve` and `*:candidate-correction` keys (fragrance, import, local).
   - `grep` over `apps/web/src` (non-test) finds no use of `CandidateApprove`, `CandidateCorrection`, `LEGACY_CANDIDATE_KEYS`, `candidates.access`, or `/purchase/candidates`. `po-permissions.ts` no longer maps the two actions.
   - The sidebar entry "Kandidat WO Lama" and its `perm: LEGACY_CANDIDATE_KEYS` are gone. `routeTree.gen.ts` has no `candidates` route.
   - The four route files under `(application)/purchase/candidates/` are deleted. `candidates-removed.router.test.tsx` checks that the five old paths no longer match a route.
   - The `PERMISSIONS` registry keeps the keys (the registry belongs to the contract and the backend). Only test files still name them, as a negative case ("a holder of the key gets no control"). No production `<Can>`, `requirePermission`, or `perm:` uses them.
2. Removed write paths: the FE services for approve, correction (PUT and DELETE), maker sign and revoke on RM, and approver sign and revoke on RM, prodev, and discontinue are deleted together with their hooks, dialogs, and forms. No orphan caller remains (typecheck exit 0). The backend `requirePerm` stays the authority for any direct call.
3. Tokens and session (FS02, FA07): no change to `accessTokenAtom`, `resolveAuthToken`, or refresh handling. No `localStorage`, `sessionStorage`, or cookie use added. `auth.cross-tab.ts` drops only the `candidatesKeys` cache removal, because that cache no longer exists. The other cache clears stay.
4. Transport (FS07, FS08, FD03): no new `fetch`. No change to 401, 403, or 429 handling.
5. Env and bundle (FS05): no new `VITE_*` value.
6. Rendering (FS03): `candidates-print.ts` is deleted. No `dangerouslySetInnerHTML`, `eval`, or `new Function` added (grep over added lines: no hit).
7. Redirects (FS04): the old category redirects (`/purchase/candidates/fragrance` and the two siblings) are deleted. No `next` or `navigate` with a user value added.
8. Errors (FS06): one message text changed in `recommendation.errors.ts` (`RECOMMENDATION_LEGACY_UNIT`). It is static Indonesian text and leaks no internal data.
9. Client trust and integrity (FF05, FS09–FS12): no mutation added, so no `idempotency_key` change. No authority field added to a request. No personal data in a URL.
10. Uploads and downloads: none touched.
11. Dependencies: `package.json` and the lockfile are unchanged. `check:audit` is not needed.
12. Parity: `scripts/parity/allowlist.ts` drops the `(application)/purchase/candidates` line, which matches the deleted route folder.

### Coverage (owasp.md)

- Broken access control: no screen or control left on a removed key; backend stays the boundary (verify after the `be` track merge that the routes return 404 or 409 for the old calls).
- Cryptographic failures and tokens: no change.
- Injection and XSS: no new rendering path; one print builder removed.
- Insecure design and integrity: no new client authority field.
- Idempotency and race conditions: double submit: no mutation added. Lost-answer path: not touched (the removed approve and correction forms are gone).
- N+1: HTTP N+1: no call added, no call in a loop.
- Security misconfiguration and components: no env or dependency change.
- Logging and error leakage: no `console.*` added.

Findings: none
Remediation: none needed
Re-review: Scope reviewed: the fe-legacy files listed in Scope, unchanged since this review. Head 58fae93279. Scan output (base abb5cda1d3e53802d231328f44b5be4cc158f19a): `security-quality: PASS (324 changed files, 2 security scope(s))`.
Status: PASS
