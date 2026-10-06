# Recipes BOM Forecast — frontend security evidence

Scope: apps/web/src/app/(application)/forecast/recipe, apps/web/src/features/forecast/recipe, and BOM cache invalidation/navigation callers in apps/web.
Skill: frontend-security-review
Findings: No blocking frontend security findings in the original scoped code review.
Remediation: No security remediation required. The separate quality-review import timer finding was approved and fixed, with 8 affected tests passing.
Re-review: Fresh 2026-10-06 working-tree review covers MaterialSummary currency formatting, scoped query policy, list factory propagation and Forecast terminal invalidation. Commercial fields remain discriminator-gated React text; no token storage, HTML injection, unsafe navigation or new credential path. Updated HTTP tests prove commercial omission. Browser remains explicitly skipped.
Status: PASS

Original security checkpoint approved by user at 11:20 WIB on 2026-10-06.
Reviewed frontend implementation committed as `20cd110a`; no frontend production
source changed during backend closure. The source report records:

- Material route and sidebar require existing `forecast:recipe:read`; existing
  mutating controls retain their permission gates.
- Services use existing `apiFetch`; no credentials, token storage or new env vars.
- Slug encoding, shared query validation and fixed internal typed routes prevent
  arbitrary redirect/back destinations.
- Product/material names remain React text, with no injected HTML or unsafe href.
- The shared strict `commercial_access` discriminator rejects commercial data on
  restricted responses; UI accesses commercial fields only in the authorized branch.
- Existing API/query infrastructure handles refresh once and excludes auth/rate-limit
  errors from automatic query retries.

BE commercial omission is covered separately by material route tests against real
Hono serialization and the shared Zod schema. Browser, live FE-origin request paths
and business acceptance remain unverified; browser explicitly skipped by user.

Source: [FE verification and approved review](2026-10-06-recipe-bom-forecast-fe-verification.md).
Final gates: [BE closure verification](2026-10-06-recipe-bom-forecast-verification.md).

## Fresh approved remediation review — 2026-10-06

Currency is read only inside `commercial_access=true`; null price/currency displays unavailable. Currency is enum-validated by the shared DTO and passed to Intl.NumberFormat, not interpreted as HTML or navigation. Focus policy is scoped to BOM queries; terminal invalidation handles partially persisted failed runs, retry and job changes. Existing auth/route/service boundaries remain unchanged. No blocking frontend security finding remains. Original baseline evidence above is historical; current remediation checks are recorded separately in the deep-review report.

## Legacy visual follow-up review — 2026-10-06, 13:52 WIB

Reviewed material page header, inventory summary and allocation presentation after the user requested legacy alignment. Supplier/category/source moved into the header only under commercial_access=true. Purchase price retains the same guard and canonical native currency. React text output, fixed internal Link, preserved search and keyboard-accessible formula hints add no unsafe HTML, external href, token storage or new auth path. Restricted-header and year-rollover DOM regressions pass; browser remains skipped. No blocking frontend security finding.

## Superseding legacy parity correction review — 2026-10-06

Current calculation/UI correction reviewed after explicit legacy-rule approval. Canonical shared query normalizes short horizon to four and validates year overflow. ACTIVE eligibility, chronological BOM stock allocation, per-line flooring and actual-derived Safety remain read-only, batched and inside the existing RepeatableRead response boundary. RM stock uses typed Prisma aggregate for exact anchor month. Raw identifier interpolation was not added. Fixed typed internal redirects normalize URL horizon; React renders supplier/material text safely. Existing per-route permission and commercial omission gates remain enforced; no token storage, secret/env, upload or write path changes. No blocking security finding found. Fresh scoped suites and gates appear in the deep-review report; previous evidence remains historical. Booking deduction and live KTP-PEL/browser parity remain explicitly unverified/unavailable.
