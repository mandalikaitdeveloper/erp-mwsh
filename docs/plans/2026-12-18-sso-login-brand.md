# Plan: Use the Ticketing name and welcome message on sign-in

Date: 2026-12-18 · Branch: `feature/sso-login-brand` · Tier: Fast · Job: feature
Modules: [Auth](../modules/auth/README.md)

## Brief

- Goal: Identify the application that users open when they sign in from Ticketing.
- Show `Ticketing` in the heading and footer. Hide the “Premium ERP System” line on this screen.
- Keep “Selamat Datang”. Replace the business operations description with “Silakan masuk untuk membuat dan memantau tiket bantuan IT.”
- Non-goals: Keep the login form, notices, authorization, redirect, and other applications unchanged.

## Design

Users sign in from Ticketing on the existing initial page (DS-F01). Keep the layout and primary action.
`apps/web/src/features/auth/components/login-page.tsx:18` hardcodes the tagline. The heading and footer use the deployment brand and uppercase styling.
The [SSO flow](../modules/sso/ui.md#screen-flow) carries the original authorization path in `next`.
Use the existing authorization query parser for the exact internal path `/me/sso/authorize`. Match the Ticketing client ID and its configured callback.
Preserve the capitalization of `Ticketing` in both places. Use the fixed welcome message from the brief.
Never render query text or change the destination.
Keep the original branding and description for direct login, other clients, missing configuration, and invalid or repeated parameters.
Coverage: Test the heading, description, footer, hidden tagline, fallback cases, unchanged form destination, and existing notices.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI, DS-F01, FS04 | `apps/web/src/features/auth/components/login-page.tsx`, `apps/web/src/types/env.d.ts`, `apps/web/.env.example`, `apps/web/src/test/auth/login.brand.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui src/test/auth/login` before and after the change. Check case, fallback, and destination. | – |
| T2 | fe | FE | Verification and QA hand-off | T1 files and security evidence | `frontend-security-review`, `frontend-verify` | Check the diff, web gate, UI suite, build, and security evidence. Verify local Ticketing sign-in and direct ERP sign-in. Hand off to QA. | T1 |

## Execution Context

- Plan approved: user, 2026-12-18 (Plan stop, flow §5)
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a, ARC=Kujangga, BE=n/a, FE=Kujangga, QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review ARC | Plan | codex:gpt-6 | 0fc278f2e | Inspect the login page, deployment brand, and SSO flow | 0 | Presentation only. The existing form keeps the original destination. |
| RED | T1 | codex:gpt-6 | 84fb4c9bd | `bun run --cwd apps/web test:ui src/test/auth/login` | 1 | The heading displayed ERP for Ticketing. The other 12 checks passed. |
| self-review FE | T1 | codex:gpt-6 | 84fb4c9bd → 37b300426 | Repeat the login tests | 0 | All 13 passed, including the unchanged destination and fallback cases. |
| Security | T2 | codex:gpt-6 | 37b300426 | `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` | 0 | No hits. See the [security review](../reviews/2026-12-18-sso-login-brand-fe-security.md). |
| self-review QA | T2 | codex:gpt-6 | 37b300426 → 5d9d405cb | `bun run check:security` against the merge base and HEAD | 0 | PASS for six files and one security scope. Verification details follow. |

## Record

QA report: n/a — Fast tier, per docs/qa/README.md.

The API declaration build, web type check, conventions check, and web build passed. Two unrelated convention warnings remain in integration-client and purchase.
The route tree stayed clean. No shared schema or dependency changed.
HTTP checks confirmed the Ticketing callback and configured login module. Both login URLs returned HTTP 200.
The user limited tests to component and HTTP checks. Browser, end-to-end, and broad regression suites did not run.

Lessons: none — the initial failing assertion confirmed the planned change.
