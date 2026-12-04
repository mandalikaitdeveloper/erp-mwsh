# Frontend security evidence — paged list take 1–500 (#694, ADR 0026)

Skill: frontend-security-review
Scope: apps/web
Findings: none. Diff `57beef40f..a1888b0e5 -- apps/web` (T9, T10, review fixes).
Remediation: none needed.
Re-review: fe track gate `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (4,281 logic tests); scoped UI tests green; FE CODE review APPROVED round 3 (`docs/reviews/2026-12-04-datatable-page-size-cap-code-fe.md`).
Status: PASS

## Security review

- Route guards (`requirePermission` in `beforeLoad`) are unchanged on the 11 routes; only `validateSearch` now calls `parseListSearch`.
- `parseListSearch` (`apps/web/src/lib/list-search.ts`) validates every URL key with the shared `@erp/shared` schema and only drops keys; it never widens a value. The backend `validate("query", ...)` stays the authority for `take` ≤ 500.
- No token, storage, redirect (`next`), HTML rendering, print, upload, or `VITE_` change. No new dependency.
- The page-size select sends `take` only from the fixed options 10–500.

### Coverage

- Idempotency: n/a — read only.
- Race conditions: n/a.
- N+1: not found — one list request per page; no per-row call added.
- A01 / API1 / API5: not found — guards unchanged; backend `requirePerm` is the authority.
- A02 / A03 / A04: n/a — no config, dependency, or crypto change.
- A05 Injection / XSS: not found — URL values pass Zod; React renders text.
- A06: not found — the client sends no authority field.
- A07: n/a — auth transport unchanged.
- A08–A10: not found — an invalid URL key falls back to its default instead of the error state.
- API3, API4: not found — response handling unchanged; page size bounded by the backend cap.
- API9, API10: n/a.
