# RBAC Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore the RBAC Division/Position FE↔BE contract, close the confirmed authorization and validation gaps, and align the settings UI with the project's Shadcn and test conventions.

**Architecture:** The shared `@erp/shared` schemas remain the fork point and remove client-owned `slug` and `is_system` writes while validating names that can produce a non-empty backend slug. After that shared-contract commit, the backend and frontend tracks proceed in parallel: BE repairs authorization composition, foreign-key handling, and param validation; FE deletes local schema mirrors, removes dead fields, and applies canonical UI primitives. Slug remains immutable after create.

**Tech Stack:** Bun, TypeScript 6, Zod 4, Hono, Prisma 7/PostgreSQL, PASETO RBAC, TanStack Start/Router/Query, React 19, React Hook Form, Shadcn/Radix, Tailwind CSS, Bun Test, Vitest, React Testing Library.

---

Review source: [`docs/bugfix/rbac-review-findings.md`](../../bugfix/rbac-review-findings.md).

## Global constraints

1. `slug` is server-generated from `name` at create time and immutable afterward. Rename must never regenerate it.
2. `slug` never appears in a Division or Position request schema or editable form field.
3. `is_system` is seed/server-managed. It remains response data but is removed from public Position create/update requests and FE controls.
4. The name contract must reject whitespace-only or punctuation-only values that normalize to an empty slug.
5. No Prisma migration is expected: existing models, defaults, unique slug constraints, and indexes remain unchanged.
6. Backend authorization remains explicit per route. Only `GET /rbac/divisions` gains an explicit any-of permission gate; Division detail/mutations retain `system:division:manage`.
7. Missing, hidden, or concurrently deleted Division references return 404 rather than leaking Prisma P2003 as 500.
8. All new behavior begins with a failing test. Do not weaken assertions merely to make legacy behavior pass.
9. No local FE Request/Response/Query/Param wire schema mirror is allowed. Consumers import `@erp/shared` directly.
10. Do not add `any`, lazy `unknown`, double assertions, `z.coerce`, raw `c.json`, raw SQL, cross-feature service imports, or manual token handling.
11. Preserve `logActivity`, `sendSuccess`, current response shapes, and existing query-key families.
12. Trash/restore UI and full router URL-state migration are follow-up features, not part of this remediation. Correctness changes must not silently expand into those workflows.

## Contract-first execution order

Task 1 is the only global fork point. Commit the shared contract before starting
the BE and FE tracks.

```text
Task 1 — @erp/shared contract committed
        ├── BE track: Tasks 2 → 3
        └── FE track: Tasks 4 → 5 → 6 → 7
Both tracks complete → Task 8 docs → Task 9 review/gates
```

Task numbers are sequential for readability. Tasks 2–3 and Tasks 4–7 are
independent tracks after Task 1; FE does not wait for Prisma, API service, or
route implementation.

## Target invariants

1. Parsing a request containing `slug` strips it; TypeScript request DTOs do not expose it.
2. Parsing a Position request containing `is_system` strips it; Prisma defaults new Positions to `false`.
3. Division/Position names are trimmed and always normalize to a non-empty slug.
4. Renaming a Division or Position preserves its original slug.
5. A non-system user holding only `system:position:manage` can load Division options and fully operate the Position form.
6. The same user cannot mutate Division details or Division records.
7. Missing/hidden Division IDs produce 404 on Position create or move; a P2003 race is mapped to the same public contract.
8. Invalid account path IDs produce 422 before `assignPositionHandler` runs.
9. RBAC feature code contains no local wire-schema mirror or raw interactive HTML control where a prepared Shadcn component exists.
10. Settings navigation does not admit an account-assign-only user to a page with no usable tab.

## File map

