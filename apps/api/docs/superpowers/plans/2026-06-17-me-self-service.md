# Me (Self-Service Account) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/api/app/me` self-service module — profile management, photo upload (S3 private), password change, and address CRUD — for the logged-in user managing their own data.

**Architecture:** Sub-module structure (`me/` + `me/address/`) following backend-dev-flow SOP. `requireActive` middleware added at `app.routes.ts` level to gate all `/api/app/*` routes. S3 photo stored as key in DB, presigned GET URL generated per response. Address uses current schema (`street`, `is_default`, `label`/`province` NOT NULL).

**Tech Stack:** Hono, Prisma, Bun, Zod, `src/lib/s3.ts`, `src/lib/image.ts`, `src/lib/password.ts`, argon2id via `Bun.password`, bun:test (real DB, mock S3/image)

## Global Constraints

- Runtime: Bun. Use `bun test` not jest. Use `bun run typecheck` not tsc directly.
- Import paths end with `.js` (ESM).
- `bun:test` — import `{ describe, test, expect, beforeAll, afterAll, mock }` from `"bun:test"`.
- No `dotenv` — Bun loads `.env` automatically.
- All error classes extend `AppError` from `src/lib/errors.ts`.
- `ValidationError` in this codebase is HTTP 422, not 400. Use it for all body/param validation failures.
- `AppError("Image too large", 413, "IMAGE_TOO_LARGE")` for oversized photos.
- PATCH convention: **absent field = no change**, `null` = explicit clear. Never inject defaults.
- Service functions are top-level exports (not class methods).
- No comments except where behavior is non-obvious.
- Spec: `docs/superpowers/specs/2026-06-17-me-self-service-design.md`
- `presignUrl()` in `src/lib/s3.ts` is **synchronous** — returns `string`, not `Promise<string>`.

---

## File Map

| File                                                       | Action | Responsibility                                                                          |
| ---------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                     | Modify | Add `@@index([user_id, is_default])` to Address                                         |
| `src/middleware/active.ts`                                 | Create | `requireActive` — DB check account status                                               |
| `src/modules/application/app.routes.ts`                    | Modify | Add `.use(requireActive)` + mount `meRoute`                                             |
| `src/test/setup.ts`                                        | Modify | Seed 2 fixed test accounts; export `TEST_SUPERADMIN_ID`, `TEST_STAFF_ID`                |
| `src/test/rbac/division.route.test.ts`                     | Modify | Use `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` as token `sub`                                 |
| `src/test/rbac/permission.route.test.ts`                   | Modify | Use `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` as token `sub`                                 |
| `src/test/rbac/position.route.test.ts`                     | Modify | Use `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` as token `sub`                                 |
| `src/test/master/exchange-rate/route.test.ts`              | Modify | Use `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` as token `sub`                                 |
| `src/modules/application/me/me.schema.ts`                  | Create | Request + Response DTOs for profile/photo/password                                      |
| `src/modules/application/me/me.shared.ts`                  | Create | `findUserOrThrow`, `resolveUserId`                                                      |
| `src/modules/application/me/me.service.ts`                 | Create | `getProfile`, `updateProfile`, `changePassword`, `uploadPhoto`, `deletePhoto`           |
| `src/modules/application/me/me.controller.ts`              | Create | handlers + export `getAccountId()`                                                      |
| `src/modules/application/me/me.route.ts`                   | Create | route definitions + mount addressRoute                                                  |
| `src/modules/application/me/address/address.schema.ts`     | Create | Address Request + Response DTOs                                                         |
| `src/modules/application/me/address/address.service.ts`    | Create | `listAddresses`, `createAddress`, `updateAddress`, `deleteAddress`, `setDefaultAddress` |
| `src/modules/application/me/address/address.controller.ts` | Create | address handlers                                                                        |
| `src/modules/application/me/address/address.route.ts`      | Create | address route definitions                                                               |
| `src/test/me/me.service.test.ts`                           | Create | profile/photo/password service tests (real DB, mock S3/image)                           |
| `src/test/me/me.route.test.ts`                             | Create | profile/photo/password route integration tests                                          |
| `src/test/me/address/address.service.test.ts`              | Create | address service tests (real DB)                                                         |
| `src/test/me/address/address.route.test.ts`                | Create | address route integration tests                                                         |

---

## Task 1: DB Schema — Address Index + Migration

**Files:**

- Modify: `prisma/schema.prisma`

**Interfaces:**

- Produces: `@@index([user_id, is_default])` on Address — used by `address.updateMany({ where: { user_id, is_default: true } })` in setDefault/create/update flows

- [ ] **Step 1: Add composite index to Address model**

Open `prisma/schema.prisma`. Find the `Address` model. Add one line after `@@index([user_id])`:

```prisma
model Address {
  id          String   @id @default(uuid())
  user_id     String
  label       String   @db.VarChar(100)
  street      String   @db.VarChar(255)
  city        String   @db.VarChar(100)
  province    String   @db.VarChar(100)
  postal_code String?  @db.VarChar(10)
  is_default  Boolean  @default(false)
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt
  user        User     @relation(fields: [user_id], references: [id], onDelete: Cascade)

  @@index([user_id])
  @@index([user_id, is_default])
  @@map("addresses")
}
```

- [ ] **Step 2: Run migration**

```bash
cd /Users/flamboyan/Documents/api && bunx prisma migrate dev --name address_user_is_default_idx
```

Expected: migration file created in `prisma/migrations/`, schema applied to DB.

- [ ] **Step 3: Regenerate Prisma client**

```bash
bunx prisma generate
```

- [ ] **Step 4: Run typecheck — no errors**

```bash
bun run typecheck
```

- [ ] **Step 5: Commit**

```bash
rtk git add prisma/schema.prisma prisma/migrations && rtk git commit -m "feat(me/db): add composite index [user_id, is_default] on addresses"
```

---

## Task 2: `requireActive` Middleware + Test Infrastructure

**Files:**

- Create: `src/middleware/active.ts`
- Modify: `src/modules/application/app.routes.ts`
- Modify: `src/test/setup.ts`
- Modify: `src/test/rbac/division.route.test.ts`
- Modify: `src/test/rbac/permission.route.test.ts`
- Modify: `src/test/rbac/position.route.test.ts`
- Modify: `src/test/master/exchange-rate/route.test.ts`

**Interfaces:**

- Produces: `requireActive: MiddlewareHandler` — exported from `src/middleware/active.ts`
- Produces: `TEST_SUPERADMIN_ID`, `TEST_STAFF_ID` — exported from `src/test/setup.ts`

**Why test accounts are needed:** Adding `requireActive` to `appRoutes` triggers a DB lookup for `account.id` from the token `sub`. Existing route tests use fake string subs (`"test-admin"`, `"test-staff"`) which don't exist in DB → `requireActive` throws 401, breaking all `/api/app/*` route tests. Fix: seed two real accounts with predictable UUIDs in `setup.ts:resetDatabase()`.

- [ ] **Step 1: Create `src/middleware/active.ts`**

```ts
import type { MiddlewareHandler } from "hono";
import prisma from "../config/prisma.js";
import { UnauthorizedError, ForbiddenError } from "../lib/errors.js";
import type { RequestUser } from "../types/index.js";

export const requireActive: MiddlewareHandler<{
    Variables: { user: RequestUser };
}> = async (c, next) => {
    const accountId = c.get("user").id;
    const account = await prisma.account.findUnique({
        where: { id: accountId },
        select: { status: true, deleted_at: true },
    });
    if (!account || account.deleted_at !== null) {
        throw new UnauthorizedError("Account not found");
    }
    if (account.status !== "ACTIVE") {
        throw new ForbiddenError("Account is not active");
    }
    await next();
};
```

- [ ] **Step 2: Update `src/test/setup.ts` — add test account constants + seed accounts**

Replace the entire file:

