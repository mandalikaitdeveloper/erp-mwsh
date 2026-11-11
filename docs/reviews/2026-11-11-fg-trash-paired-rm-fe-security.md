# Frontend security evidence — FG trash paired RM (fe track)

Skill: frontend-security-review
Scope: `git diff 74d4d937..HEAD` — apps/web/src/features/inventory/fg (fg.service.ts, use.fg.ts, fg-trash-text.ts, components/table/columns.tsx), apps/web/src/features/inventory/rm/use.rm.ts, apps/web/src/lib/rm-cache.ts, apps/web/src/test/
Findings: none. Two informational notes, no action needed:
1. The dialog text reads `paired_rm.is_deleted` from list data that may be stale. The text is UX only. The backend decides what moves (plan D2, D3, D4). The next list refetch corrects it.
2. The 409 `FG_PAIRED_RM_IN_USE` toast shows `err.message`, which names other FG codes. The text comes from the backend. Verify after merge (be track, plan N3 and N5) that only a user with `inventory:fg:delete` reaches it.
Remediation: not needed
Re-review: Checked the full diff against checklist sections 1 to 10. `bun run check:security` last line: `security-quality: PASS (20 changed files, 1 security scope(s))`.
Status: PASS

## Checklist result

- Authorization (FS01): no new screen or route. The delete and restore controls keep their `<Can>` gates (`fgDelete`, `fgWrite`, `components/index.tsx:182,213,230`). Route-side `requirePerm` keys (`fgDelete` on delete, `fgWrite` on restore, plan D1): verify after merge.
- Tokens and session (FS02): no token, user, or Web Storage use in the diff.
- Transport (FS07, FS08, FD03): `softDelete` still goes through `apiFetch` in a service. No new `fetch`.
- Env (FS05): no `import.meta.env` use.
- Rendering (FS03): the RM name and barcode render as React text in a toast and a `DialogDescription`. No `dangerouslySetInnerHTML`, no print builder, no link.
- Redirects (FS04): none.
- Errors (FS06): the error toast shows `ApiClientError.message` only.
- Integrity (FS09, FS10, FS11): the requests carry only the slug in the path. No authority field, no `idempotency_key` in the shared request schema for delete or restore, no personal data in a URL. Delete and restore stay behind `ConfirmDialog` and `useActionInventoryFG` (FF08).
- Uploads and downloads: none.
- Dependencies: no new package, so no `bun audit` run.

## Coverage (owasp.md)

- Access control: UI layers unchanged; backend is the authority (verify after merge).
- Injection and XSS: no HTML sink added.
- Double submit: delete and restore have no `idempotency_key`; the backend 409 and the row lock guard repeats (be track).
- HTTP N+1: no call per row and no call in a loop; the service tests assert the exact call list.
- Sensitive data: the paired RM slug, barcode, and name show only to a user who can open the FG list.