| File | Planned responsibility |
|---|---|
| `packages/shared/src/rbac/name.schema.ts` | Shared safe-name schema whose accepted output always survives `normalizeSlug`. |
| `packages/shared/src/rbac/division/division.schema.ts` | Consume safe name; keep slug response-only. |
| `packages/shared/src/rbac/position/position.schema.ts` | Consume safe name; make slug and `is_system` response-only. |
| `packages/shared/src/rbac/division/division.schema.test.ts` | Contract regression tests for trimming, empty-slug rejection, and unknown slug stripping. |
| `packages/shared/src/rbac/position/position.schema.test.ts` | Position contract tests for response-only slug/`is_system`. |
| `apps/api/src/modules/application/rbac/division/division.route.ts` | Allow Position managers to read Division options through an explicit any-of gate. |
| `apps/api/src/modules/application/rbac/position/position.service.ts` | Validate active Division references and map P2003 races. |
| `apps/api/src/modules/application/rbac/rbac.route.ts` | Validate account assignment path params. |
| `apps/api/src/modules/application/rbac/position/position.controller.ts` | Consume validated account params. |
| `apps/api/src/test/rbac/division.route.test.ts` | Exact Position-only permission test for Division list. |
| `apps/api/src/test/rbac/position.service.test.ts` | Missing/hidden Division and immutable/system defaults tests. |
| `apps/api/src/test/rbac/position.route.test.ts` | HTTP regression tests for `is_system`, Division references, and validation. |
| `apps/api/src/test/rbac/account-position.route.test.ts` | Focused assignment authorization/param/body integration tests. |
| `apps/web/scripts/conventions/f005-no-schema-mirror.ts` | Close the schema-name loophole in F005. |
| `apps/web/src/test/arch/f005-schema-contract.arch.test.ts` | Prove arbitrary exported local wire-schema names are rejected. |
| `apps/web/src/features/rbac/{division,position,permission}/*.schema.ts` | Delete obsolete local schema files. |
| `apps/web/src/features/rbac/division/components/index.tsx` | Remove manual slug form state and retain read-only table display. |
| `apps/web/src/features/rbac/position/components/position-form.tsx` | Remove slug and `is_system` controls. |
| `apps/web/src/features/rbac/position/components/index.tsx` | Use `SelectFilter` and correct delete copy. |
| `apps/web/src/features/rbac/position/components/permissions-dialog.tsx` | Use Button/Label and add explicit self-lockout confirmation. |
| `apps/web/src/components/layout/sidebar.config.ts` | Remove `accountAssign` from the Settings-page permission union. |
| `apps/web/src/test/rbac/*.test.ts(x)` | Replace drifted schema/service expectations and add RTL coverage. |
| `apps/web/src/test/layout/sidebar.permissions.test.ts` | Verify Settings visibility for exact system permissions. |
| `apps/api/docs/application/rbac/**` | Synchronize endpoint, validation, authorization, and FE integration docs. |

## Implementation plan

### Task 1: Lock the shared RBAC request contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Files:**

- Create: `packages/shared/src/rbac/name.schema.ts`
- Create: `packages/shared/src/rbac/division/division.schema.test.ts`
- Create: `packages/shared/src/rbac/position/position.schema.test.ts`
- Modify: `packages/shared/src/rbac/division/division.schema.ts`
- Modify: `packages/shared/src/rbac/position/position.schema.ts`

- [ ] **Step 1: Write failing shared-contract tests**

Add focused tests that express the public request boundary:

```ts
import { describe, expect, test } from "bun:test";
import { RequestDivisionSchema } from "./division.schema.ts";

describe("RequestDivisionSchema", () => {
  test("trims names and strips client-owned slug", () => {
    expect(RequestDivisionSchema.parse({ name: "  Operasional  ", slug: "manual" }))
      .toEqual({ name: "Operasional" });
  });

  test.each(["   ", "!!!", "---"])("rejects a name that produces an empty slug: %s", (name) => {
    expect(RequestDivisionSchema.safeParse({ name }).success).toBe(false);
  });
});
```

```ts
import { describe, expect, test } from "bun:test";
import { RequestPositionSchema, ResponsePositionSchema } from "./position.schema.ts";

const divisionId = "11111111-1111-4111-8111-111111111111";

describe("RequestPositionSchema", () => {
  test("strips slug and is_system from public writes", () => {
    expect(RequestPositionSchema.parse({
      division_id: divisionId,
      name: "Staff",
      slug: "manual",
      is_system: true,
      permissions: [],
    })).toEqual({ division_id: divisionId, name: "Staff", permissions: [] });
  });

  test("keeps is_system in responses", () => {
    const result = ResponsePositionSchema.parse({
      id: "22222222-2222-4222-8222-222222222222",
      division_id: divisionId,
      name: "Staff",
      slug: "staff",
      is_system: false,
      permissions: [],
      created_at: "2026-09-11T00:00:00.000Z",
      updated_at: "2026-09-11T00:00:00.000Z",
      deleted_at: null,
    });
    expect(result.is_system).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests and confirm the legacy contract fails**

Run:

```bash
cd packages/shared
bun test src/rbac/division/division.schema.test.ts src/rbac/position/position.schema.test.ts
```

Expected before implementation: failures for whitespace/punctuation names and
for `is_system` remaining in parsed Position request data.

- [ ] **Step 3: Add the minimal shared safe-name schema**

Create `packages/shared/src/rbac/name.schema.ts`:

```ts
import { z } from "zod";

export const RbacEntityNameSchema = z
  .string({ message: "Nama wajib diisi" })
  .trim()
  .min(1, "Nama wajib diisi")
  .max(100, "Nama maksimal 100 karakter")
  .refine(
    (name) => /[a-z0-9]/i.test(name),
    "Nama harus mengandung minimal satu huruf atau angka",
  );
```

Use it in both request schemas. Remove `is_system` from
`RequestPositionSchema`, then keep the field response-only:

```ts
export const RequestPositionSchema = z.object({
  division_id: z.string({ message: "Division ID wajib diisi" }).guid("Division ID tidak valid"),
  name: RbacEntityNameSchema,
  permissions: z.array(z.string({ message: "Permission harus berupa teks" }), {
    message: "Permissions harus berupa array",
  }).default([]),
});

