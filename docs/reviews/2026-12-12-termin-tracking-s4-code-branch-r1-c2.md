# CODE review r1 — branch S4, slice c2 — termin-tracking S4

- Reviewed SHA: 0f91210de (base 861dfa368)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/spec-c2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/c2.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Certain] Fan-out inserts are chunked, but recipient discovery and row construction remain unbounded inside the payment transaction. The security evidence describes the batching fix but does not bound the recipient set.

Findings:
- id: F1
  severity: medium
  rule: S22
  path: apps/api/src/lib/notification.ts:25
  evidence: `findMany` loads every eligible account into memory, then `map` builds a row for each one. The 500-row insert chunks limit each write, but not the query result, memory use, or total transaction work. This leaves the payment request cost unbounded as eligible accounts grow.
  fix: Enforce a documented hard recipient limit or use bounded pagination with a defined behavior when the limit is reached. Add a test for that limit and update the security evidence.

Coverage: Read the c2 diff; notification helper, me notification route/controller/schema/service, me route, payment service, notification route and payment fan-out tests, act-as route test, payment fixture, test setup, and notification API/data/flow/README docs. Also read the plan, testing policy, backend rules, review checklists, security evidence, and BR31/BR32 and AC37–AC45/AB4/AB6 sections. Cleanup changes were present in amend, discount, PO route/service, supplier-payable, and term-document files; tool output truncated the full amend, PO route, and PO service files.
Limitations: Tidak menjalankan tes sesuai instruksi. Output terpotong sehingga saya tidak dapat memastikan pembacaan penuh atas amend.service.test.ts, po.routes.test.ts, dan po.service.test.ts.
```

## Dispositions

- F1 (medium) rejected with evidence: a hard recipient cap would drop eligible accounts silently and break BR31 ("one unread
  notification per active account whose role holds …"). The recipient set is bounded by RBAC role assignment, which only RBAC
  administrators change (no self-service path adds a key); flow.md → Fan-out sizes it at tens of rows (J01). The read is one indexed
  query and the write is chunked by 500 (BE-SEC-02, c7d5c7758). The security evidence records the accepted risk (BE-SEC-02).
