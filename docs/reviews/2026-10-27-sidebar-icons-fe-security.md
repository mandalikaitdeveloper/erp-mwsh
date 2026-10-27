# Frontend security evidence — sidebar icons

Skill: frontend-security-review (Fast security check, `docs/ai-development-flow.md` §2.1, diff `b4414d2c..HEAD`)
Scope: apps/web/src/components/layout/sidebar.config.ts, apps/web/src/test/layout/sidebar.permissions.test.ts
Findings: none
Remediation: not needed
Re-review: no fix to check. `bun run check:security` → `security-quality: PASS (18 changed files, 1 security scope(s))`
   (the count includes the stacked `feature/sidebar-regroup` diff against `origin/main`).
Status: PASS

## Report

Entry points reviewed: 31 top-level sidebar items (no route, hook, or service changed). The diff
changes nine `icon` values and adds nine `lucide-react` icon imports. No `title`, `url`, `perm`,
`allOf`, or `match` value changed. `sidebar-nav.tsx` renders `item.icon` as a component, unchanged.

### ✅ Checked, no issue
- Authorization (FS01): no gate changed; every `perm` is the same as on `b4414d2c`.
- Tokens and session (FS02, FA07): no change.
- Transport (FA02, FS07, FS08): no API call added.
- Env (FS05): no `import.meta.env` use added.
- Rendering (FS03): icons are static `lucide-react` components; no HTML, `href`, or `src` from data.
- Redirects (FS04): no `navigate` or `window.location` added.
- Errors (FS06): no change.
- Integrity (FF05, FS09–FS11): no request, no idempotency key, no personal data in URLs.
- Uploads and downloads: no change.
- Dependencies: none added; the icons come from the installed `lucide-react` 0.545.0.

### Coverage (owasp.md)
- Idempotency: n/a — no mutation; double submit not applicable.
- Race conditions: n/a — static navigation data.
- N+1: n/a — no API call; HTTP N+1 not applicable.
- A01 Access control / API1 / API5 / API7: not found — no gate changed.
- A02 Misconfiguration / API8: n/a — no config, header, or CORS change.
- A03 Supply chain: not found — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — icons are static components.
- A06 Insecure design / API6: n/a — presentation only.
- A07 Authentication / API2: n/a — no auth code changed.
- A08 Data integrity: n/a — no data written.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: n/a — no error path changed.
- API3 Object properties: n/a — no request or response shape.
- API4 Resource consumption: n/a.
- API9 Inventory: n/a — no route added or removed.
- API10 Third-party APIs: n/a.
