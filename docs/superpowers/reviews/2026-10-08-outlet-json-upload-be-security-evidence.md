# Outlet Sales/BARDAT JSON upload — backend security review

Follow-up (2026-10-08): approved review fixes ensure identical new uploads still
revalidate master, and dead recovery-lock owners can be reclaimed. Mutex metadata
is published using an exclusive hard link only after write/fsync, including the
recovery guard, so initialization crashes cannot publish empty locks. Unreadable
legacy locks remain fail-closed. Fresh upload/helper tests: 53 pass / 0 fail;
API gate and root security check: PASS. Manual ownership/concurrency re-review:
no additional security finding. See the backend verification report for details.

Scope: apps/api
Skills: backend-security-review, backend-code-review, backend-type-safety
Status: PASS
Findings: No security finding in the backend upload feature. Every endpoint
(`POST /preview`, `GET /preview/:upload_id`, `POST /execute` for SALES and BARDAT)
declares an explicit `requirePerm` with the kind-scoped registry key
`outlet:sales:upload` / `outlet:bardat:upload`; no route inherits auth from the
parent outlet router. Controllers read only validated payloads via
`getValidated` / the JSON multipart boundary and never call `c.req.json()`.
There is no raw SQL, no worker execution, no public raw-file route and no
credential/token field in any shared or internal schema. File extension, MIME
(parameters stripped) and actual byte size are checked before parsing; JSON
parse, root-array, period and row-limit checks fail closed with 400/413. Active
paths are server-generated from the validated kind enum and period
(`<root>/sales|bardat/YYYY-MM.json`); the client filename is display-only, so
path traversal cannot influence storage. Preview sessions and commit receipts
are narrowed from Redis with Zod (owner/kind/rows/output hash), and missing,
wrong-owner or wrong-kind sessions return 404.
Remediation: Ownership and kind isolation reuse a validated Redis session instead
of trusting raw cache bytes. Execute coordinates with a compare-token Redis lease
(unique token, 120s TTL, awaited renewal, compare-token release, heartbeat failure
observed) plus a non-expiring per-kind/period filesystem mutex whose orphan is
reclaimed only when the owner PID is proven dead (EPERM/unknown/invalid metadata
fails closed). Commit re-reads the active revision, rejects stale previews and
master changes with 409, writes a unique temp file with exclusive create +
fsync/close, asserts the lease immediately before an atomic rename, and keeps
0o600 temp permissions. Storage errors return generic messages without absolute
paths; the root must be absolute and outside the app source/static tree.
Re-review: Controller/route/service/shared/schema diffs were re-inspected against
the authorization, input-validation, sensitive-data, file-upload and
coordination checklists. `bun run check:security` reported zero findings for the
changed backend scope; `bun run check` (conventions + architecture) and
`tsc --noEmit` passed. Independent whole-branch re-review is recorded in the
feature verification report.

Verification: 54 focused backend tests passed (atomic file helper, structural
validation, preview sessions, safe execute, protected routes, existing outlet
routes), including 401/403/system-bypass, ownership/kind 404, stale 409, held
lease/session 409, receipt recovery, path-escape rejection and stale-temp
cleanup. API architecture (21 tests), conventions and typecheck passed against
the isolated `flamboyan_test` PostgreSQL database and Redis DB 2.

Known limits: durability beyond ordinary write failure (power loss) is not
claimed. The filesystem mutex assumes all API processes share one host/volume;
multi-host local-filesystem deployment is out of scope and must not be used.
