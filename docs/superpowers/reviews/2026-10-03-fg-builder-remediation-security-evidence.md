# FG Builder review remediation

Scope: apps/api/src/modules/application/inventory/fg/builder/ and apps/web/src/features/inventory/fg/builder/

Skills: backend-security-review, frontend-security-review, backend-code-review, frontend-code-review, backend-type-safety, frontend-type-safety.

Findings: The whole-branch review identified missing business-error field paths, missing supplier sheet enqueue after inline creation, invalid inactive form payloads, incompatible recipe mode fields, missing conditional permission controls and eager supplier reads, unsafe form casts and nested error access, and missing navigation after success.

Remediation: Backend errors now carry field paths and newly created suppliers are deduplicated and enqueued after transaction commit. The frontend clears inactive payloads, replaces recipe rows when switching modes, gates recipe/RM/supplier actions, mounts supplier queries only for permitted existing-supplier rows, uses typed form paths and nested field state, and navigates to the FG list after success. Regression tests cover these behaviors.

Re-review: Reviewed the builder route/controller/service and frontend schema/service/hooks/components. The POST route requires FG write and validates the shared schema; the controller checks conditional RM, recipe and supplier permissions before mutation. Database writes remain transactional and SQL uses Prisma.sql/Prisma.join. Errors expose application messages rather than raw Prisma errors. Supplier queue payloads use committed database IDs. Client requests retain apiFetch authentication; redirects use a fixed internal route. No credential persistence, untrusted HTML, public secrets, raw SQL interpolation, or new upload surface was introduced. Frontend permission controls supplement the authoritative backend checks.

Status: PASS

Verification: Added backend route/service regressions and frontend state, permissions and wizard regressions. Monorepo gate, frontend UI suite, build, workflow and strict parity checks pass. See the plan remediation record for browser limitations; this security result does not assert a live authenticated browser UIT pass.
