# FG toolbar and category/size filter review

Scope: apps/api and apps/web; FG list/count/CSV/print predicates, URL/request
state, Filter dialog and toolbar presentation. Shared prerequisite 05bb42d9.

Skills: backend-security-review, backend-code-review, backend-type-safety,
backend-testing, backend-export-csv, frontend-ui-design, frontend-type-safety,
frontend-testing, frontend-service, frontend-query-hooks,
frontend-security-review, frontend-code-review, verification-before-completion.

Findings: Independent shared, backend and frontend spec-compliance reviews
passed, followed by code-quality/security reviews with no blocking findings.
Parameterized SQL preserves category slug as data, including SQL metacharacter
fixtures. Prisma and SQL filters agree and combine with legacy IDs using AND.
Existing read/write/delete permission gates and permanent-delete confirmation
remain. No new token storage, HTML injection, user-controlled redirect,
environment variable, mutation or master response contract is introduced.

Remediation: Request-layer RED identified the explicit frontend mapper dropping
category_slug and size. Both now reach list/CSV/print through the shared mapper.
Filter uses canonical typed values and existing master hooks, retains missing
selected options and shows loading/retryable errors. Toolbar uses semantic
surfaces, bounded desktop search with adjacent count, right-side Filter/Aksi/
Refresh and one secondary action menu. Cleanup confirmation remains outside
popover. No shared table redesign or unsafe type suppression was added.

Re-review: Independent reviewer rechecked completed source after mapper fix;
spec and security/code quality passed. Production UI files remain under 400
lines. Shared RED/GREEN and real-DB API fixtures verify contract/query/export
behavior; component/request tests cover frontend interactions and transport.
Full gates and exit codes are recorded in the plan and UIT report. Browser
verification is skipped by explicit user choice; source/RTL evidence does not
certify rendered responsive geometry or browser focus behavior.

Status: PASS