export const ResponsePositionSchema = RequestPositionSchema.extend({
  id: z.string().guid(),
  slug: z.string(),
  is_system: z.boolean(),
  permissions: z.array(z.string()),
  division: InlineDivisionSchema.nullable().optional(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
});
```

- [ ] **Step 4: Verify shared contract and types**

Run:

```bash
cd packages/shared
bun test src/rbac/division/division.schema.test.ts src/rbac/position/position.schema.test.ts
bun run check
```

Expected: all new tests pass, conventions report zero errors, and typecheck
passes.

- [ ] **Step 5: Commit the fork-point contract**

```bash
git add packages/shared/src/rbac
git commit -m "fix(shared): harden rbac write contracts"
```

Do not dispatch either implementation track before this commit exists.

### Task 2: Establish backend security and validation regressions

**REQUIRED SKILL:** `backend-testing`, `backend-security-review`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Modify: `apps/api/src/test/rbac/division.route.test.ts`
- Modify: `apps/api/src/test/rbac/position.service.test.ts`
- Modify: `apps/api/src/test/rbac/position.route.test.ts`
- Create: `apps/api/src/test/rbac/account-position.route.test.ts`

- [ ] **Step 1: Add an exact Position-only permission token**

```ts
let positionManagerToken: string;

beforeAll(async () => {
  positionManagerToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "position-manager",
    perms: ["system:position:manage"],
    is_system: false,
    email: "staff@test.local",
  });
});
```

Assert `GET /api/app/rbac/divisions` returns 200 for that token while a
Division mutation still returns 403.

- [ ] **Step 2: Add Position Division-reference tests**

Cover service and route behavior with these assertions:

```ts
await expect(createPosition({
  division_id: "11111111-1111-4111-8111-111111111111",
  name: `${PREFIX} Missing Division`,
  permissions: [],
})).rejects.toThrow(NotFoundError);

const hidden = await prisma.division.create({
  data: {
    name: `${PREFIX} Hidden Division`,
    slug: `${PREFIX}-hidden-division`,
    deleted_at: new Date(),
  },
});
await expect(createPosition({
  division_id: hidden.id,
  name: `${PREFIX} Hidden Target`,
  permissions: [],
})).rejects.toThrow(NotFoundError);
```

Add the equivalent HTTP assertions expecting 404.

- [ ] **Step 3: Add system-flag boundary tests**

Create a Position through the route with `is_system: true`, then assert the
stored and returned values remain `false`. Patch the same Position with
`is_system: true` and assert it is still `false`:

```ts
expect(createdBody.data.is_system).toBe(false);
expect((await prisma.position.findUniqueOrThrow({ where: { id } })).is_system).toBe(false);
```

- [ ] **Step 4: Add account assignment validation tests**

The focused route suite must cover:

```ts
test("422 for an invalid account id", async () => {
  const res = await app.request("/api/app/rbac/accounts/not-a-guid/position", {
    method: "PATCH",
    headers: { ...auth(accountAssignToken), ...json },
    body: JSON.stringify({ position_id: validPositionId }),
  });
  expect(res.status).toBe(422);
});
```

Also cover 401, 403 with `is_system: false`, invalid body, missing Position,
missing Account, and 200 success.

- [ ] **Step 5: Run the new tests and confirm behavior-specific failures**

Run with PostgreSQL and Redis available:

```bash
cd apps/api
NODE_ENV=test bun test --serial \
  src/test/rbac/division.route.test.ts \
  src/test/rbac/position.service.test.ts \
  src/test/rbac/position.route.test.ts \
  src/test/rbac/account-position.route.test.ts
```

Expected before implementation: Position-only Division read, missing/hidden
Division mapping, and invalid account-param tests fail. System-flag tests pass
only after Task 1's shared contract is active.

- [ ] **Step 6: Commit the failing backend tests**

```bash
git add apps/api/src/test/rbac
git commit -m "test(api): cover rbac review regressions"
```

### Task 3: Repair backend authorization and validation boundaries

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-security-review`, `rbac-permissions`

**Files:**

- Modify: `apps/api/src/modules/application/rbac/division/division.route.ts`
- Modify: `apps/api/src/modules/application/rbac/position/position.service.ts`
- Modify: `apps/api/src/modules/application/rbac/rbac.route.ts`
- Modify: `apps/api/src/modules/application/rbac/position/position.controller.ts`

- [ ] **Step 1: Make Division list readable by Position managers**

Keep the permission registry as the source of the literal key types and change
only the list route:

```ts
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";

divisionRoute.get(
  "/",
  requireAnyPerm("system:division:manage", "system:position:manage"),
  validate("query", QueryDivisionSchema),
  listDivisionsHandler,
);
```

