# Frontend security evidence — open issues batch 2, Part B (#110, #111)

Skill: frontend-security-review (gate for track fe of §B, plan `docs/plans/2026-10-26-open-issues-batch-2.md`)
Scope: apps/web/src/features/purchase/po/components/po-detail.tsx, apps/web/src/features/rbac/role/
Findings: none
Remediation: not needed
Re-review: verified on feature/open-issues-batch-2 across git diff c5f2818a..HEAD; `bun run --cwd apps/web test:ui src/test/purchase/po` 286 pass; `test:ui src/test/rbac` 13 pass; `test:logic src/test/rbac` 112 pass; web typecheck exit 0; check:conventions 0 error 1 warn (baseline); check:arch 9 pass.
Status: PASS

## Frontend Security Review — §B

Entry points reviewed: 2
- PO detail → existing `useQuery` of `GET /purchase/po/:slug` → "Setujui PO" / "Minta Koreksi" now need `po.viewer_can_decide === true` plus the category approve key. The approve and correction endpoints decide again (backend Part B gate).
- RBAC permission editor → `usePermissionEditor` → `PUT /rbac/roles/:id/permissions` (`requirePerm("system:role:manage")`, delegation check). Level control, auto-added prerequisites, and the dependents confirm only change the local selection.

### Checked, no issue
- Authorization (FS01, FS09): the PO controls follow a server-computed flag; the client no longer compares emails. The editor sends only the key list; no authority field. A key the actor cannot delegate shows as blocked, and the save still goes to the backend, which refuses it (existing delegation test).
- Tokens, env, redirects (FS02, FS04, FS05): unchanged.
- Rendering (FS03, FS06): key descriptions and Division names render as text; no HTML sink.
- Integrity (FF08, FS10, FS11): clearing a needed key goes through a confirm that lists the dependents; no idempotency key applies to a Role permission replace (full list, version-free, idempotent by content); no personal data in URLs or query keys.
- Dependencies: none added.

### Coverage (owasp.md)
- Idempotency: n/a — no new mutation; the permission save replaces the full list.
- Race conditions: n/a — UI only.
- N+1: not found — no new API call.
- A01 Access control / API1 / API5 / API7: verified — UI mirrors the backend; backend enforces.
- A02 Misconfiguration / API8: not found.
- A03 Supply chain: n/a.
- A04 Cryptography: n/a.
- A05 Injection: not found — text rendering only.
- A06 Insecure design / API6: not found.
- A07 Authentication / API2: n/a.
- A08 Data integrity: verified — server flag replaces a client email comparison.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: verified — a missing flag hides the controls.
- API3 Object properties: not found.
- API4 Resource consumption: not found.
- API9 Inventory: n/a.
- API10 Third-party APIs: n/a.
