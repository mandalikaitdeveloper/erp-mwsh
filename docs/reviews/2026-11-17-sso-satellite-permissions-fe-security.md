# Frontend security evidence — sso-satellite-permissions (fe track)

Branch: `feature/sso-satellite-permissions-fe` · Plan: `docs/plans/2026-11-17-sso-satellite-permissions.md` · Tasks: T9, T10
Reviewed range: `eae0f8814..d134317f9` (3 files under `apps/web/src`) · Reviewer: Claude Code (`claude-sonnet-5-5`), building session
Launch type: checkpoint (findings recorded, nothing fixed in this launch).

Skill: frontend-security-review
Scope: apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/test/rbac/permission-scopes.test.ts, apps/web/src/test/rbac/permission-scope-panel.test.tsx
Findings: none. No high, medium, or low finding.
Remediation: not needed
Re-review: not needed, no finding. `bun run check:security` is the orchestrator gate (O7) and was not run in this launch. Track checks on commit `d134317f9`, all exit 0, no pipes: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` (336 files, 2696 tests); `bun run --cwd apps/web test:ui src/test/rbac` (4 files, 14 tests); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` ("no hit (6a-6i, 36 added line(s))").
Status: PASS

## Entry points reviewed: 1

1. Permission editor → `getPermissionScopes` → `classifyPermission` puts the four `drp:` keys in the scope "DRP" (breadcrumb "Aplikasi satelit / DRP"). The change is a static entry in `SCOPE_DEFINITIONS`. It sends no request and adds no route, screen, or write control. The editor save path is the existing role update (`system:role:manage`), unchanged.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Authorization (FS01): n/a for new gating. The scope is a UX grouping. The backend `requirePerm` on the role update stays the authority. The four `drp:` keys come from the shared registry (`packages/shared/src/rbac/permissions.ts`), not from a raw string in the web app.
- Rendering (FS03): not found. The scope `label`, `breadcrumb`, and `description` are static strings rendered as React text. No `dangerouslySetInnerHTML`, no `href`, no HTML builder.
- Idempotency and race conditions: n/a, no mutation added.
- HTTP N+1: n/a, no API call added.
- Env and tokens (FS02, FS05): n/a, no `VITE_*` value, no storage, no token.
- Dependencies: n/a, no package change.

## ✅ Checked, no issue

- Authorization: no screen added; the key list and the key-to-scope map match the registry (test: the four `drp:` keys classify into "DRP", none into "Lainnya", AC25).
- Order of `SCOPE_DEFINITIONS`: `drp:` overlaps no other prefix. `sso:drp:access` still classifies into "SSO — Aplikasi" (test).
- Integrity: no authority field in a request; no personal data in a URL.
- Tests: no `.skip`, `.only`, or weakened assertion. The new logic test failed first (2 failing: DRP scope test and "covers the registered catalog without falling back to unknown").