```ts
import prisma from "../config/prisma.js";
import { redisClient } from "../config/redis.js";
import { getAllPermissions } from "../lib/permissions.js";

const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

export const TEST_SUPERADMIN_ID = "aaaaaaaa-0000-0000-0000-000000000001";
export const TEST_STAFF_ID = "aaaaaaaa-0000-0000-0000-000000000002";

export async function resetDatabase(): Promise<void> {
    await prisma.loggingActivity.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.suspiciousActivity.deleteMany();
    await prisma.account.deleteMany(); // cascades → user → addresses
    await seedPositions();
}

async function seedPositions(): Promise<void> {
    const systemDiv = await prisma.division.upsert({
        where: { slug: "system" },
        update: {},
        create: { name: "System", slug: "system" },
    });

    const superadminPos = await prisma.position.upsert({
        where: { slug: "superadmin" },
        update: { permissions: ALL_PERM_KEYS },
        create: {
            division_id: systemDiv.id,
            name: "Super Admin",
            slug: "superadmin",
            permissions: ALL_PERM_KEYS,
            is_system: true,
        },
    });

    const staffPos = await prisma.position.upsert({
        where: { slug: "staff" },
        update: {},
        create: {
            division_id: systemDiv.id,
            name: "Staff",
            slug: "staff",
            permissions: [],
            is_system: true,
        },
    });

    // Seed fixed test accounts for route tests — required by requireActive middleware
    await prisma.account.create({
        data: {
            id: TEST_SUPERADMIN_ID,
            email: "superadmin@test.local",
            password: "dummy-not-used-in-token-tests",
            status: "ACTIVE",
            position_id: superadminPos.id,
        },
    });

    await prisma.account.create({
        data: {
            id: TEST_STAFF_ID,
            email: "staff@test.local",
            password: "dummy-not-used-in-token-tests",
            status: "ACTIVE",
            position_id: staffPos.id,
        },
    });
}

export async function flushRedis(): Promise<void> {
    await redisClient.flushdb();
}
```

- [ ] **Step 3: Update `src/test/rbac/division.route.test.ts` — use real account IDs**

Replace:

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rdtst-${Date.now()}`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: "test-admin",
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: "test-staff",
        role: "staff",
        perms: [],
    });
});
```

With:

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rdtst-${Date.now()}`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
    });
});
```

- [ ] **Step 4: Update `src/test/rbac/permission.route.test.ts` — use real account IDs**

Replace the imports + beforeAll block:

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
    });
});
```

- [ ] **Step 5: Update `src/test/rbac/position.route.test.ts` — use real account IDs**

Replace the imports + beforeAll block (keep the rest of the file unchanged):

```ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rptst-${Date.now()}`;
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
    });
});
```

- [ ] **Step 6: Update `src/test/master/exchange-rate/route.test.ts` — use real account IDs**

Find and replace the `beforeAll` token generation (keep the fetch mock + rest intact):

```ts
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";
// ...
beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
    });
    // ... (keep rest of beforeAll unchanged)
});
```

- [ ] **Step 7: Update `src/modules/application/app.routes.ts` — add requireActive + mount meRoute**

```ts
import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";
import masterRoute from "./master/master.route.js";
import { authenticate } from "../../middleware/auth.js";
import { requireActive } from "../../middleware/active.js";

const appRoutes = new Hono().use(authenticate).use(requireActive);

appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);

export default appRoutes;
```

Note: `meRoute` will be added in Task 6 after the route file exists.

- [ ] **Step 8: Run typecheck**

```bash
bun run typecheck
```

Expected: no errors.

- [ ] **Step 9: Run full test suite — verify no regressions**

```bash
bun test
```

Expected: all existing tests still pass. If any fail, check that the test file was updated to use `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`.

- [ ] **Step 10: Commit**

```bash
rtk git add src/middleware/active.ts src/modules/application/app.routes.ts src/test/setup.ts src/test/rbac/division.route.test.ts src/test/rbac/permission.route.test.ts src/test/rbac/position.route.test.ts src/test/master/exchange-rate/route.test.ts && rtk git commit -m "feat(me): add requireActive middleware, gate all /api/app/* routes, fix route test accounts"
```

---

## Task 3: Schema Layer

**Files:**

- Create: `src/modules/application/me/me.schema.ts`
- Create: `src/modules/application/me/address/address.schema.ts`

**Interfaces:**

- Produces (from `me.schema.ts`):
    - `RequestMeProfileSchema`, `RequestMeProfileDTO`
    - `RequestMePasswordSchema`, `RequestMePasswordDTO`
    - `ResponseMeProfileSchema`, `ResponseMeProfileDTO`
    - `ResponsePhotoSchema`, `ResponsePhotoDTO`
    - `ResponseOkSchema`, `ResponseOkDTO`
- Produces (from `address/address.schema.ts`):
    - `RequestAddressSchema`, `RequestAddressDTO`
    - `ResponseAddressListSchema`, `ResponseAddressListDTO`
    - `ResponseAddressItemSchema`, `ResponseAddressItemDTO`

- [ ] **Step 1: Baca spec — §5 DTO/Schema**

```bash
# Baca section 5 dari spec untuk konfirmasi semua field, nullable, optional, enum
cat docs/superpowers/specs/2026-06-17-me-self-service-design.md | grep -A 80 "## 5\."
```

Expected: field definitions untuk RequestMeProfile, RequestMePassword, RequestAddress (single base schema — no separate Update/Param schema), semua Response shapes.

- [ ] **Step 2: Baca neighbor schema sebagai pattern reference**

```bash
cat src/modules/application/rbac/position/position.schema.ts
```

Expected: konfirmasi pattern — Request DTO = `z.input`, Response/Query DTO = `z.infer`, setiap exported Schema punya DTO.

- [ ] **Step 3: Verify neighbor lolos R005 linter**

```bash
bun run check:conventions --rule R005-schema-dto-export
```

Expected: no violations — setiap `XSchema` yang di-ekspor punya `XDTO`.

- [ ] **Step 4: State contract sebelum menulis kode**

`me.schema.ts` akan ekspor:

- `RequestMeProfileSchema` + `RequestMeProfileDTO` (`z.input` — semua fields optional, nullable)
- `RequestMePasswordSchema` + `RequestMePasswordDTO` (`z.input` — current/new password)
- `ResponseMeProfileSchema` + `ResponseMeProfileDTO` (`z.infer` — account + profile nested)
- `ResponsePhotoSchema` + `ResponsePhotoDTO` (`z.infer` — `{ photo: string }`)
- `ResponseOkSchema` + `ResponseOkDTO` (`z.infer` — `{ ok: true }`)

`address/address.schema.ts` akan ekspor:

- `RequestAddressSchema` + `RequestAddressDTO` (`z.input` — is_default has default(false) → optional in input; single base schema per SOP `Request[Feature]Schema`)
- `ResponseAddressListSchema` + `ResponseAddressListDTO` (`z.infer`)
- `ResponseAddressItemSchema` + `ResponseAddressItemDTO` (`z.infer`)

NOTE: **Tidak ada** `RequestUpdateAddressSchema` (derive inline di route: `RequestAddressSchema.partial().extend({...})`).
NOTE: **Tidak ada** `RequestAddressParamSchema` (path param akses via `c.req.param("id")` di controller; UUID validation inline di route middleware).

- [ ] **Step 5: Create `src/modules/application/me/me.schema.ts`**

```ts
import { z } from "zod";

export const RequestMeProfileSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).nullable().optional(),
    phone: z.string().min(1).max(20).nullable().optional(),
    whatsapp: z.string().min(1).max(20).nullable().optional(),
});
export type RequestMeProfileDTO = z.input<typeof RequestMeProfileSchema>;

export const RequestMePasswordSchema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
});
export type RequestMePasswordDTO = z.input<typeof RequestMePasswordSchema>;

const accountShape = z.object({
    id: z.string(),
    email: z.string(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]),
    position: z.object({
        name: z.string(),
        slug: z.string(),
        division: z.object({ name: z.string() }),
    }),
    created_at: z.string(),
});

const profileShape = z.object({
    first_name: z.string(),
    last_name: z.string().nullable(),
    photo: z.string().nullable(),
    phone: z.string().nullable(),
    whatsapp: z.string().nullable(),
});

export const ResponseMeProfileSchema = z.object({
    account: accountShape,
    profile: profileShape,
});
export const ResponsePhotoSchema = z.object({ photo: z.string() });
export const ResponseOkSchema = z.object({ ok: z.literal(true) });

export type ResponseMeProfileDTO = z.infer<typeof ResponseMeProfileSchema>;
export type ResponsePhotoDTO = z.infer<typeof ResponsePhotoSchema>;
export type ResponseOkDTO = z.infer<typeof ResponseOkSchema>;
```

