# CODE review r2 — act-as, track fe

Reviewed commit: 9c3f3cedcc0d6c8a256acf64f34aea8bfd4265b3 (branch feature/act-as-fe)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (new session)
Author: claude:sonnet worker (Orca)
Target: delta `git diff 5ce8f6e0b..9c3f3cedcc0d6c8a256acf64f34aea8bfd4265b3` (7 files); previous round `docs/reviews/2026-11-17-act-as-code-fe-r1.md`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] s1-auth F1 and s5-ui F2 are fixed, with regression tests that fail without their fixes. s5-ui F1 remains incomplete when a 404 arrives with cached grant data.

Findings:
- id: F1
  severity: medium
  rule: FU04
  path: apps/web/src/features/user/act-as-grant/components/act-as-grant-dialog.tsx:68
  evidence: `hasGrant` uses `grant.data`, while `loadFailed` treats every 404 as an empty grant. If a cached grant remains after another admin revokes it, a refetch can return 404 while TanStack Query retains that data. The dialog then shows stale divisions and enables Simpan and Cabut hak. The new tests cover 404 only with `data: undefined` at [act-as-grant-dialog.test.tsx:68](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/act-as-fe/apps/web/src/test/user/act-as-grant-dialog.test.tsx:68).
  fix: Treat 404 as no grant even when cached data remains. Reset the form to an empty selection, hide Cabut hak, and add a regression test for cached data plus 404.

Coverage: Read the R1 review, the full R2 delta, and all seven changed files in the worktree. Checked the three accepted findings, their added regression tests, the frontend rule catalog, and the grant hook and service for query behavior.
Limitations: Did not run tests or gates, as instructed.
## Dispositions

- F1 (medium): accepted. A 404 means "no grant" also when the query cache still holds an older grant: the dialog resets to an empty selection and hides Cabut hak. Regression test with cached data plus a 404.

Candidate lessons: none. A missed state in the r1 fix.
