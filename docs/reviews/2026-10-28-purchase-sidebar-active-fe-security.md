# Frontend security evidence — purchase sidebar active state

Skill: frontend-security-review (Fast security check, `docs/ai-development-flow.md` §2.1, Bug tier, diff `3294181f..HEAD`)
Scope: apps/web/src/components/layout/sidebar.config.ts, apps/web/src/components/layout/sidebar-nav.tsx, apps/web/src/features/purchase/po/po-navigation.ts, apps/web/src/app/(application)/purchase/po/{fragrance,import,local}/index.tsx, apps/web/src/test/layout/, apps/web/src/test/purchase/po/routes.test.ts
Findings: none
Remediation: not needed
Re-review: no fix to check. `bun run check:security` → `security-quality: PASS (15 changed files, 1 security scope(s))`
Status: PASS

## Report

Entry points reviewed: 3 redirect routes and the sidebar component.
- `/purchase/po/{fragrance,import,local}` → `beforeLoad` → `redirect` to the constant path
  `/purchase/po`. No hook, service, or backend route changed.
- `SidebarNav` → `LeafItem` / `BranchItem` → `isSidebarLeafActive` / `isActiveOnTarget`. The
  result is a boolean for `aria-current` and the active class; no search value is rendered.

### ✅ Checked, no issue
- Authorization (FS01): no `perm` or `allOf` changed. `/purchase/po` keeps
  `requireAnyPurchaseOrderCapability` and `requirePurchaseOrderCapability` for the category. The
  backend `requirePerm` on `GET /purchase/po` is unchanged.
- Tokens and session (FS02, FA07): no change.
- Transport (FA02, FS07, FS08): no API call added.
- Env (FS05): no `import.meta.env` use added. The test reads route sources through
  `import.meta.glob` in the test only.
- Rendering (FS03): no HTML, `href`, or `src` built from the URL search.
- Redirects (FS04): the redirect target is the constant `/purchase/po`. The added `status` comes
  from `QueryPurchaseOrderLineSchema.shape.status` or the constant `ORDERED`. `/purchase/po`
  still parses the search with `QueryPurchaseOrderSchema` (`validateSearch`).
- Errors (FS06): no change. An invalid search makes `safeParse` fail, which only turns the item
  inactive.
- Integrity (FF05, FS09–FS11): no request body, no idempotency key, no personal data in URLs.
- Uploads and downloads: no change.
- Dependencies: none added.

### Coverage (owasp.md)
- Idempotency: n/a — no mutation; double submit not applicable.
- Race conditions: n/a — navigation state only.
- N+1: n/a — no API call; HTTP N+1 not applicable.
- A01 Access control / API1 / API5 / API7: not found — no gate changed; highlighting is UX only.
- A02 Misconfiguration / API8: n/a — no config, header, or CORS change.
- A03 Supply chain: not found — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — search values go through the shared Zod schemas and are not rendered.
- A06 Insecure design / API6: n/a — navigation only.
- A07 Authentication / API2: n/a — no auth code changed.
- A08 Data integrity: n/a — no data written.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: not found — a failed parse returns inactive, not an error.
- API3 Object properties: n/a — no request or response shape.
- API4 Resource consumption: n/a.
- API9 Inventory: n/a — no route added or removed.
- API10 Third-party APIs: n/a.
