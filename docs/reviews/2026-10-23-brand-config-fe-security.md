# Frontend security evidence — brand config per deployment

Skill: frontend-security-review (gate for apps/web change on track fe, plan `docs/plans/2026-10-23-brand-config.md`)
Scope: apps/web/src/lib/brand.ts, apps/web/src/types/env.d.ts, apps/web/src/app/__root.tsx, apps/web/src/app/(application)/index.tsx, apps/web/src/components/layout (sidebar, topbar), apps/web/src/components/providers/page-title.tsx, apps/web/src/features/auth/components (login page, login form), apps/web/src/features/outlet/components/outlet-form-dialog.tsx, print builders (apps/web/src/lib/utils/print-report.ts, apps/web/src/components/ui/print-report.tsx, po-print.ts, candidates-print.ts, forecast-print.ts)
Findings: 1. turbo.json:8 — `build` task ignored `apps/web/.env` in its cache hash, so a brand change could restore a bundle of another brand (FS05 context, A02; found by CODE review r1 F1, medium).
Remediation: 1. Added `@erp/web#build` with inputs `$TURBO_DEFAULT$`, `.env*` and env `VITE_*`.
Re-review: diff `d6fe1b11..HEAD` checked against the checklist; affected print tests (test:logic 107 files, 915 passed; test:ui print-report 1 passed) include an escape test with the brand name `Brand <Uji> & Co`. After CODE review r1 (F1 Turbo build inputs, F2 this file): `turbo run build --filter=@erp/web --dry=json` hash changes when `apps/web/.env` or an exported `VITE_*` changes and returns when restored. `bun run check:security` → `security-quality: PASS (31 changed files, 1 security scope(s))`.

Checked:
- Authorization: no route, permission key, guard, `<Can>`, or sidebar `perm:` changed. No API call added.
- Tokens and session: no Web Storage, cookie, or token change. The sidebar localStorage key is unchanged and holds UI state only.
- Transport: no `apiFetch`, `fetch`, or refresh change.
- Env and bundle (FS05): `VITE_BRAND_NAME` and `VITE_BRAND_INITIAL` are public display values, listed in `apps/web/.env.example` and in the FS05 allowlist. Names match no FSEC003 secret pattern.
- Rendering (FS03): no `dangerouslySetInnerHTML`. React renders the brand as text in the shell. Every print interpolation of `brand.name` passes through `escapeHtml` (print-report.ts, po-print.ts, candidates-print.ts) or `escape` (forecast-print.ts). Tests assert the escaped form and the absence of the raw `<Uji>` tag.
- Redirects, errors, integrity, uploads: not touched.
- Dependencies: no package added.
- Build cache (CODE review r1 F1): `turbo.json` → `@erp/web#build` lists `.env*` as inputs and `VITE_*` as env, so a brand change never restores a cached bundle of another brand.

### Coverage (owasp.md)
- Idempotency: n/a — no mutation and no API call changed.
- Race conditions: n/a — no write or business state changed.
- N+1: n/a — no query and no API call added.
- A01 Access control / API1 / API5 / API7: n/a — no route, guard, permission key, redirect, or outbound call changed; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: found and fixed — Turbo build cache ignored `.env` (r1 F1). The new env values are public; transport unchanged.
- A03 Supply chain: n/a — no dependency or lockfile change.
- A04 Cryptography: n/a — no token, cookie, or secret change.
- A05 Injection: not found — checked every brand sink: React text nodes, and `escapeHtml` / `escape` in the four HTML print builders; escape test with `<` and `&`.
- A06 Insecure design / API6: n/a — no business flow changed.
- A07 Authentication / API2: n/a — the login page change is text only.
- A08 Data integrity: n/a — no mutation, callback, or queue.
- A09 Logging and alerting: n/a — no logging change.
- A10 Exceptional conditions: not found — empty or blank env values fall back to `ERP` / `E` (brand.test.ts).
- API3 Object properties: n/a — no DTO or payload change.
- API4 Resource consumption: n/a — no endpoint or request change.
- API9 Inventory: n/a — no endpoint added or changed.
- API10 Third-party APIs: n/a — no external API use changed.

Status: PASS
