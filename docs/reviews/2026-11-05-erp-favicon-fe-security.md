# Frontend security evidence — neutral ERP favicon and app icons

Skill: frontend-security-review
Scope: apps/web/src/app/__root.tsx, apps/web/src/components/layout/sidebar.tsx, apps/web/public
Tier: Fast, branch `feature/erp-favicon`, diff `main..HEAD`.

Entry points reviewed: 2
- `app/__root.tsx` head: adds `icon`, `apple-touch-icon`, and `manifest` links with fixed same-origin paths.
- `components/layout/sidebar.tsx` brand mark: an `<img>` with the fixed path `/favicon.svg` replaces the initial. The `alt` text is `brand.name`, a build-time value that React renders as an attribute.

Findings: none

Checked, no issue:
- Assets: `favicon.svg` holds only shapes and a gradient, with no script, no external reference, and no event attribute. The PNG and ICO files are rendered from it.
- Manifest: `name` and `short_name` are the neutral `ERP` (ADR 0004). No organization name, no secret, no external URL.
- Rendering: no `dangerouslySetInnerHTML`. No `src` or `href` built from user data.
- Authorization, tokens, session, transport, redirects, integrity, uploads: no change.
- Env: no new `VITE_*` value.
- Dependencies: none added to the repo, so `bun audit` is not needed.

Remediation: not needed

Re-review: not needed, no findings.

Status: PASS
