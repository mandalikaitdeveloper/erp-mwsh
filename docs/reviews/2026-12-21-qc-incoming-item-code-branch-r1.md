# QC Incoming item names — code-branch-r1

Reviewed SHA: c9b9bb8e0

Reviewer: codex:gpt-6.1-sol, high, Orca dispatch ctx_6cbc38995024

Verdict: APPROVED
Summary: [Certain] Reviewed integrated CODE round 1 at c9b9bb8e0 against ed062d6ff, with gpt-6.1-sol, effort high, independently of Claude Opus 5.5. No new findings or open high/medium defects were identified. The branch preserves three names after Supplier by default, an all-name popover, and number-only search.

Findings:
- None.

Coverage: Inspected the 29-file branch diff, changed production code and tests, module documents, full plan, review records, Postman change, and registry updates. Applied prompt-review Required 1–6, repository instructions, product context, backend/frontend catalogs, code/security/auth checklists, DESIGN rules, and testing policy. Checked BR1–BR6, AC1–AC13 within static and DOM-test limits, AB1/AB2/AB4, and N1–N5. Supporting source reads covered routes, controller, error handler, restricted relations, shared schema re-export, list query/hook/page, PO coverage, Goods Issue picker, sidebar, and Popover primitive. Checked naming parity, detail isolation, ordering ties, duplicate/empty names, legacy compatibility, category scope, paging, saved column order, focus dismissal, row switching, and exact list calls. Supplied evidence shows API 10645/0, shared 2659/0, web logic 5155/0, UI 4665/0, architecture/typechecks, strict parity, and security scan PASS. The three web warnings concern unchanged files. Production code matches the verified 0c7c4c11b state; subsequent changes add plan ledger rows only.

### Coverage (owasp.md)
- Idempotency: n/a: changed behavior is GET-only; no command, double-submit, or uncertain-outcome path changed.
- Race conditions: n/a for writes: no state transition or lock changed; inspected stable row identities and row-specific popovers.
- N+1: not found: one batched name statement with one array bind; one/many/empty projection tests; exact apiFetch assertion; no popover request.
- A01 Access control / API1 / API5 / API7: not found: all 15 incoming registrations explicitly gated; names derive from category-scoped page IDs; route/sidebar keys agree; no outbound URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a: no configuration, headers, CORS, or public route changes.
- A03 Supply chain: n/a: no dependency changes.
- A04 Cryptography: n/a: no credential or cryptographic changes.
- A05 Injection: not found: tagged SQL with bound text array, enum sort keys, and React text rendering.
- A06 Insecure design / API6: not found: all abuse rows have tests; no new sensitive action or client authority.
- A07 Authentication / API2: not found: existing authentication retained; anonymous 401 and non-system missing-key 403 covered.
- A08 Data integrity: not found: shared parsing preserves the additive list field; detail/mutation schemas remain unchanged; no persistence changes.
- A09 Logging and alerting: n/a for changes: no new logging or alerting; invariant errors use the existing generic-response handler.
- A10 Exceptional conditions: not found: missing mappings fail explicitly; empty names remain valid; malformed previews become ApiClientError(502).
- API3 Object properties: not found: only item slug/name pairs added; real response tests exclude full items, lots, timeline, and attachments.
- API4 Resource consumption: found previously as BE-SEC-01, low and accepted; payload growth is documented in api.md. Page/window caps and fixed statement count remain; this review adds no finding.
- API9 Inventory: not found: existing GET documentation and Postman description include previews; no new endpoint.
- API10 Third-party APIs: n/a: no external API consumption changed.

Limitations: Read-only static review and supplied author evidence; no tests, gates, database probes, browser, E2E, commits, push, delegates, or git mutations performed. The four-worker benchmark setup failure remains disclosed; the complete two-worker API rerun passed. Actual scrolling, responsive wrapping, touch geometry, focus in a real browser, and popover collisions remain unverified under the user prohibition. Small-fixture performance evidence does not establish worst-case latency. QA reporting and QA final review follow this approval; this is not QA sign-off.


## Dispositions

No new findings. BE-SEC-01 remains accepted. The user excluded browser and E2E checks.
