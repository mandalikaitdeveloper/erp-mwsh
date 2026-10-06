// Documented intentional FE-only surfaces (no BE module by design).
// Additions require review — this is the only escape hatch from --strict.
export const FE_ALLOWLIST: readonly string[] = [
  "features/forecast/lib", // shared Forecast query-cache helpers; no independent API module
  "features/forecast/others", // manual Others RM UI reusing application/forecast/rm with is_others=true
  "(application)/settings", // pure UI page (renders rbac settings) — no data module
  "(application)/purchase/draft", // standalone DRAFT list reusing BE module application/purchase/po
  "(application)/purchase/candidates", // bucketed RM candidate pages reusing BE module application/purchase/po/candidates
  "(application)/purchase/docs", // static Purchase guide route; no API module
  "features/purchase/docs", // static Purchase guide UI; no API module
];
