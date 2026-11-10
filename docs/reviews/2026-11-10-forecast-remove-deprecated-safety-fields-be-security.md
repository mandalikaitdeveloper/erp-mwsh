# Backend security evidence — remove the deprecated RM safety fields (issue #229), track be

Skill: backend-security-review
Scope: apps/api, packages/shared (`git diff c36416ee..HEAD` on `refactor/forecast-remove-deprecated-safety-fields`): `packages/shared/src/forecast/{rm/rm-forecast,rm/rm-planning,recipe/recipe,recipe/materials/materials}.schema.ts`; `apps/api/src/lib/planning/recipe-bom.utils.ts`; `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`, `recipe/materials/materials.service.ts`, `rm/internal/rm-planning.{source,read,report}.shared.ts`, `rm/internal/rm-forecast.{mapper.utils,read.shared}.ts`, `rm/rm-forecast.service.ts`.
Tier: Standard, job `refactor`. Reviewer of this gate: the building session (claude:claude-fable-5-2), 2026-11-10.

Routes reviewed: no route file changed. The contract of `POST /api/app/forecast/rm/report/{print,csv}`, `GET /api/app/forecast/rm/export`, and `POST /api/app/forecast/recipe/report/{print,csv}` accepts fewer column keys; all stay behind `forecast:rm:read` or `forecast:recipe:read`.

Findings:
- None. The change removes two response fields (always 0, and a copy of `safety_stock`) and four report column keys. A removed key now fails validation (422, or 400 on the RM export query; route tests added). No input, query, permission, write, or new response field.
- Checked: the BR12 magnitude guard of an anchor-group RM still runs on the safety value (`rm-planning.read.shared.ts`); the outlet part it also checked was always 0.

Remediation: none needed.
Re-review: 2026-11-10 on the same diff after the tests passed: each producer re-read; `total_requirement` and `complete` of the materials detail now read `safety_stock`, which held the same value as the removed total.

### Coverage (owasp.md)
- Idempotency: n/a: read-only paths.
- Race conditions: n/a: no write.
- N+1: not found: no query added or changed.
- A01 Access control / API1 / API5 / API7: not found: routes and keys unchanged.
- A02 Misconfiguration / API8: n/a. A03 Supply chain: n/a. A04 Cryptography: n/a.
- A05 Injection: not found: column keys still pass a Zod enum; fewer values are valid.
- A06 Insecure design / API6: n/a. A07 Authentication / API2: n/a.
- A08 Data integrity: not found: Safety Stock, Net Stock, and the recommendation keep their values (tests `rm-planning.read.test.ts`, `rm-planning.anchor.test.ts`, `anchor-group.read.test.ts`).
- A09 Logging and alerting: n/a: no mutation.
- A10 Exceptional conditions: not found: a removed key returns a validation error, not a 500.
- API3 Object properties: not found: two fields removed, none added.
- API4 Resource consumption: not found: unchanged row caps and body limit.
- API9 Inventory: n/a. API10 Third-party APIs: n/a.

Status: PASS