- [ ] **Step 6: Create `src/modules/application/me/address/address.schema.ts`**

```ts
import { z } from "zod";

export const RequestAddressSchema = z.object({
    label: z.string().min(1).max(100),
    street: z.string().min(1).max(255),
    city: z.string().min(1).max(100),
    province: z.string().min(1).max(100),
    postal_code: z.string().min(1).max(10).nullable().optional(),
    is_default: z.boolean().default(false),
});
export type RequestAddressDTO = z.input<typeof RequestAddressSchema>;

// No RequestUpdateAddressSchema — derived inline in route as RequestAddressSchema.partial().extend({...})
// No RequestAddressParamSchema — path params accessed via c.req.param("id") in controller

const addressShape = z.object({
    id: z.string(),
    label: z.string(),
    street: z.string(),
    city: z.string(),
    province: z.string(),
    postal_code: z.string().nullable(),
    is_default: z.boolean(),
    created_at: z.string(),
    updated_at: z.string(),
});

export const ResponseAddressListSchema = z.array(addressShape);
export const ResponseAddressItemSchema = addressShape;

export type ResponseAddressListDTO = z.infer<typeof ResponseAddressListSchema>;
export type ResponseAddressItemDTO = z.infer<typeof ResponseAddressItemSchema>;
```

- [ ] **Step 7: Run typecheck**

```bash
bun run typecheck
```

Expected: no errors.

- [ ] **Step 8: Commit**

```bash
rtk git add src/modules/application/me && rtk git commit -m "feat(me/schema): add me.schema.ts and address.schema.ts DTOs"
```

---

## Task 4: Shared Helpers

**Files:**

- Create: `src/modules/application/me/me.shared.ts`

**Interfaces:**

- Produces:
    - `findUserOrThrow(accountId: string)` — returns User with account+position+division; throws `UnauthorizedError` if not found
    - `resolveUserId(accountId: string): Promise<string>` — lightweight: returns `user.id` only; used by address controller

- [ ] **Step 1: Create `src/modules/application/me/me.shared.ts`**

```ts
import prisma from "../../../config/prisma.js";
import { UnauthorizedError } from "../../../lib/errors.js";

export async function findUserOrThrow(accountId: string) {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        include: {
            account: {
                select: {
                    id: true,
                    email: true,
                    status: true,
                    created_at: true,
                    position: {
                        select: {
                            name: true,
                            slug: true,
                            division: { select: { name: true } },
                        },
                    },
                },
            },
        },
    });
    if (!user) throw new UnauthorizedError("Account not found");
    return user;
}

export async function resolveUserId(accountId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        select: { id: true },
    });
    if (!user) throw new UnauthorizedError("Account not found");
    return user.id;
}
```

- [ ] **Step 2: Run typecheck**

```bash
bun run typecheck
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/modules/application/me/me.shared.ts && rtk git commit -m "feat(me/shared): add findUserOrThrow and resolveUserId helpers"
```

---

## Task 5: Profile Service (TDD)

**Files:**

- Create: `src/modules/application/me/me.service.ts`
- Create: `src/test/me/me.service.test.ts`

**Interfaces:**

- Consumes: `findUserOrThrow` from `./me.shared.js`; `toWebp` from `../../../lib/image.js`; `generateKey`, `putObject`, `deleteObject`, `presignUrl` from `../../../lib/s3.js`; `hashPassword`, `verifyPassword` from `../../../lib/password.js`; `ValidationError`, `UnauthorizedError`, `AppError` from `../../../lib/errors.js`
- Produces:
    - `getProfile(accountId: string): Promise<ResponseMeProfileDTO>`
    - `updateProfile(accountId: string, input: RequestMeProfileDTO): Promise<ResponseMeProfileDTO>`
    - `changePassword(accountId: string, input: RequestMePasswordDTO): Promise<{ ok: true }>`
    - `uploadPhoto(accountId: string, file: File): Promise<{ photo: string }>`
    - `deletePhoto(accountId: string): Promise<{ ok: true }>`

- [ ] **Step 1: Write failing tests in `src/test/me/me.service.test.ts`**

```ts
import { describe, test, expect, beforeAll, afterAll, mock } from "bun:test";
import prisma from "../../config/prisma.js";
import { hashPassword } from "../../lib/password.js";

// Mock S3 and image BEFORE importing service (which imports these libs)
const mockPutObject = mock(
    async (_key: string, _buf: Buffer, _ct: string) => {},
);
const mockDeleteObject = mock(async (_key: string) => {});
const mockPresignUrl = mock(
    (_key: string) => `https://cdn.example.com/${_key}`,
);
const mockGenerateKey = mock(
    (_m: string, _e: string, _x: string) => "accounts/acc-id/uuid.webp",
);
const mockToWebp = mock(async (buf: Buffer) => buf);

mock.module("../../lib/s3.js", () => ({
    putObject: mockPutObject,
    deleteObject: mockDeleteObject,
    presignUrl: mockPresignUrl,
    generateKey: mockGenerateKey,
    keyFromUrl: (url: string) => new URL(url).pathname.replace(/^\/+/, ""),
}));
mock.module("../../lib/image.js", () => ({ toWebp: mockToWebp }));

const { getProfile, updateProfile, changePassword, uploadPhoto, deletePhoto } =
    await import("../../modules/application/me/me.service.js");

import {
    UnauthorizedError,
    ValidationError,
    AppError,
} from "../../lib/errors.js";

const PREFIX = `mesvc-${Date.now()}`;
let accountId: string;
let userId: string;

beforeAll(async () => {
    // Get seeded staff position
    const position = await prisma.position.findUniqueOrThrow({
        where: { slug: "staff" },
    });

    const account = await prisma.account.create({
        data: {
            email: `${PREFIX}@example.com`,
            password: await hashPassword("OldPassword1!"),
            status: "ACTIVE",
            position_id: position.id,
        },
    });
    accountId = account.id;

    const user = await prisma.user.create({
        data: {
            account_id: account.id,
            first_name: "Test",
            last_name: "User",
            phone: "08111",
            whatsapp: "08222",
        },
    });
    userId = user.id;
});

afterAll(async () => {
    await prisma.account.deleteMany({
        where: { email: { startsWith: PREFIX } },
    });
});

describe("getProfile", () => {
    test("returns full profile shape", async () => {
        const result = await getProfile(accountId);
        expect(result.account.id).toBe(accountId);
        expect(result.account.email).toBe(`${PREFIX}@example.com`);
        expect(result.account.status).toBe("ACTIVE");
        expect(result.account.position).toHaveProperty("name");
        expect(result.account.position).toHaveProperty("slug");
        expect(result.account.position.division).toHaveProperty("name");
        expect(result.profile.first_name).toBe("Test");
        expect(result.profile.last_name).toBe("User");
        expect(result.profile.phone).toBe("08111");
        expect(result.profile.whatsapp).toBe("08222");
        expect(result.profile.photo).toBeNull();
    });

    test("generates presigned URL when photo key exists", async () => {
        await prisma.user.update({
            where: { id: userId },
            data: { photo: "accounts/acc/key.webp" },
        });
        const result = await getProfile(accountId);
        expect(result.profile.photo).toContain("cdn.example.com");
        await prisma.user.update({
            where: { id: userId },
            data: { photo: null },
        });
    });

    test("throws UnauthorizedError for unknown accountId", async () => {
        await expect(
            getProfile("00000000-0000-0000-0000-000000000000"),
        ).rejects.toThrow(UnauthorizedError);
    });
});

