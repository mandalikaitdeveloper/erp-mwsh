# Security review — RM paired FG stock (be track)

Plan: `docs/plans/2026-11-12-rm-paired-fg-stock.md`, tasks T2–T5.
Diff: `git diff f5796cf2..8d1a7fe1 -- apps/api` (contract SHA to the T5 commit).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The whole-branch CODE review by another model family follows (O7).

Scope: apps/api (inventory/fg service, controller, builder service and controller; forecast/recipe recipe-bom.shared; forecast/rm internal rm-planning.source, rm-forecast.read, new rm-planning.paired-stock; tests under src/test/inventory/fg, src/test/forecast/recipe, src/test/forecast/rm)
Skill: backend-security-review
Findings: F1 info (A10, E03), F2 info (S03, S01). No high, medium, or low finding. `bun run check:security`: PASS (43 changed files against `main`, 1 security scope).
Remediation: none needed for a high or medium finding. F1 and F2 have a proposed fix or disposition below; the user or the orchestrator decides at the checkpoint. No fix in this launch.
Re-review: no fix was made, so no re-check of a fix. Track checks on 8d1a7fe1: `bun run check:security` PASS; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: 0 error (1 older warn R007 in `forecast/settings/settings.service.ts:171`), arch 23 pass, `tsc` clean; `bun run check:parity`: 0 error, 0 warn.
Status: PASS

Routes reviewed: `inventory/fg/fg.route.ts` 14 registrations and 5 sub-routers, `inventory/fg/builder/builder.route.ts` 1, `forecast/rm/rm-forecast.route.ts` 21 registrations and 5 sub-routers. No route was added or changed. Each registration has `requirePerm` as its first middleware.
Changed behavior on existing routes: `POST /inventory/fg`, `POST /inventory/fg/builder`, `PATCH /inventory/fg/:slug` (write the setting, log it), `GET /inventory/fg` and `GET /inventory/fg/:slug` (return it), `GET /forecast/rm`, `GET /forecast/rm/:rm_slug`, `GET /forecast/rm/export`, `GET /forecast/rm/planning/report`, `POST /forecast/rm/report/csv` and `/report/print` (summed stock, `paired_fg_stock`).

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Info

1. **`forecast/rm/internal/rm-planning.paired-stock.shared.ts:55` — an FG contribution above the BOM magnitude answers 400 for the whole page, and the message does not name the RM (A10, E03).**
   Risk: one paired row with a huge FG stock × multiplier makes the RM list, detail, and reports answer 400 `Hasil perhitungan BOM melebihi batas angka yang didukung`. The regular BOM line conversion (`recipe-bom.utils.ts:37`) already behaves this way, so this adds no new class. Proposed fix: wrap the conversion like `guardGroup` in `rm-planning.source.shared.ts:185` and prefix the RM barcode, so a planning admin can find the row. Not needed for this change.
2. **`ResponseForecastRmSchema.paired_fg_stock` — a `forecast:rm:read` reader now sees the paired FG code and the FG stock contribution of the RM row (S03, S01).**
   Disposition: by design. The anchor rows already show the paired FG stock to the same key (anchor group BR8), and the module docs keep `forecast:rm:read` (SOP decision S01, S05). No fix.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| F1 | `paired-fg-stock-setting.service.test.ts` (create, builder, edit keep), `paired-fg-stock-setting.routes.test.ts` (create without the field), `import/import.worker.test.ts` (import update keeps, import create off) |
| F2 | `paired-fg-stock-setting.service.test.ts` (on without a paired RM) |
| F3, AB1 | `paired-fg-stock-setting.routes.test.ts` (create value, builder value, edit old → new, same value nothing) |
| AB23 | `paired-fg-stock-setting.routes.test.ts` (401, 403, 422 on create, builder, edit; `inventory:fg:write` without `inventory:fg:forecast:write`) |
| AC17 (backend part) | `paired-fg-stock-setting.routes.test.ts` (detail and list parse with `ResponseFGSchema`) |
| PS1, PS2, PS3, PS5, PS6, PS8 | `rm-planning.paired-stock.test.ts` |
| PS4, PS4a | `recipe-bom.paired-gross.test.ts`, `rm-planning.paired-stock.test.ts` (AC2, AC3, AC3a) |
| PS7, AC7 backend, AC7a | `rm-planning.paired-stock.report.test.ts` |
| AC1–AC6b, AC8, AB2, AB3 | `rm-planning.paired-stock.test.ts` |
| AC18 | Covered in parts: the builder and create writes (T2) and the PS1 count after a pair (AC6b). No single end-to-end test; the UI part is the `fe` track |
| AB4 | n/a (no row scope, S09) |

