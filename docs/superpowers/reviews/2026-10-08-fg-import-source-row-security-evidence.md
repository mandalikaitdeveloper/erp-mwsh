# FG issuance CSV source-row security review

Scope: apps/api
Skills: backend-security-review, backend-code-review, backend-type-safety
Status: PASS
Findings: No security finding in the source-position correction. The optional
parser callback exposes numeric record positions and typed cells to the same
service. No new route, permission, SQL, worker execution, credential, public
configuration, or error detail is introduced.
Remediation: Physical source positions are captured while parsing, before skipped
empty lines lose their positions. Shared request/response validation, owner checks,
explicit import permissions, MIME/file/record/source-row/entry limits, and atomic
locked-row write guards retain their existing behavior.
Re-review: Root inspected the final parser/service/test diff after correcting the
csv-parse overload type. Array output and parser safety options remain intact.
The service consumes parser metadata without changing eligibility or quantities.
Independent review identified double-counted quoted CRLF in csv-parse line
counters, and byte-level newline counting in UTF16LE. Failing regressions
reproduced both. The final code decodes each source slice using BOM-detected
encoding and counts CRLF as one physical break, avoiding those counters and
false matches in non-newline Unicode code units.
Final independent re-review found no remaining actionable changed-code issue;
600 generated UTF8/UTF16LE/BOM/Unicode/blank/multiline/EOF cases preserved source
positions and legacy outputs.

Verification: 53 focused parser/import service/route/worker/bulk tests passed,
including zero, blank, omitted channel, authorization and locked-row cases.
API architecture (21 tests), typecheck and conventions passed. PostgreSQL test
and Redis DB 2 backups were restored after each integration runner exited.
Full evidence: [source-row verification](2026-10-08-fg-import-source-row-verification.md).
