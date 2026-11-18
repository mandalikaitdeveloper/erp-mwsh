# Frontend security evidence — env-favicon-marker

Branch: `feature/env-favicon-marker` · Plan: `docs/plans/2026-11-18-env-favicon-marker.md` · Tasks: T1, T2, T3
Reviewed range: `origin/main..HEAD` (`apps/web/src/lib/app-env.ts`, `apps/web/src/types/env.d.ts`, `apps/web/src/components/layout/environment-badge.tsx`, `apps/web/src/components/layout/topbar.tsx`, `apps/web/src/app/__root.tsx`, `apps/web/src/test/lib/app-env.test.ts`, `apps/web/src/test/layout/environment-badge.test.tsx`)

Skill: frontend-security-review
Scope: apps/web/src/lib/app-env.ts, apps/web/src/types/env.d.ts, apps/web/src/components/layout/environment-badge.tsx, apps/web/src/components/layout/topbar.tsx, apps/web/src/app/__root.tsx
Findings: none. No high, medium, or low finding.
Remediation: not needed
Re-review: security-quality: PASS (18 changed files, 1 security scope(s)) at the CODE r2 fix commit (r2 F8)
Status: PASS

## Entry points reviewed: 2

1. `apps/web/src/app/__root.tsx` (`Route.head`) → `appEnv` (`resolveAppEnv(import.meta.env)`) → sets `<title>` prefix (`[STAGING] ` / `[DEV] ` / `""`) and favicon `<link>` (`/favicon-staging.svg` / `/favicon-development.svg` / `/favicon.svg` + `/favicon.ico`). Pure build-time env lookup against closed map `APP_ENV_MAP`; no user input or network call.
2. `apps/web/src/components/layout/topbar.tsx` → `<EnvironmentBadge />` (`apps/web/src/components/layout/environment-badge.tsx`) → renders static badge label (`Staging` / `null`) from `appEnv`. No API call, no mutation, no storage write.

Re-check 2026-11-18 after the CODE r1 fixes (F4, F6): the `Dev` badge is removed
(`badgeLabel: null` for development), and the badge renders one constant class string. The
entry points, the data sources, and the coverage below are unchanged. No new finding.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Idempotency: n/a, no mutation or `idempotency_key` flow touched.
- Race conditions: n/a, read-only static build-time configuration.
- N+1: n/a, no API call added.
- A01 Access control / API1 / API5 / API7: n/a, no route, guard, permission key, or outbound fetch added.
- A02 Misconfiguration / API8: not found, checked `VITE_APP_ENV` against FS05 (`apps/web/src/types/env.d.ts`, `apps/web/.env.example`); non-secret display marker only, unknown values fall back to `production`.
- A03 Supply chain: n/a, no `package.json` or `bun.lock` change.
- A04 Cryptography: n/a, no token, secret, or cryptographic operation touched.
- A05 Injection: not found, checked FS03 (`apps/web/src/app/__root.tsx`, `apps/web/src/components/layout/environment-badge.tsx`); `titlePrefix`, `badgeLabel`, and `faviconSvg` come from closed constant map `APP_ENV_MAP`, no `dangerouslySetInnerHTML`.
- A06 Insecure design / API6: n/a, visual environment marker only; no business flow or rate-limited endpoint touched.
- A07 Authentication / API2: n/a, no auth flow or token storage touched.
- A08 Data integrity: n/a, no state write or mutation.
- A09 Logging and alerting: n/a, no logging added.
- A10 Exceptional conditions: n/a, invalid `VITE_APP_ENV` falls back cleanly to `production` without throwing or leaking details.
- API3 Object properties: n/a, no API request or DTO mapping.
- API4 Resource consumption: n/a, constant-time lookup.
- API9 Inventory: n/a, no API endpoint added or changed.
- API10 Third-party APIs: n/a, no external API consumption.

## ✅ Checked, no issue

- Env and bundle (FS05): `VITE_APP_ENV` is declared in `apps/web/src/types/env.d.ts` and documented in `apps/web/.env.example`; holds no secret.
- Tokens and storage (FS02): no `localStorage`, `sessionStorage`, `document.cookie`, or server-side `jotaiStore` writes added.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or unvalidated `href`/`src`.
- Tests: `src/test/lib/app-env.test.ts` (7/7) and `src/test/layout/environment-badge.test.tsx` (3/3) + `topbar.test.tsx` (2/2) pass without `.skip` or `.only`.
