# CODE review — qc sampling standard — plan change 2026-12-06 — round 2

- Stage: CODE, delta `git diff b78f64021..6e562463f`
- Reviewed commit: 6e562463f
- Reviewer: codex:gpt-6-luna (effort medium), new sessions, read only
- Previous round: docs/reviews/2026-12-06-qc-sampling-standard-code-fix-r1.md
- Result: APPROVED (slices 2 and 4); no open finding

## Slice 2

Verdict: APPROVED  
Summary: [Certain] Pemindahan proyeksi versi, pembacaan standar, dan penulisan event mempertahankan implementasi dan perilaku sebelumnya. Impor internal tetap berada dalam batas layer QC.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:2
  evidence: `QCSamplingStandardEventType` dan `toQcResultJson` masih diimpor, tetapi tidak lagi digunakan setelah pemindahan.
  fix: Hapus kedua impor yang tidak terpakai.

Coverage: Membaca AGENTS.md, katalog aturan backend, prompt review, diff slice S2, service sampling-standard, modul shared, dan pemanggil seed. Membandingkan fungsi yang dipindahkan dengan diff dan memeriksa impor serta batas layernya.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; review dibatasi pada berkas dan diff yang tersedia.
diff --git a/apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts b/apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts
index 465e1dfcf..d98d44db2 100644
--- a/apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts
+++ b/apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts
@@ -1,5 +1,5 @@
 import { QCInspectionLevel as INSPECTION_LEVELS } from "@erp/shared/enums";
