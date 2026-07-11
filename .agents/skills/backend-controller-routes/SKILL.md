---
name: backend-controller-routes
description: Use when creating or modifying `[feature].controller.ts` or `[feature].route.ts` in ERP Mandalika (Hono + Bun). Last layer of backend-dev-flow. Covers handler functions, payload via getValidated, service calls, sendSuccess (named export), actorEmail pattern, hasPerm gating, Hono route registration with RequestUser generic, validate middleware, and HTTP status codes.
---

# Backend — Controller & Routes

Thin HTTP layer: reads validated payload → calls service → wraps response. No business logic here.

**Location:** `apps/api/src/modules/application/[feature]/[feature].controller.ts` + `[feature].route.ts`

## Before Writing Code

1. Read spec: `apps/api/docs/superpowers/specs/<topic>-design.md`
2. Read one neighbor `.controller.ts` + `.route.ts` pair as reference
3. State contract: method, path, request DTO, response DTO, status codes, logActivity action

## Controller Pattern

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as featureService from "./feature.service.js";
import type { RequestFeatureDTO, QueryFeatureDTO, ParamFeatureDTO } from "./feature.schema.js";
import type { RequestUser } from "../../../../types/index.js";

// LIST — paginated, echo-back query
export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFeatureDTO>(c, "query");
    const data  = await featureService.list(query);
    return sendSuccess(c, data, 200);
    // If any field is RBAC-gated (e.g. forecast_param):
    // const can = hasPerm(c, "module:feature:read");
    // return sendSuccess(c, { ...data, items: data.items.map(i => strip(i, can)) }, 200);
};

// CREATE
export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestFeatureDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await featureService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Created feature ${data.slug}`);
    return sendSuccess(c, data, 201);
};

// UPDATE
export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFeatureDTO>(c, "param");
    const body       = getValidated<Partial<RequestFeatureDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await featureService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Updated feature ${slug}`);
    return sendSuccess(c, data, 200);
};
```

- Read payload via `getValidated<T>(c, "json"|"query"|"param")` — never `c.get(...) as any`
- `actorEmail = (c.get("user") as RequestUser).email` — pass to every mutating service call
- `hasPerm(c, "perm:key")` — gate RBAC-conditional response fields (uses `user.perms`, NOT `user.permissions`)
- PATCH full → `Partial<RequestFeatureDTO>`, PATCH subset → `Pick<RequestFeatureDTO, "field">`
- Import service as namespace: `import * as featureService`

## Route Pattern

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestFeatureSchema, QueryFeatureSchema, ParamFeatureSchema } from "./feature.schema.js";
import { createHandler, updateHandler, listHandler } from "./feature.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const featureRoute = new Hono<{ Variables: { user: RequestUser } }>();

featureRoute.get("/",
    requirePerm("module:feature:read"),
    validate("query", QueryFeatureSchema),
    listHandler,
);
featureRoute.post("/",
    requirePerm("module:feature:write"),
    validate("json", RequestFeatureSchema),
    createHandler,
);
featureRoute.patch("/:slug",
    requirePerm("module:feature:write"),
    validate("param", ParamFeatureSchema),
    validate("json", RequestFeatureSchema.partial()),  // .partial() inline, not in schema file
    updateHandler,
);

export default featureRoute;  // R006: must default-export
```

**Route ordering rule:** specific paths (`/status/:slug`, `/restore/:slug`, `/clean`) MUST be registered BEFORE dynamic `/:slug` — Hono matches top-down.

## HTTP Status Codes

| Code | When |
|------|------|
| 200 | Sync success: GET, PATCH status, update |
| 201 | Resource created: POST create |
| 202 | Async job enqueued (BullMQ) |
| 400 | Business rule violation, P2002 duplicates, invalid state |
| 404 | Resource / job not found |
| 409 | Lock conflict (Redis SET NX failed), FK RESTRICT with children |
| 413 | File / row count exceeds MAX_ROWS |

**Project rule:** P2002 duplicate key → **400** (not 409). Lock conflict → **409**.

## Log Activity (R002 — Mandatory)

Every mutating handler (POST/PATCH/PUT/DELETE) **must** call `logActivity` after service success, before `sendSuccess`. GET handlers never log.

```ts
await logActivity(c, "CREATE", `Created feature ${data.id}`);   // POST
await logActivity(c, "UPDATE", `Updated feature ${id}`);         // PATCH/PUT
await logActivity(c, "DELETE", `Deleted feature ${id}`);         // DELETE
```

For auth handlers without user context: `logActivityFor(email, activity, description)`.

Activity enum: `CREATE` | `UPDATE` | `DELETE` | `CLEAN` | `LOGIN` | `LOGOUT`

## SOP Rules

- **R002:** Every mutation handler calls `logActivity` — reviewers reject without it
- **R004:** Return `sendSuccess(c, data, code)` (named export from `lib/api.response.ts`) — never `ApiResponse.sendSuccess` or `c.json(...)`
- **R006:** `export default featureRoute` in route file
- Never throw `500` manually — let global error handler catch unhandled exceptions
- Zod validation errors handled by `validate()` middleware — don't duplicate in controller

## Cross-References

- `backend-dev-flow` — end-to-end orchestrator
- `backend-service` — all business logic lives here
- `backend-schema-dto` — schema exports used in `validate()` and `getValidated<>()`
- `backend-testing` — integration tests via `app.request()`
