# CODE review r1 — env-favicon-marker

Reviewed commit: `1c2d4df6c` (diff `732cf3aaf..1c2d4df6c`, 13 files)
Reviewer: Claude Code, model `claude-opus-5-5`, effort: session default (not chosen explicitly), user request
Builder: AGY CLI, `agy:gemini-4-hydrogen-high` (other model family, rule 0 holds)
Stage: CODE, outside the gates: the plan is Fast tier with `Code reviewer: none` (flow §2.1)
Reviewer mode: read-only by instruction; git read commands only, no file written in the repo

Verdict: REVISE
Summary: The code is correct and small; no source defect at medium or high severity. One
medium evidence gap blocks approval: the visual result (favicon, tab title, badge) has no
visual or browser evidence. Six low findings cover docs drift, plan drift, and test scope.

Findings:
- id: F1
  severity: medium
  rule: testing-policy "Planning and review" (presentation task needs visual or browser evidence); "UI verification"
  path: docs/plans/2026-11-18-env-favicon-marker.md:24
  evidence: T2 is "ui + assets", and its Verification is only `test:ui`. The T2 ledger row records tests, `check:arch`, and `verify-greps`, with no screenshot or browser check. The plan's expected result (line 9) says "Rebuild `apps/web` and reload `erp-staging-web`", with no evidence. The staging marker depends on `vite build` reading `VITE_APP_ENV` from the gitignored `apps/web/.env.production.local` (L028).
  fix: Add visual evidence: a staging tab with the topbar badge, a `vite dev` tab, and the badge at mobile width. Record it in the ledger or `## Record`.

  Disposition: accepted. Browser evidence recorded in the plan `## Record` (ledger row `review-fix F1`):
  a staging build through a temporary `apps/web/.env.production.local` (`VITE_APP_ENV=staging`),
  served from `.output/server/index.mjs` on :3002, and `vite dev` on :3001. Lesson L193.

- id: F2
  severity: low
  rule: flow §2.1 (Fast: the verify output goes in `## Record`); AGENTS.md Definition of done (frontend)
  path: docs/plans/2026-11-18-env-favicon-marker.md:47
  evidence: `## Record` holds only the QA line and lessons. No row records `bun run --cwd apps/web gate` or `build`. `apps/web/src/app/__root.tsx` is the root route, so `build` is required.
  fix: Run `frontend-verify` on the final commit, including `build`, and paste the output into `## Record`.

  Disposition: accepted. `## Record` → Verify holds the gate, `test:ui`, `build`, and
  `check:security` output of the fix commit.

- id: F3
  severity: low
  rule: FS05; prompt-review "Twin files" self-check
  path: .agents/skills/frontend-dev-flow/references/rules.md:122
  evidence: FS05 lists the allowed public `VITE_*` values and does not list the new `VITE_APP_ENV`. The security evidence file says it checked `VITE_APP_ENV` "against FS05".
  fix: Add `VITE_APP_ENV` to the FS05 list.

  Disposition: accepted. FS05 now lists `VITE_APP_ENV`. A repo-wide grep for `VITE_BRAND_NAME`
  found no other list of allowed values. Cause: L005 (grep the twin files) was not applied; no
  new lesson.

- id: F4
  severity: low
  rule: CODE check "violations of the plan"
  path: apps/web/src/components/layout/environment-badge.tsx:6
  evidence: The plan Brief names a `Staging` badge only, and the Design names only `bg-warning`. The code adds a `Dev` badge with `bg-success`, a positive-status color.
  fix: Record the `Dev` badge in the plan, or remove the `development` entry.

  Disposition: accepted; the user chose to remove the `Dev` badge (2026-11-18). Test-first: the
  changed `app-env.test.ts` and `environment-badge.test.tsx` failed (1 of 7, 1 of 3), then passed
  after `badgeLabel: null` for development and the single staging class string.

