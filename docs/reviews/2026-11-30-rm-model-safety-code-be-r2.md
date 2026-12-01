# Backend CODE review, round 2

Gemini 4 Neon (Antigravity, high effort) reviewed `bf5ca763d..42097aa73` in Orca dispatch `ctx_acb4102d257c`.
The reviewer approved `42097aa73267c08256e412fcb003310211203ced` and verified all 16 round-one dispositions.
The numeric builder was Claude Opus 5.5. Codex built the test fixes and updated the security evidence.
Gemini inspected their evidence against the code. The builders executed the tests and gates.

## Disposition

Integration accepted F1 and corrected the [backend security evidence](2026-11-30-rm-model-safety-be-security.md).
It reran the security scan from `248b98294` at `fe62ac6fc` and `42097aa73`. Both returned exit 0 with 46 changed files and one security scope.
SEC-1 retains the user's Q15 disposition.

## Reviewer verdict as received

Orca message `msg_68cfb88a2baf`, run `run_721778a368ad`.

Verdict: APPROVED
Reviewed commit: 42097aa73267c08256e412fcb003310211203ced (42097aa73; delta bf5ca763d..42097aa73 across 0ecfacd9c, fe62ac6fc, 42097aa73; fork cc963c0da; working tree clean)

Summary: [Certain] All 16 first-round backend CODE review findings (BA1-BA6, BB1-BB5, BC1-BC5) are fixed in bf5ca763d..42097aa73 with matching precision, guard, route, fixture, and golden assertions. [Certain] Existing callers of apps/api/src/lib/planning/recipe-bom.utils.ts (including Prodev recommendation, Recipe, Materials, RM planning, paired stock, and Anchor groups) remain compatible and gain exact pre-floor products and pre-conversion magnitude checks. One low documentary staleness finding (F1) remains in docs/reviews/2026-11-30-rm-model-safety-be-security.md; no high or medium finding is open.

First-round finding dispositions (16/16 verified):
- BA1 (medium): FIXED [Certain]. recipe-bom.shared.ts:69 introduces a module-local Prisma.Decimal.clone({ precision: 40 }) used in resolveModelSafety (:78-87), keeping up to 38 significant digits for Decimal(18,2) Base/Final/% sistem and Decimal(7,2) % manual without mutating global Prisma.Decimal. Verified by recipe-bom.shared.test.ts:657-664 (S = 9,007,199,254,740,991.499954 -> 9,007,199,254,740,991, not 400) and :666-673 (M1 read 0.009999).
- BB1 (medium, same root cause as BA1): FIXED [Certain]. Same precision-40 resolveModelSafety fix; verified end-to-end on both RM list and detail in rm-planning.read.test.ts:656-669 (S = 9,007,199,254,740,991.499997 -> safety 9,007,199,254,740,991, need [0,0,0,0]).
- BA2 (medium): FIXED [Certain]. recipe-bom.utils.ts:16,27 uses a module-local precision-40 Decimal clone in decimalProduct, keeping all <=22 significant digits below MAX_SAFE_INTEGER (and up to 40 digits overall) until .floor(). Verified across unit (recipe-bom.utils.test.ts:102-116), Recipe list (recipe-bom.service.test.ts:260-288), Materials detail (materials.service.test.ts:414-441), and RM list (rm-planning.read.test.ts:672-683).
- BB2 (medium): FIXED [Certain]. recipe-bom.utils.ts:30-35 toWireNumber now checks !value.isFinite() || value.abs().gt(MAX_BOM_MAGNITUDE) on the Decimal before value.toNumber(). Verified for +/-9007199254740991 vs +/-9007199254740991.01 in recipe-bom.utils.test.ts:89-98 and on anchor list/detail with group prefix in rm-planning.anchor.test.ts:914-927.
- BA3 (medium): FIXED [Certain]. recipe-bom.shared.test.ts:223-233,412,426 now seeds Others with actionable COMMON Model data (Base 200, Final 300, 35%, 5%) and asserts grossForecast[0].amount = 300 and safety_stock = 0, so dropping !fg.is_others at recipe-bom.shared.ts:166 fails the test.
- BB3 (medium): FIXED [Certain]. rm-forecast.routes.test.ts:423-442 calls GET /api/app/forecast/rm/planning/report?start_month=11&start_year=2026&horizon=4&search=... with readToken, verifying HTTP 200, status "success" (matching sendSuccess in rm-forecast.controller.ts:247-250), ResponseForecastRmSchema.array().parse(data), source "FG_BOM", source_need [440,180,190,190], safety_stock 160, net_stock 840, current_stock 1000, total_demand 1160, need_produce 440.
- BC1 (medium): FIXED [Certain]. forecast.safety-addition.test.ts:369-377 asserts both Forecast FG list/detail (M1 300, safety_stock 70, total_forecast 580, total_demand 580, need_produce 300) and the same FG's loadBomProjection (grossForecast[0].amount 220, safety_stock 80) plus unchanged stored rows; builder evidence records the FG Total Demand mutation (580 -> 650) failing.
- BC2 (medium): FIXED [Certain]. materials.routes.test.ts:259-269 adds the TOTAL-BOUND case (M1 and safety 4,999,999,999,995,000 each; sum 9,999,999,999,990,000) hitting materials.service.ts:110 alone for HTTP 400 BAD_REQUEST; recipe-bom.utils.test.ts:159-164 directly tests bomTotalsToWire overflow at recipe-bom.utils.ts:145.
- BA4 (low): FIXED [Certain]. rm-model-safety.golden.test.ts:115-116 compares whole-unit fields (safety_line, net.*) directly without .toFixed() rounding, applying precision rounding only to m1_read.
- BA5 (low): FIXED [Certain]. packages/shared/src/forecast/recipe/recipe.schema.ts:58-61 comment names rm-model-safety BR1-BR4, max(0, ...), ROUND(Safety FC) on later months, and 0 without an fg_safety_stocks row.
- BA6 (low): FIXED [Certain]. docs/reviews/2026-11-30-rm-model-safety-be-security.md:93-96 corrects SEC-1 guard history: Recipe and materials already had BOM bounds at fork, Model safety was 0 at fork, T6 makes AC18 b reach them, anchor adds group prefix, T7 adds regular RM read guard.
- BC3 (low, same as BA6): FIXED [Certain]. Same correction at docs/reviews/2026-11-30-rm-model-safety-be-security.md:93-96.
- BB4 (low): FIXED [Certain]. rm-planning.anchor.test.ts:895,907 (and new BB2 test :923) assert code: "BAD_REQUEST" alongside statusCode 400 and message.
- BB5 (low): FIXED [Certain]. Shared fixture apps/api/src/test/forecast/rm/rm-model-safety.fixture.ts:13-52 replaces the duplicated AC1/RM S seeding in rm-forecast.routes.test.ts:406-408 and rm-planning.report.test.ts:223-225; RMStock cleans up via onDelete: Cascade on RawMaterial.
- BC4 (low): FIXED [Certain]. recipe-bom.service.test.ts:167 renamed to "a non-actionable Model M1 has safety 0 with a Safety FC of 0 or a missing row", matching its body (:168-180).
- BC5 (low): FIXED [Certain]. recipe-bom.service.test.ts:241-255 and materials.service.test.ts:394-404 assert full monthly objects ({ month, year, amount: { available: true, value } } and { month, year, value, complete: true }).

