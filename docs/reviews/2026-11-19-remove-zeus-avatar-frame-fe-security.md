# Frontend security evidence — Remove the ZeusFrame avatar border and lightning storm

Skill: frontend-security-review (Fast path, flow §2.1)
Scope: apps/web (removed components/ui/zeus-frame.tsx, components/layout/avatar-frame.ts, public/zeus-frame-sm.webp, public/zeus-frame-lg.webp, the `--zeus-*` tokens and `.zeus-*` rules in styles.css; restored components/layout/user-avatar.tsx and features/me/components/index.tsx to the plain avatar; tests under src/test/components/ui, src/test/layout, src/test/me/components)
Findings: none.
- Deletion only. No route, permission, token, redirect, env, request, or dependency change.
- `UserAvatar` no longer reads the auth session email; it reads only the existing `/me` photo, as before the frame existed.
- The client bundle no longer ships the hard-coded account email (`avatar-frame.ts`). This removes personal data from the public bundle.
- The full-page storm overlay (`z-index: 999`, portaled to `<body>`) and its flashes are gone. Nothing else used the `.zeus-*` rules or `--zeus-*` tokens.
- The earlier evidence `2026-10-30-profile-photo-zeus-frame-fe-security.md` stays as history.
Remediation: not needed.
Re-review: no finding to re-check. Verification on f9f9c22c3 (base origin/main 79c87c4f7), run in this session:
- `bun run check:security -- --base 79c87c4f7 --head HEAD` → `security-quality: PASS (6 changed files, 1 security scope(s))`
- `bun run --cwd apps/web check` → conventions 0 error (2 pre-existing warn in untouched files), arch 4 files / 10 pass, tsc clean
- `test:ui` user-avatar + profile-frame → 2 pass (red before the removal: the listed account still got `zeus-frame`)
- `test:logic` 5 fail in integration-docs.test.ts, `test:ui` 2 fail in integration-docs.panel and permission-scope-panel: the same tests fail on a clean origin/main 79c87c4f7 worktree, so they predate this change
- `bun run --cwd apps/web build` → built; verify-greps → no hit (6a-6i)
Status: PASS
