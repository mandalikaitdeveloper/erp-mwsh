# QA final review r2 — termin-tracking S2

- Reviewed SHA: 1c7abaefe
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium

## Reply

```text
Verdict: REVISE
Summary: BR18 is now listed with code locations and an ETA test. The cited tests do not prove that the ATA uses the entered actual finish date.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — White box
  path: docs/qa/2026-12-12-termin-tracking-s2.md:76
  evidence: The API test proves the planned finish is stored as start plus days. The cited dialog test only checks an invalid finish date; it does not prove an entered `actual_finish_date` appears as ATA.
  fix: Cite a test that enters an actual finish date and verifies it is saved or displayed as ATA, or add that evidence to the QA report.

Coverage: `docs/qa/2026-12-12-termin-tracking-s2.md`; `docs/qa/README.md`; `apps/api/src/test/purchase/tracking/tracking.write.test.ts`; `apps/web/src/test/purchase/tracking/tracking-production-dialog.test.tsx`; `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx`; `apps/web/src/features/purchase/tracking/components/tracking-items-table.tsx`; `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`
```

## Dispositions

- F1 (medium) accepted: tests that enter the actual finish date as ATA (05ab272c1 BE; the FE test commit merged at 03f868537), cited in WB4b.