describe("updateProfile", () => {
    test("updates first_name and last_name", async () => {
        const result = await updateProfile(accountId, {
            first_name: "Updated",
            last_name: "Name",
        });
        expect(result.profile.first_name).toBe("Updated");
        expect(result.profile.last_name).toBe("Name");
    });

    test("absent field is not changed", async () => {
        const before = await getProfile(accountId);
        const result = await updateProfile(accountId, {
            first_name: "NewFirst",
        });
        expect(result.profile.last_name).toBe(before.profile.last_name);
    });

    test("null clears nullable field", async () => {
        const result = await updateProfile(accountId, { last_name: null });
        expect(result.profile.last_name).toBeNull();
    });

    test("null clears phone", async () => {
        const result = await updateProfile(accountId, { phone: null });
        expect(result.profile.phone).toBeNull();
    });
});

describe("changePassword", () => {
    test("happy path — updates password and revokes all refresh tokens", async () => {
        // Create a refresh token to verify revocation
        await prisma.refreshToken.create({
            data: {
                jti: `jti-${PREFIX}`,
                family_id: `fam-${PREFIX}`,
                account_id: accountId,
                expires_at: new Date(Date.now() + 86400000),
            },
        });

        const result = await changePassword(accountId, {
            current_password: "OldPassword1!",
            new_password: "NewPassword2@",
        });
        expect(result.ok).toBe(true);

        const token = await prisma.refreshToken.findUnique({
            where: { jti: `jti-${PREFIX}` },
        });
        expect(token?.revoked_at).not.toBeNull();
    });

    test("wrong current_password throws UnauthorizedError", async () => {
        await expect(
            changePassword(accountId, {
                current_password: "WrongPassword!",
                new_password: "NewPass1@",
            }),
        ).rejects.toThrow(UnauthorizedError);
    });
});

describe("uploadPhoto", () => {
    test("calls toWebp, generateKey, putObject and returns presigned URL", async () => {
        mockPutObject.mockClear();
        mockGenerateKey.mockClear();
        mockToWebp.mockClear();
        mockPresignUrl.mockClear();

        const file = new File([Buffer.from("fake-image")], "avatar.jpg", {
            type: "image/jpeg",
        });
        const result = await uploadPhoto(accountId, file);

        expect(mockToWebp).toHaveBeenCalledTimes(1);
        expect(mockGenerateKey).toHaveBeenCalledWith(
            "accounts",
            accountId,
            "webp",
        );
        expect(mockPutObject).toHaveBeenCalledTimes(1);
        expect(result.photo).toContain("cdn.example.com");
    });

    test("deletes old photo key when replacing", async () => {
        await prisma.user.update({
            where: { id: userId },
            data: { photo: "accounts/acc/old.webp" },
        });
        mockDeleteObject.mockClear();

        const file = new File([Buffer.from("img")], "a.jpg", {
            type: "image/jpeg",
        });
        await uploadPhoto(accountId, file);

        expect(mockDeleteObject).toHaveBeenCalledWith("accounts/acc/old.webp");
    });

    test("throws ValidationError for unsupported mime", async () => {
        const file = new File([Buffer.from("x")], "doc.pdf", {
            type: "application/pdf",
        });
        await expect(uploadPhoto(accountId, file)).rejects.toThrow(
            ValidationError,
        );
    });

    test("throws AppError 413 for file over 5MB", async () => {
        const big = new File([Buffer.alloc(6 * 1024 * 1024)], "big.jpg", {
            type: "image/jpeg",
        });
        await expect(uploadPhoto(accountId, big)).rejects.toThrow(AppError);
        const err = await uploadPhoto(accountId, big).catch((e) => e);
        expect(err.statusCode).toBe(413);
    });
});

describe("deletePhoto", () => {
    test("sets photo to null and calls deleteObject", async () => {
        await prisma.user.update({
            where: { id: userId },
            data: { photo: "accounts/acc/del.webp" },
        });
        mockDeleteObject.mockClear();

        const result = await deletePhoto(accountId);
        expect(result.ok).toBe(true);

        const user = await prisma.user.findUnique({ where: { id: userId } });
        expect(user?.photo).toBeNull();
        expect(mockDeleteObject).toHaveBeenCalledWith("accounts/acc/del.webp");
    });

    test("returns ok:true even when no photo exists", async () => {
        await prisma.user.update({
            where: { id: userId },
            data: { photo: null },
        });
        const result = await deletePhoto(accountId);
        expect(result.ok).toBe(true);
    });
});
```

- [ ] **Step 2: Run tests — confirm they fail (module not found)**

```bash
bun test src/test/me/me.service.test.ts
```

Expected: `error: Cannot find module '../../modules/application/me/me.service.js'`

- [ ] **Step 3: Create `src/modules/application/me/me.service.ts`**

```ts
import prisma from "../../../config/prisma.js";
import {
    UnauthorizedError,
    ValidationError,
    AppError,
} from "../../../lib/errors.js";
import { hashPassword, verifyPassword } from "../../../lib/password.js";
import { toWebp } from "../../../lib/image.js";
import {
    generateKey,
    putObject,
    deleteObject,
    presignUrl,
} from "../../../lib/s3.js";
import { findUserOrThrow } from "./me.shared.js";
import type { RequestMeProfileDTO, RequestMePasswordDTO } from "./me.schema.js";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

type UserWithAccount = Awaited<ReturnType<typeof findUserOrThrow>>;

function toProfileDTO(user: UserWithAccount) {
    const { account } = user;
    return {
        account: {
            id: account.id,
            email: account.email,
            status: account.status,
            position: {
                name: account.position.name,
                slug: account.position.slug,
                division: { name: account.position.division.name },
            },
            created_at: account.created_at.toISOString(),
        },
        profile: {
            first_name: user.first_name,
            last_name: user.last_name,
            photo: user.photo ? presignUrl(user.photo) : null,
            phone: user.phone,
            whatsapp: user.whatsapp,
        },
    };
}

export async function getProfile(accountId: string) {
    return toProfileDTO(await findUserOrThrow(accountId));
}

export async function updateProfile(
    accountId: string,
    input: RequestMeProfileDTO,
) {
    const user = await findUserOrThrow(accountId);
    const updated = await prisma.user.update({
        where: { id: user.id },
        data: input,
        include: {
            account: {
                select: {
                    id: true,
                    email: true,
                    status: true,
                    created_at: true,
                    position: {
                        select: {
                            name: true,
                            slug: true,
                            division: { select: { name: true } },
                        },
                    },
                },
            },
        },
    });
    return toProfileDTO(updated);
}

export async function changePassword(
    accountId: string,
    input: RequestMePasswordDTO,
) {
    const account = await prisma.account.findUnique({
        where: { id: accountId },
    });
    if (!account) throw new UnauthorizedError("Account not found");

    const valid = await verifyPassword(
        account.password,
        input.current_password,
    );
    if (!valid) throw new UnauthorizedError("Current password is incorrect");

    const newHash = await hashPassword(input.new_password);

    await prisma.$transaction([
        prisma.account.update({
            where: { id: accountId },
            data: { password: newHash },
        }),
        prisma.refreshToken.updateMany({
            where: { account_id: accountId, revoked_at: null },
            data: { revoked_at: new Date() },
        }),
    ]);

    return { ok: true as const };
}

export async function uploadPhoto(accountId: string, file: File) {
    if (!ALLOWED_MIME.includes(file.type as (typeof ALLOWED_MIME)[number])) {
        throw new ValidationError("Unsupported image type");
    }
    if (file.size > MAX_PHOTO_BYTES) {
        throw new AppError("Image too large", 413, "IMAGE_TOO_LARGE");
    }

    const rawBuf = Buffer.from(await file.arrayBuffer());
    const webpBuf = await toWebp(rawBuf, { maxSize: 512, quality: 80 });

    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        select: { id: true, photo: true },
    });
    if (!user) throw new UnauthorizedError("Account not found");

    const oldKey = user.photo;
    const key = generateKey("accounts", accountId, "webp");

    await putObject(key, webpBuf, "image/webp");
    await prisma.user.update({ where: { id: user.id }, data: { photo: key } });

    if (oldKey) deleteObject(oldKey).catch(() => {});

    return { photo: presignUrl(key) };
}

