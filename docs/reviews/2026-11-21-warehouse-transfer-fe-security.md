# Frontend security evidence — Warehouse Transfer

Skill: frontend-security-review
Scope: `git diff cf0fa53d3..HEAD` — warehouse transfer routes, services, hooks, components, system settings, sidebar, permission scopes, and route tree.
Findings:
1. `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:78`, `transfer-prepare.tsx:30`, `transfer-receive.tsx:25` — write controls lack `<Can>` gates (FS01). Route guards provide navigation UX only; mount races or component reuse can expose controls to users without write permission. Backend permission remains authority. Proposed fix: gate form actions with `warehouse:transfer:write`, preparation actions with `warehouse:transfer:prepare`, and receipt action with `warehouse:transfer:receive`.
2. `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:53` — print menu lacks `warehouse:transfer:read` gate (FS01). Detail route permits users with any transfer key, while print API requires read permission; unauthorized users see actions that return 403. Proposed fix: wrap print menu in `<Can perm={PERMISSIONS.warehouse.transferRead}>`.
3. `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:48`, `apps/web/src/features/warehouse/transfer/use.transfer.ts:116` — create-then-submit action receives a fresh idempotency key from each component call (FS10). An unchanged retry can send a new key and defeat server replay protection. Proposed fix: generate and retain key in the mutation hook by unchanged payload; clear after success and replace after payload changes.
4. Backend route authorization could not be verified because the BE endpoints are absent from this worktree. Verify service paths, permission keys, and every `requirePerm` after the BE merge (FS01, FA02).
Remediation: Proposed fixes are listed above. No finding was changed in this checkpoint.
Re-review: Not run because T23 forbids fixing findings in this launch. Re-review after continuation applies proposed fixes. Route-side authorization remains pending the BE merge.
Status: CHECKPOINT — findings open for continuation.