Do not change Division detail, create, update, visibility, or hard-delete gates.

- [ ] **Step 2: Validate active Division references in the service**

Import the existing FK classifier:

```ts
import {
  isPrismaForeignKeyError,
  isPrismaNotFoundError,
  isPrismaUniqueError,
} from "../../../../lib/prisma-errors.js";
```

Before create:

```ts
const division = await prisma.division.findFirst({
  where: { id: data.division_id, deleted_at: null },
  select: { id: true },
});
if (!division) throw new NotFoundError("Division tidak ditemukan");
```

Inside the existing update transaction, when `division_id` is provided:

```ts
if (data.division_id) {
  const division = await tx.division.findFirst({
    where: { id: data.division_id, deleted_at: null },
    select: { id: true },
  });
  if (!division) throw new NotFoundError("Division tidak ditemukan");
}
```

Map a concurrent hard-delete race in both create/update catches:

```ts
if (isPrismaForeignKeyError(err)) {
  throw new NotFoundError("Division tidak ditemukan");
}
```

- [ ] **Step 3: Validate and consume the assignment account param**

In `rbac.route.ts`:

```ts
import { ParamUserSchema } from "@erp/shared/user/user.schema";

rbacRoute.patch(
  "/accounts/:id/position",
  requirePerm("system:account:assign"),
  validate("param", ParamUserSchema),
  validate("json", RequestPositionAssignSchema),
  assignPositionHandler,
);
```

In the controller:

```ts
import type { ParamUserDTO } from "@erp/shared/user/user.schema";

export async function assignPositionHandler(c: Context) {
  const { id } = getValidated<ParamUserDTO>(c, "param");
  const body = getValidated<RequestPositionAssignDTO>(c, "json");
  const result = await positionService.assignPositionToAccount(id, body.position_id);
  await logActivity(c, "UPDATE", `Account ${id} di-assign ke position ${body.position_id}`);
  return sendSuccess(c, result);
}
```

- [ ] **Step 4: Run backend regressions and gates**

```bash
cd apps/api
bun run check:conventions
bun run typecheck
NODE_ENV=test bun test --serial \
  src/test/rbac/division.route.test.ts \
  src/test/rbac/division.service.test.ts \
  src/test/rbac/position.route.test.ts \
  src/test/rbac/position.service.test.ts \
  src/test/rbac/permission.route.test.ts \
  src/test/rbac/account-position.route.test.ts
```

Expected: conventions and typecheck pass; all RBAC unit/integration tests pass
with PostgreSQL and Redis available.

- [ ] **Step 5: Commit the backend fix**

```bash
git add apps/api/src/modules/application/rbac apps/api/src/test/rbac
git commit -m "fix(api): harden rbac authorization boundaries"
```

### Task 4: Remove FE schema mirrors and close the F005 loophole

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Files:**

- Modify: `apps/web/scripts/conventions/f005-no-schema-mirror.ts`
- Modify: `apps/web/src/test/arch/f005-schema-contract.arch.test.ts`
- Delete: `apps/web/src/features/rbac/division/division.schema.ts`
- Delete: `apps/web/src/features/rbac/position/position.schema.ts`
- Delete: `apps/web/src/features/rbac/permission/permission.schema.ts`
- Modify: RBAC services, queries, hooks, components, and tests that import those files

- [ ] **Step 1: Add a failing convention test for arbitrary schema names**

```ts
test("rejects a local wire schema whose name does not use a DTO-pair prefix", () => {
  const violations = check(
    "/repo/src/features/rbac/permission/permission.schema.ts",
    `
      import { z } from "zod";
      export const PermissionCatalogSchema = z.array(z.object({ key: z.string() }));
    `,
  );
  expect(violations.map((item) => item.rule)).toContain("F005");
});
```

- [ ] **Step 2: Verify the F005 test fails**

```bash
cd apps/web
bun run test src/test/arch/f005-schema-contract.arch.test.ts
```

Expected before implementation: the new test fails because
`PermissionCatalogSchema` escapes `DTO_PAIR_NAME`.

- [ ] **Step 3: Broaden the exported-schema detector**

Replace the narrow name expression with:

```ts
const EXPORTED_SCHEMA_NAME = /Schema$/;
```

Apply it to exported variables initialized directly with `z.*`. Preserve the
existing call-expression check so an imported shared schema followed by
`.extend()` remains allowed for genuine FE-only form fields.

- [ ] **Step 4: Delete local RBAC schema files and use shared imports**

For example, Position consumers use:

```ts
import {
  RequestPositionSchema,
  type RequestPositionDTO,
  type QueryPositionDTO,
  type ResponsePositionDTO,
  type ResponsePositionListDTO,
} from "@erp/shared/rbac/position/position.schema";
```

Permission tests that need to parse a list use the canonical item schema
without exporting a local mirror:

