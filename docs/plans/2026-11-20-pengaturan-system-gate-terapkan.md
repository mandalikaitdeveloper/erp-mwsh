# Plan: Pengaturan System — gate Terapkan with Can

Date: 2026-11-20 · Branch: `bugfix/pengaturan-system-gate-terapkan-with-can` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase/flow-simplify](../modules/purchase/flow-simplify/README.md)
Issue: mandalikaitdeveloper/erp-mwsh#362 (follow-up of PR #355, review finding S06-F1)

## Brief

- Goal: the "Pengaturan System" page renders its write controls without a component-level permission check.
- Expected result: a user without `system:settings:manage` sees the saved mode read-only. The page shows no mode field, no reason field, and no Terapkan.
- Non-goals: the route guard, the backend `requirePerm`, the GET permission, and new wording outside this page.

## Design

- Symptom: `ApprovalPolicyPage` renders the form and Terapkan for a session without `system:settings:manage`. Repro: the UI test below with a user that holds only a PO read key.
- Expected result source: issue #362 ("wrap the write controls in `<Can>` or render a read-only state") and `docs/modules/purchase/flow-simplify/ui.md` → Permission matrix ("View and change system setting: Settings manager only"). The user confirmed the read-only fallback at the Plan stop (2026-11-20).
- Root cause: `apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx:59` renders `ApprovalPolicyForm` with no `<Can>`. Only the route `beforeLoad` (`apps/web/src/app/(application)/system-settings.tsx:7`) checks the key. The server `requirePerm` stays the authority (UX only).
- Fix: wrap `ApprovalPolicyForm` in `<Can perm={PERMISSIONS.system.settingsManage}>`. The `fallback` shows `Mode saat ini: <mode>` and the line "Anda tidak punya akses mengubah pengaturan ini."
- Failing test (scratch, RED; patch `/tmp/pengaturan-system-gate/s06-f1-failing-test.patch`): `a user without the settings permission sees the saved mode read-only, with no write control (S06-F1)` → `expected <button>Terapkan</button> to be null`. The existing tests get a user with the key in `beforeEach`.
- Coverage: one screen, one branch of `<Can>`; the allowed branch stays covered by the 17 existing tests.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | component + UI test | `apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx`, `apps/web/src/test/purchase/po/settings/approval-policy-page.test.tsx` | `frontend-auth` | `bun run --cwd apps/web test:ui src/test/purchase/po/settings/approval-policy-page.test.tsx` (fails first) | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (user choice at the Plan stop)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Mikael Aditya N; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| red | T1 | claude:sonnet-5-5 | bf0a154f5 → bf0a154f5 | `bun run --cwd apps/web test:ui src/test/purchase/po/settings/approval-policy-page.test.tsx` | 1 | 1 failed, 17 passed: Terapkan present |
| green | T1 | claude:sonnet-5-5 | bf0a154f5 → 7aff6d15d | same command; `bun run --cwd apps/web typecheck` | 0 | 18 passed; typecheck clean; no lesson |
| security | T1 | claude:sonnet-5-5 | 7aff6d15d → e5fb07599 | `bun run check:security -- --base e5ddfc277 --head HEAD` | 0 | `docs/reviews/2026-11-20-pengaturan-system-gate-terapkan-fe-security.md`, PASS |
| code-review | T1 | codex:gpt-6-luna medium | e5ddfc277..58a3f1411 | `codex exec -s read-only` r1, r2 | 0 | r1 REVISE (1 low, fixed), r2 APPROVED; `docs/reviews/2026-11-20-pengaturan-system-gate-terapkan-code-branch-r1.md` |

## Record

QA report: n/a — solo mode, Bug tier

Bug: the "Pengaturan System" page renders the mode field, the reason field, and Terapkan for a session without `system:settings:manage`.
Root cause: `ApprovalPolicyPage` rendered `ApprovalPolicyForm` with no `<Can>`. Only the route `beforeLoad` checked the key — evidence: `apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx:59` (before the fix), `apps/web/src/app/(application)/system-settings.tsx:7`.
Fix: wrap `ApprovalPolicyForm` in `<Can perm={PERMISSIONS.system.settingsManage}>` with a read-only fallback (`ApprovalPolicyReadOnly`: saved mode and "Anda tidak punya akses mengubah pengaturan ini."). The test file sets a user with the key in `beforeEach` (7aff6d15d).
Test: `a user without the settings permission sees the saved mode read-only, with no write control (S06-F1)` — failed before (`expected <button>Terapkan</button> to be null`), passes after. The file passes 18 of 18.
Verification: `bun run --cwd apps/web test:ui src/test/purchase/po/settings/approval-policy-page.test.tsx` → 18 passed; `bun run --cwd apps/web typecheck` → exit 0 (after `bunx prisma generate` in `apps/api`, a fresh worktree needs it); `bun run check:security` → `security-quality: PASS (4 changed files, 1 security scope(s))` (commit e5fb07599). The full gate follows in `branch-finish` §2.
Security: none — checked: three permission layers use one key (route guard, `<Can>`, backend `requirePerm` at `settings.route.ts:19`); no new request, storage, redirect, or HTML. Evidence: `docs/reviews/2026-11-20-pengaturan-system-gate-terapkan-fe-security.md`.
Review: `docs/reviews/2026-11-20-pengaturan-system-gate-terapkan-code-branch-r1.md` — codex:gpt-6-luna medium: r1 REVISE (1 low, accepted, doc wording), r2 APPROVED on 58a3f1411 (cap 5).
Related risks: none found — the sidebar entry already uses `PERMISSIONS.system.settingsManage` (`sidebar.config.ts:576`).
Lessons: none — one-step slips only (the scratch patch imported `AuthUser` from the wrong module; fixed in the test file)
