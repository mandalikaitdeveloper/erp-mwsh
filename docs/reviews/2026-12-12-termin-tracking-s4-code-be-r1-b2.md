# CODE review r1 — track be-s4, slice b2 — termin-tracking S4

- Reviewed SHA: bea996da5 (fork b3404062c)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/be-s4-r1/spec-b2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/be-s4-r1/b2.diff (b1 includes the one-line test cleanups); git status before and after: unchanged

## Reply

```text
Verdict: REVISE  
Summary: **[Certain]** Scope filtering, unread counting, mark-read idempotency, and the act-as guard match the documented API behavior. The route tests do not cover the required concurrent status-change scenario, and their setup resets notification state globally.

Findings:
- id: F1
  severity: medium
  rule: T07
  path: apps/api/src/test/me/notification/notification.routes.test.ts:190
  evidence: The mark-read test repeats requests sequentially. It does not exercise concurrent requests changing `read_at`, even though `markNotificationRead` changes notification state.
  fix: Add a concurrent mark-read case and assert the row keeps its first `read_at` and exactly one activity is logged.
- id: F2
  severity: low
  rule: T06
  path: apps/api/src/test/me/notification/notification.routes.test.ts:70
  evidence: `beforeEach` runs `notification.updateMany({ data: { read_at: null } })` without a fixture scope. This resets read state for every notification in the test database.
  fix: Reset only notifications created by this test fixture.

Coverage: Read the diff; opened `me.route.ts`, all four `me/notification/notification.{controller,route,schema,service}.ts` files, `notification.routes.test.ts`, and `forbid-act-as.routes.test.ts` in full. Read notification README, API, data, and flow docs; termin-tracking README sections covering BR31–BR32, AC37–AC41, AC45, AB4, AB6, A14, and A16; the S4 plan’s T7–T9 entries; and the requested review rules and testing policy.

Limitations: Tests were not run, as instructed. This review covers only the supplied slice; frontend behavior and the separate fan-out implementation were not opened or assessed.
```

## Dispositions

- F1 (medium) accepted: add a parallel mark read case (Promise.all of two POST /:slug/read); the row keeps one read_at and one activity row is logged (T07).
- F2 (low) accepted: the beforeEach reset is scoped to the fixture's notifications (T06). Cheap, fixed in the same batch.
