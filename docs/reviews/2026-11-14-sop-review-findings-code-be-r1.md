# CODE review r1 (track be): sop-review-findings

Reviewed commit: `22b6246ba` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE  
Summary: BI fetch timeout is fixed, but response body remains unbounded despite S23 and the security report’s claim. Other reviewed changes match plan and backend rules.

Findings:
- id: F1
  severity: medium
  rule: S23 / API10
  path: apps/api/src/modules/application/master/exchange-rate/exchange-rate.worker.ts:69
  evidence: `res.text()` buffers the full BI response without a size cap. A large response arriving within 15 seconds can still consume unbounded memory. Security evidence also describes BI responses as “size-capped.”
  fix: Enforce a response byte limit while reading the body. Reject oversized responses and add a test.
- id: F2
  severity: low
  rule: -
  path: scripts/check-security-quality.ts:27
  evidence: Comment says allowlisted lists “hold reference names,” but exchange-rate list returns rate data.
  fix: Change comment to say “reference data.”

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, full plan, security evidence, diff, all changed BE files and tests, backend rule index and relevant security/data/TypeScript rules, OWASP rows, backend code/security/auth checklists, testing policy. No module docs supplied; plan says T11 creates them later.

### Coverage (owasp.md)

- Idempotency: not found — no new stock, money, or document POST; handover receive retains its existing idempotency path.
- Race conditions: not found — RM period invariants have database checks; handover update remains in its transaction and lock flow.
- N+1: not found — handover updates items in one statement; import upserts are chunked.
- A01 Access control / API1 / API5 / API7: not found — exchange-rate list uses planned S01 exception; refresh remains permission-gated and rate-limited; no user-supplied URL.
- A02 Misconfiguration / API8: n/a — no configuration, CORS, headers, or debug route changes.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: n/a — no token, secret, or credential changes.
- A05 Injection: not found — new SQL uses tagged templates and bound values.
- A06 Insecure design / API6: not found — refresh has per-account rate limit; RM forecast range is checked in route, service, and database.
- A07 Authentication / API2: not found — authentication unchanged; touched routes retain 401 coverage.
- A08 Data integrity: not found — handover audit and postings remain transactional; RM period checks added.
- A09 Logging and alerting: not found — no logging change; refresh activity logging remains unchanged.
- A10 Exceptional conditions: not found — range errors are validated; BI fetch now times out.
- API3 Object properties: n/a — no wire contract changes.
- API4 Resource consumption: found — BI response body has no size cap (F1).
- API9 Inventory: n/a — no new route; Postman update is planned in T11.
- API10 Third-party APIs: found — BI response body has no size cap (F1).

Limitations: Tests and gates not run, per instruction; author evidence supplied. Security evidence records scan command with `--head HEAD`, so I cannot independently bind that scan to commit `22b6246ba`.

## Dispositions

- F1 accepted. `readCappedText` reads the BI body through the stream reader and cancels it past `BI_MAX_RESPONSE_BYTES` (256 KiB). Test `worker.test.ts` "rejects a BI response larger than the cap without buffering it all" uses an endless stream (it would never end with `res.text()`). Note: the evidence file did not claim "size-capped"; that phrase is in the skill checklist. The finding itself stands.
- F2 accepted. The allowlist comment in `scripts/check-security-quality.ts` now says "reference data (names, or the latest exchange rates)".