Findings:
- id: F1
  severity: low
  rule: - (backend-security-review evidence accuracy)
  path: docs/reviews/2026-11-30-rm-model-safety-be-security.md:2
  evidence: Commit 0ecfacd9c modified production file apps/api/src/lib/planning/recipe-bom.utils.ts (shared by Forecast and Prodev) and shifted line numbers in recipe-bom.shared.ts, recipe-bom.utils.ts, and recipe.schema.ts. Commit 42097aa73 updated Re-review (:5) with the 46-file check:security PASS on fe62ac6fc and fixed SEC-1 (:93-96), but Scope (:2) and Change under review (:19-30) still omit apps/api/src/lib/planning/recipe-bom.utils.ts, Range (:2, :12) stops at dc29a14f3, Re-review (:5) mentions only test fixes instead of numeric and test fixes, and line references (:2, :21-30, :82, :105-110, :146) reflect pre-0ecfacd9c offsets (e.g., recipe-bom.utils.ts:22-27 is now :29-35; recipe-bom.shared.ts:62-80 is now :62-87).
  fix: Update Scope (:2) and Change under review (:19-30) to include apps/api/src/lib/planning/recipe-bom.utils.ts and range cc963c0da..fe62ac6fc, note both numeric (0ecfacd9c) and test (fe62ac6fc) fixes in Re-review (:5), and refresh shifted line numbers. Non-blocking because check:security scanned all 46 changed files through fe62ac6fc and 0ecfacd9c only tightens the D07/BR11 overflow guard.

