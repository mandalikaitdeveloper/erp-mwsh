# Frontend security evidence — warehouse-followups

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/transfer, apps/web/src/features/warehouse/stock, apps/web/src/features/outlet/stock
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (HEAD `33671da8e`) → `security-quality: PASS (49 changed files, 1 security scope(s))`
Status: PASS

## Review basis

- Diff reviewed: `git diff 3aaa29cf5..488f1c651 -- apps/web` (plan `docs/plans/2026-11-28-warehouse-followups.md`, T1 and T2).
- T1 (#501): `transfer-preparer.ts` reads the `timeline` the detail response already returns and the id in
  `currentUserAtom`. It hides "Setujui" and "Tolak" for an actor of a `PREPARE` or `REQUEST_SEND` event and shows a
  note. Authorization (FS01): UX only. The server keeps `requirePerm` and `assertNotPreparer` (BR6); a crafted
  request from the preparer is still refused. The `<Can perm={PERMISSIONS.warehouse.transferApproveSend}>` gate and the source
  scope check stay. No new request, request field, or URL value. No token or Web Storage use.
- Act-as (ADR 0007): `currentUserAtom` holds the act-as target, the same account the server records as the actor.
- T2 (#503): header text "UPDATE TERAKHIR" → "DIPERBARUI" in three column files. Text only.
- Rendering (FS03): the note is a fixed string; no `dangerouslySetInnerHTML`, no print builder change.

## Coverage

- Idempotency and race conditions: no mutation changed; the approve and reject hooks are unchanged.
- N+1: no new API call; the helper reads data already loaded.
