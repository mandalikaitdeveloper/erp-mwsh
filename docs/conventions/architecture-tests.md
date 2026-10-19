# Architecture Tests

> Design-time counterpart: the rule catalog in `.agents/skills/backend-dev-flow/references/rules.md` (checker codes map to rule IDs there).

Structural SOPs enforced automatically. Run: `bun test src/test/arch/`.

## Split

- **Structural** (this suite, ArchUnitTS): import direction, cycles, naming,
  file location, DB-isolation. Cannot inspect function bodies.
- **Semantic** (R002–R007, `bun run check:conventions`): see
  `docs/conventions/check-conventions.md` and `scripts/check-conventions.ts`.

## Rules

| ID | Rule | SOP source |
|----|------|------------|
| L1 | schema must not import service/controller/route | architecture-rule.md |
| L2 | service must not import controller/route | architecture-rule.md |
| L3 | controller must not import route | architecture-rule.md |
| D1 | controller/route/schema must not import config/prisma.ts | backend-service, repositories-rule.md |
| B1 | src/lib/** must not import src/modules/** | architecture-rule.md (libs business-agnostic) |
| C1 | src/modules/** acyclic | general |
| C2 | src/lib/** acyclic | general |
| N1 | module files use approved suffix | backend-dev-flow |
| N2 | canonical layer files only in src/modules/**; no repository layer | repositories-rule.md |
| S1 | services do not import across top-level features (share via lib) | backend-dev-flow |

## Implementation notes

- Rules call ArchUnitTS via `.check({ allowEmptyTests: false })` (the
  Bun-compatible path; the `toPassAsync()` matcher is not Bun-registered).
  `allowEmptyTests: false` turns a glob that matches no files into a failure,
  so selector typos surface instead of passing green.
- N2b (no `repositories/` folder) and S1 use a `Bun.Glob` filesystem scan
  because ArchUnitTS naming asserts on filenames, not folder presence or
  cross-feature import provenance.

## Adding an exception

Add `{ except: { inPath: "<path>" } }` to the rule's selector and a comment
explaining the justification. Exceptions are reviewed like code.

## Known limits (need ESLint/ts-morph, not archunit)

ArchUnitTS only checks **internal** dependencies, so these external-import
rules are out of scope here:

- "service must not import `hono` Context" — external import.
- "only service imports `@prisma/client`" — external import; D1 covers the
  local `config/prisma.ts` proxy instead.
