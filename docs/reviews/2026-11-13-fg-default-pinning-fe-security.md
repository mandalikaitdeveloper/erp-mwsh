# Frontend security evidence — FG list default pins

Skill: frontend-security-review
Scope: apps/web/src/components/ui/table (use-column-pinning.ts, data.tsx), apps/web/src/features/inventory/fg/components/index.tsx
Findings: none
Remediation: not needed
Re-review: 2026-11-13 after CODE review r1 (F1: default pins stayed on a narrow viewport): the marker now holds column ids; checked again, no finding. `bun run check:security -- --base origin/main` → PASS
Status: PASS

## Change

Issue #256. The FG list pins the Kode and Nama columns by default. `DataTable` takes
`defaultPinning`. `useColumnPinning` merges the default once per browser and writes the marker
`<tableId>-pinning-default`: a JSON array of the default column ids the user has not chosen.
Those ids are hidden from the pins below the `md` breakpoint and on a viewport change.

## Checked, no issue

- Entry points reviewed: 0. The diff adds no route, service, hook with a request, or mutation.
- Authorization (FS01): no screen, guard, `<Can>`, or permission key changed.
- Tokens (FS02): the new Web Storage key holds a JSON array of column ids. It is read through `JSON.parse` in a
  `try`, and only string items are kept. The existing key holds column
  ids only. No token, user, or business data goes to Web Storage.
- Transport (FS07, FS08): no `apiFetch` call added or changed.
- Rendering (FS03): no HTML string, `href`, or `src` from stored data. A stored value is used
  only after `isPinPreference`, and only as a column id for a lookup.
- Redirects (FS04), env (FS05), errors (FS06): not touched.
- Integrity (FS09–FS11): no request body, URL, or query key changed.
- Dependencies: none added.

## Coverage (owasp.md)

- Access control: not applicable; no permission or route change.
- Injection and XSS: stored column ids never reach `innerHTML`, a URL, or a query.
- Sensitive data: none stored or logged.
- Idempotency and race conditions: not applicable; no mutation.
- N+1: not applicable; no API call.
- SSRF, uploads, exports: not applicable.
