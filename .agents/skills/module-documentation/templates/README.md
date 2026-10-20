# <Module name>

Status: planned (<plan path>) | implemented
Owner modules: backend `apps/api/src/modules/application/<module>/`, contract `packages/shared/src/<module>/`, frontend `apps/web/src/features/<module>/`
Base path: `/api/app/<base-path>`
Plans: [YYYY-MM-DD-<topic>](../../plans/YYYY-MM-DD-<topic>.md)

## Purpose

<2–4 sentences: the problem this module solves and for whom. Use the terms from
docs/product-context.md.>

## Codebase findings

<From discovery (`docs/conventions/discovery.md` §5): exists, reuse, affected, not found,
practice with sources, recommendation. Evidence as `path:line`.>

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| <role> | <action> | `<module>:<feature>:<action>` | own warehouse / all | planned |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- <capability>

Out of scope:
- <capability and why>

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | <rule, one sentence> | service / DB constraint / form | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given <state>, when <action>, then <result> | <test name or "visual"> |

## Abuse cases

Required when the module touches money, stock, permissions, imports, exports, or scoped data
(AB4 is then mandatory). Delete this section otherwise. Each row becomes one test (T11).

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered price | Client sends `price` or `total` in the body | 422 `VALIDATION_ERROR`; server computes the total | S10 | <test name> | planned |
| AB2 | Double submit | The same create request sent twice, or in parallel | One effect; the second gets 409 `CONFLICT` or the same record | S11 | <test name> | planned |
| AB3 | Oversell race | 20 parallel issues of the last unit | One success, others 409; stock never negative | D12–D14 | <test name> | planned |
| AB4 | Cross-scope read | An actor without the warehouse or outlet scope requests a record id | 404 `NOT_FOUND`; not in the list | S09 | <test name> | planned |

## SOP decisions

Only rules where the design makes a choice.

| Rule | Decision | Reason |
|---|---|---|
| D11 | Soft delete with `deleted_at` | Records must stay restorable |

## Open questions

- <question> — owner: <user | agent>, blocks: <what>
