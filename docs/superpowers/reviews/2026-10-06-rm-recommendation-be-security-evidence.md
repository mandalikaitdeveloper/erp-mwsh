# Forecast RM Recommendation — Backend Security Evidence

Scope: apps/api (backend)

Skill: backend-security-review (backend-dev-flow fixed gate, Task 7)

## Surfaces reviewed

- Routes: `GET /`, `GET /export`, `GET /planning/report`, `PATCH /planning/horizon`,
  `PUT /planning/override`, `DELETE /planning/override/:rm_slug`,
  `PATCH /planning/visibility`, `GET /:rm_slug`, `GET /:rm_slug/open-po`.
- Services: `rm-planning.source.shared.ts`, `rm-planning.scope.shared.ts`,
  `rm-planning.read.shared.ts`, `rm-planning.mutation.shared.ts`,
  `rm-planning.report.shared.ts`, `rm-forecast.read.shared.ts`.

## Findings

- BSEC001 (authorization): PASS — every new/changed route declares an explicit
  `requirePerm` (`forecast:rm:adjust` for mutations, `forecast:rm:read` for
  reads/exports). No new permission keys. `check:security` scan reports none.
- BSEC002 (`c.req.json`): PASS — all handlers read through `getValidated`.
- BSEC003 (raw SQL): PASS — all raw queries use `Prisma.sql` templates with
  bound parameters and `Prisma.join` for arrays; sorting is resolved in JS from
  `z.enum` values, never interpolated as SQL identifiers. No `$queryRawUnsafe`.
- BSEC004 (credential fields): N/A — no schema exposes tokens/passwords.
- BSEC005 (worker payload): N/A — no new queue/worker.
- Actor identity: taken from the authenticated context (`c.get("user").email`),
  never from request JSON.
- CSV export: table mode guards formula injection on text cells
  (`= + - @ tab CR` prefixed with `'`); numeric cells stay numeric.
- Bounded inputs: `rm_slugs` 1–500 unique, raw lengths capped, report cap
  50,000 rows fails explicitly; exports cannot return partial data.
- Data scope: mutations operate only on explicitly selected, non-deleted,
  non-Others RM; missing/deleted/Others selections fail the whole request.

## Remediation

None required — no high/medium/low security findings.

## Re-review

Self re-check after all findings: no code change required; scan and evidence
gate re-run at final verification.

Status: PASS