```ts
import { z } from "zod";
import { ResponsePermissionItemSchema } from "@erp/shared/rbac/permission/permission.schema";

const result = z.array(ResponsePermissionItemSchema).parse(items);
```

- [ ] **Step 5: Verify conventions, architecture, and types**

```bash
cd apps/web
bun run check:conventions
bun run test src/test/arch/f005-schema-contract.arch.test.ts src/test/arch/layers.arch.test.ts
bun run typecheck
```

Expected: zero convention errors/warnings, architecture tests pass, and no
consumer references a deleted local schema file.

- [ ] **Step 6: Commit the FE contract cleanup**

```bash
git add apps/web/scripts/conventions apps/web/src/features/rbac apps/web/src/test/arch apps/web/src/test/rbac
git commit -m "fix(web): remove rbac schema mirrors"
```

### Task 5: Remove dead slug and system fields from RBAC forms

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**

- Modify: `apps/web/src/features/rbac/division/components/index.tsx`
- Modify: `apps/web/src/features/rbac/position/components/position-form.tsx`
- Modify: `apps/web/src/test/rbac/rbac.schema.test.ts`
- Modify: `apps/web/src/test/rbac/division.service.test.ts`
- Modify: `apps/web/src/test/rbac/position.service.test.ts`
- Create: `apps/web/src/test/rbac/division-form.test.tsx`
- Create: `apps/web/src/test/rbac/position-form.test.tsx`

- [ ] **Step 1: Write failing form behavior tests**

Render each dialog through its public panel/dialog entry and assert:

```ts
expect(screen.getByLabelText("NAMA DIVISI")).toBeInTheDocument();
expect(screen.queryByLabelText("SLUG")).not.toBeInTheDocument();
```

```ts
expect(screen.getByLabelText("NAMA POSISI")).toBeInTheDocument();
expect(screen.queryByLabelText("SLUG")).not.toBeInTheDocument();
expect(screen.queryByText(/Posisi sistem/i)).not.toBeInTheDocument();
```

Submit create/edit and assert the mocked mutations receive no `slug` or
`is_system` keys.

- [ ] **Step 2: Run tests and verify legacy forms fail**

```bash
cd apps/web
bun run test src/test/rbac/division-form.test.tsx src/test/rbac/position-form.test.tsx
```

Expected before implementation: `SLUG` and `Posisi sistem` are still found.

- [ ] **Step 3: Remove dead form state and helpers**

Division form defaults and submit data become:

```ts
const form = useForm<RequestDivisionDTO>({
  resolver: zodResolver(RequestDivisionSchema),
  defaultValues: { name: "" },
});

if (open) form.reset({ name: defaultValues?.name ?? "" });
```

Position form defaults become:

```ts
const FormSchema = RequestPositionSchema.omit({ permissions: true });
type FormValues = z.infer<typeof FormSchema>;

const form = useForm<z.input<typeof FormSchema>, unknown, FormValues>({
  resolver: zodResolver(FormSchema),
  defaultValues: { division_id: "", name: "" },
});
```

Delete `divisionSlugify`, `positionSlugify`, both `handleName` functions, slug
inputs, the `is_system` checkbox, and imports made unused by those deletions.
Keep existing slug table cells read-only.

- [ ] **Step 4: Correct drifted service/schema tests**

Position create service expectation must use only public fields:

```ts
const body = {
  division_id: "div-1",
  name: "Staff",
  permissions: [],
};
await positionService.create(body);
expect(apiFetchMock).toHaveBeenCalledWith(BASE, { method: "POST", json: body });
```

- [ ] **Step 5: Verify FE form behavior**

```bash
cd apps/web
bun run test \
  src/test/rbac/division-form.test.tsx \
  src/test/rbac/position-form.test.tsx \
  src/test/rbac/division.service.test.ts \
  src/test/rbac/position.service.test.ts \
  src/test/rbac/rbac.schema.test.ts
bun run typecheck
```

Expected: all listed tests and typecheck pass; submitted bodies contain no
client-owned slug/system flag.

- [ ] **Step 6: Commit the form correction**

```bash
git add apps/web/src/features/rbac apps/web/src/test/rbac
git commit -m "fix(web): remove client-owned rbac fields"
```

### Task 6: Restore Shadcn-first controls and Position-only usability

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Modify: `apps/web/src/features/rbac/position/components/index.tsx`
- Modify: `apps/web/src/features/rbac/position/components/permissions-dialog.tsx`
- Create: `apps/web/src/test/rbac/position-panel.test.tsx`
- Create: `apps/web/src/test/rbac/permissions-dialog.test.tsx`

- [ ] **Step 1: Write failing component tests for prepared controls**

Mock a current user with only `system:position:manage`, provide Division query
data, and assert the filter and create dialog remain usable. For permission
groups, test the accessible Button and checkbox labels:

```ts
expect(screen.getByRole("combobox", { name: "Filter divisi" })).toBeEnabled();
expect(screen.getByRole("button", { name: /pilih semua permission/i })).toBeEnabled();
expect(screen.getByLabelText("Kelola divisi")).toBeEnabled();
```

