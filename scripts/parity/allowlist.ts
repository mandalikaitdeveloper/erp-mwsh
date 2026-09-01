// Documented intentional FE-only surfaces (no BE module by design).
// Additions require review — this is the only escape hatch from --strict.
export const FE_ALLOWLIST: readonly string[] = [
  "(application)/settings", // pure UI page (renders rbac settings) — no data module
  "(application)/purchase/draft", // standalone DRAFT list reusing BE module application/purchase/po
  "(application)/purchase/candidates", // bucketed RM candidate pages reusing BE module application/purchase/po/candidates
];
