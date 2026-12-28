# CODE review — purchase-payment track fe-po-docs — round 1

- Reviewed commit: `b4935b925d` (diff `207bbd2262..b4935b925d`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca dispatch ctx_e5fb40a3ca7e and follow-ups)

## Reply — pu5-fepodocs-c1-s1

Verdict: APPROVED  
Summary: No high or medium findings remain in the `fe-po-docs` slice. The payment document flow, retry key lifecycle, invoice validation, permission gating, and related tests match the reviewed plan and module behavior.

Findings:
- None.

Coverage: Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, all five `docs/modules/purchase/payment/` files, the full plan, the track security evidence, the full saved diff, and the listed production and test files. Checked the plan’s Ownership row and T34–T38 tasks and the track ledger context; compared the changed UI with `docs/DESIGN.md`; applied the frontend rule catalogs and the frontend code, security, and auth review checklists; checked the testing policy.

### Coverage (owasp.md)
- Idempotency: not found: checked payment and document upload key creation, retry behavior, payload changes, and related tests.
- Race conditions: not found: no new client-side check-then-act mutation; payment and document writes remain server-authoritative.
- N+1: not found: checked changed services and UI paths; no per-row API call or loop was added.
- A01 Access control / API1 / API5 / API7: not found: checked `<Can>` permission gating and service paths; this slice adds no route or user-supplied URL fetch.
- A02 Misconfiguration / API8: n/a: no server configuration, headers, CORS, or body limits changed.
- A03 Supply chain: n/a: no dependency changes.
- A04 Cryptography: n/a: no cryptographic or credential handling changed.
- A05 Injection: not found: checked changed render and service paths for HTML sinks, unsafe URL use, and dynamic headers; none were added.
- A06 Insecure design / API6: not found: checked payment/document flow, client validation, and retry handling; no new sensitive business flow was introduced.
- A07 Authentication / API2: n/a: no authentication or credential flow changed.
- A08 Data integrity: not found: checked mutation handling and immutable upload retry payloads; no activity-log or persistence implementation changed in this slice.
- A09 Logging and alerting: not found: checked changed lines for logging and sensitive values; no logging was added.
- A10 Exceptional conditions: not found: checked uncertain outcomes, 409 and 413 handling, and form errors.
- API3 Object properties: not found: checked the upload body; it sends document fields and the idempotency key, without owner or status fields.
- API4 Resource consumption: n/a: no server limits or request volume controls changed.
- API9 Inventory: n/a: no public routes or integration inventory changed.
- API10 Third-party APIs: n/a: no third-party API consumption changed.

Limitations: Did not run tests or gates, as requested. Backend route enforcement and server-side upload validation were outside this frontend slice.

## Reply — pu5-fepodocs-c1-s2

Verdict: REVISE  
Summary: The key changes when the term, file metadata, or request fields change, but it does not identify the file contents. Replacing a file with different contents and identical metadata can reuse the old key and cause an idempotency conflict.

Findings:
- id: pu5-fepodocs-c1-s2-F1
  severity: medium
  rule: FS10, S11
  path: apps/web/src/features/purchase/po/use-payload-idempotency-key.ts:4
  evidence: `termDocumentPayloadId` serializes the term slug, file name, size, type, `lastModified`, and body, but not the file bytes or a content digest. If the user replaces an upload with different contents while preserving those metadata values and the body, the hook returns the same key. Both retry tests cover changed titles or unchanged files, not changed contents with matching metadata.
  fix: Include a digest of the file contents in the payload identity, or otherwise assign a new key when the selected file changes. Add a test with different file contents and matching name, size, type, and `lastModified`.

Coverage:
- Idempotency: found — file contents are absent from the identity; tests cover payload field edits and unchanged-file retry, but not changed file contents with identical metadata.
- Race conditions: not found — this frontend track adds no check-then-act write; server-side upload race behavior is outside this track.
- N+1: not found — the changed upload paths issue one upload call per submit; no per-row request loop was added.
- A01 Access control / API1 / API5 / API7: not found — the track adds no route or user-supplied URL fetch; document permission gating remains in the UI, and backend route enforcement belongs to the other track. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a — no server or deployment configuration changed.
- A03 Supply chain: n/a — no dependency changed.
- A04 Cryptography: not found — no secret, credential, or cryptographic implementation changed; the idempotency key uses `crypto.randomUUID()`.
- A05 Injection: not found — no HTML sink, URL construction, SQL, or log message was added; user and server text renders as React text.
- A06 Insecure design / API6: found — see F1: distinct file contents can reuse an idempotency key.
- A07 Authentication / API2: n/a — no authentication or credential flow changed.
- A08 Data integrity: found — see F1: the changed upload can be rejected as an idempotency conflict.
- A09 Logging and alerting: not found — no logging or alerting behavior changed.
- A10 Exceptional conditions: not found — upload errors and uncertain outcomes are handled; the uncovered matching-metadata file replacement case is F1.
- API3 Object properties: not found — the frontend sends document fields and the key; it does not add owner, status, or uploader fields.
- API4 Resource consumption: n/a — no new endpoint, list parameter, or resource-intensive call was added.
- API9 Inventory: n/a — no public route or integration inventory changed.
- API10 Third-party APIs: n/a — no third-party API consumption changed.

Limitations: I did not run tests or gates, as instructed. I reviewed the requested focused files, test cases, module documentation, plan, diff, and applicable rule catalogs; backend route behavior was outside this track’s changed files.

## Dispositions

- s1: no findings.
- s2-F1 (medium, FS10, S11): ACCEPTED. The payload identity ignores file contents, so a replaced file with equal metadata reuses the key and gets a 409. Fix dispatch ctx_6f7b23d023c1: a new key per File selection (identity), no byte hashing. Next: r2 delta.
