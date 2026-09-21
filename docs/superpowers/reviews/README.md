# Reviews

Task/layer evidence records referenced by `docs/ai-development-flow.md` §7
("Reviews and evidence") — task, layer, owner, mode, base and contract
commit, touched files, applicable skills/SOP rules, implementation evidence,
commands run with results, security/code-review findings and resolution,
STEP-BY-STEP checkpoint approvals, and remaining risks.

Naming follows `docs/superpowers/specs/` and `docs/superpowers/plans/`:
`YYYY-MM-DD-<topic>-evidence.md`.

## Security evidence

When changed production files touch `apps/api/src/` or `apps/web/src/`, add a
file named `YYYY-MM-DD-<topic>-security-evidence.md` in this directory. The
`check:security` gate requires the applicable skill names, reviewed scope,
findings and remediation (or an explicit `none` result), re-review status, and
the exact final marker `Status: PASS`.

```md
# Security evidence

Skills: backend-security-review, frontend-security-review
Scope: <changed BE/FE production paths>
Findings: none
Remediation: none
Re-review: completed after remediation
Status: PASS
```

Use only the applicable skill name for a backend-only or frontend-only change.
This file records the manual review; the automated scanner is an additional
high-confidence gate and does not replace the checklist.
