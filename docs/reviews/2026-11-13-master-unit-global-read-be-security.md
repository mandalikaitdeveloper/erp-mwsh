# Backend security evidence — master unit list as a global lookup read

Skill: backend-security-review
Scope: apps/api (master/unit route and tests), scripts/check-security-quality.ts (BSEC001 allowlist)
Findings: 1. 🟡 low (fixed) — `packages/shared/src/master/unit/unit.schema.ts:5` `search` has no max length (H03, S22)
Remediation: finding 1 fixed in T5 — `search` of `QueryUnitSchema`, `QueryCategorySchema`, and `QueryRMCategorySchema` has `.max(100)` (user decision 2026-11-13)
Re-review: `bun run check:security -- --base origin/main` → `security-quality: PASS (76 changed files, 2 security scope(s))`; `bun run --cwd apps/api test src/test/master/unit/` → 15 pass, 0 fail
Status: PASS

Plan: `docs/plans/2026-11-13-master-unit-global-read.md` · Diff: `5a6b5ed1..d32bd886` · Reviewer: claude:claude-opus-5-5

## Routes reviewed: 6

| Route | Gate | Tests |
|---|---|---|
| `GET /master/unit` | none (S01 global lookup read) | 401; 200 for `is_system: false` without a permission |
| `POST /master/unit` | `master:unit:create` | 401, 403, 201, 422 |
| `GET /master/unit/:id` | `master:unit:read` | 401, 403, 200 |
| `PUT /master/unit/:id` | `master:unit:update` | 401, 403, 200 |
| `DELETE /master/unit/bulk` | `master:unit:delete` | 401, 403, 200 |
| `DELETE /master/unit/:id` | `master:unit:delete` | 401, 403, 200 |

## Findings

1. 🟡 **`packages/shared/src/master/unit/unit.schema.ts:5` — `search` has no `.max()` (H03, S22).**
   Risk: the gap is older than this change, but the list is now open to every active account.
   A long search string runs one `ILIKE` on a small reference table; `take` stays capped at 500.
   `fg-category` and `rm-category` have the same gap (`:5` in each schema file).
   Disposition: accepted and fixed in T5. The user chose to fix it on this branch. The three
   lookup query schemas bound `search` at 100 characters, as `charge-category.schema.ts:10`
   does. Tests: `unit.schema.test.ts`, `fg-category.schema.test.ts`, `rm-category.schema.test.ts`
   (failed first, pass now). `QuerySizeSchema` has no `search`.

## Checked, no issue

- Authorization: 5 routes gated with 401/403 tests; 0 self-service routes; 1 global lookup read
  list (S01 exception), with 401 and 200-without-permission tests. `authenticate` and
  `requireActive` still run first (`app.routes.ts:19`).
- BSEC001 allowlist: only `.get("/", ...)` in the four listed files is exempt. Tests prove that
  `GET /:id` and a write in a listed file, and a `GET /` in a file off the list, still fail.
- Data exposure: the list maps to `ResponseUnitSchema` (`id`, `slug`, `name`). No user, audit,
  or internal field.
- SQL and N+1: one `findMany` and one `count` in `Promise.all`; Prisma binds `contains`;
  `sortBy` is a `z.enum` with a code-side set; `take` max 500 (D10).
- Fraud and integrity: no mutation changed.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /master/unit | n/a (read) | n/a (read) | 200 by decision; reference names only | n/a (global data) | n/a | n/a | n/a |
| POST, PUT, DELETE /master/unit… | unchanged | unchanged | 403 (tested) | n/a | n/a | n/a | n/a |

## Coverage (owasp.md)

- Idempotency: n/a — no stock, money, or document POST changed.
- Race conditions: n/a — no write or state transition changed.
- N+1: not found — two parallel queries per list request.
- A01 Access control / API1 / API5 / API7: not found — the exemption covers one list route; detail and writes keep their key (tests); no outbound URL.
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret change.
- A05 Injection: not found — Prisma binds the search value; sort keys from an enum.
- A06 Insecure design / API6: not found — owner decision recorded in the plan (N1).
- A07 Authentication / API2: not found — 401 tested on all six endpoints.
- A08 Data integrity: n/a — no mutation.
- A09 Logging and alerting: n/a — a read writes no activity log.
- A10 Exceptional conditions: n/a — no error path changed.
- API3 Object properties: not found — three fields only.
- API4 Resource consumption: found and fixed — finding 1 (`search` now max 100); `take` capped.
- API9 Inventory: not found — no new route.
- API10 Third-party APIs: n/a — none.
