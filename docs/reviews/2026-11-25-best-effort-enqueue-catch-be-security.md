# Security review: best-effort enqueue catch, track be

Date: 2026-11-25 · Branch: `bugfix/best-effort-enqueue-catch` · Range: `git diff $(git merge-base origin/main HEAD)..HEAD` (T1-T3)
Plan: `docs/plans/2026-11-25-best-effort-enqueue-catch.md` · Issue: #442

Scope: apps/api (`src/lib/best-effort.ts`, `inventory/rm/sheet/sheet.queue.ts`, `queues/fg-sheet.queue.ts`, convention rule `scripts/conventions/r012-void-best-effort.ts`, and their tests). No route, permission key, schema, migration, or contract change.
Skill: backend-security-review
Findings: 0 high, 0 medium, 0 low. Checked: no new endpoint or `requirePerm` surface (S01); no input parsing or SQL (S02, D04); the log context holds the queue name, the job id (`<action>-<id>`), the payload (action and one id), and the error message, no email, token, or customer data (S03, S26, J04); the winston serializer still redacts sensitive keys; the error text comes from Redis, not from a request (log injection, S25); a failed enqueue keeps the existing recovery path (`resync-failed`, `resync-all`) and no integrity rule depends on the job (J02, C04); the change removes a process-exit path on an unhandled rejection (availability, S22); the convention rule reads source only and runs no external input.
Remediation: none needed. Known limit, accepted: R012 does not check a `throw` in a non-async callee; that throw runs at the caller, not as a floating rejection. An async `throw` and a rethrow in `catch` are checked since the coordinator fix (documented in `docs/conventions/check-conventions.md`).
Re-review: `check:security` prints `security-quality: PASS (13 changed files, 1 security scope(s))` on commit 6d8fcf2f9; gate and scoped tests green after the test typing fix. After the coordinator fix 015010555 (R012 async throw and rethrow), `check:security` prints `security-quality: PASS (18 changed files, 1 security scope(s))`; gate and affected tests green (56 pass). After the review r1 fix b5ef26575 (R012 callbacks and returned promises; checker-only, no runtime source change), `check:security` prints `security-quality: PASS (21 changed files, 1 security scope(s))`; gate green, affected tests 61 pass.
Status: PASS
