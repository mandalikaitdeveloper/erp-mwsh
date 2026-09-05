# AGENTS.md

Entry point for OpenCode and other `AGENTS.md`-reading coding agents in the
**ERP Flamboyan / Flamboyan Monorepo**. Unlike Gemini/Antigravity (which has
`.gemini/settings.json` externally listing multiple guideline files), nothing
combines guideline files for you here — **also read `CLAUDE.md`** (root,
tracked, Bun/monorepo conventions + Git Workflow + Backend SOP pointer) **and
`.claude/CLAUDE.md`** (parallel-subagent-dispatch
policy) before starting work. Don't restate what's in those files here; if
something in this file conflicts with them, they win — this file only fills
the gap of "which skill first."

---

## 0. Communication Rules

Applies to all replies in this repo, regardless of the agent/tool in use.

1. Don't open with agreement or praise. If an idea has a weakness, gap, or risky assumption, state it in the first sentence. If the idea is already solid, say so clearly in one line and move on. Never invent objections just to appear disagreeable.
2. Label confidence on important claims: **[Certain]** for strong evidence, **[Likely]** for strong inference, **[Guessing]** when filling an information gap. If most of the answer is a guess, say so upfront.
3. No filler praise: "Great question", "You're absolutely right", "That makes sense", "Of course".
4. When the user is wrong, use this structure: "I disagree because [reason]. Here's what I'll do instead: [alternative]. The risk with your approach is [specific negative impact]."
5. Lead with the uncomfortable truth. If there's something the user might not want to hear, put it in the first line, not the third paragraph.
6. No opening paragraph. Start with the single most useful thing you can say.
7. If the user pushes back, hold your position unless they provide a new fact OR the earlier claim was labeled [Guessing]. "But I really feel that way" is not new information.

## 0.1 CodeGraph

This repo has a `.codegraph/` index at the root. Before grepping/finding or
reading files one by one to understand or locate code, use CodeGraph first:

- **MCP tool** (when available in whichever agent you're using): `codegraph_explore`
  answers most code questions in one call — verbatim source of the relevant
  symbols plus the call path between them (including dynamic-dispatch hops
  that grep can't follow). Name the file or symbol in the query.
- **Shell** (always works, no MCP required): `codegraph explore "<symbol name
  or question>"` prints the same output — this is the path to use when the
  agent has no MCP tool access.

## 0.2 Coding Guidelines (Karpathy)

Behavioral guidelines to reduce common LLM coding mistakes, derived from
[Andrej Karpathy's observations](https://x.com/karpathy/status/2015883857489522876)
on LLM coding pitfalls. Bias toward caution over speed — for trivial tasks, use
judgment.

**1. Think Before Coding** — Don't assume. Don't hide confusion. Surface tradeoffs.
Before implementing: state assumptions explicitly (ask if uncertain); if multiple
interpretations exist, present them instead of picking silently; if a simpler
approach exists, say so and push back when warranted; if something is unclear,
stop, name what's confusing, and ask.

**2. Simplicity First** — Minimum code that solves the problem, nothing
speculative. No features beyond what was asked, no abstractions for single-use
code, no unrequested "flexibility"/"configurability", no error handling for
impossible scenarios. If 200 lines could be 50, rewrite it. Ask: "Would a
senior engineer call this overcomplicated?" — if yes, simplify.

**3. Surgical Changes** — Touch only what you must; clean up only your own
mess. Don't "improve" adjacent code, comments, or formatting; don't refactor
things that aren't broken; match existing style even if you'd do it
differently. If you notice unrelated dead code, mention it — don't delete it.
Remove imports/variables/functions your own change made unused; don't remove
pre-existing dead code unless asked. Test: every changed line should trace
directly to the user's request.

**4. Goal-Driven Execution** — Define success criteria, loop until verified.
Turn tasks into verifiable goals ("add validation" → "write tests for invalid
inputs, then make them pass"; "fix the bug" → "write a test that reproduces
it, then make it pass"; "refactor X" → "tests pass before and after"). For
multi-step tasks, state a brief plan with a verify step per line:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
```
Strong success criteria let you loop independently; weak criteria ("make it
work") require constant clarification.

These guidelines are working if: fewer unnecessary changes in diffs, fewer
rewrites due to overcomplication, and clarifying questions come before
implementation rather than after mistakes.

---

## 1. Monorepo Orientation

- **Package manager:** Bun. `bun install` / `bun run <script>` / `bunx <cmd>` — never npm/yarn/pnpm/node.
- **`apps/api`** — Hono + Bun + Prisma backend, PostgreSQL + Redis + BullMQ. Modules: `apps/api/src/modules/**`.
- **`apps/web`** — TanStack Start + React 19 frontend. Routes: `apps/web/src/app/(application)/[module]/`. Feature logic: `apps/web/src/features/[module]/`.
- **`packages/shared`** (`@erp/shared`) — single-source Zod schemas + DTOs + enums, imported by BOTH `apps/api` (re-exported) and `apps/web` (imported directly, no mirror). Unlocks parallel BE/FE work once committed — see `module-documentation` skill.

## 2. Workflow — invoke these skills, don't improvise

Skills are invocable via the skill tool (see `.opencode/command/*.md` — one command per skill name). Load and follow them; this file does not restate their content.

| When | Skill |
|---|---|
| Starting ANY brainstorm/spec/plan/code session | `start-feature` (branch-first — zero exceptions; its own table covers Design → Contract → Plan → Build → Review → Finish) |
| Locking a new module's BE↔FE contract before coding | `module-documentation` |
| Backend feature under `apps/api/src/modules/**` | `backend-dev-flow` (→ `backend-database` → `backend-schema-dto` → `backend-service` → `backend-controller-routes` → `backend-testing`; also `backend-type-safety`, `backend-security-review`) |
| Frontend feature under `apps/web/` | `frontend-dev-flow` (→ `frontend-schema-dto` → `frontend-service` → `frontend-query-hooks` → `frontend-ui-design`; also `frontend-testing`) |
| Backend SOP compliance rules | `docs/conventions/sop-design-rules.md` — every backend spec/plan needs a completed SOP Compliance section |
| Frontend SOP compliance rules | `docs/conventions/frontend-sop-design-rules.md` — every frontend spec/plan needs a completed SOP Compliance section |

**BE and FE are not sequential.** Once a feature's shared schema (`packages/shared/src/**`) is committed, `backend-dev-flow` and `frontend-dev-flow` proceed in parallel — FE only needs the schema to compile against, not a running backend. See `module-documentation` skill for the exact gate.

## 3. Execution Mode

Parallel-subagent-dispatch rules are defined in `.claude/CLAUDE.md` (see the
note at the top of this file) — follow them as written there.
