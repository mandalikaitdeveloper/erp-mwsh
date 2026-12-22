# Backend security evidence — item S12d follow-ups, plan b (#736), T7

Skill: backend-security-review
Scope: apps/api (T7 test files; the take cap of the contract at b2f0c4e43 is read as the behavior under test). The T7 diff changes six test files and no production source.
Findings: none. The T7 commit adds route cases for `take` 500 (200) and 501 (422, tracking 400) on the FG and RM lists, the four issuance list and rekap routes, the outlet view, the safety stock detail and summary, and the tracking list, shipments, and changes. It also replaces `take=101` cases with `take=501`.
Remediation: none needed. Observation for the code review: a `take` of 500 on the in-memory outlet lists reads up to 500 rows per call. The schema cap (BR3, BR4, AB1) is the bound, and the new `take=100000` cases in the view and safety stock tests prove that the 422 comes before the service runs.
Re-review: checked on `91df67b753` (T7 commit `6d95fc0f60` plus the review r1 fix, a test-only change). `NODE_OPTIONS=--max-old-space-size=6144 bun run --cwd apps/api gate`: exit 0 (conventions, arch, typecheck). `bun run check:parity`: exit 0. Every new test case passes.
Status: PASS

## Backend Security Review — item S12d follow-ups, T7

Entry points reviewed: 0 (no handler, route, or service function body changed in this launch; the 12 list routes were read for their `requirePerm` and `validate("query", …)` order)

### Coverage (owasp.md)
- Access control (`requirePerm`, scope, IDOR): n/a: no route change. Each list route keeps `requirePerm` before `validate`; the tests send a token with only the read key.
- Injection (raw SQL, sort whitelists): n/a: no query change.
- Input validation and limits (S20 resource consumption): the cap is 500, set by the contract. The tests prove 422 or 400 at 501 and at 100000 on every touched route.
- Data exposure in responses and logs: n/a: no response or log change.
- Integrity (idempotency, races, posted records): n/a: read routes only.
- Jobs, uploads, integrations: n/a: none touched.
- Supply chain: n/a: no `package.json` or lockfile change.

### Open items outside this launch
- Four tests fail on the base of this branch and are outside T7 paths: `item-report.test.ts` (FG and RM AC14, S2B export row has one more blank cell) and the import tests (S2B export re-import, WB21 "Format CSV tidak valid"). Likely cause: the special test required column of #1028. The orchestrator must assign them.
