<!-- rtk-instructions v2 -->

# RTK (Rust Token Killer) - Token-Optimized Commands

## Golden Rule

**Always prefix commands with `rtk`**. If RTK has a dedicated filter, it uses it. If not, it passes through unchanged. This means RTK is always safe to use.

**Important**: Even in command chains with `&&`, use `rtk`:

```bash
# ❌ Wrong
git add . && git commit -m "msg" && git push

# ✅ Correct
rtk git add . && rtk git commit -m "msg" && rtk git push
```

## RTK Commands by Workflow

### Build & Compile (80-90% savings)

```bash
rtk cargo build         # Cargo build output
rtk cargo check         # Cargo check output
rtk cargo clippy        # Clippy warnings grouped by file (80%)
rtk tsc                 # TypeScript errors grouped by file/code (83%)
rtk lint                # ESLint/Biome violations grouped (84%)
rtk prettier --check    # Files needing format only (70%)
rtk next build          # Next.js build with route metrics (87%)
```

### Test (90-99% savings)

```bash
rtk cargo test          # Cargo test failures only (90%)
rtk vitest run          # Vitest failures only (99.5%)
rtk playwright test     # Playwright failures only (94%)
rtk test <cmd>          # Generic test wrapper - failures only
```

### Git (59-80% savings)

```bash
rtk git status          # Compact status
rtk git log             # Compact log (works with all git flags)
rtk git diff            # Compact diff (80%)
rtk git show            # Compact show (80%)
rtk git add             # Ultra-compact confirmations (59%)
rtk git commit          # Ultra-compact confirmations (59%)
rtk git push            # Ultra-compact confirmations
rtk git pull            # Ultra-compact confirmations
rtk git branch          # Compact branch list
rtk git fetch           # Compact fetch
rtk git stash           # Compact stash
rtk git worktree        # Compact worktree
```

Note: Git passthrough works for ALL subcommands, even those not explicitly listed.

### GitHub (26-87% savings)

```bash
rtk gh pr view <num>    # Compact PR view (87%)
rtk gh pr checks        # Compact PR checks (79%)
rtk gh run list         # Compact workflow runs (82%)
rtk gh issue list       # Compact issue list (80%)
rtk gh api              # Compact API responses (26%)
```

### JavaScript/TypeScript Tooling (70-90% savings)

```bash
rtk pnpm list           # Compact dependency tree (70%)
rtk pnpm outdated       # Compact outdated packages (80%)
rtk pnpm install        # Compact install output (90%)
rtk npm run <script>    # Compact npm script output
rtk npx <cmd>           # Compact npx command output
rtk prisma              # Prisma without ASCII art (88%)
```

### Files & Search (60-75% savings)

```bash
rtk ls <path>           # Tree format, compact (65%)
rtk read <file>         # Code reading with filtering (60%)
rtk grep <pattern>      # Search grouped by file (75%)
rtk find <pattern>      # Find grouped by directory (70%)
```

### Analysis & Debug (70-90% savings)

```bash
rtk err <cmd>           # Filter errors only from any command
rtk log <file>          # Deduplicated logs with counts
rtk json <file>         # JSON structure without values
rtk deps                # Dependency overview
rtk env                 # Environment variables compact
rtk summary <cmd>       # Smart summary of command output
rtk diff                # Ultra-compact diffs
```

### Infrastructure (85% savings)

```bash
rtk docker ps           # Compact container list
rtk docker images       # Compact image list
rtk docker logs <c>     # Deduplicated logs
rtk kubectl get         # Compact resource list
rtk kubectl logs        # Deduplicated pod logs
```

### Network (65-70% savings)

```bash
rtk curl <url>          # Compact HTTP responses (70%)
rtk wget <url>          # Compact download output (65%)
```

### Meta Commands

