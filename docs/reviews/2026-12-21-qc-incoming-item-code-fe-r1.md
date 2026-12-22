# QC Incoming item names — code-fe-r1

Reviewed SHA: ab464189d

Reviewer: codex:gpt-6.1-sol, high, Orca dispatch ctx_635df7c61c6b

Verdict: REVISE
Summary: Reviewed CODE FE round 1 at ab464189d, diff 865e139a7..HEAD, for T10–T11. One mandatory component convention needs correction; no functional or security defect was identified. Reviewer: gpt-6.1-sol, high; builder: Claude Opus 5.5.

Findings:
- id: F1
  severity: medium
  rule: FT06
  path: apps/web/src/features/qc/incoming/components/incoming-list-table.tsx:23
  evidence: The new IncomingItemNames component declares its props inline as `{ incomingNumber: string; items?: ItemPreview[] }`. FT06 requires a named props type or interface; the gate protocol treats MUST violations as blocking. This is a convention violation, without an observed runtime failure.
  fix: Define IncomingItemNamesProps in this file and use it for the component parameter.

Coverage: Read AGENTS.md, CLAUDE.md, product context, all five module documents, the full repository plan and locked-plan supplement. Checked the frontend catalog, frontend code/security/auth checklists, DESIGN.md, and testing policy. Opened all five changed files completely: incoming-list-table.tsx, incoming.service.ts, both corresponding tests, and the FE security record. Checked shared list schemas, parser, query/hook/page consumers, route guard, sidebar permission, backend GET permission, Button/Popover primitives, and DataTable integration. Verified three-name order, Supplier placement, +N boundary, all-name disclosure, duplicate and empty names, legacy responses, local dismissal/focus, saved column order, no additional request, and unchanged search/navigation. Read supplied logs: gate 5155 tests, QC UI 1030 tests, design greps, final focused logic 21 tests, final focused UI 28 tests, and parity passed. Reused gate/UI evidence covers identical production code; ae4b134f7..ab464189d adds only security documentation. The three gate warnings concern unchanged files.

### Coverage (owasp.md)
- Idempotency: n/a: changed behavior performs no mutation or double submission.
- Race conditions: n/a: no database writes or command outcomes; inspected row-keyed local popovers and row-switch coverage.
- N+1: not found: one list apiFetch with exact call assertion; popover reads response data without requests.
- A01 Access control / API1 / API5 / API7: not found in FE scope: existing read guard, sidebar key, and backend GET permission match; no URL fetching. Category scope requires integrated BE verification; tenant isolation is n/a under S09.
- A02 Misconfiguration / API8: n/a: no configuration or header changes; existing CSP gap is outside this diff.
- A03 Supply chain: n/a: no dependency changes.
- A04 Cryptography: n/a: no cryptographic changes.
- A05 Injection: not found: names and Incoming numbers render as React text or escaped attributes.
- A06 Insecure design / API6: not found: local disclosure adds no sensitive business action or authority field.
- A07 Authentication / API2: n/a: authentication and session handling are unchanged.
- A08 Data integrity: not found in FE scope: shared schema parses previews; malformed names surface as ApiClientError(502).
- A09 Logging and alerting: n/a: no production logging changes.
- A10 Exceptional conditions: not found: missing/empty previews and empty names have defined fallbacks; parser errors propagate.
- API3 Object properties: not found in FE scope: previews consume shared slug/name fields; server response minimization requires integrated verification.
- API4 Resource consumption: not found in FE scope: preview renders at most three names; all-name rendering occurs on popover activation without another request.
- API9 Inventory: n/a: no endpoint changes.
- API10 Third-party APIs: n/a: no third-party integration changes.

Limitations: No tests, gates, browser, E2E, fetch, edits, or commits were performed. Actual scrolling, wrapping, row geometry, narrow viewports, touch sizing, and collision placement remain visually unverified under the user prohibition. Backend names/scope integration, full frontend verification, security scan, and strict parity remain coordinator checks; this verdict covers only the named FE commit.


## Dispositions

F1 accepted. The new preview component requires a named props type under FT06. No behavior changes.
