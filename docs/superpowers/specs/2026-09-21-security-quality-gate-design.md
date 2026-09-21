# Security Quality Gate Design

**Date:** 2026-09-21  
**Scope:** ERP GitHub Actions security quality check  
**Status:** Approved direction; implementation pending

## Goal

Add one `security-quality` GitHub Actions check that combines deterministic,
high-confidence frontend/backend security scans with an evidence gate for the
manual `frontend-security-review` and `backend-security-review` skills.

## Constraints

- The repository remains trunk-based with `main` as the CI target.
- Existing SOP, backend integration, frontend UI, and migration jobs remain
  unchanged in coverage.
- The scanner must not pretend to replace human security review.
- Existing ERP package names, environment contracts, and test commands remain
  authoritative.
- Optional TestSprite and K6 checks remain outside this required security job.

## Design

### 1. Deterministic scanner

Create `scripts/check-security-quality.ts`, with unit tests in
`scripts/__tests__/check-security-quality.test.ts`. The scanner receives the
repository base and head refs from CI, computes changed files, and scans only
the changed production files under `apps/api/src/` and `apps/web/src/`.

Backend high-confidence checks:

- application routes expose an explicit `requirePerm` middleware for protected
  endpoints;
- controller handlers use validated payload/query/params rather than direct
  `c.req.json()` or unvalidated IDs;
- raw SQL calls use `Prisma.sql`/`Prisma.join` rather than user-input string
  interpolation;
- changed response/schema files do not expose known sensitive fields such as
  `password_hash`, `refresh_token`, or raw credential values;
- changed upload/import and worker code retains file-boundary and job-payload
  validation patterns.

Frontend high-confidence checks:

- no access/refresh token writes to `localStorage` or `sessionStorage`;
- no raw `dangerouslySetInnerHTML` in production source;
- user-controlled redirects use a same-origin-relative allowlist;
- new `VITE_*` variables do not use secret-like names (`KEY`, `SECRET`,
  `TOKEN`, `PASSWORD`, or `PRIVATE`).

Only findings with an unambiguous source pattern fail the job. The script emits
file, line, rule, and remediation text for every failure.

### 2. Evidence gate

Require an evidence file under `docs/superpowers/reviews/` when changed
production files touch `apps/api/` or `apps/web/`. The filename follows the
existing convention `YYYY-MM-DD-<topic>-security-evidence.md`.

The file must include:

- the applicable skill (`backend-security-review`, `frontend-security-review`,
  or both);
- reviewed scope and changed files;
- each finding and its remediation, or an explicit `none` result;
- re-review status after remediation;
- a final `Status: PASS` marker.

The gate fails when the evidence is missing, names the wrong skill for the
changed scope, omits re-review status, or does not contain `Status: PASS`.

### 3. GitHub Actions integration

Add a `security-quality` job to `.github/workflows/sop-gate.yml`. It will:

1. check out full history (`fetch-depth: 0`);
2. install the pinned Bun toolchain and dependencies;
3. run the scanner against the PR base/head;
4. run the evidence gate against the same changed-file set.

The job is required for the same `main` push and pull-request triggers as the
existing SOP workflow. It runs independently of backend/frontend test jobs so
security failures are visible as one named quality check.

## Verification

- Unit tests cover passing scans, each blocking finding, changed-scope routing,
  missing evidence, unresolved findings, and a passing evidence document.
- Local scanner run returns exit code 0 for the current branch when supplied a
  valid passing evidence file.
- `bun run check:workflow` remains clean.
- Existing backend, frontend, shared, and root gates remain unchanged and
  continue to pass.
- Workflow YAML is checked for the new job and full-history checkout.

## Risks and mitigations

- **False positives:** scan only changed production files and fail only on
  high-confidence patterns; ambiguous cases remain manual findings.
- **Evidence gaming:** require explicit skill names, scope, re-review, and
  `Status: PASS`, and keep the evidence file in the reviewed diff.
- **Shallow CI checkout:** use `fetch-depth: 0` before computing changed files.
- **Secret leakage:** scanner output reports locations and remediation, never
  source values or credentials.
