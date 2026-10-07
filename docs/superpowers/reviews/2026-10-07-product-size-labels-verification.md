# Product Size Labels

## Scope checklist

- [x] FG list helper: uniform lowercase ml, independently of category/UOM.
- [x] Size selectors, create/edit forms and builder selected/new option fallback.
- [x] FG filter retained option, builder review and import preview.
- [x] FG print reports: copy/format display rows; numeric source row unchanged.
- [x] Forecast General/Others product metadata: ml separate from unit.
- [x] Audit other size properties: issuance alreadyml; Recipes/Stock/Forecast
  print expose no standalone product-size field. CSS/file/page sizes excluded.
- [x] No numeric DTO/CSV/lookup-value/calculation/storage change.

Fast path, existing contracts and no architecture/schema/auth changes. User
specifically requested all product size labels use ml; previous category-only
ML suffix rule replaced. Browser remains skipped by explicit user instruction.

## Evidence

- RED:8 expected formatter failures against old uppercase/category-dependent
  formatting. GREEN:85 affected tests across7 files. Stronger FG-print numeric
  source preservation assertion then3 pass on changed print test file.
- Root FE check: conventions/architecture9/typecheck PASS before final string
  whitespace hardening. No signature/type change during that hardening; focused
  utility tests rerun afterward.
- Independent actual-diff intent/completeness/security/code review PASS; one
  minor suffix whitespace case hardened: RED1 fail/8 pass → GREEN9 pass.
  Blank strings now show missing marker; padded existing ML suffix becomes one
  lowercase ml suffix. Independent re-review PASS.
- Existing full baseline: FE956 logic+862 UI+9 architecture, API2813, shared521.
  These are unchanged-scope baseline evidence, not fresh complete suite results
  for label changes. Reuse under bounded execution/testing policy.
- API and FE builds PASS. Final root affected tests:7 files,85 pass,0 fail
  (`/private/tmp/size-labels-final-tests.log`). Working-tree security scanner and
  backend/frontend evidence validation PASS; strict parity and git diff whitespace
  checks PASS. No browser verification per user instruction.
