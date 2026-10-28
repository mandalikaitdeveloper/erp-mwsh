# Security evidence — Profile photo SparkleFrame (cosmetic avatar border)

Skill: frontend-security-review (Fast path, flow §2.1)
Scope: apps/web (components/ui/sparkle-frame.tsx, components/layout/avatar-frame.ts, components/layout/user-avatar.tsx, features/me/components/index.tsx, styles.css; tests under src/test/layout)
Findings: no high, no medium, no low finding.
- No route, permission, token, redirect, env, or API change. The shell frame reads the email from the existing auth session (`useAuthQuery`, `/auth/me`); the profile page reads it from the existing `/me` query. No new request.
- The email list is a hard-coded cosmetic gate in the client. It grants nothing: no permission layer, no data, no backend behavior depends on it.
- The frame renders fixed decorative `<span>` elements and CSS classes. No user input reaches `className`, `style`, or HTML; no injection path.
- Colors are new tokens in `styles.css` (`--sparkle-*`); no literal color in a component (DS-C02). `prefers-reduced-motion` disables the animation.
- No personal data in a URL, no Web Storage, no new dependency (`bun audit` not needed).
Remediation: none needed (no finding).
Re-review: not needed (no finding).
Verification on the working tree, run in this session:
- `bun run --cwd apps/web check` → 0 error (2 pre-existing F003 warnings), arch 9 pass, tsc clean (after `bun run --cwd apps/api build`, L024)
- `bun run --cwd apps/web test:ui` → 162 files, 1193 pass, 0 fail; `test:logic` → 254 files, 1859 pass
- Browser (local dev): Developer account → 2 avatars, 0 `[data-slot="sparkle-frame"]`; pian account (user logged in) → 2 avatars, 2 frames, hypnotic wave grows past the page center, holds ~5 s, returns.
- The wave layer is `pointer-events: none` and purely decorative; it hides under `prefers-reduced-motion`.
- verify-greps on the diff → no hit (6a-6i)
Status: PASS