## Coverage (owasp.md)

- Idempotency: n/a — the setting is an idempotent master-data value on existing FG create, builder, and edit; no stock, money, or document is posted (S11 does not apply). A replayed edit writes the same value and logs nothing for the setting (F3 test).
- Race conditions: not found — Edit FG reads the old value under the existing `FOR UPDATE` lock of `lockFGRow` (`fg.service.ts:323`), so the logged old → new is exact; the setting has no cross-row invariant (plan N4). The RM reads run in the existing `withRmPlanningSnapshot` repeatable-read snapshot.
- N+1: not found — `loadPairedFgStockPairs` is one query and `loadPairedFgStock` one `loadOpeningFgStock` call per page batch; the loops have no `await`. Proved by the call-count test (AC8: 1 row and 6 rows run the same number of calls; with pairs, one more call than without).
- A01 Access control / API1 / API5 / API7: not found — no route change; the setting rides on `inventory:fg:write` routes (403 tests); the RM reads keep `forecast:rm:read`; no URL fetch.
- A02 Misconfiguration / API8: not found — no body limit, CORS, header, or route change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no secret, token, or key handling.
- A05 Injection: not found — new SQL is Prisma ORM only (`rawMaterial.findMany`) and the existing tagged-template `loadOpeningFgStock`; CSV cells of the stock column are numbers (escaping unchanged).
- A06 Insecure design / API6: not found — abuse-case walk below; AB1 stays an accepted risk with an activity log (F3).
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — every changed mutation keeps `logActivity`; reads write nothing (PS8 tests on the FG edit and on the RM read).
- A09 Logging and alerting: not found — the log lines carry the FG code or slug and a boolean only; no user free text added; no secret.
- A10 Exceptional conditions: info F1 — the existing BOM magnitude guard answers 400 for the page.
- API3 Object properties: not found — the boolean goes through `validate("json", RequestFGSchema)` (strict partial on PATCH); 422 for a non-boolean; the response field comes from the mapper.
- API4 Resource consumption: not found — one more query and one more FG stock read per page batch of at most 1,000 RM ids; report caps unchanged.
- API9 Inventory: not found — no new route; Postman bodies are the `docs` task T8.
- API10 Third-party APIs: n/a — no outbound call.

## ✅ Checked, no issue

- Authorization: 3 mutating FG routes with 401, 403, and 422 tests for the setting; the RM read routes unchanged.
- SQL and N+1: ORM query with `in` and relation filters; call-count test.
- Fraud and integrity: the setting changes reads only (PS8); the paired line uses the gross forecast so the FG stock counts once (AB2, AC3); the Master RM adjust keeps `need_produce` on the RM stock only (AC7a test). The live `need_produce` of the mapper also stays on the RM stock, so the buffered `need_produce` SQL sort of `rm-planning.scope.shared.ts:27-52` keeps matching it.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /inventory/fg | ok — actor from the token (S10) | ok — `code` unique; same value is harmless | ok — 403 without `inventory:fg:write` | n/a (S09) | n/a — boolean, 422 otherwise | n/a | n/a |
| POST /inventory/fg/builder | ok (S10) | ok — `code` unique | ok — 403 | n/a (S09) | n/a — boolean, 422 otherwise | n/a | n/a |
| PATCH /inventory/fg/:slug | ok (S10) | ok — same value, no log line for the setting | ok — 403 | n/a (S09) | n/a — boolean, 422 otherwise | n/a | n/a |