- [ ] **Step 2: Replace the raw Division filter with `SelectFilter`**

```tsx
<SelectFilter
  aria-label="Filter divisi"
  value={divisionId || null}
  placeholder="Semua Divisi"
  options={divisionOptions.map((division) => ({
    value: division.id,
    label: division.name,
  }))}
  onChange={(value) => setDivisionId(String(value))}
  onReset={() => setDivisionId("")}
  canSearching
/>
```

- [ ] **Step 3: Replace raw permission controls**

Use Shadcn Button for group toggles:

```tsx
<Button
  type="button"
  variant="ghost"
  size="sm"
  className="h-auto p-0 text-[10px] font-bold"
  aria-label={`${groupAllOn ? "Kosongkan" : "Pilih"} semua permission ${g.module}`}
  onClick={() => toggleGroup(keys, groupAllOn)}
>
  {groupAllOn ? "− semua" : "+ semua"}
</Button>
```

Give each Checkbox an ID and use Shadcn Label:

```tsx
const checkboxId = `permission-${p.key.replaceAll(":", "-")}`;

<div key={p.key} className="flex items-start gap-2 text-xs">
  <Checkbox
    id={checkboxId}
    checked={selected.has(p.key)}
    onCheckedChange={() => toggle(p.key)}
    className="mt-0.5"
  />
  <Label htmlFor={checkboxId} className="cursor-pointer items-start text-xs">
    <span>
      <span className="font-medium">{p.description}</span>
      <span className="block font-mono text-[9px] text-muted-foreground">{p.key}</span>
    </span>
  </Label>
</div>
```

- [ ] **Step 4: Verify component behavior and palette**

```bash
cd apps/web
bun run test src/test/rbac/position-panel.test.tsx src/test/rbac/permissions-dialog.test.tsx
bun run test src/test/arch/palette.arch.test.ts
bun run typecheck
```

Expected: tests pass, no raw `<select>` or interactive raw `<button>/<label>`
remains in the reviewed RBAC Position components, and palette architecture
passes.

- [ ] **Step 5: Commit the UI alignment**

```bash
git add apps/web/src/features/rbac/position apps/web/src/test/rbac
git commit -m "fix(web): align rbac controls with shadcn"
```

### Task 7: Correct RBAC safety copy and Settings navigation

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-security-review`, `frontend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**

- Modify: `apps/web/src/features/rbac/position/components/index.tsx`
- Modify: `apps/web/src/features/rbac/position/components/permissions-dialog.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Modify: `apps/web/src/test/rbac/permissions-dialog.test.tsx`
- Modify: `apps/web/src/test/layout/sidebar.permissions.test.ts`

- [ ] **Step 1: Add failing copy, confirmation, and navigation tests**

Assert that account-assignment permission alone does not expose Settings:

```ts
const groups = filterSidebarGroups(
  SIDEBAR_GROUPS,
  canFrom([PERMISSIONS.system.accountAssign]),
);
expect(titlesOf(groups).has("Divisi & Hak Akses")).toBe(false);
```

For the current user's Position, remove
`system:position:manage`, click save, and assert an explicit confirmation is
shown before mutation. Assert deletion copy states that assigned Positions
cannot be deleted.

- [ ] **Step 2: Narrow Settings permissions to rendered capabilities**

```ts
export const SYSTEM_ADMIN_PERMS: PermissionKey[] = [
  PERMISSIONS.system.divisionManage,
  PERMISSIONS.system.positionManage,
];
```

Keep `system:account:assign` on the backend assignment endpoint; this change
only removes it from navigation and `/settings` admission.

- [ ] **Step 3: Correct delete copy**

Use:

```tsx
description={`Hapus posisi "${row.original.name}"? Posisi hanya dapat dihapus jika tidak sedang digunakan oleh akun.`}
```

- [ ] **Step 4: Turn the self-lockout warning into an explicit confirmation**

Compute the risky transition from fresh server data:

```ts
const manageKey = PERMISSIONS.system.positionManage;
const isRemovingOwnManage =
  isOwnPosition &&
  fresh?.is_system === false &&
  fresh.permissions.includes(manageKey) &&
  !selected.has(manageKey);
