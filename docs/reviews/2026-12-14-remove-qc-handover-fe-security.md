# Security review: fe track of remove-qc-handover

Date: 2026-12-14
Branch: refactor/remove-qc-handover
Diff: `git diff 0f476e92fceddd2942308c717bf865873fb17cc6..HEAD -- apps/web/src/` (T9 58bb5ff17)
Position: FE
Checkpoint: T10 of docs/plans/2026-12-14-remove-qc-handover.md

Scope: apps/web (handover screens, routes, sidebar entry, permission scopes, incoming detail card, attachment owner types)
Skill: frontend-security-review
Findings: 0 found. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed. Nothing was added: the change deletes screens, services, and hooks.
Re-review: `bun run check:security -- --base 0f476e92fceddd2942308c717bf865873fb17cc6 --head HEAD` (result in the plan ledger).
Status: PASS

## Scope of the walk

Entry points removed: the `/qc/handover` routes (list and detail), the `HandoverEditor` dialog, the handover service, queries, and hooks, and the "Penyerahan ke gudang" card of the incoming detail. No route, input, storage use, redirect, or `dangerouslySetInnerHTML` was added. The sidebar entry and the permission scope `qc-handover` are gone, and the sidebar test proves it (AC2).

Checklist: 1 authorization: fewer screens, every remaining QC screen keeps its three layers (guard, `<Can>`, sidebar perm). 2 tokens: untouched. 3 transport: untouched. 4 env: untouched. 5 rendering: untouched. 6 redirects: the removed `Link` to `/qc/handover` had a parsed search object, nothing user-supplied. 7 errors: untouched. 8 client trust: removed forms sent `idempotency_key`; none remains orphaned. 9 uploads: the attachment owner type narrowed to INCOMING and ISSUE. 10 dependencies: none changed.

### Coverage (owasp.md)

- Idempotency: the removed handover mutations took their keys with them. Race conditions and N+1: none added.
- A01 / API1 / API5: fewer screens and routes; the backend `requirePerm` stays the authority. A02 to A10 and API2 to API10: n/a, nothing added.
