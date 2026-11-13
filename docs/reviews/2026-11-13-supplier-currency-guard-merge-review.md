# Merge conflict resolution review

Reviewed commit: c5f9d76d
Reviewer: Claude CLI, opus, effort high
Scope: merge origin/main 7ccefd1e; lesson ID collision only.

Verdict: APPROVED

Summary: The merge keeps both lessons with unique IDs. Main's frontend lesson is L152 and this branch's rollback-wrapper lesson is now L154. Every reference this branch makes to its own lesson now says L154. The only source-file edit is one comment in the migration test, so the migration SQL and the test logic did not change.

Findings: none. No high, medium, or low finding remains.

Coverage:
- `.agents/prompt-review.md`, read in full.
- `/tmp/supplier-currency-guard/merge-fix.diff`, read in full (161 lines, 11 files).
- `docs/lessons/README.md:170-182`:
  - Rows L141 to L154 each appear once.
  - Row 181 is main's frontend L152 ("record scrollLeft, scrollWidth…").
  - Row 182 is the database L154 ("Validate rewritten transaction boundaries…").
  - The L154 row text matches the Rule section of its lesson file exactly.
- `docs/lessons/L152-uit-table-scroll-before-judging.md`, read in full. It is main's content and the merge did not change it.
- `docs/lessons/L154-validate-migration-rollback-wrapper.md`, read in full.
  - The title says L154.
  - The body has no other lesson ID.
  - The diff shows a rename at 95% similarity, and the title is the only changed line.
- Glob of `docs/lessons/L15*`: L150, L151, L152-uit, and L154-validate exist. No `L152-validate-*` file is left.
- `apps/api/src/test/migration/supplier-material-currency.migration.test.ts:296-336`:
  - Only the comment at :304 changed (L152 → L154).
  - The `migrationWithinSavepoint` rewrite, the deny pattern, the whole-line savepoint checks, and the four wrapper tests are the same as in the approved e9113035 source.
- Repo-wide Grep for `L15[23]`:
  - Every supplier-currency-guard reference uses L154: the test file, plan ledger rows :209, :212 and :217, the security record :70, r1-slice1 :124, r1-slice2 :114, r2 :14/16/45/69/115, r3 :43 and r4 :48.
  - The L152 references that remain all belong to main's lesson: `frontend-testing` SKILL.md:154, `docs/plans/2026-11-13-master-unit-global-read.md:117`, the L152 file, and README row 181.
  - The two `#L154-L198` matches in the rm-notes review records are line anchors in links. They are not lesson IDs.
- In the review records, the diff changes only the lesson ID token. The rest of the reviewers' text is the same.
- Repo-wide Grep for conflict markers (`^<<<<<<<`, `^=======$`, `^>>>>>>>`): none found.
- Glob of the `202611*` migrations: `20261113090000_supplier_material_currency_guard` is the latest. No migration from main sorts after it, so no timestamp rename is needed. The diff does not touch any `migration.sql`.
- Integrity classes and the OWASP rows: n/a for this round. The fix diff changes no route, service, schema, query, permission, or wire contract. The earlier rounds (r1–r4, approved at e9113035) cover them for the unchanged source.

Limitations:
- I had no shell or git access. I could not confirm that `merge-fix.diff` is the complete merge resolution against the pre-merge branch and main 7ccefd1e. I also could not confirm that main's incoming files arrived unchanged. My conclusion that no other source changed comes from the diff the author supplied plus the targeted Grep and Glob checks above.
- I did not open the files that main's merge brought in, other than the L152 lesson and the README.
- I did not run the tests, gates, migrations, or `lessons check`, as you instructed. The author's rerun of backend verification and migrations after the merge is still the evidence the merge needs.


## Author disposition

Approved with zero findings. L152 from main is preserved; this branch uses L154.
The original review records retain their wording except the lesson ID references required by L118.
No new lesson: existing L118 covers merged lesson ID collisions.
