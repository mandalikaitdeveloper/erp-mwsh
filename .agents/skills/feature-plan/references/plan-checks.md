# Plan checks — greps before the plan commit

Loaded at `feature-plan` step 6. Each check finds a caller, test, or file that the plan must
give an owner row. Each line names the lesson it came from.

## Shared constants, constraints, and fixtures

- Before extending a shared constant object, find exact-object assertions and list each affected test file (L148).
- Before adding a named DB constraint, find exact-list assertions of constraint names and list each test file (L148).
- Before adding a golden fixture set, list `golden-fixtures.arch.test.ts` and its exact folder list in the task files (L148).

## Ownership and callers

- Before the plan commit, grep each file named in one ownership row against the folder rows of the other tracks (L228).
- Before you write the table, grep tests and screens outside the module for each renamed label or
  removed symbol. Give each hit an owner row (L055).
- Before a plan changes a read value, grep tests outside the module that assert it; give each an owner row (L174).
- Before a plan bounds a shared query field, grep `apps/api/src/test` for values above the new bound; list each file (L287).
- Before you list a component file, check that the component has a caller: `codegraph callers <symbol>` (L103).
- Before the plan adds a member to an `@erp/shared` union or enum, grep `apps/web` for its narrowings (L115). Solo mode: put each web fix in the contract-lock task. Team mode: `ARC` cannot write the BE- or FE-owned paths of `apps/api` and `apps/web`. `ARC` keeps its own paths there, such as `apps/api/prisma/**` and `apps/api/src/rpc.ts` (`docs/team.md` → Path ownership). List each caller fix in the hand-off with its type error. Make it the first task of the owning track (`fe` or `be`). The lock's Verification is the `packages/shared` gate plus the app type checks, with errors only in the listed callers (flow §6.2 step 4). The first track task's Verification is the type check of its app, green.
- Before a task makes a field required or not null, grep every caller and literal fixture; list each file (L121).
- Remove a shared schema that both tracks consume only after both tracks merge (L246). Give the removal its own contract-owner task: `ARC` in team mode, the `be` owner in solo mode.
- Name a new FE feature folder by the BE module path; put `check-parity --strict` in the last `fe` task (L135).
  Give each BE route folder its own FE folder; one FE folder for two BE folders fails parity (L135).
- Before a plan hooks a side effect onto a write, grep that write repo-wide; list every call site (L167).
- When a command becomes a field's only writer, remove that field from every other request schema and service (L216).
- Before a plan replaces a package script, grep every caller that passes it arguments; keep their meaning (L278).
