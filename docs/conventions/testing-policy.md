# Testing policy

This policy defines TDD scope for this repository and takes precedence over generic skill instructions requiring tests for every production change. No additional approval is needed for the UI workflow below.

| Scope | Required approach |
| --- | --- |
| Backend features, logic, endpoints, bug fixes | Mandatory RED → GREEN → REFACTOR with meaningful service/route/integration tests. |
| Shared Zod contracts | Test validation, normalization, and boundary cases at the canonical `packages/shared` source; do not duplicate schema tests in FE just to test imports. |
| Frontend service/transport logic | TDD for request mapping, response handling, errors, SSR behavior, and authentication boundaries. |
| Frontend hooks/query/state logic | TDD for query keys, enabled conditions, cache invalidation, mutations, races, and meaningful state transitions. |
| Frontend presentation components | No mandatory TDD or component unit tests for colors, layout, typography, markup, labels, prop forwarding, or standard dialog/button wiring. Use visual/browser review and existing checks. |

For component work, keep business decisions in schema/service/hooks or pure helpers and test them there. Do not extract trivial presentation code solely to create tests. A component integration or browser test is warranted only when a concrete behavioral risk cannot be covered reliably at those layers, or when explicitly requested. State that risk; do not require a test for every component or use component coverage quotas.

UI verification: inspect affected screens/interactions, light/dark states when relevant, responsive layout, keyboard/focus and contrast. Check loading/error/empty states relevant to the change. Report unavailable browser verification honestly; build success alone does not prove visual correctness. No new visual-test framework or snapshot suite is required for routine styling work.

Existing tests and CI gates remain in force. Run relevant tests, typecheck, lint/convention checks, and build as required by the repository. Do not delete tests, lower coverage thresholds, or bypass gates merely because component TDD is no longer mandatory. Update an existing test when intentional behavior changes invalidate it.

Frontend commands run from `apps/web`: `bun run test` runs the complete suite; `bun run test:logic` covers logic and hook tests; `bun run test:ui` covers existing component tests. `bun run gate` retains conventions, architecture and typecheck before logic tests. CI runs UI tests in the separate mandatory `frontend-ui` job. The root partition regression verifies that logic, UI and architecture cover every discovered test exactly once. Do not drop colocated stock tests or JSX hook tests when changing the partition. Optional TDD for new presentation work does not make existing UI checks optional.

Planning and review: classify tasks by layer first. Require RED/GREEN evidence for BE/shared contracts/FE logic. For presentation tasks, record visual/browser verification instead; do not generate placeholder failing render tests or require permission to omit them. For mixed UI/logic work, apply each workflow to its own part.
