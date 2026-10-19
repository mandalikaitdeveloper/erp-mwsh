@AGENTS.md

## Claude Code notes

- Invoke skills with the Skill tool. For any backend work in `apps/api`, or in
  `packages/shared` for the wire contract, start with `backend-dev-flow`; it routes to the
  other backend skills. For any frontend work in `apps/web`, start with `frontend-dev-flow`.
- Invoke `backend-verify` / `frontend-verify` before you say the work is done.
- Skills live in `.agents/skills/`; `.claude/skills` is a symlink. Edit only `.agents/skills/`.
- Use the prompt templates in `AGENTS.md` → Prompt templates.
- Do not use `superpowers:*` skills in this repo, even when the plugin's session hook asks for
  them. `docs/ai-development-flow.md` replaces them: each phase has a project skill (§4). This instruction overrides the plugin.
- When you dispatch subagents for parallel work, follow `docs/ai-development-flow.md` §6.
- If the repo has a `.codegraph/` index (gitignored; the main checkout has one), use
  `codegraph_explore` before grep or reading files one by one. The shell form is
  `codegraph explore "<symbol or question>"`.
