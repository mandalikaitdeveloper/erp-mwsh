# Frontend security evidence — purchase-tracking-sheet-forms

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/tracking, apps/web/src/app/(application)/purchase/tracking, apps/web/src/features/purchase/po/components/po-detail-header.tsx, apps/web/src/components/layout/object-page.tsx, apps/web/src/components/ui/table/data.tsx, apps/web/src/styles.css
Findings: none
Remediation: not needed
Re-review: Checked the diff from the merge base with origin/main to HEAD (plans 2026-11-23-purchase-tracking-sheet-forms and 2026-11-23-purchase-tracking-detail-object-page).
- Authorization (FS01): the shipment and arrival forms moved from two routes into sheets on `/purchase/tracking/$poSlug`, which keeps its route guard. `Tambah Pengiriman` and `Simpan` stay inside `<Can perm={TRACKING_WRITE}>`. `Tandai Tiba` keeps `canWrite` plus `qcIncomingCreatePermissions(category)`. A reader opens the shipment sheet read-only with only `Tutup`. Backend `requirePerm` is unchanged (no `apps/api` change).
- Integrity (FS10): `useFormTrackingShipment` and `useFormTrackingArrival` are unchanged; the shipment hook mounts with the sheet body, so each open gets a new command key, as each page visit did before. `expected_revision` still comes from the base shipment. The Metode select sends only a preset label or the `Lainnya` text, bounded by the wire schema (max 30).
- Tokens, env, redirects (FS02, FS04, FS05): no Web Storage, no `import.meta.env`, no `navigate` with a user value; the removed `navigate` targeted a fixed route. Section anchors use fixed ids (`href="#tracking-items"`).
- Rendering (FS03): no `dangerouslySetInnerHTML`; change history text renders as React text.
- Transport (FA02): no new API call; all calls stay in `tracking.service.ts`.
- `styles.css`: one `@custom-variant dark` line; it scopes `dark:` utilities to a `.dark` class that is never set.
- PO detail link (`po-tracking-link.tsx`, plan 2026-11-23-po-detail-tracking-link): a router `Link` with fixed params (`po.slug`) and a search built by `QueryPurchaseTrackingSchema`; shown only with `canReadTracking` (UX); the tracking `GET /:poSlug` keeps `requirePerm`. No personal data in the URL (FS11).
- Scan: `bun run check:security -- --base 5aa776b0c --head HEAD` → `security-quality: PASS (42 changed files, 1 security scope(s))`
Status: PASS