-import { Prisma, type QCSamplingStandardEventType, type QCSamplingStandardStatus } from "@prisma/client";
+import { Prisma, type QCSamplingStandardStatus } from "@prisma/client";
 import prisma from "../../../../config/prisma.js";
 import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
 import { isPrismaCheckViolationOn, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
@@ -12,7 +12,6 @@ import {
     qcRequestHash,
     qcScope,
     staleVersion,
-    toQcResultJson,
     type QCActor,
     type QCClient,
     type QCIdempotency,
diff --git a/apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts b/apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts
index 13d23d572..6d8cd85e5 100644
--- a/apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts
+++ b/apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts
@@ -207,6 +207,9 @@ const createDraft = () => service.create({ idempotency_key: crypto.randomUUID()
 
 // ─── T37.1 to T37.4: start states ────────────────────────────────────────────
 
+/** The actor and scope of a seed event (data.md → Seed). */
+const SEED_EVENT_ACTOR = { actor_id: "seed", actor_email: HEADER.actor_email, idempotency_scope: "QC_SAMPLING_STANDARD_SEED:seed" };
+
 describe("T37.1 empty table (BR15, data.md → Seed)", () => {
     test("T37.1 an empty table: the step publishes version 1 and answers its slug", async () => {
         expect(await storedStandards()).toEqual([]);
@@ -257,14 +260,14 @@ describe("T37.1 empty table (BR15, data.md → Seed)", () => {
         const result = await publishFirstSamplingStandard(prisma, HEADER);
 
         expect(await eventCount()).toBe(2);
-        const { rows } = await observer.query<{ event_type: string; standard_slug: string; actor_email: string; status: string; version_number: number | null }>(sql`
-            SELECT e."event_type"::text AS "event_type", e."standard_slug", e."actor_email",
+        const { rows } = await observer.query<{ event_type: string; standard_slug: string; actor_id: string; actor_email: string; idempotency_scope: string; status: string; version_number: number | null }>(sql`
+            SELECT e."event_type"::text AS "event_type", e."standard_slug", e."actor_id", e."actor_email", e."idempotency_scope",
                    e."result"->>'status' AS "status", (e."result"->>'version_number')::int AS "version_number"
               FROM "qc_sampling_standard_events" e ORDER BY e."created_at", e."event_type"`);
         const slug = result.outcome === "PUBLISHED" ? result.slug : "";
         expect(rows).toEqual([
-            { event_type: "CREATED", standard_slug: slug, actor_email: HEADER.actor_email, status: "DRAFT", version_number: null },
-            { event_type: "PUBLISHED", standard_slug: slug, actor_email: HEADER.actor_email, status: "PUBLISHED", version_number: 1 },
+            { event_type: "CREATED", standard_slug: slug, ...SEED_EVENT_ACTOR, status: "DRAFT", version_number: null },
+            { event_type: "PUBLISHED", standard_slug: slug, ...SEED_EVENT_ACTOR, status: "PUBLISHED", version_number: 1 },
         ]);
     });
 });

exec
/bin/zsh -lc 'cat .agents/skills/backend-code-review/SKILL.md' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-qc-sampling
hook: PostToolUse
 succeeded in 0ms:
---
name: backend-code-review
description: Review backend TypeScript (apps/api, and the wire contract in packages/shared) against the project rule catalog (A/E/D/H/S/J/T/G/C rule IDs, with the R/L/D1/B1/C1/N/S1/Q/BSEC checker codes) and report findings by severity with file:line and concrete fixes. Use when the user asks to review, analyze, audit, or improve backend code — pending changes, a branch, a pasted snippet, or specific files — and as the final review gate of a backend feature. Do not use for frontend (apps/web) code.
---

# Backend Code Review (Gate)

Gate position, reviewer, modes, severity, and report rules:
`references/gate-protocol.md`. Use this skill for backend (`apps/api`, `packages/shared`) code only.

## Procedure

1. Read `../backend-dev-flow/references/rules.md` (the index and the checker-code map). Open a
   detail file in `../backend-dev-flow/references/rules/` only for rules you need to confirm.
2. Confirm the earlier gates actually ran. Flag as 🔴 if visibly skipped:
   - `backend-security-review` for route, SQL, upload, import, or job changes (and its evidence file);
   - `backend-auth` checklist B: every route gated explicitly, no inherited auth (S01 exceptions);
   - tests for each changed service function and endpoint (T01, T02);
   - race, idempotency, and abuse-case tests where they apply (T07, T08, T11).
3. Check the diff against the high-miss table below, then against the rest of the catalog.
   Also check reuse and readability (`AGENTS.md` → Coding guidelines, "Reuse before you write"
   and "Readable code"): new code that duplicates a primitive in `apps/api/src/lib/`,
   `apps/api/src/middleware/`, or `packages/shared/src/lib/`, or another module; feature code
   moved into `src/lib/` (A08); names that do not match the domain terms in
   `docs/product-context.md`. Search for an existing version with CodeGraph or Grep
   (`docs/conventions/discovery.md` §1, §4).
4. Run the tool checks that are cheap and decisive. A read-only reviewer reads the author's output
   instead (`references/gate-protocol.md`).
   ```bash
   bun run --cwd apps/api check:conventions        # R001–R013 (G01, S02, D03, H05, H01, A01, E03, G02, H02, D04, D03/A05, G06, D07)
   bun run --cwd apps/api check:arch               # L1–L3, D1, B1, C1, C2, N1, N2, N2b, S1, Q1–Q4 (A01–A08, J07)
   bun run --cwd apps/api typecheck                # G13
   # Scans the whole package: skip in Snippet mode; in Pending-change mode keep only hits in changed files.
   ```
   Read the security evidence in the review spec (L158).
5. Write the report in the format below. Cite the rule ID in every finding, plus the checker
   code when one fired (`D03 (conv:R003)`).

## High-miss checks

| Rule | Check | 🔴 when |
|---|---|---|
| H01 | Wire schemas only in `@erp/shared`; BE `<feature>.schema.ts` re-exports; base pairs only. Export a base schema/DTO pair for different update bounds; derive the update body inline in the route (L155). A `Request<F><Action>Schema` needs a real shape difference (`rules/api.md` → H01). The gates see a mechanical derivative, a hand-written list envelope (R014), and an inline Prisma enum copy in `@erp/shared` and a wire re-export from a BE path, so a green gate does not prove the shape difference: read the shared file for that | A local wire `z.object`; an exported schema that is only `.partial()`/`.pick()`/`.omit()`/`.required()` of another schema; an exported `Partial<…>` DTO; a per-operation schema with no shape difference; an update schema built with `.partial()` that drops a required `version`; an inline enum array that copies a Prisma enum; a paged list schema not built with `zPaginated` (R014), or a `ResponseList<F>` name |
| H02 | `validate("json", Schema)` + `getValidated`; no `z.coerce.*` | `c.req.json()` in a controller, a mutating route without `validate`, or any `z.coerce` |
| H03 | `validate("param"\|"query", …)` with `zQueryNumber`/`zQueryBool` | Raw `c.req.param()`/`c.req.query()`, or a hand-written `transform(Number)` |
| S01 | Every route registration starts with `requirePerm`/`requireAnyPerm`; S01 exceptions per `../backend-dev-flow/references/rules/security.md` → S01 | A route without it (BSEC001), a sub-route relying on the parent, or a new global lookup entry without an owner decision |
| S02 | Every POST/PUT/PATCH/DELETE handler calls `logActivity` after success | Mutating handler without it (R002), or a new R002 exemption without a reason |
| H05 | Controllers return `sendSuccess(c, data, status)` / `csvResponse` | Raw `c.json` (R004), or a wrong status (201 create, 202 job) |
| A01 | Approved suffixes; route `export default` | Missing default export (R006), a rogue file type (N1) |
| A04 | Controller thin; only the service touches Prisma; service has no `hono` | Business `if`s or Prisma in a controller (D1), `Context` in a service |
| A02 | No cross-feature service import | A service imports another top-level feature (S1) |
| G01 | No `any`, `as any`, `Record<string, any>`, bare `Function` | Any of them (R001) |
| G02/G04 | No lazy `unknown`; no `as unknown as` in modules | `Promise<unknown>` exports (R008), forced casts without a lib helper |
| D03 | Two or more writes in one `$transaction` | Sequential writes on `prisma` (R003) |
| E03 | P2002/P2025/P2003 mapped through `prisma-errors.ts`; no pre-check read | A constraint error reaches the client as 500, or a TOCTOU `findFirst` + `create` |
| E02 | Only expected Prisma codes mapped | A catch-all that turns every error into one business error |
| D04 | Tagged-template raw SQL only | `$queryRawUnsafe`, string concat, `Prisma.raw` with input (BSEC003) |
| D05 | Sort columns from an enum | `orderBy` from a free string |
| D09 | No `await` inside a loop over rows; bulk upsert per chunk | Present |
| D08 | Atomic counters | Read-modify-write of stock or counters |
| D10 | `GetPagination`, `take` max, stable tie-break | Manual `skip`, no max, or no unique last `orderBy` |
| D11 | Delete strategy per model; soft-delete reads filter `deleted_at`; a new soft-delete table meets D11 (partial index, archive, retention job) | Missing filter, missing restore or clean-trash gate; a new soft-delete table without the partial index, archive, or retention job; a retention `NOT EXISTS` list that misses an inbound FK |
| D01 | Every `migration.sql` drops only what the change intends | An unintended `DROP INDEX`/`DROP CONSTRAINT`, for example `supplier_materials_one_preferred_per_rm` or `units_name_trgm_idx` (raw-SQL indexes that `schema.prisma` does not declare) |
| D02 | Index for every new `where`/`orderBy`/FK column | Missing `@@index` |
| D06 | Prisma enums equal `@erp/shared/enums` | Parity error |
| H04 | Mapped DTOs; no credential fields | Raw Prisma row returned, or a token field in a schema (BSEC004) |
| J06 | Worker parses `job.data` | Unparsed payload (BSEC005) |
| J02/J03 | Enqueue after commit; deterministic `jobId`; idempotent processor | `queue.add` inside `$transaction`, random job ids on retries, non-idempotent writes |
| J07 | Queues in `QUEUES` with `bullConnection`; worker registered | ioredis import in a queue file (Q1–Q4), worker missing from `src/worker.ts` |
| C03/G06 | No floating promises; `void` only for best-effort mirrors | Required work fired and forgotten |
| C04 | Timeouts on outbound calls | `fetch` without a signal |
| S10 | Server computes status, prices, actor, numbers | A Request schema carries `status`, a price, `created_by`, or a document number |
| S11 | `idempotency_key` + scope + hash + unique, in the effect's transaction | Missing on a stock, money, or document POST, or stored outside the transaction |
| S12 | Positive quantities, `CHECK` constraints, `Decimal` math | Float money, no range, no constraint |
| S13 | Posted records immutable | An update or delete path on a posted record |
| S14 | Dedicated key, reason, change row; no self-decision | Generic key, no reason, or self-approval possible |
| S17 | No update/delete on history tables | Present |
| S18 | Export permission, cap before render, formula escaping, report log | Any part missing |
| S19 | Upload size, magic bytes, random key, presigned download | Any part missing |
| D12 | Conditional write with `count` check, or locked check-then-act; `expected_version` | Read status without a lock then a plain update; `count` ignored |
| D13 | Each invariant has `@unique`, partial unique, or `CHECK` | Service-only check |
| D14 | Check-then-act in one transaction with `FOR UPDATE` or an advisory lock; fixed lock order | Read and write in separate transactions, or a new lock outside the documented order |
| T01/T02 | Tests per function, and per endpoint as `../backend-dev-flow/references/rules/testing.md` → T02 lists (S01 exception cases included) | Missing |
| T04 | Real test database; `spyOn` only for external IO | Prisma mocked, or `mock.module` on a shared module |
| T07 | Race test for stock, money, status | Missing |
| T08 | Idempotency tests: replay, conflict, parallel, per actor | Missing for an S11 endpoint |
| T09 | N+1 reviewed by hand (no helper) | A list or detail change with no N+1 review noted |
| T11 | One test per Abuse cases row | A row without a test |

## General review (fallback)

When no rule matches, still check: security (injection, SSRF, command injection, hard-coded
secrets, auth gaps, IDOR), performance (N+1, missing indexes, unbounded `Promise.all`, blocking
work), quality (duplication, deep nesting, magic numbers, poor names, missing error handling,
incomplete types), and tests (behavior not covered, flaky timing, missing edge cases).

## Report format

````markdown
# Code Review — <scope> (<mode>, self-review: yes/no)

## 🔴 Critical (must fix)
### 1. <short title> (<rule ID> (<checker code>))
`path/to/file.ts:42`
Problem: <what is wrong and the concrete consequence>.
Fix:
```ts
<corrected code>
```

## 🟡 Should fix
### 1. ...

## 🟢 Nits
### 1. ...

## ✅ Good
- <specific things done well, max 3>

Gates: security review <ran / not applicable / MISSING>, tests <present / MISSING>,
conventions <clean / N errors>, arch <clean / N errors>, typecheck <clean / N errors>.
Coverage: the full report block of `../backend-dev-flow/references/rules/owasp.md`, every line
found, not found, or n/a, with what you checked or why.
````

Follow the report rules of `references/gate-protocol.md`.

hook: PostToolUse
hook: PostToolUse
hook: PostToolUse Completed
hook: PostToolUse Completed
hook: PostToolUse Completed
hook: PostToolUse Completed
exec
/bin/zsh -lc 'git status --short --branch && git show --stat --oneline --decorate --no-renames 6e562463f' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-qc-sampling
 succeeded in 83ms:
git: warning: confstr() failed with code 5: couldn't get path of DARWIN_USER_TEMP_DIR; using /tmp instead
git: error: couldn't create cache file '/tmp/xcrun_db-MdPY7bUi' (errno=Operation not permitted)
git: warning: confstr() failed with code 5: couldn't get path of DARWIN_USER_TEMP_DIR; using /tmp instead
git: error: couldn't create cache file '/tmp/xcrun_db-FZy2ZYFA' (errno=Operation not permitted)
## feature/qc-aql-engine...origin/feature/qc-aql-engine [ahead 364]
git: warning: confstr() failed with code 5: couldn't get path of DARWIN_USER_TEMP_DIR; using /tmp instead
git: error: couldn't create cache file '/tmp/xcrun_db-LmbT9pIS' (errno=Operation not permitted)
git: warning: confstr() failed with code 5: couldn't get path of DARWIN_USER_TEMP_DIR; using /tmp instead
git: error: couldn't create cache file '/tmp/xcrun_db-jmdNpErC' (errno=Operation not permitted)
6e562463f (HEAD -> feature/qc-aql-engine) fix(api): assert the seed event actor and drop unused service imports
 .../qc/sampling-standard/sampling-standard.service.ts         |  3 +--
 .../test/qc/sampling-standard/sampling-standard.seed.test.ts  | 11 +++++++----
 2 files changed, 8 insertions(+), 6 deletions(-)

hook: PostToolUse
hook: PostToolUse Completed
hook: PreToolUse
hook: PreToolUse
hook: PreToolUse
hook: PreToolUse Completed
hook: PreToolUse Completed
hook: PreToolUse Completed
exec
/bin/zsh -lc 'cat .agents/skills/backend-code-review/references/gate-protocol.md && cat .agents/skills/backend-dev-flow/references/rules.md' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-qc-sampling
 succeeded in 0ms:
# Gate protocol (security review and code review, backend and frontend)

`backend-security-review`, `frontend-security-review`, `backend-code-review`, and
`frontend-code-review` share this protocol. Each skill keeps its own checklist and report format.

## Gate position

- Standard and Full: the gate is **fixed**. Bug: the code review gate is fixed too, unless the bug
  report records `Review: none (user decision)` (flow §7).
- Run the gate. Record the findings. Give each finding its disposition. Fix the accepted ones.
- The gate does not wait for the user. It stops only for a blocker of
  `docs/ai-development-flow.md` §5. Examples: a high finding the fix cannot close, a review cap
  reached with high or medium findings open, `BLOCKED`, or a reviewer failure twice.
- Team mode: each position self-reviews its own work first. `docs/team.md` → Review rules assigns
  the CODE reviewer and its exceptions.
- Fast tier, security review: the same checklist runs as the Fast security check (flow §2.1).
  It stops only for a high or medium finding.
- Fast tier, code review: there is no code review gate (flow §2.1). Use the skill only when the
  user asks.

## Code review: reviewer and modes

- The reviewer is the plan's `Code reviewer`, of another model family than the builder
  (`.agents/prompt-review.md`, flow §7). The loop runs until the first `APPROVED` verdict.
- A self-review never closes the gate. When you review code you wrote, say so. Be stricter.
- Modes:
  - **Pending change**: `git diff` and `git diff --staged`, or `git diff <base>...HEAD` for a branch.
  - **Files**: the files the user names, plus the module, route, and feature files they depend on.
  - **Snippet**: only the pasted code. Say which rules you could not check without context.
- A read-only cross-family reviewer runs no tool check and no security scan
  (`.agents/prompt-review.md` → reviewer prompt, item 6). The author runs them and puts the
  output in the review spec. The reviewer reads that evidence.

## Severity

- 🔴 **Critical**: a MUST or MUST NOT rule is violated, or a gate was skipped.
- 🟡 **Should fix**: a SHOULD rule without a reason comment, or a real maintenance risk.
- 🟢 **Nit**: style or naming that no rule covers.

## Report rules

- Cite the rule ID in every finding. Add the checker code when one fired (`D03 (conv:R003)`).
- Each finding has a location, a rule, a consequence, and a fix.
- Omit empty sections.
- A cross-family gate reviewer reports every finding in one reply (`.agents/prompt-review.md`).
- Backend code review outside a gate: with more than 10 findings in one section, list the first 10.
  Then write "10+".
- No findings: write "No issues found". List the rule IDs you checked and the gate status line.
- A verify report's `Lessons:` line names only lessons written during this gate run.
  `lessons-learned` → Close-out runs once per job.
- When `lessons.ts check` warns that the fold threshold is passed, add `Fold due: N active lessons`.
- In the verify report, identify the evidence you reused. Reuse follows `docs/conventions/testing-policy.md`
  → Bounded execution and verification.
- As a gate reviewer, give the verdict. The author applies the fixes.
- Backend code review outside a gate (the user asked for a review): end with "Saya terapkan
  perbaikannya?" Then wait.

## Security evidence file and scan loop

Write the review record named in `feature-execute` §4 in every run shape. A change to production
source also needs the evidence file that `bun run check:security` reads
(`scripts/check-security-quality.ts`, `EVIDENCE_ROOT`). Flow §7 owns the file name pattern.
The table gives `<track>` per side:

| Side | Source path | `<track>` value |
|---|---|---|
| Backend | `apps/api/src/` | `be` or `be-<module>` |
| Frontend | `apps/web/src/` | `fe` (one record per gate) |

The file holds these labels:

```
Scope: <apps/api or apps/web paths; frontend: apps/web/src/features/<module>, apps/web/src/app/(application)/<module>>
Skill: <backend-security-review or frontend-security-review>
Findings: <none, or a list with rule IDs; frontend: a numbered list with file:line and rule ID>
Remediation: <the fix per finding, or "none needed">
Re-review: <what was checked again after the fixes, with the scan output>
Status: PASS
```

1. Write `Status: PASS` only when no open finding remains. Each finding has a flow §7
   disposition: accepted and fixed, or rejected with evidence.
2. Commit the source and the evidence before the scan. The scan reads committed refs only (L158).
3. Inline work: run `git fetch origin main staging`.
4. Calculate the merge base of the PR base (`bun scripts/base-branch.ts`, flow §2.0.1) and `HEAD`.
5. Run `bun run check:security -- --base <merge-base> --head HEAD`.
6. If the job uses the `bug-fix` skill, also record the scan output in the bug report's
   `Security:` line.
7. If `Re-review:` already holds this PASS output, stop.
8. Otherwise put the output in `Re-review:`.
9. Commit the evidence update. Run the scan again.
10. If the scan prints the same PASS line, stop. Do not edit the evidence for an identical PASS line.
11. If it fails or differs, fix the cause. Commit the fix. Repeat from step 5.

Fast security check (flow §2.1): with no high or medium finding, continue without a stop.
Standard and Full: continue to the code review gate without a user stop.

Under the `orchestrator`:

- The worker commits the source and the evidence.
- O7 runs the scan. It records the scan output in the ledger.
- If the output differs from `Re-review:`, the orchestrator sends a fix dispatch to the
  evidence owner. The owner updates the file. The owner commits it before the scan runs again.
- The security launch of a worker ends with `Outcome: checkpoint` and fixes nothing
  (`orchestrator` O6, `orchestrator/references/worker-spec.md`). This checkpoint is a hand-back to
  the orchestrator, not a user stop.
- The continuation launch applies the accepted fixes. It runs the final track checks. It ends
  with `Outcome: succeeded`.
# Backend SOP — Rule Index

This is the binding rule catalog for `apps/api` and the wire contract in `packages/shared`.
Every rule has an ID. Skills, plans, and reviews cite the ID (for example "violates D04").

- **MUST** / **MUST NOT** — hard rule. A violation is a Critical review finding.
- **SHOULD** / **SHOULD NOT** — default. Deviate only with a code comment that gives the reason.
- **Enforced by** — `tsc` (`bun run typecheck`, strict), `conv` (`bun run check:conventions`,
  `apps/api/scripts/check-conventions.ts`), `arch` (`bun run check:arch`, `src/test/arch/`),
  `sec` (`bun run check:security`, `scripts/check-security-quality.ts`), `parity`
  (`bun scripts/check-parity.ts --strict`), `test`, `verify` (a `backend-verify` step), or
  `review` (human or agent review). Prefer rules that a tool enforces.

## Checker codes

The machine checks print their own codes. This table maps each code to the rule ID of this
catalog, so a checker message and a review finding name the same rule. In findings, write both:
`D03 (conv:R003)`.

| Checker code | Tool | Rule |
|---|---|---|
| R001 no explicit `any` | conv | G01 |
| R002 mutation handler calls `logActivity` | conv | S02 |
| R003 two or more mutations need `$transaction` | conv | D03 |
| R004 controller uses `sendSuccess`, not `c.json` | conv | H05 |
| R005 every `XSchema` has `XDTO`; a BE schema file declares no wire-named schema (`Request|Response|Query|Param<F>Schema`, which includes `RequestCreate*`/`RequestUpdate*`), no mechanical derivative, and no wire-named re-export from a module outside `@erp/shared` (old design label CS1: schema in `@erp/shared` only). The `packages/shared` R005 also fails a mechanical derivative: a `.partial()`/`.pick()`/`.omit()`/`.required()` chain on a schema name, or a `Partial<…>` type. `r005-baseline.ts` is empty since #550 and a stale entry fails (L348) | conv | H01 |
| R006 route file has a default export | conv | A01 |
| R007 single update/delete/upsert has try/catch (warn) | conv | E03 |
| R008 exported function returns `unknown` (warn) | conv | G02 |
| R009 no `z.coerce.*` (also in `packages/shared`) | conv | H02 |
| R014 (`packages/shared` only) a paged list response is `zPaginated(...)` or a derivation; a hand-written `z.object` with `items` and `total`, or a local paging helper, fails. `r014-baseline.ts` holds only the integration page envelopes; a stale entry fails (ADR 0022, L348) | conv | H01 |
| R010 raw SQL writes `NOW() AT TIME ZONE 'UTC'`; no bare `now()`, `CURRENT_TIMESTAMP`, `LOCALTIMESTAMP` (#147, `apps/api/docs/DATABASE.md` → Timestamps in raw SQL) | conv | D04 |
| R011 inside a `$transaction` callback, every `TransactionClient` argument is the callback client, and no call uses the global `prisma` | conv | D03, A05 |
| R012 a `void <call>` in production `src/**` ends in `.catch(h)` followed by zero or more `.finally(f)`, all callbacks safe, or its callee catches its own errors (`runBestEffort`) | conv | G06 |
| R013 no global `Math.round`, `Math.floor`, `Math.ceil`, `Math.trunc`, or `Number#toFixed` in `src/modules/application/`; skips `R013_EXCLUDED_SCOPES` folders and `R013_EXEMPT` `{ file, member, reason }` entries (ADR 0017) | conv | D07, S12 |
| L1, L2, L3 layer import direction | arch | A04 |
| D1 controller, route, and schema files do not import `config/prisma.ts`; forecast `internal/` files do not import the Prisma singleton | arch | A04 |
| B1 `src/lib/**` does not import `src/modules/**` | arch | A08 |
| C1, C2 no import cycles in modules / lib | arch | A03 |
| N1 approved file suffix; N2, N2b canonical layer files only in modules, no repository layer | arch | A01, A05 |
| S1 no cross-feature service import | arch | A02 |
| P1 pure calculation files import no DB, Redis, queue, HTTP, UI, service, or shared module, and read no clock | arch | A09 |
| Q1–Q4 queue files use `bullConnection`; no ioredis in queue, worker, processor files | arch | J07 |
| SEC-QC-03 legacy receipt writer only inside its service | arch | A02 |
| BSEC001 explicit `requirePerm`/`requireAnyPerm` on every application route | sec | S01 |
| BSEC002 controller reads `c.req.json()` | sec | H02 |
| BSEC003 `$queryRawUnsafe`/`$executeRawUnsafe` or untagged raw SQL | sec | D04 |
| BSEC004 credential or token field in a schema | sec | H04 |
| BSEC005 worker does not validate `job.data` | sec | J06 |
| enum-parity, module-parity | parity | D06, H07 |

Read the detail file for the reasons, examples, and the correct pattern.

## G — TypeScript code (detail: `rules/typescript-code.md`)

| ID | Rule | Enforced by |
|---|---|---|
| G01 | MUST NOT use explicit `any`, `as any`, `Record<string, any>`, or bare `Function` in `src/modules/**` and `src/lib/**` | conv (R001) + tsc |
| G02 | MUST NOT use lazy `unknown`: `unknown` only for `JSON.parse`, `catch`, and raw rows that a zod schema narrows; exported functions return a specific DTO, never `unknown` | conv (R008, warn) + review |
| G03 | MUST NOT use `console.*` in production source; log with `logger` (`src/lib/logger.ts`, winston) | review |
| G04 | MUST NOT force a type with `as unknown as X` in `src/modules/**`; put an unavoidable cast in a `src/lib/` helper with a reason comment (`csvResponse` is the pattern) | review |
| G05 | MUST NOT silence the type checker: no `@ts-ignore`, no `@ts-expect-error` without a reason, never relax `strict`, `noUncheckedIndexedAccess`, or `useUnknownInCatchVariables` | tsc + review |
| G06 | MUST NOT leave a floating promise. `await` it, or write `void` with a comment when the callee catches its own errors (best-effort enqueue, L284) | machine (R012) + review |
| G07 | SHOULD NOT use the non-null assertion `!` to hide a missing value; narrow, or throw `NotFoundError` | review |
| G08 | MUST import local files with the `.js` extension (`module: nodenext`) and type-only symbols with `import type` | tsc + review |
| G09 | MUST NOT use boolean parameters for behavior switches; use a string-literal union or an options object | review |
| G10 | MUST NOT add barrel files (`index.ts` re-export) inside a module; import from the defining file | arch (purchase contract boundary) + review |
| G11 | SHOULD keep functions at ≤ 50 lines and ≤ 4 positional parameters; split, or pass an object | review |
| G12 | MUST make illegal states unrepresentable: Prisma `enum` + `@erp/shared/enums` array + `z.enum`, discriminated unions for variants; never free-text status | parity + review |
| G13 | MUST pass `bun run typecheck` (`tsc --noEmit`, strict) with no new error | verify |
| G14 | MUST write comments in English that explain **why**; a JSDoc line on every exported service function that throws a business error | review |
| G15 | MUST add a package only to the workspace that uses it (`bun add` in `apps/api` or `packages/shared`), commit `bun.lock`, and give the reason in the PR | verify (`bun run check:audit`) + review |

## C — Async and concurrency (detail: `rules/typescript-code.md`)

| ID | Rule | Enforced by |
|---|---|---|
| C01 | MUST NOT block the event loop in a request: no sync file IO, no unbounded CPU work (large XLSX, image resize) in the API; move it to a worker | review |
| C02 | MUST NOT keep request state in module-level variables; module scope holds only lazy singletons (a BullMQ `Queue`, a client) | review |
| C03 | MUST NOT fire-and-forget work that must succeed; `void` is allowed only for a best-effort mirror that has a recovery path (sheet sync) | review |
| C04 | MUST set a timeout on every outbound network call (`AbortSignal.timeout`, client option) | review |
| C05 | MUST bound parallel work: no `Promise.all` over an unbounded array; chunk it (for example 1,000 ids per batch); set worker `concurrency` explicitly | review |

## A — Architecture (detail: `rules/architecture.md`)

| ID | Rule | Enforced by |
|---|---|---|
| A01 | MUST follow the module layout: `<feature>.{schema,service,controller,route}.ts`, approved suffixes only, route file `export default` | arch (N1, N2) + conv (R006) |
| A02 | MUST NOT import another top-level feature from a service; share through `src/lib/` or `@erp/shared` | arch (S1) + review |
| A03 | MUST keep imports acyclic in `src/modules/**` and `src/lib/**` | arch (C1, C2) |
| A04 | MUST keep layers: route → controller → service → schema; in a feature module only the service imports `config/prisma` (`src/lib/` primitives, workers, and bulk upserts may); a service never imports `hono` | arch (L1–L3, D1) + review |
| A05 | MUST keep data access in the service (functional exports, no repository layer); a function that may join a caller's transaction takes `db: Prisma.TransactionClient = prisma` | arch (N2b) + conv (R011) + review |
| A06 | MUST create singletons only in `src/config/` (`prisma`, `redisClient`, `bullConnection`, `env`) and mount routes only in the parent route; no DI container, no second `PrismaClient` | review |
| A07 | MUST NOT create a class or interface with one implementation, or a static-class service; external IO stays in a small `src/lib/` module that tests can `spyOn` | review |
| A08 | MUST keep `src/lib/**` business-agnostic: it never imports `src/modules/**` | arch (B1) |
| A09 | MUST keep the pure calculation files (`*.calc.utils.ts` and the P1 list) free of I/O imports and clock reads; pass dates and values as arguments | arch (P1) |

## E — Errors (detail: `rules/architecture.md`)

| ID | Rule | Enforced by |
|---|---|---|
| E01 | MUST throw `AppError` subclasses from `src/lib/errors.ts` with a stable `UPPER_SNAKE` `code` for every client-visible failure; only `errorHandler` renders | review |
| E02 | MUST NOT catch a Prisma error and rethrow every code as one business error; map only the codes you expect and rethrow the rest | review |
| E03 | MUST map constraint violations (P2002 unique, P2025 not found, P2003 foreign key) to business errors through `src/lib/prisma-errors.ts`; never pre-check with a read (TOCTOU) | conv (R007, warn) + test |
| E04 | MUST NOT return internal error text to the client and MUST NOT throw a 500 by hand; `errorHandler` logs once and returns a generic message | review |
| E05 | MUST NOT throw a plain `Error` for a client-visible case in a service; plain `Error` only in bootstrap and workers | review |

## D — Data, Prisma, and SQL (detail: `rules/data.md`)

| ID | Rule | Enforced by |
|---|---|---|
| D01 | MUST create migrations with `prisma migrate dev`, one logical change each; MUST NOT edit an applied or merged migration; a fix is a new migration | verify (`migrate status`) + review |
| D02 | MUST index every FK and every column used in `where`/`orderBy`/join of a frequent query (`@@index`, `@unique`, GIN trigram for `contains`) | review |
| D03 | MUST wrap two or more writes that belong together in one `prisma.$transaction(async (tx) => …)`, and pass `tx` to every helper it calls | conv (R003, R011) + review |
| D04 | MUST write raw SQL only as tagged templates (`$queryRaw\`…\``, `Prisma.sql`, `Prisma.join`); never `$queryRawUnsafe`/`$executeRawUnsafe`; `Prisma.raw` only for code constants | sec (BSEC003) + review |
| D05 | MUST take dynamic sort columns from a `z.enum` whitelist in `@erp/shared` and map them in code, never from raw input | review |
| D06 | MUST keep the Prisma schema valid and the client generated, and keep Prisma enums equal to `@erp/shared/enums` | verify (`prisma validate`, `parity`) |
| D07 | MUST store money and rates as `Decimal` (`@db.Decimal(p,s)`), fractional quantities as `Decimal` (whole-unit FG stock is `Int`), calendar dates as `@db.Date`, and never do float arithmetic or float rounding on them: round with `Prisma.Decimal` (`round2`, `roundUnitPrice`). Exception: percentages, ratios, and whole-unit FG counts of approved planning formulas (forecast formulas, recipe BOM, outlet safety stock, `ss_ratio`, edar and acuan, sales analytics, prodev recommendation) may round in float (ADR 0016). Compare a `Decimal` with the safe-integer bound before you call `toNumber()` (L373) | machine (R013: `Math.*` rounding and `Number#toFixed` in `src/modules/application/` except `forecast/` and `prodev/`; ADR 0017) + review (the excluded folders, `src/lib/`, and float arithmetic without a rounding call such as `Number(decimal) * rate`) |
| D08 | MUST update counters and stock atomically (`{ increment }`/`{ decrement }` with a `where` guard, or a single SQL statement), never read-modify-write | test + review |
| D09 | MUST NOT run a query inside a loop over rows (N+1); batch with `include`, `in`, `Prisma.join`, or `unnest`. Never loop a per-row database helper in a bulk writer (L145) | review |
| D10 | MUST paginate lists with `GetPagination(page, take)`, a hard `take` maximum in the Query schema, the list window `withListWindow` (`page × take` ≤ 10,000, ADR 0013), a stable tie-break order, and `PaginatedResponse<T, Q>` | review + test (`list-window.gate.test.ts`) |
| D11 | MUST choose the delete strategy per table: never (posted records), hard, soft (`deleted_at` + trash, restore, clean trash), or status (suspend). A NEW soft-delete table MUST also have a partial index on active rows (`WHERE deleted_at IS NULL`) and a retention job: archive unreferenced rows to `<table>_archive` after 90 days, hard-delete archive rows after 365 days | review + test |
| D12 | MUST write a state transition as one conditional write (`updateMany` with the expected status or `version`, then check `count`) or as a locked check-then-act (D14); wrong state → 409; stale `expected_version` → 409 `STALE_VERSION` | test (T07) + review |
| D13 | MUST back every business invariant with a database constraint as well as the service check: `@unique`/`@@unique`, partial unique (`where: raw(...)`), named `CHECK` in the migration SQL | test (T07) + review |
| D14 | MUST do check-then-act in one transaction with the row locked (`SELECT … FOR UPDATE` through `tx.$queryRaw`) or a transaction-scoped advisory lock; take locks in the documented fixed order | test (T07) + review |

## H — HTTP and API contract (detail: `rules/api.md`)

| ID | Rule | Enforced by |
|---|---|---|
| H01 | MUST define every wire schema in `packages/shared/src/<path>/<feature>.schema.ts` as base pairs (`Request/Response/Query/Param<F>Schema` + DTO); the BE `<feature>.schema.ts` only re-exports; no mechanical derivative (an export that is only `.partial()`/`.pick()`/`.omit()`/`.required()` of another schema, or a named `Partial<…>` DTO); a paged list schema is `zPaginated(...)` (R014); a `Request<F><Action>Schema` only for a real shape difference (create-only field, required `version`, different default or refine; L155); enum subsets with `.extract()` | conv (R005 in BE and shared schema files; R014 in shared; `check-parity` enum-inline) + review of the shape difference |
| H02 | MUST accept JSON bodies only through `validate("json", Schema)` and read them with `getValidated`; never `c.req.json()`; strict types, no `z.coerce.*` | conv (R009) + sec (BSEC002) |
| H03 | MUST take path and query input only through `validate("param"\|"query", Schema)` with `zQueryNumber`/`zQueryBool`; never read `c.req.param()`/`c.req.query()` raw | review |
| H04 | MUST return DTOs mapped from rows (`mapResponse`), never a raw Prisma row; no credential or token field in a response schema | sec (BSEC004) + review |
| H05 | MUST return through `sendSuccess(c, data, status)` or `csvResponse`; status codes: 200 read/update, 201 create, 202 job enqueued, 4xx from `AppError` | conv (R004) + test |
| H06 | MUST NOT make a breaking contract change without telling the user and updating `apps/web` in the same change. Never add a key to a `.strict()` response schema a deployed client parses; add the data in a new field elsewhere (L034) | verify (`web` typecheck) |
| H07 | MUST commit the migration (when the schema changes), shared schemas, enums, and permission keys as the contract lock before consumers start; register a route only with its real handler; enum parity green at the lock, module parity (`--strict`) green after the `be` track merges | parity + review |

## S — Security (detail: `rules/security.md`)

| ID | Rule | Enforced by |
|---|---|---|
| S01 | MUST put `requirePerm(key)` (or `requireAnyPerm`) on every application route, before `validate` and the handler; no route relies on a parent router. Two exceptions, authenticated-only (`me/`) and global lookup read: `rules/security.md` → S01 | sec (BSEC001) + test (T02) + review |
| S02 | MUST write the activity log on every mutating handler after the service succeeds (`logActivity`); a document with history also writes its change row in the same transaction | conv (R002) + test |
| S03 | MUST NOT log secrets, tokens, or passwords; a body field that holds a secret MUST have a name with a `SENSITIVE_WORDS` word, within the depth `serializeLogValue` inspects; otherwise its route MUST be in `OMIT_BODY` | review |
| S04 | MUST read secrets from `src/config/env.ts` (envalid) only; never commit `.env*` files with values | review |
| S05 | MUST check row ownership or scope in the service when a permission alone is not enough (IDOR); out of scope → 404 | test + review |
| S06 | MUST set `bodyLimit` on every route that accepts a large body, and check upload size before parsing | review |
| S07 | MUST keep CORS on the `CORS_ORIGINS` list outside development; never reflect any origin in production | review |
| S08 | MUST pass `bun install --frozen-lockfile` and `bun run check:audit` when dependencies change | verify + CI |
| S09 | Tenant isolation: ERP has no tenant (`AGENTS.md` → Open decisions); MUST NOT claim isolation between organizations; scope rules use S05 | review |
| S10 | MUST compute authority and money fields on the server: prices, totals, status, document numbers, actor (`created_by`, `updated_by`), and timestamps; request schemas carry ids, quantities, and user text | test + review |
| S11 | MUST require an `idempotency_key` (UUID) on every request that posts stock, money, or a document; store scope + key + `request_hash` with a unique constraint in the same transaction as the effect; replay → first result; other payload → 409 `IDEMPOTENCY_CONFLICT` | test (T08) + review |
| S12 | MUST enforce money and quantity invariants: positive amounts unless zero is valid, `CHECK` constraints, `Decimal` arithmetic, no float | test + review + machine (R013 for float rounding in application modules) |
| S13 | MUST NOT update or delete a posted stock movement, condition document, or financial record; a correction is a reversal or correction row that references the original | test + review |
| S14 | MUST guard sensitive actions with separation of duties: a dedicated permission key, a required reason, a before/after history row; an actor cannot decide their own document, manage their own account, or grant a permission they do not hold | test + review |
| S15 | MUST rate limit abuse-prone endpoints (login, refresh, integration, export, message send) per account and per IP | test + review |
| S16 | MUST verify every inbound external callback (signature, timestamp, unique event id, provider re-read); ERP has no inbound webhook today | review |
| S17 | MUST NOT add an update or delete path to a domain history table (`*_changes`, `qc_audit_events`); the activity log is operational and can be cleaned, so it is not the legal audit | review |
| S18 | MUST protect exports: read or `*:export` permission, `REPORT_MAX_ROWS` cap checked with `count()` before rendering, formula-injection escaping, and an activity log for report exports | test + review |
| S19 | MUST validate uploads: size limit, type by magic bytes (`src/lib/document-file.ts`) or a MIME allowlist for CSV, random storage keys (`generateKey`), and presigned URLs for download | test + review |
| S20 | MUST keep each identity on its own route group: `/api/app/*` accepts only a PASETO access token, `/api/integration/v1/*` only an integration API key, `/api/auth/refresh` only a refresh token. A credential of another kind → 401. Never read the identity or role from a path, header, or body field (OWASP API5) | test (cross-identity 401 per group) + review |
| S21 | MUST NOT fetch a URL that a user, a setting, or a job payload supplies unless it passes a host and scheme allowlist, with private, loopback, link-local, and metadata addresses blocked on the resolved address (`checkDeliveryHost`), a connection to that checked address (`pinnedRequestOptions`), and no redirect (SSRF, OWASP API7). Example of a per-client URL: the OIDC back-channel logout URI (`checkDeliveryHost`). The S3 endpoint is deployment config | test + review |
| S22 | MUST bound the cost of every request: a database `statement_timeout` and pool connection timeout (gap: none today), the 60 s Hono `timeout` in `src/app.ts`, a hard `take` maximum (D10), `bodyLimit` on large bodies (S06), `.max()` on every array and string in the shared request schema, and an index for every free-text search (OWASP API4) | review + test (limits) |
| S23 | MUST treat third-party responses (BI exchange-rate, Google Sheets) as untrusted input: parse and validate the shape, set a timeout (C04) and a body size cap, and re-check any value that changes money or status before it is stored (OWASP API10) | review |
| S24 | MUST keep the deployed surface known: no debug, test, or documentation route in production without `authenticate` and a permission; the public routes stay `/health`, `modules/auth/`, and the OIDC provider (`/api/oidc`); every integration route is in `docs/integration/openapi.v1.json` (OWASP API9) | review + test (`openapi.test.ts`) |
| S25 | MUST store credentials safely: passwords with argon2id (`src/lib/password.ts`); integration keys as a SHA-256 hash of a 256-bit secret; refresh tokens rotate per use and stay revocable in `refresh_tokens`; a password reset, password change, or role change revokes the account's refresh tokens (OWASP API2) | test + review |
| S26 | MUST NOT write user input into a log message string, a header, or a redirect target unescaped: user values go into winston metadata fields (production logs are JSON), header values carry no CR or LF, and redirects go only to a fixed or allowlisted target | review |

OWASP Top 10:2025 and API Top 10:2023 map to these rules in `rules/owasp.md`; every security review reports each item.

## J — Background jobs (detail: `rules/jobs.md`)

| ID | Rule | Enforced by |
|---|---|---|
| J01 | MUST run job processors in the worker process (`src/worker.ts`), never in the API process; the API only enqueues | review |
| J02 | MUST enqueue a job that follows a DB change only after the commit; ERP has no transactional outbox, so a job that must never be lost is an open decision | review |
| J03 | MUST make every processor idempotent and give every job a deterministic `jobId` (import id, `${action}-${slug}`, fixed id for a singleton job) | test + review |
| J04 | MUST put only ids, mode, and the actor email in a payload; bulk data stays in the Redis import cache or Postgres; no secrets | review |
| J05 | MUST let BullMQ own the retry (`attempts` + exponential `backoff`); record a final failure where users need it | review |
| J06 | MUST keep processors thin: `Schema.parse(job.data)`, one service call, progress updates | sec (BSEC005) + review |
| J07 | MUST name queues in `QUEUES` (`src/config/queue.ts`), create queues with `bullConnection`, and never import ioredis in queue, worker, or processor files | arch (Q1–Q4) |
| J08 | MUST run the production queue Redis with `maxmemory-policy noeviction` and persistence; tests use their own `REDIS_DB` | review (ops) |
| J09 | MUST register cron work as a BullMQ repeatable job with a fixed `jobId` and an explicit `tz` | review |
| J10 | MUST store progress and results that users need after the job retention window in Postgres, not only in BullMQ job state | review |

## T — Tests (detail: `rules/testing.md`)

| ID | Rule | Enforced by |
|---|---|---|
| T01 | MUST test every exported service function: success plus every business error it can throw (`statusCode` and `code`) | review |
| T02 | MUST have at least one route test per endpoint through `app.request()`; protected endpoints also test 401 and, when they check a permission, 403. An authenticated-only route (S01 exception) tests 401 and own-row scope, and has no 403 test. A global lookup read (S01 exception) tests 401 and 200 for a token without a permission, and has no 403 test | review |
| T03 | MUST start a bug fix with a test that fails for the bug | review |
| T04 | MUST use the real test Postgres and Redis (`src/test/preload.ts`); MUST NOT mock Prisma; `spyOn` only external IO | review |
| T05 | MUST NOT use `.skip`, `.only`, `.todo`, delete assertions, or loosen a gate to make it pass | review |
| T06 | MUST name tests as behavior sentences and keep them independent: unique fixture prefix, scoped cleanup | review |
| T07 | MUST test concurrency for every function that moves stock or money or changes a status: N parallel calls with `Promise.all`, or a deterministic race that holds the row lock; assert the invariant | review |
| T08 | MUST test idempotency for every S11 endpoint: replay → one effect and `replayed: true`; other payload → 409; parallel identical calls → one effect; key scoped per actor | review |
| T09 | SHOULD prove list and detail endpoints have no N+1; ERP has no statement-count helper yet, so review D09 by hand and record the gap | review |
| T10 | Tenant isolation tests: not applicable (S09); test scope rules (S05) instead | review |
| T11 | MUST turn each row of the module's abuse-case table (`docs/modules/<module>/README.md`) into a test | review |
| T12 | MUST NOT run k6 or other load tests without the user's explicit yes; the repo has no k6 runner | review |
| T13 | MUST take golden fixture values from the business rule by hand, with the approver, date, and change reason per case; never delete a case (ADR 0019) | machine: `golden-fixtures.arch.test.ts`, `bun run check:golden`, CI label `golden-fixture-approved` |

exec
/bin/zsh -lc "nl -ba apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts | sed -n '195,280p'; nl -ba apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts | sed -n '1,48p'" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-qc-sampling
 succeeded in 0ms:
   195	    };
   196	    await holder.query(sql`BEGIN`);
   197	    await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);
   198	    try {
   199	        return await scenario(track);
   200	    } finally {
   201	        await holder.query(sql`ROLLBACK`);
   202	        await Promise.all(pending);
   203	    }
   204	}
   205	
   206	const createDraft = () => service.create({ idempotency_key: crypto.randomUUID() }, MANAGER);
   207	
   208	// ─── T37.1 to T37.4: start states ────────────────────────────────────────────
   209	
   210	/** The actor and scope of a seed event (data.md → Seed). */
   211	const SEED_EVENT_ACTOR = { actor_id: "seed", actor_email: HEADER.actor_email, idempotency_scope: "QC_SAMPLING_STANDARD_SEED:seed" };
   212	
   213	describe("T37.1 empty table (BR15, data.md → Seed)", () => {
   214	    test("T37.1 an empty table: the step publishes version 1 and answers its slug", async () => {
   215	        expect(await storedStandards()).toEqual([]);
   216	
   217	        const result = await publishFirstSamplingStandard(prisma, HEADER);
   218	
   219	        const standards = await storedStandards();
   220	        expect(standards).toHaveLength(1);
   221	        expect(result).toEqual({ outcome: "PUBLISHED", slug: standards[0]!.slug });
   222	        expect(standards[0]).toMatchObject({
   223	            status: "PUBLISHED",
   224	            version_number: 1,
   225	            created_by: HEADER.actor_email,
   226	            published_by: HEADER.actor_email,
   227	            has_published_at: true,
   228	        });
   229	    });
   230	
   231	    test("T37.1 version 1 holds the given header with its past effective date, and the basis, AQL, and notes of the template", async () => {
   232	        expect(HEADER.effective_from < jakartaToday()).toBe(true);
   233	
   234	        await publishFirstSamplingStandard(prisma, HEADER);
   235	
   236	        const [standard] = await storedStandards();
   237	        expect(settingsOf(standard!)).toEqual(SEEDED_SETTINGS);
   238	        expect(standard!.effective_from).toBe(HEADER.effective_from);
   239	    });
   240	
   241	    test("T37.1 version 1 holds the 15 ranges of the template", async () => {
   242	        await publishFirstSamplingStandard(prisma, HEADER);
   243	
   244	        const [standard] = await storedStandards();
   245	        const matrix = await storedMatrix(standard!.id);
   246	        expect(matrix).toHaveLength(15);
   247	        expect(boundsOf(matrix)).toEqual(boundsOf(templateRanges()));
   248	    });
   249	
   250	    test("T37.1 version 1 holds the 105 cells of the template", async () => {
   251	        await publishFirstSamplingStandard(prisma, HEADER);
   252	
   253	        const [standard] = await storedStandards();
   254	        const cells = cellsOf(await storedMatrix(standard!.id));
   255	        expect(cells).toHaveLength(105);
   256	        expect(cells).toEqual(cellsOf(templateRanges()));
   257	    });
   258	
   259	    test("T43.2 the step writes the events CREATED and PUBLISHED of version 1 with the seed actor (S14)", async () => {
   260	        const result = await publishFirstSamplingStandard(prisma, HEADER);
   261	
   262	        expect(await eventCount()).toBe(2);
   263	        const { rows } = await observer.query<{ event_type: string; standard_slug: string; actor_id: string; actor_email: string; idempotency_scope: string; status: string; version_number: number | null }>(sql`
   264	            SELECT e."event_type"::text AS "event_type", e."standard_slug", e."actor_id", e."actor_email", e."idempotency_scope",
   265	                   e."result"->>'status' AS "status", (e."result"->>'version_number')::int AS "version_number"
   266	              FROM "qc_sampling_standard_events" e ORDER BY e."created_at", e."event_type"`);
   267	        const slug = result.outcome === "PUBLISHED" ? result.slug : "";
   268	        expect(rows).toEqual([
   269	            { event_type: "CREATED", standard_slug: slug, ...SEED_EVENT_ACTOR, status: "DRAFT", version_number: null },
   270	            { event_type: "PUBLISHED", standard_slug: slug, ...SEED_EVENT_ACTOR, status: "PUBLISHED", version_number: 1 },
   271	        ]);
   272	    });
   273	});
   274	
   275	describe("T43.1 the development seed runs the step only on opt-in (AGENTS.md → Project)", () => {
   276	    test("T43.1 without SEED_QC_SAMPLING_STANDARD=1 the seed answers SKIPPED and writes no row", async () => {
   277	        const before = await samplingState(observer);
   278	
   279	        for (const flag of [undefined, "", "0", "true"]) {
   280	            expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: flag })).toBe("SKIPPED");
     1	import { QCInspectionLevel as INSPECTION_LEVELS } from "@erp/shared/enums";
     2	import { Prisma, type QCSamplingStandardStatus } from "@prisma/client";
     3	import prisma from "../../../../config/prisma.js";
     4	import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
     5	import { isPrismaCheckViolationOn, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
     6	import { GetPagination } from "../../../../lib/utils/pagination.js";
     7	import type { PaginatedResponse } from "../../../../types/index.js";
     8	import {
     9	    dateOnly,
    10	    idempotencyConflict,
    11	    jakartaToday,
    12	    qcRequestHash,
    13	    qcScope,
    14	    staleVersion,
    15	    type QCActor,
    16	    type QCClient,
    17	    type QCIdempotency,
    18	} from "../internal/qc.shared.js";
    19	import {
    20	    businessDateValue,
    21	    findActiveSamplingStandardId,
    22	    insertSamplingMatrix,
    23	    loadStandard,
    24	    readActiveSamplingStandard,
    25	    samplingStandardInclude,
    26	    toDetail,
    27	    toListItem,
    28	    writeEvent,
    29	    type SamplingStandardRow,
    30	} from "../internal/sampling-standard.shared.js";
    31	import { SAMPLING_TEMPLATE } from "../internal/sampling-template.shared.js";
    32	import {
    33	    QC_SAMPLING_MAX_RANGES,
    34	    ResponseQCSamplingStandardSchema,
    35	    type QueryQCSamplingStandardDeleteDTO,
    36	    type QueryQCSamplingStandardDTO,
    37	    type RequestQCSamplingStandardCreateDTO,
    38	    type RequestQCSamplingStandardPublishDTO,
    39	    type RequestQCSamplingStandardSaveDTO,
    40	    type ResponseQCSamplingStandardDTO,
    41	    type ResponseQCSamplingStandardListItemDTO,
    42	} from "./sampling-standard.schema.js";
    43	
    44	// QC sampling standard: versions of the AQL matrix (docs/modules/qc/sampling-standard/). A draft is created, saved
    45	// whole, deleted, and published here. Lock order of each write (flow.md → Status lifecycle, D14): the advisory lock
    46	// of the idempotency key, then the replay read, then the table lock (create) or the standard row lock (save, publish,
    47	// delete), then the standard row, the ranges, and the cells. Each write is one READ COMMITTED transaction: the
    48	// database guards refuse another isolation level (data.md → Data rules). Each read is one read-only REPEATABLE READ

hook: PostToolUse
hook: PostToolUse
exec
/bin/zsh -lc 'rg -n "publishFirstSamplingStandard|QC_SAMPLING_STANDARD_SEED|seed" apps/api/src/modules/application/qc apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts docs/modules/qc/sampling-standard' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-qc-sampling
 succeeded in 0ms:
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:6:    publishFirstSamplingStandard,
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:8:} from "../../../modules/application/qc/internal/sampling-standard-seed.shared.js";
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:11:import { seedQcSamplingStandard } from "../../../../prisma/seed-data/qc-sampling-standard.js";
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:27:// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:28:// Cases T37.1 to T37.7 of docs/plans/2026-12-04-qc-sampling-standard.md: the first version step of the seed (BR15,
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:48:    actor_email: "qc-sampling-seed@test.local",
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:185: * The holder takes the table lock of the seed and of the create. `scenario` starts the runs through `track` and waits
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:210:/** The actor and scope of a seed event (data.md → Seed). */
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:211:const SEED_EVENT_ACTOR = { actor_id: "seed", actor_email: HEADER.actor_email, idempotency_scope: "QC_SAMPLING_STANDARD_SEED:seed" };
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:217:        const result = await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:234:        await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:242:        await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:251:        await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:259:    test("T43.2 the step writes the events CREATED and PUBLISHED of version 1 with the seed actor (S14)", async () => {
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:260:        const result = await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:275:describe("T43.1 the development seed runs the step only on opt-in (AGENTS.md → Project)", () => {
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:276:    test("T43.1 without SEED_QC_SAMPLING_STANDARD=1 the seed answers SKIPPED and writes no row", async () => {
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:280:            expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: flag })).toBe("SKIPPED");
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:286:    test("T43.1 with SEED_QC_SAMPLING_STANDARD=1 the seed publishes version 1, and a second run changes nothing", async () => {
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:287:        expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: "1" })).toBe("PUBLISHED");
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:290:        expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: "1" })).toBe("VERSION_EXISTS");
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:299:        const first = await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:302:        const second = await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:318:        const result = await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:327:        await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:346:            const result = await publishFirstSamplingStandard(prisma, HEADER);
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:358:        const runs = [track(publishFirstSamplingStandard(prisma, HEADER)), track(publishFirstSamplingStandard(prisma, HEADER))] as const;
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:389:        const stepping = track(publishFirstSamplingStandard(prisma, HEADER));
apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:420:        const stepping = track(publishFirstSamplingStandard(prisma, HEADER));
docs/modules/qc/sampling-standard/README.md:22:  through a seed; the screen to edit it was never built (`iqc-mandalika/docs/07-akun-peran-master.md:85-96`).
docs/modules/qc/sampling-standard/README.md:54:- Exists: the unit is free text of the `units` master. The seed writes `PCS`
docs/modules/qc/sampling-standard/README.md:55:  (`apps/api/prisma/seed-data/rm.json:35`). A production copy (dump 2026-12-02) writes `Pcs`: 428 RM
docs/modules/qc/sampling-standard/README.md:95:  sampling table, or a role seed named Kepala QC (roles are table-driven).
docs/modules/qc/sampling-standard/README.md:136:- The built-in template of 105 cells, and the development seed of IK.QC.01.01 Rev 00.
docs/modules/qc/sampling-standard/README.md:163:| BR15 | The product holds one built-in template: the 105 cells of IK.QC.01.01 Rev 00 (ISO 2859-1:1999, AQL 4.0, levels S1–III), without a document code or a revision. The first draft of a deployment starts from it. Kepala QC fills the document fields and publishes version 1. The development seed publishes IK.QC.01.01 Rev 00 as version 1 (Level III, full-inspection limit 3, effective 2026-07-13) | user 2026-12-04 (second answer); `sampling.fixtures.ts:27-58` | service, seed | implemented |
docs/modules/qc/sampling-standard/README.md:247:| One-time script at deploy | Data in `prisma/seed-data/`, one runbook step | The step can be forgotten. `prisma/seed.ts` itself rewrites accounts and passwords (`apps/api/src/lib/seed-guard.ts:1-6`), so it is not a production step | yes |
docs/modules/qc/sampling-standard/README.md:260:| D14 | Each standard write takes its key lock first. A create then takes the table lock; a save, a publish, and a delete then take the standard row lock. Publish checks BR5 and the date under that lock. A matrix trigger locks the parent `FOR SHARE NOWAIT` before it reads its status; an insert or an update needs a visible `DRAFT` parent. The guards refuse an isolation level that is not `read committed`. The seed and the create take one table lock | AB2, AB8, AB10 |
docs/modules/qc/sampling-standard/README.md:306:- Q: Source of version 1? → A: seed IK Rev 00, published (user)
docs/modules/qc/sampling-standard/README.md:320:- ASSUMPTION: the effective date of a version at publish is today or later (Asia/Jakarta); the seed of version 1 is the exception `[Guessing]`
docs/modules/qc/sampling-standard/README.md:326:- Q (design): How does version 1 reach production? → A: a built-in template; Kepala QC fills the document fields and publishes version 1; development and staging get IK Rev 00 from the seed (user). This replaces the answer "seed IK Rev 00, published" for production
docs/modules/qc/sampling-standard/README.md:354:- ASSUMPTION: the development seed does nothing when any version exists, a draft too (`data.md` → Seed)
docs/modules/qc/sampling-standard/README.md:381:- `ASSUMPTION`: the first version step of the seed writes no event row (plan note N6). An event
docs/modules/qc/sampling-standard/README.md:382:  needs an idempotency key, and the seed has none.
docs/modules/qc/sampling-standard/data.md:252:- Seed (BR15): `apps/api/prisma/seed.ts` is the development seed; it also writes a developer
docs/modules/qc/sampling-standard/data.md:255:  Without the flag the seed prints the skip and writes no row. A staging database gets version 1
docs/modules/qc/sampling-standard/data.md:256:  when its operator runs the seed with the flag. Production publishes version 1 by hand.
docs/modules/qc/sampling-standard/data.md:257:- The seed writes the events `CREATED` and `PUBLISHED` of version 1 in its transaction, as the
docs/modules/qc/sampling-standard/data.md:258:  service does (S14). Actor id `seed`, the email of the seed actor, scope
docs/modules/qc/sampling-standard/data.md:259:  `QC_SAMPLING_STANDARD_SEED:seed`, a new key for each event, and the hash of the header.
docs/modules/qc/sampling-standard/data.md:260:- The seed works in one `READ COMMITTED` transaction. It first locks `qc_sampling_standards` in
docs/modules/qc/sampling-standard/data.md:263:  and a plan insert do not wait. Then the seed follows the table below.
docs/modules/qc/sampling-standard/data.md:265:  (`flow.md`). So the choice of that source runs apart from the seed and from every change of a
docs/modules/qc/sampling-standard/data.md:268:- The seed uses the database transition, not the API: insert the draft, insert the matrix, then
docs/modules/qc/sampling-standard/data.md:273:| Database before the seed | Result of the seed |
docs/modules/qc/sampling-standard/data.md:278:| Two seeds in parallel | The second waits for the table lock, then finds version 1. One version 1 exists |
docs/modules/qc/sampling-standard/data.md:279:| "Buat Versi Baru" first, then the seed | The seed finds the draft: no change |
docs/modules/qc/sampling-standard/data.md:280:| The seed first, then "Buat Versi Baru" | The create waits, then copies version 1 |
apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:276:            // from the seed and from every change of a standard row.
apps/api/src/modules/application/qc/internal/sampling-standard.shared.ts:13:// value are here too: the service and the seed step both write a version (A02, AGENTS.md → Coding guidelines 3).
apps/api/src/modules/application/qc/internal/sampling-standard.shared.ts:145:// The service and the seed step both answer a version and write its event row (A02, AGENTS.md → Coding guidelines 3).
apps/api/src/modules/application/qc/internal/sampling-standard.shared.ts:194:    /** The account of the write; the seed step passes its seed actor. */
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:7:// The first version step of the sampling standard (BR15, data.md → Seed, plan N6). The development seed calls it with
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:11:// rule "effective date today or later" does not: a seed can hold a version that was in force before the ERP held it.
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:13:// record (S14; plan T43). Each event gets a new key in the seed scope: nobody sends the seed again with a key.
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:26:    /** The email of the actor of the seed: `created_by` and `published_by`. */
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:39:/** The actor id of the seed events: the seed runs outside an account session. */
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:40:export const SAMPLING_STANDARD_SEED_ACTOR_ID = "seed";
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:42:/** An idempotency record of one seed event: the seed scope, a new key, and the hash of the header. */
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:43:const seedIdempotency = (header: FirstSamplingStandardHeader) => ({
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:44:    scope: qcScope("QC_SAMPLING_STANDARD_SEED", SAMPLING_STANDARD_SEED_ACTOR_ID),
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:53:export async function publishFirstSamplingStandard(db: SamplingStandardSeedDb, header: FirstSamplingStandardHeader): Promise<FirstSamplingStandardResult> {
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:56:        // of a standard and a second seed until the commit, so the check below stays true.
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:79:        await writeEvent(tx, { event_type: "CREATED", standard: draft, actor, idempotency: seedIdempotency(header), after: created, result: created });
apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:93:            event_type: "PUBLISHED", standard: draft, actor, idempotency: seedIdempotency(header), before: created, after: published, result: published,

hook: PostToolUse
hook: PostToolUse Completed
hook: PostToolUse Completed
hook: PostToolUse Completed
codex

## Slice 4

Verdict: REVISE  
Summary: [Certain] Kasus opt-in dan skip membandingkan seluruh state, termasuk event, sehingga perubahan tak sengaja dapat terdeteksi. Namun, T43.2 belum membuktikan bahwa event memakai ID aktor seed yang didokumentasikan.

Findings:
- id: F1
  severity: medium
  rule: S14
  path: apps/api/src/test/qc/sampling-standard/sampling-standard.seed.test.ts:260
  evidence: Query dan ekspektasi hanya memeriksa `actor_email` pada baris 260–267. Dokumentasi menetapkan actor ID `seed` dan email seed pada [data.md:257–259](docs/modules/qc/sampling-standard/data.md:257). Implementasi yang menulis ID aktor lain masih dapat lolos dari T43.2.
  fix: Sertakan `actor_id` dalam query dan tegaskan nilainya `seed` untuk kedua event.

Coverage: Membaca diff slice 4, konteks penuh tes seed, implementasi seed, fixture `samplingState`, bagian Seed di dokumentasi, baris T41–T45 pada plan, serta aturan `backend-testing` dan katalog backend.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; temuan dibatasi pada bukti lokal yang tersedia.

hook: PostToolUse
hook: PostToolUse Completed
hook: PostToolUse Completed
hook: PostToolUse Completed
hook: PostToolUse Completed
exec
/bin/zsh -lc 'bun run team:whoami' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-qc-sampling
 exited 1 in 0ms:
$ bun scripts/check-positions.ts --whoami
origin/staging tidak terjangkau — Mode: team tidak bisa dicek; hanya membaca sampai git fetch berhasil
error: script "team:whoami" exited with code 1

hook: PostToolUse
hook: PostToolUse Completed
codex
