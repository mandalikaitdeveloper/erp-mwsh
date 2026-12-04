---
name: github-tracking
description: 'Mirrors an approved plan onto GitHub (one milestone per plan, one issue per track with the tasks as a checklist, labels) and keeps it current: ticks a task when its commit lands, closes the track issue when its PR merges, closes the milestone at branch finish, and offers the branch cleanup choice (auto-delete on or off, restore a deleted branch) through scripts/gh.ts, no gh CLI. Use after the user answers yes to the tracking question in start-feature step 4, when feature-execute commits a task, when branch-finish opens or merges a PR, or when the user says "buat issue", "milestone", "update issue", "tutup issue", "hapus branch", "pulihkan branch".'
---

# GitHub Tracking

GitHub is the work board; the plan in `docs/plans/` stays the source of truth. This skill
copies the plan onto GitHub once and keeps the two in step at fixed moments. It never adds a
task or a decision that the plan does not have.

**Gate:** the user answered `yes` to `GitHub tracking` in `start-feature` step 4, and the plan
is approved. On `no`, every step below is skipped and nothing else changes.

## Script

```bash
bun .agents/skills/github-tracking/scripts/gh.ts <group> <action> [--option value]
```

Token: `GH_TOKEN`, else the git credential helper. Repo: the `origin` remote. Run from the
repo root (origin: `mandalikaitdeveloper/erp-flamboyan`). `help` (or no arguments) prints the command list.
Tests: `bun test ./.agents/skills/github-tracking/scripts/`. They need no `node_modules`. CI does not run
them yet: `bun run test:scripts` covers only `scripts/__tests__`.
`create` commands print one value (a
number or a URL), so the caller can store it in the plan; the read commands print a few lines. Needs network access to
`api.github.com` and keychain access for the credential helper; in a sandboxed session, allow
both first.

Commands that change shared state (`milestone create`/`close`, `issue create`/`close`,
`branch restore`, `setting auto-delete`, `pr create`) stay behind a permission prompt; expect
one prompt per track issue plus the milestone at plan approval. Only `labels ensure`, `issue tick`, `pr checks`,
and `pr view` are safe to pre-approve.

## Moments

| Moment | Skill that calls it | Action |
|---|---|---|
| Plan approved | `feature-plan` step 9 | `labels ensure`; `milestone create` (title = plan file name without the date); one `issue create` per track from `templates/issue-track.md`, body written to a temp file outside the repo; write the numbers into the plan's `## GitHub` section. If the plan already has a `## GitHub` block with numbers, do not create again |
| Task committed | `feature-execute` step 3.9 | `issue tick --number <track issue> --task <T#>` |
| Gates closed | `branch-finish` step 2 | `issue tick --task G1` (security) and `--task G2` (code review) per track issue |
| PR opened | `branch-finish` step 5 | PR body gets `Closes #<issue>` per track issue it completes, and `Milestone: #<n>`. A track PR into a feature branch (not `main`): `--base <feature branch>` |
| PR merged | `branch-finish` step 6 | `issue close` for any track issue still open; `milestone close` when every track issue is closed |
| Branch cleanup | `branch-finish` §6. Auto-delete on: ask before the §5 push. Off (`POLICY.md`): ask `hapus branch?` after the merge | see below |

A Standard-tier plan has one track: one issue. A Bug-tier fix has a plan mini and no milestone;
the bug report is the record. Do not create issues for it unless the user asks.

## Issue content

One issue per track, title `<plan topic> — <track>`, labels `track:<track>` and
`job:<job type>`. Body from `templates/issue-track.md`: the plan link, the module docs link,
one checkbox per task (`- [ ] T4 service — apps/api/src/modules/application/<m>/<scope>/<scope>.service.ts`), the
`Verification` of each task, and the owner from the plan's ownership table. The checklist
is the only part that changes later.

## Plan section

`feature-plan` adds this block after `## Execution Context` when tracking is on:

```markdown
## GitHub

- Milestone: #<n>
- Issues: contract #<n>, be #<n>, fe #<n>, docs #<n>
- Branch cleanup: <auto-delete | ask after merge> (repo setting, `POLICY.md`); a `keep` choice is a ledger `cleanup` row
```

## Branch cleanup

`POLICY.md` records the repo setting `delete_branch_on_merge` as off. If it changes, update
`POLICY.md` first. When it is on, at
`branch-finish` step 6, before the user merges, ask once:

```text
Branch cleanup setelah merge? 1 = hapus otomatis (default repo), 2 = simpan branch
```

When it is off, skip this question: `branch-finish` asks `hapus branch?` after the merge.

- `1`: nothing to do.
- `2`: record `keep` as a `cleanup` row in the plan's ledger (a new ledger row keeps the approval
  valid; `POLICY.md` → Manual merge rule, item 3). After the merge, restore the branch:
  `branch restore --name <branch> --sha <head sha>`. GitHub deletes it first; the restore
  recreates the ref at the same commit.
- To change the repo default for every future merge: `setting auto-delete --value off` (then
  `branch-finish` asks `hapus branch?` after each merge and runs `git push origin --delete`
  on `yes`). Only on the user's explicit request; record the change in `POLICY.md`.

## Rules

- The script prints what it created. Write each number into the plan's `## GitHub` block as
  soon as it prints, so a run that fails halfway leaves no orphan: the next run creates only
  what the block does not have yet. Commit the block with the plan approval.
- A tick, close, or restore that fails (network, missing checkbox) is reported, never
  retried silently, and never blocks the task commit. The plan ledger is still the evidence.
- Never create a milestone or an issue before the plan is approved: the task list is not
  final before that.
- Never edit issue text by hand to add scope. Change the plan, then update the issue body.
