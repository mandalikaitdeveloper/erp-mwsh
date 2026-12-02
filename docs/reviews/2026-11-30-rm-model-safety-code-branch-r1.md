# Whole-branch CODE review, round 1

Antigravity Gemini 4 Neon (high effort) approved `ab1bf49255c77e7e605b44c12fc835000c024831` against base `248b982946a99e6212ee40eee97a46919e408150`.
Orca dispatch `ctx_84de8da2ad3a` returned message `msg_b8b924f15b6a` in run `run_721778a368ad`.

The reviewer checked 72 paths. The reviewed diff spans 477,006 bytes, with SHA-256 `c224dc0d5ba7dd882e97a7b4d39a0d040803e0448f94b21c87ecc3fef4c844f9`.
Gemini inspected the code and reconciled the builders' and integrator's logs. The recorded test and gate executions belong to those sessions.
There were zero high findings, zero medium findings and three low documentation findings. SEC-1 retains its recorded Q15 disposition.

## Disposition

| Finding | Decision | Correction |
|---|---|---|
| F1 | Accepted | Identify T6 as the changed Percentage hint. Cite the existing M1 legend, %Safety and Total Demand help texts separately. |
| F2 | Accepted | Include T1–T6, both extracted hint files, the caption wrapping and the keyboard-focusable shadcn Button in the frontend security summary. |
| F3 | Accepted | Document the group-prefixed 400 for non-member safety overflow during recipe conversion in the anchor preview request. |

Codex applied F1–F3 in `e7a6b1fe8`. Postman validation passed and the JSON comparison found one changed anchor-preview description against the approved snapshot.
The security scan passed on 73 changed files across two scopes. The original integrated test evidence remains attributed to the O7 run.

## Reviewer verdict as received

Verdict: APPROVED
Reviewed commit: ab1bf49255c77e7e605b44c12fc835000c024831 (base 248b982946a99e6212ee40eee97a46919e408150 verified ancestor; working tree clean; manifest 72/72 paths and code-review.diff 477,006 bytes exact SHA-256 match against git diff base..head)

Summary: [Certain] Independent whole-branch CODE review of all 72 changed paths across backend, shared schema, web UI, tests, golden fixtures, module docs, PRD, Postman, and review records confirms BR1–BR11 and AC1–AC19 end-to-end with zero high or medium findings. [Certain] Approved track heads 42097aa73 (BE) and 8fa8da3c9 (FE) are both ancestors of ab1bf49255c77e7e605b44c12fc835000c024831 with zero drift in apps/api/src, packages/shared, or apps/web/src, and BE r2 F1 is corrected in docs/reviews/2026-11-30-rm-model-safety-be-security.md. Three low documentary findings (F1–F3) and previously recorded low risk SEC-1 (user Q15/BR11) are non-blocking.

Findings:
- id: F1
  severity: low
  rule: - (module documentation consistency)
  path: docs/modules/forecast/rm-model-safety/ui.md:136-137
  evidence: [Certain] Line 9 and the Texts table (:127-134) state six texts change and document row T6 (Forecast FG Safety Stock FC Percentage hint in components/forecast-safety-hints.ts), but line 136-137 still reads "The other help texts that name Model and safety stay true: Forecast FG %Safety, Total Demand, the M1 legend, and the Percentage Safety Stock FC text (`components/columns.tsx:223-401`)." Also components/columns.tsx is now 399 lines after C7 extraction.
  fix: Remove "and the Percentage Safety Stock FC text" from ui.md:137 and update the line range to `components/columns.tsx:223-392`.

- id: F2
  severity: low
  rule: - (security evidence summary accuracy)
  path: docs/reviews/2026-11-30-rm-model-safety-fe-security.md:5
  evidence: [Certain] Line 5 still summarizes the diff as "static Indonesian help text (T1–T5), one Tailwind class (...), and tests", omitting T6 (`forecast-safety-hints.ts`), `rm-safety-hint.ts`, and the shadcn `Button` + focus-ring trigger replacement in `material-summary.tsx:13` (which are detailed later in lines 10, 12, and 13). In addition, both `fe-security.md:7` and `be-security.md:5` cite `check:security` at `bf9108088`, whereas commit `2718e191c` later adjusted two Postman request descriptions before `ab1bf4925` recorded the O7 `2718e191c` PASS (72 files, 2 scopes).
  fix: Update `fe-security.md:5` to reference T1–T6, the extracted hint files, and the shadcn Button trigger, and optionally align the Re-review SHA in both security files to `2718e191c` (or keep as non-blocking because `2718e191c` only edited Postman JSON descriptions and `isolated-backend.log` shows PASS on `2718e191c`).