```bash
rtk gain                # View token savings statistics
rtk gain --history      # View command history with savings
rtk discover            # Analyze Claude Code sessions for missed RTK usage
rtk proxy <cmd>         # Run command without filtering (for debugging)
rtk init                # Add RTK instructions to CLAUDE.md
rtk init --global       # Add RTK to ~/.claude/CLAUDE.md
```

## Token Savings Overview

| Category         | Commands                       | Typical Savings |
| ---------------- | ------------------------------ | --------------- |
| Tests            | vitest, playwright, cargo test | 90-99%          |
| Build            | next, tsc, lint, prettier      | 70-87%          |
| Git              | status, log, diff, add, commit | 59-80%          |
| GitHub           | gh pr, gh run, gh issue        | 26-87%          |
| Package Managers | pnpm, npm, npx                 | 70-90%          |
| Files            | ls, read, grep, find           | 60-75%          |
| Infrastructure   | docker, kubectl                | 85%             |
| Network          | curl, wget                     | 65-70%          |

Overall average: **60-90% token reduction** on common development operations.

<!-- /rtk-instructions -->

## Execution Mode: Parallel by Default

When executing any multi-task plan (superpowers `executing-plans`, `subagent-driven-development`, or ad-hoc TaskCreate batches), **default to parallel dispatch**. Spawn independent tasks as concurrent subagents via a single message with multiple `Agent` tool calls.

**Sequential only when:**

- Task B reads output of Task A (data dependency)
- Tasks edit the same file/section (write conflict)
- Within a single layer's file: migration → service consuming the new column in
  that same service file (chain) — NOT "FE waits for BE" (see Contract-First below)
- TDD: test file must exist before impl

**Parallel OK (most common):**

- Multiple new service files in different modules
- Backend service + unrelated frontend component
- Separate test files for isolated units
- Independent feature branches of the same plan

**Hybrid:** sequential at phase level (Fase 1 → Fase 2), parallel within each phase.

If a task touches a shared file but in different sections, ask the user once before dispatching. Otherwise, dispatch parallel without asking.

### Contract-First Fork Point (BE/FE split)

**Iron rule:** once the shared Zod contract in `@erp/shared` is committed, BE and FE are
two independent parallel tracks. FE does **not** wait for the DB migration, Prisma
generate, or any BE service/controller/route file — FE only imports from
`@erp/shared`, never from `apps/api`. This is stated explicitly in every module's
design spec (§"Monorepo development flow") and in `start-feature`'s Build-phase table
("backend-dev-flow and frontend-dev-flow run in parallel once the Contract step... is
committed — not sequentially").

```
Shared schema (@erp/shared) committed  ← the ONLY real fork point
        │
   ┌────┴─────────────────────────┐
   ▼                                ▼
BE track                          FE track (starts immediately)
DB migration ← gate, BE-only        │
   │                              split further by sub-domain
   └─ Service → Controller/Route    (e.g. FE-FG ∥ FE-RM), file-disjoint
      split further by sub-domain
      (e.g. BE-FG ∥ BE-RM)
```

**Do not gate FE tasks behind a DB/migration task in a plan or dispatch.** If a plan's
task list orders FE after the DB task, that is a documentation ordering artifact, not a
dependency — verify before treating it as sequential. When writing a new plan (`writing-plans`)
for a module touching both `apps/api` and `apps/web`, state this fork point explicitly
(e.g. in Global Constraints) so execution doesn't default to reading task numbers as
a strict sequential chain.

## Backend SOP — design-time

For any backend brainstorming/spec/plan under `apps/api/src/modules/**`, follow the
authoritative directive in the root `CLAUDE.md` section "Backend SOP —
design-time enforcement" and `docs/conventions/sop-design-rules.md`. The spec and
plan MUST include a complete **SOP Compliance** section.

## Frontend SOP — design-time

For any frontend brainstorming/spec/plan under `apps/web/`, follow the
authoritative directive in the root `CLAUDE.md` section "Frontend SOP —
design-time enforcement" and `docs/conventions/frontend-sop-design-rules.md`. The
spec and plan MUST include a complete **SOP Compliance** section.
