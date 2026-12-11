# CODE review r1 — track be-s2, slice p1 — termin-tracking S2

- Reviewed SHA: 3fdbb5b74 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/be-s2-r1/spec-p1.txt; diff /tmp/purchase-termin-tracking-s2s4/code/be-s2-r1/p1.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Certain] S2 automates production start inside the payment transaction and adds focused behavior tests. The payment path lacks a concurrency test for this new side effect; the supplied test file also does not prove parallel duplicate requests create exactly one payment and one set of production rows.

Findings:
- id: F1
  severity: medium
  rule: T07
  path: apps/api/src/test/purchase/po/payment/payment.auto-start.test.ts
  evidence: The new tests cover sequential payment, cancellation, and replay, but no scenario sends concurrent payment calls while asserting one production start per eligible item. Payment changes are money and status changes; T07 requires a concurrency invariant test.
  fix: Add a real-database race test with parallel calls and assert one payment effect, one AUTO_START row per eligible item, and unchanged production revisions after serialization.
- id: F2
  severity: medium
  rule: T08
  path: apps/api/src/test/purchase/po/payment/payment.auto-start.test.ts
  evidence: The replay test checks one sequential replay. It does not cover the required parallel identical calls, a same-key different-payload conflict, or key scoping per actor; these are required S11 endpoint cases.
  fix: Add parallel identical requests, changed-payload replay, and actor-scope cases, asserting the documented effect count and conflict response.

Coverage: Read diff; `tracking-auto-start.shared.ts`, `payment-term.controller.ts`, `payment-term.service.ts`, `amend.service.test.ts`, `payment.auto-start.test.ts`, `payment.fixture.ts`, `payment.routes.test.ts`, `term-document.fixture.ts`; `rules.md`, `testing-policy.md`, both review skill files, flow.md S2, and data.md historical production days. I did not open every changed file in full or all requested module-doc sections.
Limitations: Read-only review; tests and commands were not run as instructed. I did not inspect the security evidence file or complete the required file-by-file full-content review.
```

## Dispositions

- F1 (medium) accepted: a real-database race test for the auto-start: parallel first payments (same key; and two different keys on a PO with room for both) give one set of AUTO_START rows, one start per eligible item, and production revisions as after a sequential run.
- F2 (medium) partly accepted: the parallel identical calls join the F1 race test. Same key with another payload and the key scope per actor are already proven by S1 (`apps/api/src/test/purchase/po/payment/payment.routes.test.ts:180` "409 IDEMPOTENCY_CONFLICT for a key with another payload", `payment.service.test.ts` idempotency describe); that part is rejected with this evidence.
