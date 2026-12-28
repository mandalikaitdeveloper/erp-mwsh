# CODE review — purchase-tracking-delivery track fe-detail — round 1

- Reviewed commit: `20b939615a` (diff `4e5fca2f52..20b939615a`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca dispatch ctx_8afb508cccbd and follow-ups)

## Reply — pu4-fedetail-c1-s1

Verdict: APPROVED  
Summary: [Certain] I found no open high or medium findings in the fe-detail slice. The UI changes follow the approved detail-screen behavior and preserve the frontend’s advisory-only role in authorization.

Findings:
- None.

Coverage:
- Files: Reviewed the eight focus components, both tracking form schemas, document URL handling, the changed tracking detail tests, and the track security evidence. Read the saved diff and the plan’s ownership and fe-detail task rows.
- Requirements: Compared the focus changes with PU4 BR7–BR8, BR10–BR17, BR22, and T20–T22; checked relevant design and testing rules. Idempotency, races, and N+1 were reviewed for the frontend paths in scope. No API route or backend mutation changed in this slice.
- Idempotency: not found — checked ETA submission and shipment attempt handling against the existing outcome and attempt-slot flows.
- Race conditions: not found — checked duplicate-submit guards and stale-version handling; backend concurrency enforcement is outside this frontend diff.
- N+1: not found — checked the focus components for per-row requests or requests inside row loops.
- A01 Access control / API1 / API5 / API7: not found — checked `<Can>` gating and document links; no route, scope, or user-supplied URL fetch changed.
- A02 Misconfiguration / API8: n/a — no configuration, headers, or route surface changed.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: n/a — no cryptographic or credential handling changed.
- A05 Injection: not found — checked rendered user text, URL scheme filtering, and `target="_blank"` links.
- A06 Insecure design / API6: not found — checked the read-only QC section and ETA/shipment UI authority boundaries.
- A07 Authentication / API2: n/a — no authentication flow changed.
- A08 Data integrity: not found — checked immutable history presentation and mutation outcome handling; no posted-record mutation path changed.
- A09 Logging and alerting: n/a — no logging or alerting behavior changed.
- A10 Exceptional conditions: not found — checked loading, terminal, retry, stale, and uncertain-outcome states in the focus components.
- API3 Object properties: not found — checked request construction; frontend sends no client-authoritative status, count, or QC quantity.
- API4 Resource consumption: not found — no new per-row request or unbounded frontend loop found.
- API9 Inventory: n/a — no route or deployed surface changed.
- API10 Third-party APIs: n/a — no third-party API consumption changed.

Limitations: I did not run tests or gates, as instructed. I did not independently verify runtime behavior or backend enforcement; the supplied worker security report is evidence for those checks.

## Reply — pu4-fedetail-c1-s2

Verdict: APPROVED  
Summary: [Certain] I found no high or medium code issues in the reviewed fe-detail changes. The security evidence file leaves several required OWASP coverage rows unreported.

Findings:
- id: pu4-fedetail-c1-s2-F1
  severity: low
  rule: OWASP report block
  path: docs/reviews/2026-12-28-purchase-tracking-delivery-fe-detail-security.md
  evidence: Its Coverage section ends with “Other lines: n/a” and does not report A02, A04, A06, A07, A08, A09, A10, API2, API4, API6, API8, API9, or API10 individually, as required by `owasp.md`.
  fix: Add an explicit status and checked scope or reason for every omitted OWASP report row.

Coverage:

