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


Searchable group/source follow-up: SelectFilter gains optional remote-search,
variant and accessible ID/error props; existing callers keep their defaults.
ForecastGroupFields reuses it without new requests, permissions or group-write
logic. Version reload and mirror reset remain unchanged. Scoped interaction
regressions pass; current full gates are tracked in fg-create-group-fe-uit.md.
Re-review after preserving the 100-character search boundary and moving paging
inside the modal dropdown: PASS. Footer stays outside Command to avoid Enter
selecting a stale option. Optional defaults preserve existing callers. Full
logic 796/796, UI 702/702, check/typecheck/build pass; browser remains skipped.
Browser remains skipped. Skills also include frontend-design:frontend-design.

## Edit grouping follow-up

Scope: apps/api and apps/web; optional versioned PATCH grouping changes and
permission-gated searchable Edit controls. Shared prerequisite 65d4073b.

Findings: Independent edit_backend_review spec PASS, then backend security/code
quality PASS; edit_frontend_review spec PASS, then frontend security/code quality
PASS after remediation. Existing inventory write route remains the security
boundary; every present grouping change also checks forecast read/settings with
existing system bypass. No new permissions, env vars, token persistence, HTML,
redirect, raw SQL, migration or response exposure is introduced.

Remediation: Sorted current/target group version locks and conditional expected
membership writes prevent concurrent attachment/move overwrite. Product and
parameter edits, group versions and canonical history share one transaction.
Source dependencies, self/cross-group references and cycles are rejected; numeric
planning values and other members remain intact. Full-suite test review found
two global UPDATE log counts; both are now scoped to fixture actor, with no
broader cleanup. New test Headers and nullable reason/group-ID assertions use safe types.

Frontend reload remediation: untouched grouping adopts fresh server membership;
modified drafts retain intent, while ordinary product fields survive reload and
background updates. Both selected-group and complete-grouping reloads block Save
and programmatic submit until completion. Incomplete response mocks/unsafe test
casts were replaced with canonical full response fixtures. Production components
stay under 400 lines and use semantic colors/reusable controls.

Re-review: Backend actor-scoped log assertions PASS; frontend reload fixes and
canonical fixtures PASS. Scoped real-DB/component/request/cache tests and full
gates are recorded separately in the implementation plan/UIT. Browser remains
skipped by explicit user choice; automated evidence does not certify live focus,
responsive geometry or live app-origin network/rendering.

Status: PASS
