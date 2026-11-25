# CODE review r3 (track be, delta) — po-number-edit

- Reviewed SHA: 34d75ecbc (`git diff 9a586963b..34d75ecbc -- apps/api`, 11 test files)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_40ff3a27e97a)
- Builder: opencode:9inf/deepseek-v4.1-flash-1017
- Verdict: REVISE (F4, F5 fixed; new F6 medium)

## Reply

```text
Verdict: REVISE
Summary: [Certain] F4 and F5 are fixed, and the new WIB boundary case covers both free and WO-locked publishing. One existing timestamp assertion in the frozen-clock suite now requires an update timestamp to advance, although both timestamps are generated under the same frozen time.

Earlier findings:
- F4: fixed — all 11 changed test files now use fixed period/date fixtures and reset setSystemTime in afterAll; po.publish-races.test.ts:221-254 also restores FIXED_NOW in finally.
- F5: fixed — amend.number.test.ts:163-177 creates a legacy WO-locked PO with a stored November date despite its October WO, then verifies number-only amend returns 422 and persists no change.

Findings:
- id: F6
  severity: medium
  rule: T06
  path: apps/api/src/test/purchase/po/po.service.test.ts:988
  evidence: This suite now freezes time to FIXED_NOW at lines 196 and 433. The supplier material fixture is created under that frozen clock, and Prisma @updatedAt assigns the same frozen instant when createDraft syncs its price. Therefore updated_at > beforeUpdatedAt is expected to fail.
  fix: Preserve the behavior assertion without relying on wall-clock advancement, or explicitly advance the controlled clock before the update.

Coverage: all 11 delta files; F4 setup/reset in each; F5; AC31-style WIB boundary; ETA snapshot assertion not weakened; no .skip/.only.
Limitations: tests not run; F6 inferred from code, no runtime result.
```

## Dispositions

- F6 rejected (factual error). The price sync is raw SQL that sets `updated_at = NOW() AT TIME ZONE 'UTC'`
  (`apps/api/src/modules/application/purchase/po/po.service.ts:1434-1439`), the Postgres clock, which
  `setSystemTime` does not freeze. Prisma `@updatedAt` does not run on this write. Runtime evidence
  (orchestrator, this session): `bun test src/test/purchase/po/po.service.test.ts -t "syncs selected supplier
  material price"` → 2 pass, 0 fail; worker full run `/tmp/po-number-edit/r2-test3.log` 1665 pass, 0 fail.
  The assertion still proves the row was written: without the update, `updated_at` stays at the fixture
  value and the check fails. Sent to the reviewer for confirmation (r4, no code change).