export async function deletePhoto(accountId: string) {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        select: { id: true, photo: true },
    });
    if (!user) throw new UnauthorizedError("Account not found");

    await prisma.user.update({ where: { id: user.id }, data: { photo: null } });
    if (user.photo) deleteObject(user.photo).catch(() => {});

    return { ok: true as const };
}
```

- [ ] **Step 4: Run tests — confirm they pass**

```bash
bun test src/test/me/me.service.test.ts
```

Expected: all tests PASS.

- [ ] **Step 5: Run typecheck**

```bash
bun run typecheck
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/me/me.service.ts src/test/me/me.service.test.ts && rtk git commit -m "feat(me/service): add profile, photo, and password service with tests"
```

---

## Task 6: Profile Controller + Routes + Route Tests

**Files:**

- Create: `src/modules/application/me/me.controller.ts`
- Create: `src/modules/application/me/me.route.ts`
- Create: `src/test/me/me.route.test.ts`
- Modify: `src/modules/application/app.routes.ts` (add meRoute mount)

**Interfaces:**

- Consumes: `getProfile`, `updateProfile`, `changePassword`, `uploadPhoto`, `deletePhoto` from `./me.service.js`
- Produces: `getAccountId(c): string` — exported for use in `address.controller.ts`
- Produces: routes mounted at `/api/app/me`

- [ ] **Step 1: Write failing route tests in `src/test/me/me.route.test.ts`**

```ts
import { describe, test, expect, beforeAll, afterAll, mock } from "bun:test";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { hashPassword } from "../../lib/password.js";
import { getAllPermissions } from "../../lib/permissions.js";
import {
    ResponseMeProfileSchema,
    ResponsePhotoSchema,
    ResponseOkSchema,
} from "../../modules/application/me/me.schema.js";

// Mock S3 and image before app import
mock.module("../../lib/s3.js", () => ({
    putObject: async () => {},
    deleteObject: async () => {},
    presignUrl: (key: string) => `https://cdn.example.com/${key}`,
    generateKey: (_m: string, accountId: string, _x: string) =>
        `accounts/${accountId}/uuid.webp`,
    keyFromUrl: (url: string) => url.replace("https://cdn.example.com/", ""),
}));
mock.module("../../lib/image.js", () => ({
    toWebp: async (buf: Buffer) => buf,
}));

const { default: app } = await import("../../app.js");

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `mert-${Date.now()}`;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

let activeToken: string;
let suspendedToken: string;
let accountId: string;

beforeAll(async () => {
    const position = await prisma.position.findUniqueOrThrow({
        where: { slug: "staff" },
    });

    const account = await prisma.account.create({
        data: {
            email: `${PREFIX}@example.com`,
            password: await hashPassword("TestPass1!"),
            status: "ACTIVE",
            position_id: position.id,
        },
    });
    accountId = account.id;

    await prisma.user.create({
        data: {
            account_id: account.id,
            first_name: "Route",
            last_name: "Test",
        },
    });

    const suspended = await prisma.account.create({
        data: {
            email: `${PREFIX}-suspended@example.com`,
            password: "dummy",
            status: "SUSPENDED",
            position_id: position.id,
        },
    });

    activeToken = await encryptAccess({
        sub: account.id,
        role: "staff",
        perms: [],
    });
    suspendedToken = await encryptAccess({
        sub: suspended.id,
        role: "staff",
        perms: [],
    });
});

afterAll(async () => {
    await prisma.account.deleteMany({
        where: { email: { startsWith: PREFIX } },
    });
});

