# Security evidence — Profile photo ZeusFrame (cosmetic avatar border and lightning storm)

Skill: frontend-security-review (Fast path, flow §2.1)
Scope: apps/web (components/ui/zeus-frame.tsx, components/layout/avatar-frame.ts, components/layout/user-avatar.tsx, features/me/components/index.tsx, styles.css, public/zeus-frame-sm.webp, public/zeus-frame-lg.webp; removed public/pride-flag.png; tests under src/test/components/ui, src/test/layout, src/test/me/components)
Findings: no high, no medium, no low finding.
- No route, permission, token, redirect, env, or API change. The shell frame reads the email from the existing auth session (`useAuthQuery`, `/auth/me`); the profile page reads it from the existing `/me` query. No new request.
- The email list is a hard-coded cosmetic gate in the client. It grants nothing: no permission layer, no data, no backend behavior depends on it.
- The frame art is a decorative `<img>` (`alt=""`, `aria-hidden`, `pointer-events: none`) with a constant same-origin `src`. The assets are animated WebP files made in this session from the GIF the user supplied (`~/Downloads/zeus-al.gif`): background keyed to transparency, resized to 128 px (250 KB) and 320 px (727 KB). The API CSP `img-src 'self'` covers a same-origin image.
- The storm is portaled to `<body>` (`position: fixed`, `z-index: 999`), `aria-hidden`, `pointer-events: none`: it blocks no click, focus, or screen reader. Its SVG points come from `getBoundingClientRect`, `innerWidth`/`innerHeight`, and constant bolt data; no input reaches the markup.
- Photosensitive safety: 6 flashes over 6.6 s (spacing at least 0.9 s, under the WCAG 2.3.1 limit of 3 per second), peak flash opacity 0.5. A unit test guards the spacing.
- Accepted risk (owner decision, 2026-10-30): the storm plays in full also when the device asks for reduced motion (`prefers-reduced-motion`). The agent recommended hiding it there; the account owner chose to always play it after a staging test on iPhone with Reduce Motion on. The flash spacing above still applies. A guard test (`zeus-frame-motion.test.ts`) keeps the decision. Only the listed account sees the storm.
- Colors are tokens in `styles.css` (`--zeus-*`); no literal color in a component (DS-C02).
- No personal data in a URL, no Web Storage, no new dependency (`bun audit` not needed). `sharp` ran only as a local tool in the session scratchpad.
Remediation: none needed (no finding).
Re-review: not needed (no finding).
Verification on the working tree (base main 69ababa8), run in this session:
- `bun run --cwd apps/web gate` → conventions 0 error (2 pre-existing F003 warnings), arch 9 pass (palette included), tsc clean, logic 256 files / 1968 pass (includes the reduced-motion guard: green on the final stylesheet, red when a hiding rule is added back)
- Production build: `styles-*.css` has no `prefers-reduced-motion` rule and keeps the 3 `zeus-storm-*` keyframes
- `bun run --cwd apps/web test:ui` → 164 files / 1209 pass (ZeusFrame art, storm portal, 6.6 s removal, hidden avatar, strike spacing, account gate)
- verify-greps on the diff → no hit (6a-6i)
- `check-security-quality.ts --base 69ababa8 --head <snapshot of this tree>` → PASS (12 changed files); the default base (local `main`) did not cover this change
- Browser: not run locally (local Postgres and Redis were down). Staging (staging-erp.mandalika.web.id) serves the Zeus CSS and assets (HTTP 200). On the user's iPhone the storm was hidden by Reduce Motion; turning Reduce Motion off showed it, which confirmed the cause.
Status: PASS