```

When `isRemovingOwnManage` is true, route save through `ConfirmDialog` with a
message that the user will lose this page after token refresh/re-login. The
confirmed action calls the existing `onSave`; cancellation performs no
mutation. Rename the source comment from “guard” to “warning/confirmation”.

- [ ] **Step 5: Verify UX and navigation**

```bash
cd apps/web
bun run test src/test/rbac/position-panel.test.tsx src/test/rbac/permissions-dialog.test.tsx src/test/layout/sidebar.permissions.test.ts
bun run check
```

Expected: exact permission matrices, self-lockout confirmation, corrected copy,
conventions, architecture, and typecheck all pass.

- [ ] **Step 6: Commit the UX correction**

```bash
git add apps/web/src/features/rbac/position apps/web/src/components/layout/sidebar.config.ts apps/web/src/test
git commit -m "fix(web): clarify rbac safety boundaries"
```

### Task 8: Synchronize RBAC module documentation

**REQUIRED SKILL:** `module-documentation`, `backend-schema-dto`, `backend-controller-routes`, `frontend-schema-dto`, `rbac-permissions`

**Files:**

- Modify: `apps/api/docs/application/rbac/README.md`
- Modify: `apps/api/docs/application/rbac/division/README.md`
- Modify: `apps/api/docs/application/rbac/division/frontend-integration.md`
- Modify: `apps/api/docs/application/rbac/position/README.md`
- Modify: `apps/api/docs/application/rbac/position/frontend-integration.md`
- Modify: `apps/api/docs/application/rbac/permission/frontend-integration.md`

- [ ] **Step 1: Update the shared contract documentation**

Document these exact facts:

- Division/Position `name` is trimmed and must contain a letter or number that
  survives the current ASCII slug normalizer.
- `slug` is response-only, generated once by BE, and immutable.
- `is_system` is response-only and seed-managed.
- FE imports all schemas from `@erp/shared`; no FE mirror exists.

- [ ] **Step 2: Update routing and authorization tables**

Record:

```text
GET /rbac/divisions:
  system:division:manage OR system:position:manage

All Division mutations/detail:
  system:division:manage

PATCH /rbac/accounts/:id/position:
  system:account:assign + ParamUserSchema + RequestPositionAssignSchema
```

- [ ] **Step 3: Replace the documented P2003 gap with the fixed contract**

The Position error catalog must state that a missing, hidden, or concurrently
deleted Division returns 404 `Division tidak ditemukan`; it must no longer list
P2003 as an expected 500.

- [ ] **Step 4: Correct stale frontend-integration guidance**

Remove FE-mirror code blocks and point to the exact shared imports. Mark the
implemented FE status accurately and document `SelectFilter`, read-only slug,
and absence of the system checkbox.

- [ ] **Step 5: Verify documentation against source**

```bash
rg -n "FE mirror|slug.*input|Update name/slug|is_system.*form|P2003.*500" \
  apps/api/docs/application/rbac
```

Expected: no stale implementation claims remain. Historical text may remain
only when explicitly labeled as superseded and linked to the current contract.

- [ ] **Step 6: Commit documentation**

```bash
git add apps/api/docs/application/rbac
git commit -m "docs(rbac): align contracts after remediation"
```

### Task 9: Run final security, code-review, and verification gates

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `backend-type-safety`, `frontend-type-safety`, `requesting-code-review`, `verification-before-completion`

**Files:**

- Review all files changed by Tasks 1–8.

- [ ] **Step 1: Re-run shared gates**

```bash
cd packages/shared
bun run gate
```

Expected: conventions and typecheck pass; all shared tests pass.

- [ ] **Step 2: Re-run backend gates with infrastructure available**

```bash
cd apps/api
bun run gate
NODE_ENV=test bun test --serial src/test/rbac
```

Expected: conventions and architecture report zero failures, typecheck passes,
and every RBAC test passes with PostgreSQL and Redis running.

- [ ] **Step 3: Re-run frontend gates**

```bash
cd apps/web
bun run gate
```

Expected: conventions, architecture, palette, typecheck, and all Vitest/RTL
tests pass.

- [ ] **Step 4: Perform focused static security checks**

```bash
rg -n "is_system|slug|<select|<button|<label|dangerouslySetInnerHTML|localStorage|sessionStorage|z\.coerce|\bany\b|as unknown as" \
  apps/api/src/modules/application/rbac \
  apps/web/src/features/rbac \
  packages/shared/src/rbac
