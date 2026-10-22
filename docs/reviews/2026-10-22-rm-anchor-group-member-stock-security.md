# Security evidence — RM anchor groups, member stock is the paired FG stock (Addendum A3)

Skill: backend-security-review (Fast security check, flow §2.1)
Scope: apps/api (modules/application/forecast/rm/internal/rm-planning.source.shared.ts, rm-planning.read.shared.ts comment, anchor-group/anchor-group.read.shared.ts comment, tests anchor-group.read.test.ts and rm-planning.anchor.test.ts)
Findings: no high, no medium, no low finding.
- No route, permission, input, SQL, or response field changed. The read loads RM stock for anchor RM only; the query stays a tagged `loadOperationalRmStock` call with the same bound ids.
- Integrity: the change removes a double count of the same paper (RM stock plus FG stock). The member stock is server-computed from `fg_stocks` GOOD rows; no client value reaches it.
- BR12 magnitude guard still wraps the member stock (`guardGroup`).
Remediation: none needed (no finding).
Re-review: not needed (no finding); the verification below ran on the final working tree.
Verification on the working tree, run in this session:
- `bun run check:bun` → exit 0
- `bun run --cwd apps/api gate` → exit 0 (conventions 0 error, 0 warn; arch; tsc)
- `bun test --serial src/test/forecast/rm/anchor-group src/test/forecast/rm/rm-planning.anchor.test.ts` (local `flamboyan_test`) → RED 5 fail before the fix, then 131 pass, 0 fail
- `bun test --serial src/test/forecast` (local `flamboyan_test`) → 1078 pass, 1 fail (`import.bulk.test.ts` 50,000-row boundary, 5 s timeout); that file alone → 15 pass, 0 fail
Status: PASS
