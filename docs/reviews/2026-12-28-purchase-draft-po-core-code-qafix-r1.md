# CODE review — purchase-draft-po-core, QA fix delta round 1

- Reviewed commit: `6ca08ddad4` (diff `6c53d7b374..6ca08ddad4 -- apps packages`: live QA gap fixes, blocker links, QA Q1, Q3, Q4, Q6)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slices pu1-qafix-s1 (list, bulk, Q3, Q6) and pu1-qafix-s2 (blocker links, Q1, Q4) in detached review worktrees; `git status --short` empty after each run
- Verdict: APPROVED (0 findings)

## Reply — pu1-qafix-s1

Verdict: APPROVED  
Summary: I found no open findings in the reviewed change. The added assertions cover the reported AB6, Q6, and list state gaps.

Findings:
- None.

Coverage: Reviewed the requested focus files, the diff, the AB6 and Q6 QA evidence, relevant plan ledger entries, and the PO blocker, list count, list label, and Sumber requirements. Applied the relevant frontend and backend rule catalogs, review checklists, design guidance, and testing policy. Considered idempotency, concurrent writes, and N+1 scenarios; this slice adds no affected write path or database query.

Limitations: Tests and gates were not run, as instructed.

## Reply — pu1-qafix-s2

Verdict: APPROVED  
Summary: [Certain] The reviewed changes address the blocker links, WO IDs in Sumber, and act-as visibility requirements. I found no open high or medium issues.

Findings:
- None.

Coverage: Reviewed the focused blocker, editor, detail, form, line-table, and helper code; the blocker-link, detail-blocker, form-page, Sumber, and helper tests; the relevant `ui.md` requirements; and the supplied diff. Checked Q1 and Q4 against their stated requirements and implementation.
Limitations: Tests, gates, and browser verification were not run, as instructed.