- id: F3
  severity: low
  rule: - (Postman error documentation completeness)
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:9675
  evidence: [Certain] "Forecast / RM / Anchor groups / Preview anchor group" states "A rounded Model safety line above Number.MAX_SAFE_INTEGER returns 400 BAD_REQUEST." However, `previewInSnapshot` (`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:171`) calls `loadRmPlanningSource`, which runs `applyAnchorGroups` (`rm-planning.source.shared.ts:332-337`) and also throws `400 BAD_REQUEST` with `"Grup anchor <nama>: Hasil perhitungan BOM melebihi batas angka yang didukung"` when a non-member FG's converted safety line × recipe overflows `Number.MAX_SAFE_INTEGER`.
  fix: Append a sentence to the Preview anchor group description noting that a converted non-member safety overflow returns `400 BAD_REQUEST` prefixed with the anchor group name.

Coverage:
- Git and manifest verification: verified `HEAD == ab1bf49255c77e7e605b44c12fc835000c024831`, ancestor `248b982946a99e6212ee40eee97a46919e408150`, clean `git status`, exact 72/72 path match with `/tmp/rm-safety-integrate-d503c29/code-review-manifest.md`, exact 477,006-byte SHA-256 match with `/tmp/rm-safety-integrate-d503c29/code-review.diff`, and zero source diff from approved track heads `42097aa73` (`apps/api/src`, `packages/shared`) and `8fa8da3c9` (`apps/web/src`).
- Section 1 (10 paths — Module records, PRD, Postman): read `docs/modules/forecast/rm-model-safety/{README,flow,data,api,ui}.md`, `docs/modules/forecast/README.md`, `docs/modules/forecast/fg-safety-stock/{README,flow}.md`, `docs/prd/README.md`, and all 13 changed/added request definitions in `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (verified query parameters against `rm-forecast.route.ts:222-265`).
- Section 2 (8 paths — Calculation, bounds, golden): read `recipe-bom.utils.ts`, `recipe-bom.shared.ts`, `rm-forecast.read.shared.ts`, `packages/shared/src/forecast/recipe/recipe.schema.ts`, `rm-model-safety.json`, `rm-model-safety.golden.test.ts`, `recipe-bom.utils.test.ts`, `golden-fixtures.arch.test.ts`. Traced all callers (`rm-planning.source.shared.ts`, `rm-planning.read.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.report.shared.ts`, `rm-forecast.service.ts`, `recipe.service.ts`, `materials.service.ts`, `anchor-group.service.ts`, `forecast.mapper.utils.ts`) and verified BR1–BR11: precision-40 `PreciseDecimal` for S/M1/BOM products (D07), pre-`toNumber` `abs().gt(MAX_BOM_MAGNITUDE)` guard (BR11), first-month vs later-month `is_actionable` fallback, missing `fg_safety_stocks` fallback, opening stock non-offset (BR5), PS1 paired gross sharing M1 read (BR7), anchor member/Others/PERCENTAGE/inactive exclusions (BR1, BR8), and Forecast FG immutability (AC11).
- Section 3 (7 paths — Recipe, materials, Forecast FG tests) & Section 4 (8 paths — RM reads, routes, anchor tests, shared fixture `rm-model-safety.fixture.ts`): inspected full diff of all 15 files covering AC1–AC11, AC14–AC19, BA1–BA5, BB1–BB5, BC1–BC5, AB2/AB3/AB5, and T09 single-query batch check.
- Section 5 (10 paths — Forecast FG and RM UI) & Section 6 (7 paths — Recipe and materials UI): inspected all 8 production files (`forecast-safety-hints.ts`, `rm-safety-hint.ts`, `bom-safety-text.ts`, `material-summary.tsx`, `recipe-bom-columns.tsx`, `components/columns.tsx`, `rm/components/columns.tsx`, `recommendation-columns.tsx`) and all 9 test files (`keyboard.ts`, `bom-safety-text.test.ts`, 7 UI test files). Verified T1–T6 wording against `ui.md` and AC13, absence of legacy phrases across `apps/web/src/features/forecast/`, shadcn `Button` + focus ring on T5 (FU01/FU05), `whitespace-normal` caption on T4, 399-line `columns.tsx` (FA08), and no new client computations (FA10).
- Section 7 (7 paths — Plan & plan reviews r1–r6), Section 8 (8 paths — Track CODE verdicts & security evidence), Section 9 (7 paths — Design reviews r1–r7): read `docs/plans/2026-11-30-rm-model-safety.md` (including full ledger), `be-security.md`, `fe-security.md`, `code-be-r1.md`, `code-be-r2.md`, `code-fe-r1..r4.md`, `plan-r6.md`, `design-r7.md`, and verified headers/presence of `design-r1..r6` and `plan-r1..r5`. Verified F1 from `code-be-r2.md` fixed in `be-security.md` (Scope, Change under review, attribution, shifted lines). Reconciled integration evidence logs (`/tmp/rm-safety-integrate-d503c29/{isolated-backend,web-gate,web-ui,web-build}.log`) as builder/integrator-reported runs distinct from newly read code.

### Coverage (owasp.md)
- Idempotency: n/a. Whole-branch change is strictly read-only (BOM projection math, read guards, static UI hints, tests, docs, Postman); no mutation or POST document write added or changed.
- Race conditions: n/a. No write, state transition, or check-then-act; existing `withRmPlanningSnapshot` and `RepeatableRead` read transactions stay intact.
- N+1: not found. Verified `recipe-bom.shared.ts:122-145`: single batched `fGSafetyStock.findMany` inside `Promise.all` (selecting two extra columns), zero `await` in the FG loop `:157-216`, covered by `recipe-bom.shared.test.ts:826-838`. Frontend adds no API calls (FD06/FQ07 unaffected).
- A01 Access control / API1 / API5 / API7: not found. No route, permission key, scope check, or outbound URL changed; verified existing `requirePerm("forecast:rm:read")`, `requirePerm("forecast:recipe:read")`, and `requireAnyPerm("forecast:read", "forecast:rm:read")` on all affected routes (`rm-forecast.route.ts`, `recipe.route.ts`, `materials.route.ts`, `anchor-group.route.ts`) and unchanged frontend route guards/`<Can>`/sidebar permissions. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No change to `app.ts`, CORS, `secureHeaders`, `bodyLimit`, timeout, or exposed routes. Existing `apps/web` CSP/header gap (FS08) unchanged.
- A03 Supply chain: n/a. No `package.json`, `bun.lock`, or workspace dependency changed in `248b98294..ab1bf4925`.
- A04 Cryptography: n/a. No secret, token, password, key, cookie, or env variable touched.
- A05 Injection: not found. No raw SQL, dynamic sort, header, log string, CSV cell, `dangerouslySetInnerHTML`, `href`/`src`, or print HTML changed; new Prisma columns use typed `select`, and UI hints render static strings or schema-bounded `safety_window_months` (1–12) as React text children.
- A06 Insecure design / API6: not found. Server computes all safety and need values from stored rows (S10, FA10); precision-40 `PreciseDecimal` and pre-conversion `toWireNumber` guard enforce D07/S12/BR11/AB5; AB1–AB5 verified against tests/n/a reasons.
- A07 Authentication / API2: n/a. No change to PASETO, refresh flow, login, or integration API keys.
- A08 Data integrity: not found. Read-only projection; stored forecasts and Work Orders remain untouched (verified by AC11/AC12 tests); golden fixture set added under T13/ADR 0019; no mutations needing `logActivity` (S02).
- A09 Logging and alerting: not found. No new log statements or secret exposure; 400 overflows flow through `errorHandler`. Repo has no alerting rule.
- A10 Exceptional conditions: found, pre-existing recorded Low SEC-1 (accepted under Q15/BR11). Verified `toWireNumber` throws `BadRequestError` (`AppError` subclass) with fixed Indonesian message and no internal/stack leak (E01, E04).
- API3 Object properties: not found. No wire schema change (`recipe.schema.ts` comment-only); `safety_stock_ratio` and `additional_ratio` remain internal to `loadBomProjection`.
- API4 Resource consumption: found, pre-existing recorded Low SEC-1 (availability of page on extreme recipe quantity, accepted under Q15/BR11). No new DB query, loop, or unbounded allocation; existing `REPORT_MAX_ROWS`, sort preflight cap, `bodyLimit`, and 60 s timeout stay intact. Pre-existing S22 DB `statement_timeout` gap unchanged.
- API9 Inventory: not found. No new/changed API routes; Postman collection updated for all affected Forecast RM, Recipe, materials, and anchor preview reads (minor description omission noted in F3).
- API10 Third-party APIs: n/a. No outbound HTTP or third-party response parsing added or changed.

Limitations:
- Read-only review per prompt and `.agents/prompt-review.md` rule 6: no tests, typecheck, conventions, arch, golden, parity, Postman validation, Vite build, or `check:security` commands were executed in this session. All pass counts and gate outcomes (backend 11/11 steps including 8,529 API tests / 562 files and 2,079 shared tests; frontend arch 10/0, logic 4,107/0, UI 3,091/0, build, verify-greps 0 hits; parity 0/0; golden pass; `check:security` PASS on 72 files / 2 scopes at `2718e191c`) are integration/builder-reported evidence reconciled against the checked-out snapshot and `/tmp/rm-safety-integrate-d503c29/` logs.
- `bun run team:whoami` prompted for an SSH key passphrase during `git fetch` and was cancelled without modifying the repository; team mode (`solo`, `kujangga`) was read from `docs/plans/2026-11-30-rm-model-safety.md`.
- Historical intermediate review transcripts (`design-r1..r6`, `plan-r1..r5`) were checked for presence and metadata rather than re-auditing pre-fork historical rounds; final settled design/plan/track verdicts (`design-r7`, `plan-r6`, `code-be-r1`, `code-be-r2`, `code-fe-r1..r4`) and all current code, tests, docs, and security records were read directly.
- Live browser checks (AC12 FINALIZED + Work Order dialog, real Tab key navigation for AC13, narrow-viewport T4 caption wrap) remain pending for the subsequent independent QA pass (T17–T20) and user sign-off.
