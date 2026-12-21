# Security review: fe track of QC Incoming item names (T10–T11)

Date: 2026-12-21
Branch: feature/qc-incoming-item-fe
Plan: docs/plans/2026-12-21-qc-incoming-item.md (task T12)
Position: FE (self-review; the builder reviews its own work, so the CODE review of another model family still runs)
Diff reviewed: 865e139a7..ae4b134f7 (T10 ec3aae7e9, T11 ae4b134f7)

Scope: apps/web/src/features/qc/incoming, apps/web/src/test/qc/incoming
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security` on the merge base with `origin/main` runs at the orchestrator O7 (result in the plan ledger).
Status: PASS

## Entry points reviewed

Entry points reviewed: 1

| Screen | Component → hook → service | Backend route | Key |
|---|---|---|---|
| `/qc/incoming` list, Item column and "Semua item" popover | `IncomingListPage` → `IncomingListTable` (`IncomingItemNames`) ← `useIncomingList` → `incomingQueries.list` → `incomingService.list` | `GET /qc/incoming` (`incoming.route.ts:67`) | `qc:incoming:read` |

The popover is local UI state. It sends no request and reads only the names of the row that the list response returned.
The names in the response come from the be track (T7). Verify after merge: the list builds names only for rows
inside the existing purchase category scope (BR5, AC10, AB4). It returns slug and name pairs only, without
full items or lots (AC11).

## Checklist

### 1. Authorization (FS01)

- No new route, guard, sidebar entry, or write control. The list route keeps
  `requirePermission(context.store, PERMISSIONS.qc.incomingRead)` (`app/(application)/qc/incoming/index.tsx:12`).
  The sidebar entry keeps `perm: PERMISSIONS.qc.incomingRead` (`sidebar.config.ts:389`).
- The backend list route calls `requirePerm(PERMISSIONS.qc.incomingRead)` (`incoming.route.ts:67`). The popover uses no
  other key, as the `ui.md` permission matrix requires.
- No super-admin logic.

### 2. Tokens and session (FS02, FA07)

- No token, name, or popover state goes to Web Storage, a URL, a log, or a query key.
- `DataTable` still saves only the column order and visibility under `qc-incoming-list-*`. The new column id `items` is a
  UI id, not data.

### 3. Transport and auth errors (FS07, FS08, FD03)

- `incomingService.list` keeps the same `apiFetch` call (`incoming.service.ts:31`). Only its return type changed to
  `ResponseQCIncomingListDTO`. No own `fetch`, refresh, or retry.
- A malformed preview (for example a null name) fails the shared list schema and surfaces as `ApiClientError(502)`, as
  before for any malformed row (test `N5: throws ApiClientError(502) ...`).

### 4. Env and bundle (FS05)

- No `import.meta.env` or `VITE_*` value changed.

### 5. Rendering untrusted content (FS03)

- Item names render as React text inside `<li>` (`incoming-list-table.tsx:31`, `:48`). The popover heading and the accessible
  names interpolate the Incoming number as text or attribute values. No `dangerouslySetInnerHTML`, `href` or `src` from data,
  `eval`, or print builder.

### 6. Redirects (FS04)

- No redirect or `navigate` changed. The number link keeps `to="/qc/incoming/$slug"` with the row slug as a typed param.

### 7. Errors (FS06)

- No new error rendering and no `console` call. The page keeps `Gagal memuat daftar Incoming.`.

### 8. Client trust and integrity (FF05, FS09–FS12)

- Read only. No mutation, request body, `idempotency_key`, or authority field changed.
- The URL keeps `page`, `take`, `search`, `status`, and sorting only. Item names never enter the URL or the query key (FS11).

### 9. Uploads and downloads

- n/a. No upload, download, or CSV export changed.

### 10. Dependencies

- n/a. No package added or changed.

## Coverage (owasp.md)

- Idempotency: n/a. Read only; no mutation.
- Race conditions: not found. Each row owns its own popover state, keyed by the row slug (`getRowId`). Another trigger or an
  outside click closes the open popover; a row never shows another row's names (UI test `another row's trigger ...`).
- N+1: not found. Names arrive in the one list response. The popover sends no request (UI test
  `opening the popover sends no request`). No API call per row or per item (FD06).
- A01 Access control / API1 / API5 / API7: not found. Same route, guard, and key; the server stays the boundary.
  Category scope of the names: verify after merge (T7).
- A02 Misconfiguration / API8: n/a. No env or header change.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. React text only.
- A06 Insecure design / API6: not found. No new flow; the popover only displays data that the row already holds.
- A07 Authentication / API2: n/a. No token handling changed.
- A08 Data integrity: not found. The service parses the response through the shared `ResponseQCIncomingListSchema`; a
  preview needs string `slug` and `name`.
- A09 Logging and alerting: n/a. No `console` call.
- A10 Exceptional conditions: not found. Missing or empty previews show `—` without a trigger. An empty name shows `—`
  in its position and keeps the count (N5).
- API3 Object properties: not found. The table reads only `slug` and `name` from each preview. The list keeps full items out
  by contract; the server side is verified after merge (AC11).
- API4 Resource consumption: not found. The row renders at most three names. The popover renders the names of one row
  only while it is open. The page size stays capped by `zListTake` (ADR 0026).
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a.

## Checks run on ae4b134f7

| Command | Exit | Result |
|---|---|---|
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | 0 | No error |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | 0 error, 3 warn (same as baseline); 5155 logic tests passed |
| `bun run --cwd apps/web test:ui src/test/qc --maxWorkers=2` | 0 | 44 files, 1030 tests passed |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 0 | No hit (6a–6i, 287 added lines) |