describe("GET /api/app/me", () => {
    test("200 returns full profile", async () => {
        const res = await app.request("/api/app/me", {
            headers: auth(activeToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseMeProfileSchema.safeParse(body.data).success).toBe(true);
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/me");
        expect(res.status).toBe(401);
    });

    test("403 for suspended account", async () => {
        const res = await app.request("/api/app/me", {
            headers: auth(suspendedToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("PATCH /api/app/me", () => {
    test("200 updates profile", async () => {
        const res = await app.request("/api/app/me", {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ first_name: "Updated" }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { profile: { first_name: string } };
        };
        expect(body.data.profile.first_name).toBe("Updated");
    });

    test("422 on invalid body (first_name empty string)", async () => {
        const res = await app.request("/api/app/me", {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ first_name: "" }),
        });
        expect(res.status).toBe(422);
    });
});

describe("POST /api/app/me/photo", () => {
    test("200 uploads photo — returns presigned URL", async () => {
        const formData = new FormData();
        formData.append(
            "file",
            new File([Buffer.from("fake-img")], "avatar.jpg", {
                type: "image/jpeg",
            }),
        );
        const res = await app.request("/api/app/me/photo", {
            method: "POST",
            headers: auth(activeToken),
            body: formData,
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponsePhotoSchema.safeParse(body.data).success).toBe(true);
    });

    test("400 when no file field", async () => {
        const formData = new FormData();
        formData.append("other", "value");
        const res = await app.request("/api/app/me/photo", {
            method: "POST",
            headers: auth(activeToken),
            body: formData,
        });
        expect(res.status).toBe(422);
    });
});

describe("DELETE /api/app/me/photo", () => {
    test("200 deletes photo", async () => {
        const res = await app.request("/api/app/me/photo", {
            method: "DELETE",
            headers: auth(activeToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseOkSchema.safeParse(body.data).success).toBe(true);
    });
});

describe("PATCH /api/app/me/password", () => {
    test("200 changes password and revokes refresh tokens", async () => {
        await prisma.refreshToken.create({
            data: {
                jti: `jti-mert-${Date.now()}`,
                family_id: `fam-mert-${Date.now()}`,
                account_id: accountId,
                expires_at: new Date(Date.now() + 86400000),
            },
        });
        const res = await app.request("/api/app/me/password", {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({
                current_password: "TestPass1!",
                new_password: "NewPass2@",
            }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseOkSchema.safeParse(body.data).success).toBe(true);
    });

    test("401 for wrong current password", async () => {
        const res = await app.request("/api/app/me/password", {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({
                current_password: "WrongPass!",
                new_password: "NewPass2@",
            }),
        });
        expect(res.status).toBe(401);
    });

    test("422 when new_password too short", async () => {
        const res = await app.request("/api/app/me/password", {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({
                current_password: "AnyPass1!",
                new_password: "short",
            }),
        });
        expect(res.status).toBe(422);
    });
});
```

- [ ] **Step 2: Run tests — confirm they fail (route not found → 404)**

```bash
bun test src/test/me/me.route.test.ts
```

Expected: tests fail because `/api/app/me` returns 404.

- [ ] **Step 3: Create `src/modules/application/me/me.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { ValidationError } from "../../../lib/errors.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as meService from "./me.service.js";
import type { RequestMeProfileDTO, RequestMePasswordDTO } from "./me.schema.js";

export function getAccountId(c: Context): string {
    return (c.get("user") as { id: string }).id;
}

export async function getProfileHandler(c: Context) {
    return sendSuccess(c, await meService.getProfile(getAccountId(c)), 200);
}

export async function updateProfileHandler(c: Context) {
    const body = getValidated<RequestMeProfileDTO>(c, "json");
    const data = await meService.updateProfile(getAccountId(c), body);
    await logActivity(c, "UPDATE", "Updated profile");
    return sendSuccess(c, data, 200);
}

export async function uploadPhotoHandler(c: Context) {
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!(file instanceof File)) throw new ValidationError("File required");
    const data = await meService.uploadPhoto(getAccountId(c), file);
    await logActivity(c, "UPDATE", "Updated profile photo");
    return sendSuccess(c, data, 200);
}

export async function deletePhotoHandler(c: Context) {
    const data = await meService.deletePhoto(getAccountId(c));
    await logActivity(c, "DELETE", "Deleted profile photo");
    return sendSuccess(c, data, 200);
}

export async function changePasswordHandler(c: Context) {
    const body = getValidated<RequestMePasswordDTO>(c, "json");
    const data = await meService.changePassword(getAccountId(c), body);
    await logActivity(c, "UPDATE", "Changed account password");
    return sendSuccess(c, data, 200);
}
```

- [ ] **Step 4: Create `src/modules/application/me/me.route.ts`**

```ts
import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import {
    getProfileHandler,
    updateProfileHandler,
    uploadPhotoHandler,
    deletePhotoHandler,
    changePasswordHandler,
} from "./me.controller.js";
import {
    RequestMeProfileSchema,
    RequestMePasswordSchema,
} from "./me.schema.js";

const meRoute = new Hono();

meRoute.get("/", getProfileHandler);
meRoute.patch(
    "/",
    validate("json", RequestMeProfileSchema),
    updateProfileHandler,
);
meRoute.post("/photo", uploadPhotoHandler);
meRoute.delete("/photo", deletePhotoHandler);
meRoute.patch(
    "/password",
    validate("json", RequestMePasswordSchema),
    changePasswordHandler,
);

export default meRoute;
```

- [ ] **Step 5: Mount `meRoute` in `app.routes.ts`**

Update `src/modules/application/app.routes.ts`:

```ts
import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";
import masterRoute from "./master/master.route.js";
import meRoute from "./me/me.route.js";
import { authenticate } from "../../middleware/auth.js";
import { requireActive } from "../../middleware/active.js";

const appRoutes = new Hono().use(authenticate).use(requireActive);

appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);
appRoutes.route("/me", meRoute);

export default appRoutes;
```

- [ ] **Step 6: Run tests — confirm they pass**

```bash
bun test src/test/me/me.route.test.ts
```

Expected: all tests PASS.

- [ ] **Step 7: Run full test suite — no regressions**

```bash
bun test
```

Expected: all tests pass.

- [ ] **Step 8: Run typecheck**

```bash
bun run typecheck
```

- [ ] **Step 9: Commit**

```bash
rtk git add src/modules/application/me/me.controller.ts src/modules/application/me/me.route.ts src/modules/application/app.routes.ts src/test/me/me.route.test.ts && rtk git commit -m "feat(me/routes): add profile, photo, password controller and routes with tests"
```

---

## Task 7: Address Service (TDD)

**Files:**

- Create: `src/modules/application/me/address/address.service.ts`
- Create: `src/test/me/address/address.service.test.ts`

**Interfaces:**

- Consumes: `NotFoundError` from `../../../../lib/errors.js`; Prisma `Address` model
- Produces:
    - `listAddresses(userId: string): Promise<AddressData[]>`
    - `createAddress(userId: string, input: RequestAddressDTO): Promise<AddressData>`
    - `updateAddress(userId: string, id: string, input: Partial<RequestAddressDTO>): Promise<AddressData>`
    - `deleteAddress(userId: string, id: string): Promise<{ ok: true }>`
    - `setDefaultAddress(userId: string, id: string): Promise<AddressData>`

- [ ] **Step 1: Write failing tests in `src/test/me/address/address.service.test.ts`**

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../../config/prisma.js";
import { hashPassword } from "../../../lib/password.js";
import { NotFoundError } from "../../../lib/errors.js";
import {
    listAddresses,
    createAddress,
    updateAddress,
    deleteAddress,
    setDefaultAddress,
} from "../../../modules/application/me/address/address.service.js";

const PREFIX = `addrsvc-${Date.now()}`;
let userId: string;

beforeAll(async () => {
    const position = await prisma.position.findUniqueOrThrow({
        where: { slug: "staff" },
    });
    const account = await prisma.account.create({
        data: {
            email: `${PREFIX}@example.com`,
            password: await hashPassword("Pass1!"),
            status: "ACTIVE",
            position_id: position.id,
        },
    });
    const user = await prisma.user.create({
        data: { account_id: account.id, first_name: "Addr", last_name: "Test" },
    });
    userId = user.id;
});

afterAll(async () => {
    await prisma.account.deleteMany({
        where: { email: { startsWith: PREFIX } },
    });
});

const baseAddress = {
    label: "Rumah",
    street: "Jl. Test No. 1",
    city: "Jakarta",
    province: "DKI Jakarta",
};

describe("listAddresses", () => {
    test("returns only addresses owned by user", async () => {
        await prisma.address.create({
            data: { user_id: userId, ...baseAddress },
        });
        const result = await listAddresses(userId);
        expect(result.addresses.length).toBeGreaterThan(0);
        result.addresses.forEach((a) => expect(a).toHaveProperty("id"));
    });
});

describe("createAddress", () => {
    test("creates address and returns it (201 shape)", async () => {
        const result = await createAddress(userId, {
            ...baseAddress,
            is_default: false,
        });
        expect(result.address.street).toBe("Jl. Test No. 1");
        expect(result.address.is_default).toBe(false);
        expect(result.address.created_at).toBeDefined();
    });

    test("is_default:true unsets other addresses first (tx)", async () => {
        // Create first default
        await createAddress(userId, {
            ...baseAddress,
            label: "A",
            is_default: true,
        });
        // Create second default
        await createAddress(userId, {
            ...baseAddress,
            label: "B",
            is_default: true,
        });

        const all = await prisma.address.findMany({
            where: { user_id: userId },
        });
        const defaults = all.filter((a) => a.is_default);
        expect(defaults.length).toBe(1);
        expect(defaults[0].label).toBe("B");
    });
});

describe("updateAddress", () => {
    test("updates city", async () => {
        const created = await createAddress(userId, {
            ...baseAddress,
            label: "C",
        });
        const result = await updateAddress(userId, created.address.id, {
            city: "Bandung",
        });
        expect(result.address.city).toBe("Bandung");
    });

    test("absent field is not changed", async () => {
        const created = await createAddress(userId, {
            ...baseAddress,
            label: "D",
            province: "Jawa Barat",
        });
        const result = await updateAddress(userId, created.address.id, {
            city: "Surabaya",
        });
        expect(result.address.province).toBe("Jawa Barat");
    });

    test("throws NotFoundError for address owned by another user", async () => {
        await expect(
            updateAddress(
                "00000000-0000-0000-0000-000000000000",
                "00000000-0000-0000-0000-000000000001",
                { city: "X" },
            ),
        ).rejects.toThrow(NotFoundError);
    });

    test("is_default:true ensures exactly one default", async () => {
        const a = await createAddress(userId, {
            ...baseAddress,
            label: "E",
            is_default: true,
        });
        const b = await createAddress(userId, { ...baseAddress, label: "F" });
        await updateAddress(userId, b.address.id, { is_default: true });

        const all = await prisma.address.findMany({
            where: { user_id: userId },
        });
        const defaults = all.filter((d) => d.is_default);
        expect(defaults.length).toBe(1);
        expect(defaults[0].id).toBe(b.address.id);
    });
});

describe("deleteAddress", () => {
    test("hard-deletes address", async () => {
        const created = await createAddress(userId, {
            ...baseAddress,
            label: "Del",
        });
        const result = await deleteAddress(userId, created.address.id);
        expect(result.ok).toBe(true);

        const found = await prisma.address.findUnique({
            where: { id: created.address.id },
        });
        expect(found).toBeNull();
    });

    test("throws NotFoundError for wrong ownership", async () => {
        const created = await createAddress(userId, {
            ...baseAddress,
            label: "NotMine",
        });
        await expect(
            deleteAddress(
                "00000000-0000-0000-0000-000000000000",
                created.address.id,
            ),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("setDefaultAddress", () => {
    test("sets is_default true and unsets others (tx)", async () => {
        await prisma.address.updateMany({
            where: { user_id: userId },
            data: { is_default: false },
        });
        const a = await createAddress(userId, { ...baseAddress, label: "G" });
        const b = await createAddress(userId, { ...baseAddress, label: "H" });

        await setDefaultAddress(userId, a.address.id);
        await setDefaultAddress(userId, b.address.id);

        const all = await prisma.address.findMany({
            where: { user_id: userId },
        });
        const defaults = all.filter((d) => d.is_default);
        expect(defaults.length).toBe(1);
        expect(defaults[0].id).toBe(b.address.id);
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(
            setDefaultAddress(userId, "00000000-0000-0000-0000-000000000000"),
        ).rejects.toThrow(NotFoundError);
    });
});
```

- [ ] **Step 2: Run tests — confirm they fail**

```bash
bun test src/test/me/address/address.service.test.ts
```

Expected: `error: Cannot find module '../../modules/application/me/address/address.service.js'`

- [ ] **Step 3: Create `src/modules/application/me/address/address.service.ts`**

```ts
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import type { RequestAddressDTO } from "./address.schema.js";

type AddressRow = {
    id: string;
    label: string;
    street: string;
    city: string;
    province: string;
    postal_code: string | null;
    is_default: boolean;
    created_at: Date;
    updated_at: Date;
};

function toAddressDTO(a: AddressRow) {
    return {
        id: a.id,
        label: a.label,
        street: a.street,
        city: a.city,
        province: a.province,
        postal_code: a.postal_code,
        is_default: a.is_default,
        created_at: a.created_at.toISOString(),
        updated_at: a.updated_at.toISOString(),
    };
}

export async function listAddresses(userId: string) {
    const addresses = await prisma.address.findMany({
        where: { user_id: userId },
        orderBy: { created_at: "asc" },
    });
    return addresses.map(toAddressDTO);
}

export async function createAddress(userId: string, input: RequestAddressDTO) {
    const data = { user_id: userId, ...input };

    if (input.is_default) {
        const address = await prisma.$transaction(async (tx) => {
            await tx.address.updateMany({
                where: { user_id: userId, is_default: true },
                data: { is_default: false },
            });
            return tx.address.create({ data });
        });
        return toAddressDTO(address);
    }

    const address = await prisma.address.create({ data });
    return toAddressDTO(address);
}

export async function updateAddress(
    userId: string,
    id: string,
    input: Partial<RequestAddressDTO>,
) {
    const existing = await prisma.address.findFirst({
        where: { id, user_id: userId },
    });
    if (!existing) throw new NotFoundError("Address not found");

    if (input.is_default === true) {
        const address = await prisma.$transaction(async (tx) => {
            await tx.address.updateMany({
                where: { user_id: userId, is_default: true },
                data: { is_default: false },
            });
            return tx.address.update({ where: { id }, data: input });
        });
        return toAddressDTO(address);
    }

    const address = await prisma.address.update({ where: { id }, data: input });
    return toAddressDTO(address);
}

export async function deleteAddress(userId: string, id: string) {
    const result = await prisma.address.deleteMany({
        where: { id, user_id: userId },
    });
    if (result.count === 0) throw new NotFoundError("Address not found");
    return { ok: true as const };
}

export async function setDefaultAddress(userId: string, id: string) {
    const existing = await prisma.address.findFirst({
        where: { id, user_id: userId },
    });
    if (!existing) throw new NotFoundError("Address not found");

    const address = await prisma.$transaction(async (tx) => {
        await tx.address.updateMany({
            where: { user_id: userId, is_default: true },
            data: { is_default: false },
        });
        return tx.address.update({ where: { id }, data: { is_default: true } });
    });
    return toAddressDTO(address);
}
```

- [ ] **Step 4: Run tests — confirm they pass**

```bash
bun test src/test/me/address/address.service.test.ts
```

Expected: all tests PASS.

- [ ] **Step 5: Run typecheck**

```bash
bun run typecheck
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/me/address/address.service.ts src/test/me/address/address.service.test.ts && rtk git commit -m "feat(me/address-service): add address CRUD with ownership guard and single-default tx"
```

---

## Task 8: Address Controller + Routes + Route Tests

**Files:**

- Create: `src/modules/application/me/address/address.controller.ts`
- Create: `src/modules/application/me/address/address.route.ts`
- Create: `src/test/me/address/address.route.test.ts`
- Modify: `src/modules/application/me/me.route.ts` (mount addressRoute)

**Interfaces:**

- Consumes: `getAccountId` from `../me.controller.js`; `resolveUserId` from `../me.shared.js`; address service functions
- Produces: routes mounted at `/api/app/me/addresses`

- [ ] **Step 1: Write failing route tests in `src/test/me/address/address.route.test.ts`**

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { hashPassword } from "../../../lib/password.js";
import {
    ResponseAddressListSchema,
    ResponseAddressItemSchema,
} from "../../../modules/application/me/address/address.schema.js";

const PREFIX = `addrrt-${Date.now()}`;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

let activeToken: string;
let otherToken: string;
let accountId: string;

beforeAll(async () => {
    const position = await prisma.position.findUniqueOrThrow({
        where: { slug: "staff" },
    });

    const account = await prisma.account.create({
        data: {
            email: `${PREFIX}@example.com`,
            password: await hashPassword("Pass1!"),
            status: "ACTIVE",
            position_id: position.id,
        },
    });
    accountId = account.id;
    await prisma.user.create({
        data: {
            account_id: account.id,
            first_name: "Addr",
            last_name: "Route",
        },
    });

    const other = await prisma.account.create({
        data: {
            email: `${PREFIX}-other@example.com`,
            password: "dummy",
            status: "ACTIVE",
            position_id: position.id,
        },
    });
    await prisma.user.create({
        data: { account_id: other.id, first_name: "Other", last_name: "User" },
    });

    activeToken = await encryptAccess({
        sub: account.id,
        role: "staff",
        perms: [],
    });
    otherToken = await encryptAccess({
        sub: other.id,
        role: "staff",
        perms: [],
    });
});

afterAll(async () => {
    await prisma.account.deleteMany({
        where: { email: { startsWith: PREFIX } },
    });
});

const baseBody = {
    label: "Kantor",
    street: "Jl. Raya No. 1",
    city: "Jakarta",
    province: "DKI Jakarta",
};

describe("GET /api/app/me/addresses", () => {
    test("200 returns address list", async () => {
        const res = await app.request("/api/app/me/addresses", {
            headers: auth(activeToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseAddressListSchema.safeParse(body.data).success).toBe(
            true,
        );
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/me/addresses");
        expect(res.status).toBe(401);
    });
});

describe("POST /api/app/me/addresses", () => {
    test("201 creates address", async () => {
        const res = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify(baseBody),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: unknown };
        expect(ResponseAddressItemSchema.safeParse(body.data).success).toBe(
            true,
        );
    });

    test("422 missing required field (street)", async () => {
        const { street: _s, ...noStreet } = baseBody;
        const res = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify(noStreet),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/me/addresses/:id", () => {
    let addressId: string;

    beforeAll(async () => {
        const res = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ ...baseBody, label: "ForPatch" }),
        });
        const body = (await res.json()) as { data: { id: string } };
        addressId = body.data.address.id;
    });

    test("200 updates address", async () => {
        const res = await app.request(`/api/app/me/addresses/${addressId}`, {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ city: "Bandung" }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { city: string } };
        expect(body.data.address.city).toBe("Bandung");
    });

    test("404 when address belongs to other user", async () => {
        const res = await app.request(`/api/app/me/addresses/${addressId}`, {
            method: "PATCH",
            headers: { ...auth(otherToken), ...json },
            body: JSON.stringify({ city: "Surabaya" }),
        });
        expect(res.status).toBe(404);
    });

    test("422 on non-uuid :id param", async () => {
        const res = await app.request("/api/app/me/addresses/not-a-uuid", {
            method: "PATCH",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ city: "X" }),
        });
        expect(res.status).toBe(422);
    });
});

describe("DELETE /api/app/me/addresses/:id", () => {
    test("200 deletes address", async () => {
        const created = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ ...baseBody, label: "ForDelete" }),
        });
        const createdBody = (await created.json()) as { data: { id: string } };
        const id = createdBody.data.address.id;

        const res = await app.request(`/api/app/me/addresses/${id}`, {
            method: "DELETE",
            headers: auth(activeToken),
        });
        expect(res.status).toBe(200);
    });

    test("404 for address of other user", async () => {
        const created = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ ...baseBody, label: "ForDeleteOther" }),
        });
        const createdBody = (await created.json()) as { data: { id: string } };
        const id = createdBody.data.address.id;

        const res = await app.request(`/api/app/me/addresses/${id}`, {
            method: "DELETE",
            headers: auth(otherToken),
        });
        expect(res.status).toBe(404);
    });
});

