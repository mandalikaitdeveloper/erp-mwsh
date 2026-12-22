# Frontend Security Review — QC Category Scope (plan d, T12 and T13)

Scope: apps/web/src/features/qc/qc-category-permissions.ts, apps/web/src/features/qc/incoming/components/incoming-detail.tsx, apps/web/src/features/qc/incoming/components/incoming-batch-part.tsx, apps/web/src/features/qc/incoming/components/incoming-decision-history.tsx, apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx, apps/web/src/features/qc/incoming/use.lot-print.ts, apps/web/src/features/rbac/permission/permission-scopes.ts
Skill: frontend-security-review
Findings: 2 low (F1, F2), no fix in this launch
Remediation: F1 and F2 are proposed fixes; the orchestrator decides the owner (outside the May-write paths of T12)
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD → security-quality: PASS (63 changed files, 1 security scope(s)); after the F1 comment fix: --base ed3861075f --head HEAD → security-quality: PASS (23 changed files, 1 security scope(s)); after the F1026-R1 fix (Batal needs the QC category and Purchase receive keys): --base ed3861075f --head HEAD → security-quality: PASS (23 changed files, 1 security scope(s))
Status: PASS

## Frontend Security Review — QC Category Scope

Entry points reviewed: 1
- `IncomingDetailPage` and its parts (`incoming-detail.tsx`, `incoming-batch-part.tsx`, `incoming-decision-history.tsx`, `lot-documents-menu.tsx`, `use.lot-print.ts`) → existing hooks and services → `/api/app/qc/incoming/*` and `/api/app/qc/attachment/*`. Each web gate now reads `qc:category:<category>:read` where it read `purchase:po:<category>:read`. The backend (`be` track, T3–T7) is the boundary.

### Findings

- **F1 (low, stale comment).** Three comments still say "Purchase category read key": `features/qc/attachment/components/attachment-list.tsx:57`, `features/qc/incoming/components/incoming-receive-dialog.tsx:48`, `features/qc/incoming/components/incoming-batch-dialog.tsx:87`. The code behind them is correct: callers pass `canPreview` and `canDownload` from the QC key. Proposed fix: reword each comment to "the QC category key". These files are outside the T12 write paths, so this launch left them.
- **F2 (low, UX only).** `canCancel` in `incoming-detail.tsx` checks `qc:incoming:cancel` only, with no category key. The server rule is BR2. A user without the category key cannot open the detail (the API answers 403), so no control is reachable without it. Proposed fix: none needed; add `categoryRead` to `canCancel` only if the user wants the button gate to match the server gate exactly.

### Permission layers (FS01)

- Route guard and sidebar: unchanged. The list and detail routes still need `qc:incoming:read`; the category scope is server-side (README BR4).
- UI gate: changed to the QC key for preview, download, lot print, decision history, check, final decision, attachment writes, count, and correction. Receive, count, and reverse keep the Purchase key of the action next to the QC key (BR3).
- PO link: shown only with `purchase:po:<category>:read` (BR6); without it the PO number is plain text. A client gate never grants access: `GET /purchase/po/:slug` keeps `requirePerm` (BR8).
- Backend: the `be` track owns `requirePerm` and the category scope (plan d, T3–T7). The web change grants no new request: a user without the QC key sees fewer controls than before, and a user with it still gets the API answer.

### Coverage (owasp.md)
- Idempotency: n/a — no mutation, `idempotency_key`, or uncertain-outcome code changed.
- Race conditions: n/a — no write path changed.
- N+1: not found — no query or service call added in a loop (FD06).
- A01 Access control / API1 / API5: not found — only the key read by an existing UX gate changed; the server is the authority. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no config, header, CORS, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token, cookie, or Web Storage access added (FS02).
- A05 Injection: not found — no `dangerouslySetInnerHTML`, `eval`, or print HTML change; the PO link keeps the router `Link` with a typed param (FS03).
- A06 Insecure design / API6: not found — no client value is an authority.
- A07 Authentication / API2: not found — no auth flow touched.
- A08 Data integrity: n/a — no request payload changed.
- A09 Logging and alerting: not found — no `console.*` added.
- A10 Exceptional conditions: n/a — no error path changed.
- API3 Object properties: n/a — no DTO field changed.
- API4 Resource consumption: n/a.
- API9 Inventory: n/a — no endpoint added or removed.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Tokens: zero Web Storage or `document.cookie` access (FS02).
- Registry: every key comes from `PERMISSIONS`; `qcCategoryRead` maps the three categories and returns no Purchase key (`qc-category-permissions.test.ts`).
- Role editor: the three keys fall in scope `qc-category` ("QC — Kategori PO"), not `unknown` (`permission-scopes.test.ts`, AC1).
