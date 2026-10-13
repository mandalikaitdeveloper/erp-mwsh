# User Signatures — frontend security evidence

Scope: apps/web/src/features/me/{components/index.tsx,signature/**}
Skills: frontend-security-review, frontend-code-review.
Spec: docs/superpowers/specs/2026-10-13-user-signatures-design.md. Plan: docs/superpowers/plans/2026-10-13-user-signatures.md.
Review report: task 9 read-only review of 06f85a6f.

Findings:
- No token or presigned URL persistence to localStorage, sessionStorage, or IndexedDB. URLs are cached strictly in React Query memory with staleTime: 30 min (SIGNATURE_STALE_TIME_MS), safely below the 60-minute S3 presigned TTL.
- No image injection / XSS: <img src={signature.url} /> consumes only the validated string from ResponseSignatureSchema. No dangerouslySetInnerHTML is used.
- No open redirect: no navigation redirects or external links in diff.
- No new environment variables: zero new VITE_* variables introduced.
- Client validation: file MIME types enforced against ACCEPTED_TYPES (image/png, image/jpeg, image/webp) and file size capped at 2 MB before mutation dispatch.
- Single-retry image error recovery: nextImageErrorAction guards against infinite refetch loops by keying retries on signature ID, falling back to clean error state.

Remediation:
- None required. All checks passed on initial review with 0 findings (CLEAN).

Re-review:
- Independent read-only review of 06f85a6f: APPROVED, PASS.
- Test suite: 15/15 tests passed across signature.service.test.ts and use.signature.test.tsx.
- Gate: apps/web gate passed (check:conventions, check:arch, typecheck exit 0).
Status: PASS
