# Frontend security evidence — purchase flow simplify (FE track, T12–T15)

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po, apps/web/src/app/(application)/system-settings, apps/web/src/components/layout, apps/web/src/features/rbac/permission/permission-scopes.ts
Findings: none
Remediation: not needed
Re-review: see the "Re-review output" section below.
Status: PASS

## Checklist

- Authorization (FS01): `/system-settings` has `requirePermission(system:settings:manage)` and the sidebar item has the same `perm`. The page has one write control. `/purchase/po/new` checks the category draft capability in `beforeLoad`. `/purchase/po/$slug/edit` needs a PO read in `beforeLoad` and checks the draft capability of the real category on the page. Keys come from `PERMISSIONS`. Backend routes `requirePerm` for policy read and write: verify after merge (BE track, T7).
- Tokens (FS02): no change to token or session code. No Web Storage added.
- Transport (FS07, FS08): all calls go through `apiFetch` in services. No new `fetch`.
- Env (FS05): no `VITE_*` value added.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or print builder added. The wizard summary renders form values as text.
- Redirects (FS04): no `next` value or user-built redirect. Navigation targets are fixed routes with slugs from API responses.
- Errors (FS06): errors show `ApiClientError.message` or a generic Indonesian message.
- Client trust (FS09–FS11): the approval mode is not authority. The client sends the observed `expected_revision` or `expected_policy_revision`; the server decides. Submit keeps one `idempotency_key` per payload and revision, and a new key after a policy conflict. The policy write has no key in the contract; its revision is the guard. Search params hold ids, filters, and paging only.
- Double submit: Terapkan waits while the policy refetches; the wizard saves only from the summary.
- Dependencies: none added.

## Open points for later gates

- Policy and ready-WO routes are checked against the planned API only. Verify against the real routes after the BE merge (O7).

## Re-review output

Recorded at the checkpoint report.