- id: F5
  severity: low
  rule: ADR accuracy
  path: docs/architecture/0004-brand-per-deployment.md:44
  evidence: "so browsers cannot pick the blue icon", while `manifest.json` and `apple-touch-icon.png` stay blue. The marker is inlined at build time, but only the brand has a rebuild consequence.
  fix: Soften the sentence and add a consequence: each environment needs its own build.

  Disposition: accepted. The update names the neutral manifest and touch icon, and Consequences
  says each environment needs its own build.

- id: F6
  severity: low
  rule: testing-policy (no component tests for colors); CODE check "tests that only confirm the implementation"
  path: apps/web/src/test/layout/environment-badge.test.tsx:16
  evidence: Two assertions check the class strings that the component hard-codes.
  fix: Remove the class assertions; keep the label, `data-env`, and production-null cases.

  Disposition: accepted. The class assertions are gone. The file states its risk: the badge
  shows only on staging. The colors are covered by the F1 browser evidence.

- id: F7
  severity: low
  rule: docs/team.md Onboarding step 1 (`git config user.email <email>`)
  path: commits e55b83abb..1c2d4df6c
  evidence: All 6 commits have the author `Ubuntu <ubuntu@localhost.localdomain>`.
  fix: Set `user.email` and `user.name` on the build host. Rewriting the commits needs the user's approval.

  Disposition: accepted in part. The fix commits use a configured identity. The 6 existing
  commits stay as they are: a rewrite needs a force push of a shared branch, and the user did
  not ask for it. Action for the build host owner: run `git config user.email` there.

Coverage: all 13 changed files, plus `src/lib/brand.ts`, `components/ui/badge.tsx`,
`components/ui/status-pill.tsx`, `providers/page-title.tsx`, the full `topbar.tsx`,
`test/layout/topbar.test.tsx`, `public/favicon.svg`, `public/manifest.json`, `styles.css`
tokens, and `scripts/check-security-quality.ts` (FSEC003). Rules: `AGENTS.md`, FU01, FU05, FS05,
`docs/DESIGN.md`, `docs/conventions/testing-policy.md`, flow §2.0 and §2.1, the plan-mini
template, `docs/team.md`. No route sets its own head `title`, so the prefix holds on every page.

### Coverage (owasp.md)
- Idempotency: n/a, no mutation, form, or POST.
- Race conditions: n/a, a build-time constant; no state write.
- N+1: n/a, no API call or query.
- A01 Access control / API1 / API5 / API7: n/a, no route guard, permission key, or outbound fetch.
- A02 Misconfiguration / API8: found low F3. Not found otherwise: `VITE_APP_ENV` holds no secret.
- A03 Supply chain: n/a, no `package.json` or `bun.lock` change.
- A04 Cryptography: n/a, no token or crypto code.
- A05 Injection: not found, checked `__root.tsx:32,40-43` and `environment-badge.tsx`; values come from the closed map `APP_ENV_MAP`.
- A06 Insecure design / API6: not found; an unknown value shows no marker instead of a wrong one.
- A07 Authentication / API2: n/a, no auth flow or token storage.
- A08 Data integrity: n/a, no write.
- A09 Logging and alerting: n/a, no logging.
- A10 Exceptional conditions: not found, `resolveAppEnv` never throws.
- API3 Object properties: n/a, no DTO.
- API4 Resource consumption: n/a, constant lookup.
- API9 Inventory: n/a, no endpoint.
- API10 Third-party APIs: n/a, no external call.

Limitations: no tests, gates, build, or browser run by the reviewer (prompt rule 6). The SVG
favicon fallback per browser (F5) is general browser behavior, not tested.

## Candidate lessons

- F1 → L193 (written): a presentation task's Verification names a visual or browser check.
- F3 → L005 (existing): grep the twin files before you change a rule list.
- F4 → none: a one-off plan drift by the executor; the review caught it.
- F7 → none yet: a host without a git identity. Watch for a repeat.
