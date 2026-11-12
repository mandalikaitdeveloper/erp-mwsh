# Backend security evidence — Forecast RM stock carry-forward (bugfix)

Skill: backend-security-review
Scope: apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts (`loadOperationalRmStock`), apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts (`bufferedNeedProduceSql`)
Findings: none
Remediation: not needed
Re-review: Checked raw SQL (tagged templates and `Prisma.join` only, no `$queryRawUnsafe`, no interpolated identifiers), input (RM ids and the month come from the existing validated callers), N+1 (one query per call, unchanged count), and resource use (`DISTINCT ON` over the `rm_id`/period index; same row scope as the RM stock list). No route, permission, response field, or write changed. `bun run check:security` after this file is added.
Status: PASS
