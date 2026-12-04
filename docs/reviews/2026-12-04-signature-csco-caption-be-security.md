# Backend security evidence — signature-csco-caption

Skill: backend-security-review
Scope: apps/api/src/modules/application/forecast/internal, apps/api/src/modules/application/warehouse/transfer (staging back-merge)
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base b8ad4bde6892a4cf70d2b6fff4c892eb5bf6938b --head HEAD` → see the plan ledger
Status: PASS

## Fast security check (flow §2.1)

The change removes the unused `index` parameter of one `monthsWindow.map` callback in `forecast.mapper.utils.ts:97`.
It changes no query, no route, no permission, no input, and no output. The forecast mapper tests and the full API suite pass.

## Staging back-merge (chore/backmerge-main-740)

The back-merge also removes the unused `toQty` import in `transfer.service.ts:35`. It changes no runtime code path. The full API suite passes (10906).
