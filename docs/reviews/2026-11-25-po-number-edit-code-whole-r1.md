# CODE review r1 (whole branch) — po-number-edit

- Reviewed SHA: 89cf9a1c8 (`git diff 14d52876e..89cf9a1c8 -- apps packages`, 56 files)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_e856bd078ae5)
- Builders: contract claude:sonnet, be opencode:9inf/deepseek-v4.1-flash-1017, fe claude:haiku
- Verdict: REVISE (1 high)

## Reply

```text
Verdict: REVISE
Summary: [Certain] The date and number contract, the 400 reason validation, the 409 number-taken vs stale-version mapping, and the picker vs server rules match in the reviewed code. One D14 violation: the BR13 check locks several RM rows in no fixed order, so parallel amends can deadlock.

Findings:
- id: F1
  severity: high
  rule: D14
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1336
  evidence: The new amend path calls assertNoActivePoLineForRm with several RMs at amend.service.ts:76. The helper runs SELECT ... WHERE id IN (...) FOR UPDATE at lines 1336–1341 with no ORDER BY, on the ids in item order. Two amends on different POs with overlapping RM sets can lock rows in different orders and deadlock. Plan N2 fixes the order only for the sequence rows, not the RM rows.
  fix: Sort the RM ids before the query and add ORDER BY id before FOR UPDATE. Make every caller of the helper use the same lock order.

Coverage: all 56 diff files; @erp/shared contract; amend API and the web payload; date picker; Add To PO default; audit; migration; QC, forecast, integration, print readers; module docs; plan T1–T18, N1–N7; earlier BE/FE reviews; backend and frontend rules incl. D12–D14, S11, FS10, FD06, FQ07. OWASP: idempotency n/a (PATCH with expected_version); races found (F1); N+1 not found; A01/API1/API5/API7 not found; A02/API8 not found; A03 n/a; A04 n/a; A05 not found; A06/API6 found (F1); A07/API2 not found; A08 not found; A09 not found; A10 not found; API3 not found; API4 found (F1); API9 not found; API10 n/a.
Limitations: tests, gates, migrations, and security scan not run; runtime conclusions rely on the supplied logs.
```

(Reply received in Indonesian; recorded here in English, same content.)

## Dispositions

- F1 accepted (verified). The lock SQL is older (`3819387ef0`, 2026-08-15) and the two draft-save callers
  (`po.service.ts:1509`, `:1910`) share it. This branch adds the amend caller, which already holds the PO and
  item locks and passes RM ids in item order. Fix: sort the unique ids and `ORDER BY id` before `FOR UPDATE`;
  the one change covers all three callers. Test: held-lock deterministic race (an outside client holds RM A,
  the amend with items [B, A] must not hold B). Sent to the be worker (dispatch ctx_6b50b1ac6f97).