describe("PATCH /api/app/me/addresses/:id/default", () => {
    test("200 sets address as default — exactly one default remains", async () => {
        const a = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({
                ...baseBody,
                label: "DefA",
                is_default: true,
            }),
        });
        const b = await app.request("/api/app/me/addresses", {
            method: "POST",
            headers: { ...auth(activeToken), ...json },
            body: JSON.stringify({ ...baseBody, label: "DefB" }),
        });
        const aBody = (await a.json()) as { data: { id: string } };
        const bBody = (await b.json()) as { data: { id: string } };

        const res = await app.request(
            `/api/app/me/addresses/${bBody.data.address.id}/default`,
            {
                method: "PATCH",
                headers: auth(activeToken),
            },
        );
        expect(res.status).toBe(200);

        const list = await app.request("/api/app/me/addresses", {
            headers: auth(activeToken),
        });
        const listBody = (await list.json()) as {
            data: Array<{ id: string; is_default: boolean }>;
        };
        const defaults = listBody.data.addresses.filter((a) => a.is_default);
        expect(defaults.length).toBe(1);
        expect(defaults[0].id).toBe(bBody.data.address.id);
    });

    test("404 for unknown address id", async () => {
        const res = await app.request(
            "/api/app/me/addresses/00000000-0000-0000-0000-000000000000/default",
            { method: "PATCH", headers: auth(activeToken) },
        );
        expect(res.status).toBe(404);
    });
});
```

- [ ] **Step 2: Run tests — confirm they fail (404 on address routes)**

```bash
bun test src/test/me/address/address.route.test.ts
```

Expected: tests fail — address routes not yet mounted.

- [ ] **Step 3: Create `src/modules/application/me/address/address.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getAccountId } from "../me.controller.js";
import { resolveUserId } from "../me.shared.js";
import * as addressService from "./address.service.js";
import type { RequestAddressDTO } from "./address.schema.js";

