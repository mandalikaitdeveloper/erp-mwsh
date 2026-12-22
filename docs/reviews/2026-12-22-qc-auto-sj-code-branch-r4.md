# CODE review, whole branch, round 4: QC automatic SJ number

Reviewed commit: `bfee5c7d8` (delta from `cea6550cc`, which `gemini-4-neon-high` approved in round 1) · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-23

This round gives the verdict of another model family for the deltas that Sonnet approved in rounds 2 and 3.

Verdict: APPROVED
Summary: [Certain] Round 1 C1–C3 are fixed at bfee5c7d8. The last mark clears the field error, a remaining mark preserves it, and a server refusal retains its message and focus. AC35 waits for the loaded control and preserves all assertions.
Findings:
No issues found.
Coverage: Reviewed all 11 files in cea6550cc..bfee5c7d8 excluding plans and reviews, plus the FE security record, round 1 dispositions and the plan. Checked BR59, BR63–BR69, AC35, AC80–81, AC89–94, DS-O04, DS-M06, FF06 and FQ02/FQ05. Traced form.watch, receiveSuggestionDate, needsInternalNumber and the separate suggestion.replace path against react-hook-form 7.85.0. Removing clearErrors leaves stale errors in the SJ, batch, taken-number and stored-SJ cases. Clearing on every uncheck breaks the two-mark case. Existing AC93 and AC80 tests assert focus and the refusal text. AC35 still checks RM B, excludes FG, verifies the summary and submits wh-b. Confirmed the Postman example lost its stale override, the four status headers and plan links match, and migration 20261222230000_qc_internal_sj exists. Checked L610 against the 255-character logger and act-as tests, L611 against useId and the two-picker test, and L612 against SelectForm and the recorded delayed lookup. The FE evidence reports PASS. The ledger reports 4,955 UI tests and the security check passing at 753064983. Only records changed afterward. F003 already applied at cea6550cc (409 lines, now 416), so the existing advisory is outside the delta.
### Coverage (owasp.md)
- Idempotency: not found. The field cleanup leaves the held attempt, payload and replay key intact.
- Race conditions: not found. The watcher reads current marks, deactivation retires the pending suggestion and AC35 waits for the enabled button.
- N+1: not found. No new request or query loop. The existing activation controls suggestion reads.
- A01 Access control / API1 / API5 / API7: not found. Checked Incoming route, sidebar, receive permissions and requirePerm. No URL handling changed. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: n/a. No configuration, body limit or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No key, token or storage change.
- A05 Injection: not found. Errors remain React text. No new HTML or SQL.
- A06 Insecure design / API6: not found. The field still follows BR64 and server validation stays authoritative.
- A07 Authentication / API2: n/a. No identity or session change.
- A08 Data integrity: not found. Only the hidden field error clears. Request construction and persistence stay unchanged.
- A09 Logging and alerting: not found. Checked L610 against the logger and formatter. No new logging or alerting.
- A10 Exceptional conditions: not found. QC_INTERNAL_BATCH_TAKEN sets the field error, refreshes the suggestion separately and restores focus after unlock.
- API3 Object properties: n/a. No contract or mapping change.
- API4 Resource consumption: not found. Error-only notifications do not retrigger the values watcher. AC35 uses a bounded wait.
- API9 Inventory: not found. The SJ-only Postman example matches the 400 code and sj.sj_number path.
- API10 Third-party APIs: n/a. No integration change.
Limitations: Static read-only review as requested. I ran no tests, builds, gates or browser checks. Historical failures and the 50 ms experiment rely on recorded evidence. team:whoami could not reach origin/main.
