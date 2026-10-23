# Frontend security evidence — brand config per deployment

Skill: frontend-security-review (gate for apps/web change on track fe, plan `docs/plans/2026-10-23-brand-config.md`)
Scope: apps/web/src/lib/brand.ts, apps/web/src/types/env.d.ts, apps/web/src/app/__root.tsx, apps/web/src/app/(application)/index.tsx, apps/web/src/components/layout (sidebar, topbar), apps/web/src/components/providers/page-title.tsx, apps/web/src/features/auth/components (login page, login form), apps/web/src/features/outlet/components/outlet-form-dialog.tsx, print builders (apps/web/src/lib/utils/print-report.ts, apps/web/src/components/ui/print-report.tsx, po-print.ts, candidates-print.ts, forecast-print.ts)
Findings: none
Remediation: not needed
Re-review: diff `d6fe1b11..HEAD` checked against the checklist; affected print tests (test:logic 107 files, 915 passed; test:ui print-report 1 passed) include an escape test with the brand name `Brand <Uji> & Co`; check:security output below.

Checked:
- Authorization: no route, permission key, guard, `<Can>`, or sidebar `perm:` changed. No API call added.
- Tokens and session: no Web Storage, cookie, or token change. The sidebar localStorage key is unchanged and holds UI state only.
- Transport: no `apiFetch`, `fetch`, or refresh change.
- Env and bundle (FS05): `VITE_BRAND_NAME` and `VITE_BRAND_INITIAL` are public display values, listed in `apps/web/.env.example` and in the FS05 allowlist. Names match no FSEC003 secret pattern.
- Rendering (FS03): no `dangerouslySetInnerHTML`. React renders the brand as text in the shell. Every print interpolation of `brand.name` passes through `escapeHtml` (print-report.ts, po-print.ts, candidates-print.ts) or `escape` (forecast-print.ts). Tests assert the escaped form and the absence of the raw `<Uji>` tag.
- Redirects, errors, integrity, uploads: not touched.
- Dependencies: no package added.

Status: PASS
