# Security evidence — main baseline gaps (bugfix/main-baseline-gaps)

Skill: frontend-security-review (gate for the apps/web change; the backend change is test code and schema index declarations only, no production source under apps/api/src)
Scope: apps/web/src/features (ten query hooks: refetch only the active query; twenty TableState sites: search input synced with the URL through useDebouncedUrlInput)
Findings: none
Remediation: not needed
Re-review: bun run check:security after this file; bun run --cwd apps/web test:logic and test:ui green on bd897210

Checked:
- Authorization: no route guard, `<Can>`, sidebar `perm:`, or permission key changed; backend `requirePerm` unchanged.
- Tokens and storage: no Web Storage, cookie, or token code in the diff.
- Rendering: no `dangerouslySetInnerHTML`, no URL built from user input, no redirect.
- Input flow: the search text still reaches the API only through the route search params validated by the `@erp/shared` query schemas (for example `search: z.string().trim().max(100)` in charge-category); the commit callback keeps `page: 1` and the same param names.
- Integrity: no mutation, idempotency key, or money/stock/status field changed. Refetch now runs only the enabled query; no extra API call (N+1: none).
- Dependencies: none added.

Status: PASS