Coverage:
- Verified snapshot 42097aa73267c08256e412fcb003310211203ced, clean git status, plan ownership of all 16 files in bf5ca763d..42097aa73 against docs/plans/2026-11-30-rm-model-safety.md and module docs under docs/modules/forecast/rm-model-safety/ (README.md, data.md, flow.md, api.md), plus r1 disposition file.
- Read all 16 changed files in bf5ca763d..42097aa73: recipe-bom.utils.ts, recipe-bom.shared.ts, recipe.schema.ts, be-security.md, rm-model-safety.fixture.ts, rm-model-safety.golden.test.ts (plus rm-model-safety.json), and all 10 changed test files.
- Audited all callers of recipe-bom.utils.ts: prodev/recommendation/recommendation.service.ts (:126,:131,:143-145), recipe/recipe.service.ts, recipe/materials/materials.service.ts, rm/internal/rm-planning.source.shared.ts, rm-planning.read.shared.ts, rm-forecast.read.shared.ts, rm-planning.paired-stock.shared.ts, rm-planning.utils.ts, anchor-group/anchor-group.calc.utils.ts, plus purity rule A09 (calc-purity.arch.test.ts) and schema precisions in schema.prisma.
- Verified actual GET /forecast/rm/planning/report route/controller/service (rm-forecast.route.ts:222-227, rm-forecast.controller.ts:247-250, rm-forecast.service.ts:125-130, rm-planning.report.shared.ts:26-50) and FG vs RM projection consistency (forecast.mapper.utils.ts:140-244, forecast.stock-allocation.utils.ts, recipe-bom.shared.ts).
- Checked builder evidence (not re-executed): 10 regressions RED->GREEN for numeric fixes, 2,130 forecast/Prodev/golden passes, 327 targeted + 1,872 forecast/golden passes for test fixes, 6 deliberate regressions detected, API typecheck/arch/golden/security checks green.

### Coverage (owasp.md)
- Idempotency: n/a. Delta bf5ca763d..42097aa73 is read-only math, tests, schema comment, and review docs; adds no mutation.
- Race conditions: n/a. No write, state transition, or check-then-act in the delta; existing read-only snapshots remain unchanged.
- N+1: not found. Checked recipe-bom.shared.ts:122-146 (single batched fGSafetyStock.findMany in Promise.all, no await in FG loop :157-216); recipe-bom.utils.ts is pure in-memory math (A09).
- A01 Access control / API1 / API5 / API7: not found. Checked rm-forecast.route.ts:222-227 (GET /planning/report gated by requirePerm("forecast:rm:read"), 401/403 tested in rm-forecast.routes.test.ts:76); no route, permission key, scope check, or outbound URL changed. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No change to app.ts, CORS, secureHeaders, bodyLimit, timeout, or route exposure.
- A03 Supply chain: n/a. No package.json, bun.lock, or dependency change.
- A04 Cryptography: n/a. No secret, token, password, key, or env var touched.
- A05 Injection: not found. No raw SQL, dynamic sort, header, log string, CSV cell, or HTML change; pure Decimal arithmetic and test fixtures only.
- A06 Insecure design / API6: not found. Checked D07/S12/BR11 boundaries: PreciseDecimal (40 digits) prevents premature 20-digit rounding on S, M1 read, and BOM products, and toWireNumber enforces abs(Decimal) <= MAX_SAFE_INTEGER before toNumber() (AB5). Server computes all values (S10).
- A07 Authentication / API2: n/a. No auth, PASETO, refresh, login, or integration key change.
- A08 Data integrity: not found. Read-only projection; stored rows unchanged (verified in forecast.safety-addition.test.ts:377); golden assertions tightened for exact whole-unit comparison (T13). No mutation requiring logActivity (S02).
- A09 Logging and alerting: not found. No new log statements; overflow throws BadRequestError rendered by errorHandler. No repo alerting rule applies.
- A10 Exceptional conditions: not found (beyond pre-existing recorded Low SEC-1). Checked toWireNumber (recipe-bom.utils.ts:30-35): throws AppError subclass BadRequestError with fixed Indonesian message for non-finite or >MAX_SAFE_INTEGER values without internal leakage (E01, E04).
- API3 Object properties: not found. No request or response schema change (recipe.schema.ts comment-only); safety_stock_ratio/additional_ratio stay internal.
- API4 Resource consumption: not found (beyond pre-existing recorded Low SEC-1). Precision-40 Decimal operations are bounded constant-time per row; no new queries or loops. Pre-existing S22 gap (no DB statement_timeout) unchanged.
- API9 Inventory: n/a. No new or changed routes or integration endpoints.
- API10 Third-party APIs: n/a. No outbound calls or third-party response parsing.

Limitations:
- Read-only review per task instructions: no tests, typecheck, arch, golden, or security commands were executed in this session. All test pass counts, RED->GREEN transitions, mutation detections, and gate results (2,130 forecast/Prodev/golden passes; 327 targeted + 1,872 forecast/golden passes; 6 mutations; typecheck/arch/golden/security green) are accepted as builder evidence checked against the committed code.
- Scope follows round-two delta rules (bf5ca763d..42097aa73 plus affected callers and r1 dispositions); pre-existing untouched modules outside the delta were not exhaustively re-audited beyond verifying callers of recipe-bom.utils.ts and planning/report route wiring.
