# FG issuance import source-row correction

- Base: `781b4a44`; branch: `bugfix/fg-import-source-row`.
- Owner: root agent. Scope: the one P2 finding from the pulled-commit review.
- Workflow: small reversible correction with a reproduced root cause; fast path.
- Skills: systematic-debugging, test-driven-development, backend-service,
  backend-type-safety, backend-testing, backend-security-review,
  backend-code-review, verification-before-completion.

## Root cause and correction

`ParseCSV` skips empty lines. The preview previously derived `source_row` from
the returned array index, which loses physical line positions. Quoted multiline
records also make array indices differ from physical lines.

The parser now optionally reports each record's starting source line. It counts
physical newlines in decoded source up to each parser byte boundary, treating
CRLF as one break, and accounts for skipped empty lines. UTF8 and BOM-detected
UTF16LE retain the parser's existing encoding support. Existing
callers retain the same `string[][]` result. FG issuance preview consumes that
metadata instead of reconstructing positions. Wire schemas and database writes
are unchanged. LF, CRLF, leading/whitespace-only empty lines, quoted multiline
records, explicit zero and empty-channel cells are covered.

## Verification ledger

| Check | Result |
| --- | --- |
| Parser RED, `ARCH_ONLY=1 bun test src/test/lib/csv.test.ts` | 1 pass, 3 expected failures: missing record metadata callback |
| Preview RED, single and multi tests with `--test-name-pattern 'preview retains physical'` | 2 expected failures: `[2,3]` vs `[3,5]`, and `[2,4]` vs `[3,6]` |
| Initial host focused suite | 50 pass, 0 fail; invalidated by the subsequent CRLF runtime correction |
| Independent review CRLF regression RED | 4 parser passes, 1 expected failure: quoted CRLF inflated the following source position from 6 to 7 |
| CRLF-only host focused suite | 52 pass, 0 fail; superseded by encoding correction verification |
| Independent review UTF16LE regression RED | 5 parser passes, 1 expected failure: UTF16LE newline-valued bytes inflated positions to `[1,4,11]` instead of `[1,3,5]` |
| Final host `bun test --serial --timeout 60000 src/test/inventory/issuance/fg/import/ src/test/lib/csv.test.ts` | 53 pass, 0 fail, 643 assertions, exit 0 |
| `bun run check:arch` | 21 pass, 0 fail, exit 0 |
| Initial API typecheck | Detected csv-parse generic overload requiring `columns`; corrected to array overload with explicit callback parameter type |
| Final `bun run typecheck` | Exit 0 |
| Final `bun run build` in apps/api | Prisma generation and production compilation, exit 0 |
| Final `bun run check:conventions` | 0 error, 0 warning, exit 0 |
| Parser after the encoding correction | 6 pass, 0 fail, exit 0 |
| `git diff --check` | Exit 0 |
| `bun run check:workflow` | 0 errors, exit 0 |
| Independent final review | No remaining actionable finding; 6 parser tests plus 600 generated UTF8/UTF16LE cases verified physical starts and legacy output |

The parser-only runs used the preload opt-out because the test has no database
or Redis dependency. The integration runner exclusively owned validated
`localhost:5432/flamboyan_test` and Redis DB 2. Each host run made PostgreSQL and
Redis backups, checked the PostgreSQL archive, applied existing test migrations
(none pending), waited for the test process to exit, and restored the original
test data before releasing the slot. Backups use unique
`/private/tmp/fg-source-row-*` prefixes; each runner returned its successful
restore confirmation before releasing the slot.

## Scoped code and security review

Scope: apps/api
Status: PASS
Findings: No remaining finding in the correction. The new optional callback
retains parser safety options and returns the original record. Metadata contains
only numeric source positions. No route, permission, SQL, worker payload, secret,
or upload-boundary changes. Existing MIME/file/record/row/entry limits, validated
shared responses and owner checks remain. Parser and preview regressions plus
the actual route/worker/bulk suite verify the affected behavior.
Remediation: Source positions are captured before discarded lines can lose
their location; no CSV newline splitting or adjustment in the frontend.
Re-review: Final diff inspected after the type-only correction; explicit types,
layer direction and unchanged schema/auth/write behavior checked.

Browser verification: skipped, explicitly declined by the user during review.
Full API application suite/remote CI were not rerun at this verification checkpoint.
The previous review's 30 shared and 154 frontend passes cover unchanged scopes;
they are not claimed as fresh tests of this backend correction.
At this verification checkpoint, no commit, push or PR had been performed.