```

Expected: `is_system` and `slug` appear only in response/read-only/service
invariants; no raw interactive controls or prohibited type/security patterns
remain. Review each legitimate search hit rather than expecting an empty list.

- [ ] **Step 5: Review the final diff against the findings**

```bash
git diff --check
git diff --stat origin/main...HEAD
git status --short
```

Map RBAC-01 through RBAC-11 and RBAC-14 to a concrete test and implementation
change. Confirm RBAC-12 and RBAC-13 remain explicitly deferred without partial
or speculative implementation.

- [ ] **Step 6: Route review corrections back to their owning task**

If the final reviews identify a concrete defect, fix only that defect, rerun
its focused test and the affected full gate, then return to the task that owns
the file and use that task's explicit staging and commit commands. Record any
newly discovered file path in this plan before changing it; do not stage an
unspecified set of files.

If no correction is necessary, do not create an empty commit.

## Backend SOP Compliance

| Rule (ID) | Applies? | How this plan satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Task 1 changes canonical shared schemas; existing BE schema files remain pure re-exports. |
| Schema 4-pair + Iron Law (R005) | yes | Existing base pairs remain; no derived create/update schema export is added. Routes continue using `.partial()`/`.omit()`. `ParamUserSchema` is reused for assignment. |
| Mutation handler `logActivity` (R002) | yes | Existing mutation logging is preserved; assignment continues logging only after service success. |
| At least two mutations use `$transaction` (R003) | yes | No new multi-mutation function is introduced. Existing update transactions remain intact. |
| Single mutation try/catch (R007) | yes | Position create/update catches retain P2002 and add P2003 mapping; assignment retains P2025 mapping. |
| ApiResponse not `c.json` (R004) | yes | All controllers retain `sendSuccess`. |
| Route default export (R006) | yes | Existing default exports remain unchanged. |
| DB isolation — only service touches Prisma (D1) | yes | Active-Division checks and FK mapping stay in `position.service.ts`; route/controller do not import Prisma. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Route→controller→service direction is preserved. Shared ParamUser contract is imported directly; no cross-feature service import is added. |
| Index design | N/A | No model, column, filter, ordering, or join pattern is added; existing slug and FK indexes remain. |
| Raw SQL safety | N/A | No raw SQL is introduced. |
| HTTP status codes | yes | Missing/hidden Division and missing entities return 404; malformed params/body return 422; create remains 201 and updates remain 200. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | yes | Tasks require canonical DTOs and validated params; no type escape hatch is planned. |
| No `z.coerce.*` — strict contract + shared helpers (R009/F007) | yes | Name validation uses strict string refinement; query/param contracts remain strict shared schemas. |
| Testing — unit + integration | yes | Tasks 1–3 require shared, service, and `app.request()` regression tests including 401/403/404/422/200 paths. |
| Import pipeline | N/A | No import, queue, worker, Redis lock, or file handling is involved. |
| Export CSV | N/A | No export endpoint is involved. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How this plan satisfies it |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | yes | All form, service, query, hook, and test changes retain canonical DTOs and precise mutation types. |
| Return type `unknown` — use specific DTO (F006) | yes | Services keep explicit shared response DTOs; no exported `unknown` return is added. |
| Mutation-hook naming (F002) | yes | Existing `useFormDivision`, `useActionDivision`, `useFormPosition`, and `useActionPosition` names remain. |
| Component at most 400 lines (F003, advisory) | yes | Reviewed components remain below the threshold; no new oversized component is planned. |
| `useMutation` explicit generic (F004) | yes | Existing explicit response/error/request generics remain and shrink automatically with the shared request contract. |
| No schema mirror — import from `@erp/shared` (F005, blocking) | yes | Task 4 deletes all three local RBAC schema files and strengthens F005 against arbitrary mirror names. |
| No `z.coerce.*` — strict contract (F007, blocking) | yes | Forms consume strict shared string/boolean/array contracts; no coercion is added. |
| No cross-feature `.service.ts` import (FS1) | yes | Position continues to reuse Division queryOptions, which is allowed; no Division service import is introduced. |
| Layer direction (FL1-FL3) | yes | Services import shared DTOs, queries import services, hooks import queries/services, and components import hooks/queries. |
| Leaf-prefix naming (FN1) | yes | Existing leaf filenames remain; new tests follow the RBAC test-folder convention. |

## Security review checklist

- Every RBAC route retains explicit `requirePerm`/`requireAnyPerm`; no route
  relies only on parent authentication.
- `is_system` cannot enter a public request DTO or generic Position update.
- Exact negative tokens always use `is_system: false`.
- FE route, sidebar, tab, and control gates use the shared permission registry.
- No client token persistence, user-controlled redirect, HTML injection, or
  new `VITE_*` variable is introduced.
- Assignment account and Position IDs are validated before database access.
- No raw Prisma message or stack trace becomes part of the public P2003 error.

## Gate and handoff criteria

Implementation is not complete until all of the following are true:

1. Shared request DTOs expose neither `slug` nor `is_system`, and their tests prove unknown-key stripping.
2. Shared name tests prove every accepted value produces a non-empty slug under the current backend normalizer.
3. A Position-only non-system token loads Division options but cannot mutate Division records.
4. Invalid/hidden Division references return 404 in both service and route tests.
5. Invalid assignment params return 422; assignment 401/403/404/200 paths pass.
6. No local RBAC FE schema file remains and the strengthened F005 test passes.
7. RTL tests prove slug/system controls are absent, Shadcn controls are accessible, self-lockout confirmation works, and deletion copy matches BE behavior.
8. `packages/shared`, `apps/api`, and `apps/web` full gates pass with PostgreSQL and Redis available.
9. Module documentation matches the implemented shared schema, routes, errors, permissions, and UI behavior.
10. RBAC-12 trash/restore and RBAC-13 router URL-state remain documented follow-ups rather than half-implemented additions.

No base-code implementation is included in this plan-writing step. The plan is
the execution contract for the subsequent remediation session.
