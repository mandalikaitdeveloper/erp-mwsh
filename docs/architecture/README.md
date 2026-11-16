# Architecture Decisions

One short record per decision that shapes more than one module. A record has: context,
decision, consequences, and revisit triggers. Skills hold the "how"; these records hold the
"why". Open decisions stay in `AGENTS.md` → Open decisions until the user decides them.

The first three records describe the stack that existed when this flow was adopted
(2026-10-19). They record the code as it is, not a new choice.

| Record | Status | Decision |
|---|---|---|
| [0001 Stack and repo shape](0001-stack.md) | Accepted (recorded 2026-10-19) | Hono + Prisma API and TanStack Start web app in one Bun + Turborepo monorepo; the wire contract is `@erp/shared` |
| [0002 Local services](0002-local-services.md) | Accepted (recorded 2026-10-19) | Host Postgres and Redis, a separate BullMQ worker process, S3-compatible object storage; CI uses service containers |
| [0003 Background jobs](0003-jobs.md) | Accepted (recorded 2026-10-19) | Redis + BullMQ; queue names in one registry; Redis locks for long runs |
| [0004 Brand per deployment](0004-brand-per-deployment.md) | Accepted (2026-10-23) | The web app reads the brand name and initial from build-time `VITE_BRAND_*` through `src/lib/brand.ts`; neutral `ERP` fallback |
| [0005 Dependency direction and injection](0005-dependency-direction.md) | Accepted (2026-11-05) | Functional services take `db: Prisma.TransactionClient = prisma`; no repository ports, use-case classes, or DI container; R011 checks `tx` in `$transaction` callbacks |
| [0006 ERP as OpenID Connect provider](0006-erp-oidc-provider.md) | Accepted (2026-11-16) | ERP issues ES256 ID tokens to satellite apps (authorization code + PKCE, confidential clients) with a small provider on `jose`; authorize step on the ERP web page; back-channel logout by BullMQ |
| [0007 Item master with role tables](0007-item-master.md) | Accepted (2026-11-15) | One `items` table with FG and RM role tables; one stock balance per item; old FG and RM tables stay as frozen history |
| Organization or tenant isolation | **Open** | See `AGENTS.md` → Open decisions. Input: `docs/product-context.md` |