export async function listAddressesHandler(c: Context) {
    const userId = await resolveUserId(getAccountId(c));
    return sendSuccess(c, await addressService.listAddresses(userId), 200);
}

export async function createAddressHandler(c: Context) {
    const body = getValidated<RequestAddressDTO>(c, "json");
    const userId = await resolveUserId(getAccountId(c));
    const data = await addressService.createAddress(userId, body);
    await logActivity(c, "CREATE", `Created address ${data.address.id}`);
    return sendSuccess(c, data, 201);
}

export async function updateAddressHandler(c: Context) {
    const id = c.req.param("id");
    const body = getValidated<Partial<RequestAddressDTO>>(c, "json");
    const userId = await resolveUserId(getAccountId(c));
    const data = await addressService.updateAddress(userId, id, body);
    await logActivity(c, "UPDATE", `Updated address ${id}`);
    return sendSuccess(c, data, 200);
}

export async function deleteAddressHandler(c: Context) {
    const id = c.req.param("id");
    const userId = await resolveUserId(getAccountId(c));
    const data = await addressService.deleteAddress(userId, id);
    await logActivity(c, "DELETE", `Deleted address ${id}`);
    return sendSuccess(c, data, 200);
}

export async function setDefaultAddressHandler(c: Context) {
    const id = c.req.param("id");
    const userId = await resolveUserId(getAccountId(c));
    const data = await addressService.setDefaultAddress(userId, id);
    await logActivity(c, "UPDATE", `Set default address ${id}`);
    return sendSuccess(c, data, 200);
}
```

- [ ] **Step 4: Create `src/modules/application/me/address/address.route.ts`**

```ts
import { z } from "zod";
import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import {
    listAddressesHandler,
    createAddressHandler,
    updateAddressHandler,
    deleteAddressHandler,
    setDefaultAddressHandler,
} from "./address.controller.js";
import { RequestAddressSchema } from "./address.schema.js";

const uuidParam = z.object({ id: z.string().guid() });

const addressRoute = new Hono();

addressRoute.get("/", listAddressesHandler);
addressRoute.post(
    "/",
    validate("json", RequestAddressSchema),
    createAddressHandler,
);
// /:id/default MUST be registered before /:id to avoid pattern conflict
addressRoute.patch(
    "/:id/default",
    validate("param", uuidParam),
    setDefaultAddressHandler,
);
addressRoute.patch(
    "/:id",
    validate("param", uuidParam),
    validate(
        "json",
        RequestAddressSchema.partial().extend({
            is_default: z.boolean().optional(),
        }),
    ),
    updateAddressHandler,
);
addressRoute.delete("/:id", validate("param", uuidParam), deleteAddressHandler);

export default addressRoute;
```

- [ ] **Step 5: Mount `addressRoute` in `me.route.ts`**

Update `src/modules/application/me/me.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import {
    getProfileHandler,
    updateProfileHandler,
    uploadPhotoHandler,
    deletePhotoHandler,
    changePasswordHandler,
} from "./me.controller.js";
import {
    RequestMeProfileSchema,
    RequestMePasswordSchema,
} from "./me.schema.js";
import addressRoute from "./address/address.route.js";

const meRoute = new Hono();

meRoute.get("/", getProfileHandler);
meRoute.patch(
    "/",
    validate("json", RequestMeProfileSchema),
    updateProfileHandler,
);
meRoute.post("/photo", uploadPhotoHandler);
meRoute.delete("/photo", deletePhotoHandler);
meRoute.patch(
    "/password",
    validate("json", RequestMePasswordSchema),
    changePasswordHandler,
);
meRoute.route("/addresses", addressRoute);

export default meRoute;
```

- [ ] **Step 6: Run address route tests — confirm they pass**

```bash
bun test src/test/me/address/address.route.test.ts
```

Expected: all tests PASS.

- [ ] **Step 7: Run full test suite — no regressions**

```bash
bun test
```

Expected: all tests pass.

- [ ] **Step 8: Run typecheck**

```bash
bun run typecheck
```

- [ ] **Step 9: Commit**

```bash
rtk git add src/modules/application/me/address src/modules/application/me/me.route.ts src/test/me/address/address.route.test.ts && rtk git commit -m "feat(me/address-routes): add address CRUD controller, routes, and integration tests"
```

---

## Self-Review Checklist

**Spec §2 — All 10 endpoints covered:**

- GET /me ✅ Task 6
- PATCH /me ✅ Task 6
- POST /me/photo ✅ Task 6
- DELETE /me/photo ✅ Task 6
- PATCH /me/password ✅ Task 6
- GET /me/addresses ✅ Task 8
- POST /me/addresses ✅ Task 8
- PATCH /me/addresses/:id ✅ Task 8
- DELETE /me/addresses/:id ✅ Task 8
- PATCH /me/addresses/:id/default ✅ Task 8

**Spec §4 — `requireActive` at `app.routes.ts` level:** ✅ Task 2

**Spec §5 — All DTOs with correct types:** ✅ Task 3 (`label`/`province` NOT NULL = required)

**Spec §6 — S3 key stored in DB, presigned URL in response:** ✅ Task 5 (`me.service.ts`)

**Spec §7 — Password change revokes all refresh tokens:** ✅ Task 5

**Spec §8 — Single default via `$transaction`:** ✅ Task 7

**Spec §9 — No schema migration (Address used as-is):** ✅ Task 1 (only adds index)

**Spec §10 — Error catalog:** ✅ ValidationError (422), UnauthorizedError (401), ForbiddenError (403), NotFoundError (404), AppError 413

**Testing coverage:**

- Service tests with real DB + mocked S3/image: ✅ Tasks 5, 7
- Route tests with auth gate (401, 403): ✅ Tasks 6, 8
- Contract tests (`Response*Schema.safeParse`): ✅ Tasks 6, 8
- Ownership 404: ✅ Task 8
- UUID param validation: ✅ Task 8
- Single default invariant: ✅ Tasks 7, 8
