# CODE review r2 — item stock S7a, track fe

- Reviewed commit: 6f21614a2
- Reviewer: agy:gemini-4-neon-high (6 slices)
- Verdict: REVISE

Findings and dispositions (orchestrator):

- r2e, r2f APPROVED.
- r2b F1 low (summaryReport invalid-body test): accepted.
- r2a F1 medium (Ringkasan range rule missing from the route search), F2-F4 low: accepted, fixed in 1764d11d2, c0b650211.
- r2c F1 high (useFormItemStockAdjust awaited the refresh inside onSuccess: a failed refresh after the commit showed a failure, so a user could adjust twice; no shared outcome layer), F2 medium (hooks import components through stock-report), F3 low (toast wording): accepted. The round 1 disposition "the panel follows the catat-panel precedent" was reversed on this new evidence.
- r2d F1 high (pre-replay resend rejections unlocked the uncertain form), F2 high (FS12/DS-M07 behaviors missing), F3 high (SelectForm errors swallowed), F4-F6 medium, F7-F8 low: accepted. Fixed in 0ab71a1b8, 4ca0ce9cd, f3d043839 (adjust rebuilt on @/hooks/use-command-outcome).
- Both round 1 rejections CONFIRMED by r2d.