```markdown
### Coverage (owasp.md)
- Idempotency: not found — reviewed the ETA form/schema and command flow evidence; shipment idempotency remains in the shared attempt slot. No idempotency implementation changed in this slice.
- Race conditions: not found — reviewed the changed frontend command and form paths; the backend version guard is outside this slice.
- N+1: not found — reviewed the changed components and helpers; no API calls occur per row or in a loop.
- A01 Access control / API1 / API5 / API7: not found — reviewed permission gating and links; no route, scope check, user-supplied URL fetch, or permission key changed.
- A02 Misconfiguration / API8: n/a — no server configuration, headers, CORS, or body limits changed.
- A03 Supply chain: n/a — no dependencies changed.
- A04 Cryptography: n/a — no secrets, credentials, tokens, or cryptographic code changed.
- A05 Injection: not found — reviewed rendering and document links; no raw HTML, dynamic SQL, logs, or generated headers changed.
- A06 Insecure design / API6: not found — reviewed ETA and shipment submission surfaces; no new sensitive business flow was introduced.
- A07 Authentication / API2: n/a — no authentication or refresh flow changed.
- A08 Data integrity: not found — reviewed form payload shaping and document actions; no client authority over owner, status, or totals was added.
- A09 Logging and alerting: n/a — no logging or alerting code changed.
- A10 Exceptional conditions: not found — reviewed changed error and pending states; no stack trace or swallowed required operation was identified.
- API3 Object properties: not found — reviewed form schemas and converters; no client-set owner, status, or price was added.
- API4 Resource consumption: n/a — no endpoint, query limits, or resource-consuming operation changed.
- API9 Inventory: n/a — no public route or integration inventory changed.
- API10 Third-party APIs: n/a — no third-party API consumption changed.
```

Limitations: I did not run tests or gates, as instructed. I reviewed the required repository instructions and product context, the tracking-simplify module docs, the full plan including ownership and fe-detail ledger, the saved diff, the changed files and tests, and the applicable frontend and OWASP rules.

## Reply — pu4-fedetail-c1-s3

Verdict: REVISE  
Summary: [Certain] The focused UI tests cover the changed shipment and ETA behaviors. The security evidence does not report every required OWASP coverage row individually.

Findings:
- id: pu4-fedetail-c1-s3-F1
  severity: low
  rule: OWASP coverage report block
  path: docs/reviews/2026-12-28-purchase-tracking-delivery-fe-detail-security.md:19
  evidence: The coverage section groups A01 with API1/API5 and then summarizes remaining rows as “Other lines: n/a.” The required block in `.agents/skills/backend-dev-flow/references/rules/owasp.md` requires separate entries for A01, A02, A03, A04, A05, A06, A07, A08, A09, A10, API1–API10, and the three integrity classes.
  fix: Replace the abbreviated coverage section with the required report block. Mark each row found, not found with what was checked, or n/a with a reason.

Coverage:
- Files read: required `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; purchase tracking module docs and plan; the saved diff; all listed changed files; focused tests and security evidence.
- Requirements checked: track ownership and ledger context; focused test behavior and AC labels; frontend rules and review checklists; `docs/DESIGN.md`; testing policy; OWASP rows and integrity checks.
- Idempotency: not found — focused ETA tests check same-key resend after uncertain outcome; shipment attempt behavior is covered by the security evidence.
- Race conditions: not found — no backend write logic changed in this track; focused UI code relies on the backend version check.
- N+1: not found — focused UI additions do not make per-row API calls.
- A01 Access control / API1 / API5 / API7: not found — focused changes add no route or user-supplied URL fetch; UI controls use existing permission gates.
- A02 Misconfiguration / API8: n/a — no configuration or security-header changes.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: n/a — no cryptographic or credential handling changes.
- A05 Injection: not found — focused UI renders file names as text; document links use the reviewed address helper.
- A06 Insecure design / API6: not found — the focused tests cover required Packing List and shipment UI behavior; backend invariants are outside this track.
- A07 Authentication / API2: n/a — no authentication flow changes.
- A08 Data integrity: n/a — no backend mutation or activity-log code changed.
- A09 Logging and alerting: not found — focused changes do not add logging; no alerting behavior changed.
- A10 Exceptional conditions: not found — focused ETA tests cover API rejection and uncertain outcomes.
- API3 Object properties: not found — focused forms use shared request types; backend response mapping is outside this track.
- API4 Resource consumption: n/a — no endpoint, query window, or request limit changes.
- API9 Inventory: n/a — no route or API inventory changes.
- API10 Third-party APIs: n/a — no third-party API consumption changes.

Limitations: Tests and gates were not run, as requested.

## Dispositions

- s1: no findings.
- s2-F1 and s3-F1 (same low): ACCEPTED. The security evidence groups the OWASP rows; fix dispatch ctx_801d7ce50c4c writes the full block. Low only, so the verdict counts as APPROVED; no new round.
