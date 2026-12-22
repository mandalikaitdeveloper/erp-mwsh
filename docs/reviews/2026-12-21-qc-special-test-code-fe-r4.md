# Review — qc special test, CODE fe r4

- Reviewed SHA: 3a532eefa (track fe; delta `548334e84..3a532eefa -- apps/web/`, 2 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: FE track reviewed under the BE holder (Kujangga)
- Verdict: REVISE (1 high, 1 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] F23 is fixed and F18 still holds at 3a532eefa. The new effect starts a plan fetch in violation of FT05.

Findings:
- id: F24
  severity: high
  rule: FT05
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:287-295
  evidence: On retick, useEffect calls chooseSpecial(index, slug, true). Line 347 awaits specialVersions.read, which runs client.query with staleTime 0 at use.incoming-decide.ts:69. This effect initiates a fresh read alongside the mounted query at lines 136–137. FT05 explicitly forbids fetching in an effect. This is separate from the permitted form.reset at line 210.
  fix: Compute eligibility from the restored recheck and tick values in restore. Confirm active choices there and deferred choices in the activation handler. Keep the stable card keys, permission check, hidden-read guard and both F23 tests.
- id: F25
  severity: low
  rule: AGENTS.md §Coding guidelines 3, docs/conventions/discovery.md §4
  path: apps/web/src/test/qc/incoming/incoming-special-test.test.tsx:646-651
  evidence: The new visit and written helpers duplicate lines 614–619 verbatim. The same 350 ms draft wait also appears at line 573. Changes to draft persistence timing now require three edits.
  fix: Share visit and written in the enclosing plan-read suite. Let visit default to l1() for F3.

Fixed check: F23: fixed; F18 still holds: yes
Coverage: [Certain] Matched the saved delta byte for byte to 548334e84..3a532eefa for apps/web. Reviewed both files against BR5, BR7, BR16, AC15, final-decision BR21, T21–T22, FT05, DS-O04, DS-M04 and testing policy. Traced HOLD recheck, retick, removal, reset, pending and failed reads. The F23 tests assert 20 Pcs, the reason, slug, plan key and read count. F18 asserts no hidden read and a successful follow-up payload.
### Coverage (owasp.md)
- Idempotency: n/a, no command key or resend changes.
- Race conditions: checked card keys and late responses after removal or reset. No new misrouting found.
- N+1: checked unique mounted versions and the same-key requests. No extra HTTP call established.
- A01 Access control / API1 / API5 / API7: checked canChoose and scoped reads. No new bypass or URL input found.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: n/a, no rendering change.
- A06 Insecure design / API6: checked activation and hidden states. No new write path found.
- A07 Authentication / API2: n/a, no authentication change.
- A08 Data integrity: checked retained version, reason and submitted key. No new mismatch found.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: checked stalled and failed hidden reads and active retry. No new save blocker found.
- API3 Object properties: no additional authoritative fields in the payload.
- API4 Resource consumption: checked restored card reads. No new unbounded loop found.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static delta review only. The dispatch prohibited tests, gates and the design board. Runtime timing and fresh verification on 3a532eefa remain unverified.

## Dispositions

| Finding | Disposition |
|---|---|
| F24 | accepted — the F23 effect fetches the plan (`specialVersions.read` → `client.query`), which FT05 forbids. Confirm restored choices in `restore` (computed from the restored recheck and tick values) and deferred ones in the tick handler; keep both F23 tests and the F18 tests |
| F25 | accepted — share the `visit` and `written` helpers in the enclosing suite |
