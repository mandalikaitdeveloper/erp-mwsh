# FG Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build one adaptive 4-step wizard that creates a Finished Good together with its paired RM, recipe (BOM), new raw materials, and suppliers in a single atomic transaction.

**Architecture:** Extract RM/supplier write logic into domain-neutral helpers so the composite service never imports a sibling feature service. Add one unique nullable FK (`RawMaterial.paired_fg_id`) for 1:1 pair identity. One canonical Zod contract in `@erp/shared` drives both the Hono route validation and the single React Hook Form instance. Paired RM is always `is_others = false` and always gets a 1:1 recipe row, because BOM explode is the only source of RM demand.

**Tech Stack:** Bun, TypeScript, Hono, Prisma 7, PostgreSQL, Redis/BullMQ, TanStack Start, React 19, React Hook Form, TanStack Query, Zod 4.

**Spec:** `docs/superpowers/specs/2026-10-01-fg-builder-design.md`

---

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Inline`
- Original execution scope: Tasks 1–10 (shared contract and backend).
  Frontend Tasks 11–18 subsequently landed on this branch; they are no longer
  deferred. See the committed implementation record below.
- Continuation 2026-10-03: user authorized verification and plan reconciliation
  of existing BE/FE implementation at `e4d43f70`, retaining FULL EXECUTION and
  Inline execution. Base/PR target: `main`. Subsequent `continue` authorized
  remaining authenticated acceptance in an owned isolated DB/Redis environment
  using the latest repository seed. Dev mutation is excluded from those cases.
- Contract commit for the frontend track: **`760c2d42`**
  (`feat(shared): add FG builder request/response contract`). The frontend
  track forks from this commit.

---

## Global Constraints

These apply to **every** task. A task is not done if it violates one.

| Constraint | Rule |
|---|---|
| Wire contracts | Canonical Zod lives in `packages/shared` only. BE re-exports; FE imports directly. No local wire mirror. |
| `z.coerce.*` | Forbidden. Numbers cross the wire as numbers. |
| Prisma access | Service layer only. Controllers never touch Prisma. |
| Composite writes | Exactly one `$transaction`. Sheet sync and activity log run **after** commit. |
| Cross-feature imports | `builder.service.ts` must NOT import `rm.service.ts`, `recipe.service.ts`, or `supplier.service.ts`. Use `inventory/shared/` helpers. |
| RBAC | Backend authoritative. `requirePerm` for the base gate, `hasPerm` for conditional gates. 403 tests use `is_system = false`. |
| Type safety | No `any`, no lazy `unknown`, no forced casts. `Prisma.TransactionClient` typed explicitly. |
| Route order | Static `/builder` registered **before** `/:slug`. |
| Testing policy | `docs/conventions/testing-policy.md`. BE / shared / FE-logic = RED→GREEN mandatory. Presentation = browser evidence, no placeholder component test. |
| Commits | One commit per task minimum. Conventional Commits (lefthook enforces). |

**Baseline before Task 1.** Run and record:

```bash
bun run --cwd packages/shared test
bun run --cwd apps/api test
bun run --cwd apps/web test:logic
```

A failing baseline stops the plan — do not attribute it to your change.

---

## File Structure

**Created:**

| File | Responsibility |
|---|---|
| `apps/api/src/modules/application/inventory/shared/supplier-resolve.shared.ts` | Resolve existing supplier by slug / get-or-create inline supplier. Domain-neutral. |
| `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts` | Generate RM slug, create RM + forecast param, sync SupplierMaterial. Domain-neutral. |
| `packages/shared/src/inventory/fg/builder/builder.schema.ts` | Canonical request/response contract for the builder. |
| `packages/shared/src/inventory/fg/builder/builder.schema.test.ts` | Contract validation tests (V1–V11). |
| `apps/api/src/modules/application/inventory/fg/builder/builder.schema.ts` | BE re-export of the shared contract. |
| `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts` | Composite transaction. Only layer touching Prisma. |
| `apps/api/src/modules/application/inventory/fg/builder/builder.controller.ts` | Conditional permission guard + handler + activity log. |
| `apps/api/src/modules/application/inventory/fg/builder/builder.route.ts` | Hono route wiring. |
| `apps/api/src/test/inventory/fg/builder/builder.service.test.ts` | Service TDD: success paths, invariants, rollback. |
| `apps/api/src/test/inventory/fg/builder/builder.bom.test.ts` | Proves FG issuance → RM demand through the 1:1 recipe. |
| `apps/api/src/test/inventory/fg/builder/builder.routes.test.ts` | 401/403/201/400 full-flow. |
| `apps/web/src/features/inventory/fg/builder/builder.schema.ts` | Shared import + form-only `.extend()` (`has_recipe`). |
| `apps/web/src/features/inventory/fg/builder/builder.service.ts` | `apiFetch` transport. |
| `apps/web/src/features/inventory/fg/builder/builder.queries.ts` | Cache invalidation keys. |
| `apps/web/src/features/inventory/fg/builder/use.fg-builder.ts` | Mutation hook + step-visibility hook. |
| `apps/web/src/features/inventory/fg/builder/components/index.tsx` | Wizard shell, stepper, navigation. |
| `apps/web/src/features/inventory/fg/builder/components/step-product.tsx` | Step 1. |
| `apps/web/src/features/inventory/fg/builder/components/step-recipe.tsx` | Step 2. |
| `apps/web/src/features/inventory/fg/builder/components/step-materials.tsx` | Step 3. |
| `apps/web/src/features/inventory/fg/builder/components/step-review.tsx` | Step 4. |
| `apps/web/src/features/inventory/fg/builder/components/recipe-item-row.tsx` | One recipe row (EXISTING/NEW toggle). |
| `apps/web/src/features/inventory/fg/builder/components/rm-card.tsx` | One new-RM / paired-RM card. |
| `apps/web/src/features/inventory/fg/builder/components/supplier-rows.tsx` | Supplier list, reused by both card kinds. |
| `apps/web/src/app/(application)/inventory/fg/builder/index.tsx` | Thin route entry. |
| `apps/web/src/test/inventory/fg/builder/builder.service.test.ts` | FE service logic tests. |
| `apps/web/src/test/inventory/fg/builder/use.fg-builder.test.ts` | Hook + step-visibility tests. |

**Modified:**

| File | Change |
|---|---|
| `apps/api/prisma/schema.prisma:692-729` | Add `paired_fg_id` + relation on `RawMaterial`; reverse on `FinishGood:301-337`. |
| `apps/api/src/modules/application/inventory/rm/rm.service.ts:121-224` | Delete local `generateRMSlug` / `resolveSupplierBySlug` / `getOrCreateSupplier` / `syncSuppliers`; import from `inventory/shared/`. |
| `apps/api/src/modules/application/inventory/fg/fg.route.ts:30-34` | Mount `builderRoute` before `/:slug`. |
| `apps/web/src/features/inventory/fg/components/index.tsx` | Add "Buat Lengkap" entry button. |

---

## Dependency Order

```
Task 1-2  Helper extraction (inventory/shared)
             ↓
Task 3    DB pair relation + migration
             ↓
Task 4-5  Shared contract + BE re-export
             ↓
      ┌──────┴──────┐
      ↓             ↓
Task 6-9        Task 11-17
Backend         Frontend
      ↓             ↓
Task 10         Task 18
Security        Security
      └──────┬──────┘
             ↓
Task 19   Regression + Browser UIT
```

Helper extraction comes **before** the migration because `rm.service.ts` must be refactored onto the shared helpers first — otherwise two divergent RM write paths exist. After Task 5 the backend and frontend tracks run in parallel; the frontend never waits for a running API.

---

## Task 1: Extract supplier resolution helper

**Files:**
- Create: `apps/api/src/modules/application/inventory/shared/supplier-resolve.shared.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.service.ts:132-168` (delete `resolveSupplierBySlug` + `getOrCreateSupplier`, import instead)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun run --cwd apps/api test src/test/inventory/rm/` → all RM tests still PASS (pure refactor, behavior unchanged)

**Why first:** `builder.service.ts` is forbidden from importing `rm.service.ts` or `supplier.service.ts`. The logic must live somewhere neutral before the composite service can use it. This also removes the circular-dependency dynamic `await import()` at `rm.service.ts:154`.

- [ ] **Step 1: Confirm the RM test baseline is green**

Run: `bun run --cwd apps/api test src/test/inventory/rm/`
Expected: PASS. If it fails, STOP — the baseline is broken, not your change.

- [ ] **Step 2: Create the helper file**

Create `apps/api/src/modules/application/inventory/shared/supplier-resolve.shared.ts`:

```typescript
import { Prisma } from "@prisma/client";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { buildCode } from "../../suppliers/supplier.service.js";

export type SupplierRef = {
    name: string;
    country: string;
    source?: string;
    currency?: string;
    addresses?: string | null;
    phone?: string | null;
};

// Resolves an existing supplier by slug. Soft-deleted suppliers are rejected
// rather than silently revived — restoring is an explicit action on the
// Supplier page.
export const resolveSupplierBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<number> => {
    const supplier = await tx.supplier.findFirst({ where: { slug } });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    if (supplier.deleted_at !== null) {
        throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
    }
    return supplier.id;
};

// Returns the id of an existing supplier with the same slug, or creates one.
// Inline supplier creation is how RM/FG forms avoid a round trip to the
// Supplier module.
export const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    ref: SupplierRef,
): Promise<number> => {
    const slug = normalizeSlug(ref.name);
    const existing = await tx.supplier.findUnique({
        where: { slug },
        select: { id: true, deleted_at: true },
    });
    if (existing) {
        if (existing.deleted_at !== null) {
            throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        }
        return existing.id;
    }
    const code = await buildCode(ref.name, tx);
    const created = await tx.supplier.create({
        data: {
            code,
            name: ref.name,
            slug,
            country: ref.country,
            source: (ref.source as "LOCAL" | "IMPORT") ?? "LOCAL",
            currency: (ref.currency as "IDR" | "USD" | "CNY" | "EUR" | "JPY") ?? "IDR",
            addresses: ref.addresses ?? null,
            phone: ref.phone ?? null,
        },
        select: { id: true },
    });
    return created.id;
};
```

Note: the static `import { buildCode }` replaces the dynamic `await import()`. If `bun run --cwd apps/api check` reports a circular import, keep the dynamic form inside `getOrCreateSupplier` instead and record why in the commit message.

- [ ] **Step 3: Delete the two functions from `rm.service.ts` and import them**

In `apps/api/src/modules/application/inventory/rm/rm.service.ts`, delete the local `resolveSupplierBySlug` (lines 132-140) and `getOrCreateSupplier` (lines 141-168) definitions. Add to the import block at the top:

```typescript
import {
    resolveSupplierBySlug,
    getOrCreateSupplier,
} from "../shared/supplier-resolve.shared.js";
```

Leave every call site unchanged — the signatures are identical.

- [ ] **Step 4: Verify RM behavior is unchanged**

Run: `bun run --cwd apps/api test src/test/inventory/rm/`
Expected: PASS, same count as Step 1.

Run: `bun run --cwd apps/api check`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/shared/supplier-resolve.shared.ts \
        apps/api/src/modules/application/inventory/rm/rm.service.ts
git commit -m "refactor(api): extract supplier resolution into domain-neutral helper"
```

---

## Task 2: Extract RM write helper

**Files:**
- Create: `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.service.ts:121-130, 170-224` (delete `generateRMSlug` + `syncSuppliers`, import instead)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun run --cwd apps/api test src/test/inventory/rm/` → PASS, unchanged count

- [ ] **Step 1: Create the helper file**

Create `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts`:

```typescript
import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { getOrCreateUnit, getOrCreateRMCategory } from "../../../../lib/get-or-create.js";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import type { RequestSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";
import { resolveSupplierBySlug, getOrCreateSupplier } from "./supplier-resolve.shared.js";

// Slugs must be unique; collisions append an incrementing suffix. The cap
// prevents an unbounded scan when a name is pathologically duplicated.
export const generateRMSlug = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (await tx.rawMaterial.findFirst({ where: { slug } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

// Row locks serialize concurrent supplier edits on the same RM so two writers
// can't both clear and re-set the preferred flag.
export const syncSuppliers = async (
    tx: Prisma.TransactionClient,
    rawMaterialId: string,
    suppliers: RequestSupplierMaterialDTO[],
): Promise<void> => {
    await tx.$queryRaw(Prisma.sql`
        SELECT id FROM "raw_materials" WHERE id = ${rawMaterialId} FOR UPDATE
    `);
    await tx.$queryRaw(Prisma.sql`
        SELECT sm.id
        FROM "supplier_materials" sm
        WHERE sm.raw_material_id = ${rawMaterialId}
        ORDER BY sm.raw_material_id, sm.id
        FOR UPDATE OF sm
    `);
    const resolvedIds: number[] = [];

    if (suppliers.some((entry) => entry.is_preferred)) {
        await tx.supplierMaterial.updateMany({
            where: { raw_material_id: rawMaterialId, is_preferred: true },
            data: { is_preferred: false },
        });
    }

    for (const entry of suppliers) {
        const supplierId = entry.supplier_slug
            ? await resolveSupplierBySlug(tx, entry.supplier_slug)
            : await getOrCreateSupplier(tx, entry.supplier!);

        resolvedIds.push(supplierId);

        await tx.supplierMaterial.upsert({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: rawMaterialId } },
            create: {
                supplier_id: supplierId,
                raw_material_id: rawMaterialId,
                unit_price: Number(entry.unit_price),
                min_buy: entry.min_buy != null ? Number(entry.min_buy) : null,
                lead_time: entry.lead_time != null ? Number(entry.lead_time) : null,
                is_preferred: entry.is_preferred ?? false,
            },
            update: {
                unit_price: Number(entry.unit_price),
                min_buy: entry.min_buy != null ? Number(entry.min_buy) : null,
                lead_time: entry.lead_time != null ? Number(entry.lead_time) : null,
                is_preferred: entry.is_preferred ?? false,
            },
        });
    }

    await tx.supplierMaterial.deleteMany({
        where: { raw_material_id: rawMaterialId, supplier_id: { notIn: resolvedIds } },
    });
};

export type CreateRMInput = {
    name: string;
    unit: string;
    barcode?: string | null;
    min_stock?: number | null;
    raw_mat_category?: string | null;
    is_others?: boolean;
    z_value?: number | null;
    paired_fg_id?: string | null;
};

// Creates an RM plus its forecast param in one place so every caller
// (RM module, FG builder) produces structurally identical rows.
export const createRMWithParams = async (
    tx: Prisma.TransactionClient,
    input: CreateRMInput,
    actorEmail: string,
): Promise<{ id: string; slug: string }> => {
    const slug = await generateRMSlug(tx, input.name);
    const unitId = (await getOrCreateUnit(tx, input.unit)).id;
    const catId = input.raw_mat_category
        ? (await getOrCreateRMCategory(tx, input.raw_mat_category)).id
        : null;

    const created = await tx.rawMaterial.create({
        data: {
            slug,
            barcode: input.barcode ?? null,
            name: input.name,
            min_stock: input.min_stock != null ? Number(input.min_stock) : null,
            unit_id: unitId,
            raw_mat_categories_id: catId,
            is_others: input.is_others ?? false,
            paired_fg_id: input.paired_fg_id ?? null,
            updated_by: actorEmail,
        },
        select: { id: true, slug: true },
    });

    await tx.rawMaterialForecastParam.create({
        data: { rm_id: created.id, z_value: input.z_value ?? DEFAULT_RM_Z_VALUE },
    });

    return created;
};
```

Note: `paired_fg_id` does not exist until Task 3. This file will not typecheck until then — that is expected and is why Task 3 follows immediately. Do not run `check` at the end of this task; run it at the end of Task 3.

- [ ] **Step 2: Delete `generateRMSlug` and `syncSuppliers` from `rm.service.ts` and import them**

Delete the local `generateRMSlug` (lines 121-130) and `syncSuppliers` (lines 170-224). Add to imports:

```typescript
import { generateRMSlug, syncSuppliers } from "../shared/rm-write.shared.js";
```

Leave `rm.service.ts`'s own `create`/`update` bodies alone — they keep calling these by the same names. Do **not** rewrite `rm.service.ts` onto `createRMWithParams` in this task; that is a wider behavior change and is out of scope.

- [ ] **Step 3: Commit (typecheck deferred to Task 3)**

```bash
git add apps/api/src/modules/application/inventory/shared/rm-write.shared.ts \
        apps/api/src/modules/application/inventory/rm/rm.service.ts
git commit -m "refactor(api): extract RM write helpers into domain-neutral module"
```

---

## Task 3: Add the FG↔RM pair relation

**Files:**
- Modify: `apps/api/prisma/schema.prisma:301-337` (FinishGood), `:692-729` (RawMaterial)
- Create: migration under `apps/api/prisma/migrations/`

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`

**Verification:** `bunx prisma validate` → exit 0; `bun run --cwd apps/api check` → exit 0; `bun run --cwd apps/api test src/test/inventory/rm/` → PASS

- [ ] **Step 1: Add the forward relation on `RawMaterial`**

In `apps/api/prisma/schema.prisma`, inside `model RawMaterial`, add the scalar field after `is_others`:

```prisma
  paired_fg_id          String?   @unique
```

and the relation in the relation block (after `raw_mat_category`):

```prisma
  paired_fg            FinishGood?               @relation("FGPairedRM", fields: [paired_fg_id], references: [id], onDelete: SetNull)
```

`@unique` on a nullable FK is what enforces 1:1 in both directions at the database level. `onDelete: SetNull` is required because FG uses soft delete — a paired RM must survive its FG being soft-deleted.

- [ ] **Step 2: Add the reverse relation on `FinishGood`**

Inside `model FinishGood`, in the relation block after `recipe`:

```prisma
  paired_rm        RawMaterial?             @relation("FGPairedRM")
```

- [ ] **Step 3: Validate the schema**

Run: `bunx prisma validate --schema apps/api/prisma/schema.prisma`
Expected: `The schema at ... is valid 🚀`

- [ ] **Step 4: Generate the migration**

```bash
cd apps/api && bunx prisma migrate dev --name add_fg_paired_rm_relation
```

Expected: a new migration directory containing `ALTER TABLE "raw_materials" ADD COLUMN "paired_fg_id" TEXT` plus a `CREATE UNIQUE INDEX` and a foreign key constraint. Read the generated SQL and confirm it contains no `DROP`.

- [ ] **Step 5: Typecheck now that `paired_fg_id` exists**

Run: `bun run --cwd apps/api check`
Expected: exit 0. Task 2's `rm-write.shared.ts` now compiles.

- [ ] **Step 6: Verify RM tests still pass**

Run: `bun run --cwd apps/api test src/test/inventory/rm/`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/
git commit -m "feat(db): add unique FG-RM pair relation"
```

---

## Task 4: Shared builder contract (TDD)

**Files:**
- Create: `packages/shared/src/inventory/fg/builder/builder.schema.ts`
- Test: `packages/shared/src/inventory/fg/builder/builder.schema.test.ts`

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-testing`, `backend-type-safety`

**Verification:** `bun run --cwd packages/shared test src/inventory/fg/builder/` → PASS; `bun run --cwd packages/shared typecheck` → exit 0

**This is the contract-lock gate.** Both tracks fork from this commit.

- [ ] **Step 1: Write the failing test**

Create `packages/shared/src/inventory/fg/builder/builder.schema.test.ts`:

```typescript
import { test, expect, describe } from "bun:test";
import { RequestFGBuilderSchema } from "./builder.schema.js";

const fg = {
  code: "FG_PX_100",
  name: "Parfum X 100ml",
  size: 100,
  gender: "UNISEX" as const,
  status: "ACTIVE" as const,
  unit: "PCS",
};

const existingItem = { mode: "EXISTING" as const, rm_slug: "alkohol-96", quantity: 2, use_size_calc: false };
const newItem = {
  mode: "NEW" as const,
  rm: { name: "Alkohol 96%", unit: "LITER" },
  quantity: 1,
  use_size_calc: false,
};

describe("RequestFGBuilderSchema", () => {
  test("V9: plain FG without recipe or pairing is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({ fg, create_paired_rm: false });
    expect(r.success).toBe(true);
  });

  test("accepts recipe with EXISTING items", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [existingItem] },
    });
    expect(r.success).toBe(true);
  });

  test("accepts mixed EXISTING and NEW items", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [existingItem, newItem] },
    });
    expect(r.success).toBe(true);
  });

  test("V1: pairing without fg.unit is rejected", () => {
    const { unit: _drop, ...noUnit } = fg;
    const r = RequestFGBuilderSchema.safeParse({ fg: noUnit, create_paired_rm: true });
    expect(r.success).toBe(false);
  });

  test("V2: pairing with fg.code over 50 chars is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg: { ...fg, code: "F".repeat(51) }, create_paired_rm: true,
    });
    expect(r.success).toBe(false);
  });

  test("V3: paired_rm_suppliers without pairing is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      paired_rm_suppliers: [{ supplier_slug: "pt-kimia", unit_price: 1000, is_preferred: false }],
    });
    expect(r.success).toBe(false);
  });

  test("V4: duplicate EXISTING rm_slug is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [existingItem, { ...existingItem }] },
    });
    expect(r.success).toBe(false);
  });

  test("V5: duplicate NEW rm.name is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [newItem, { ...newItem }] },
    });
    expect(r.success).toBe(false);
  });

  test("V6: empty items without pairing is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, recipe: { items: [] },
    });
    expect(r.success).toBe(false);
  });

  test("V6: empty items with pairing is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true, recipe: { items: [] },
    });
    expect(r.success).toBe(true);
  });

  test("V7: two preferred suppliers is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true,
      paired_rm_suppliers: [
        { supplier_slug: "a", unit_price: 1, is_preferred: true },
        { supplier_slug: "b", unit_price: 2, is_preferred: true },
      ],
    });
    expect(r.success).toBe(false);
  });

  test("V8: 51 recipe items is rejected", () => {
    const items = Array.from({ length: 51 }, (_, i) => ({
      ...existingItem, rm_slug: `rm-${i}`,
    }));
    const r = RequestFGBuilderSchema.safeParse({ fg, create_paired_rm: false, recipe: { items } });
    expect(r.success).toBe(false);
  });

  test("V10: NEW item with rm.is_others=true is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      recipe: { items: [{ ...newItem, rm: { ...newItem.rm, is_others: true } }] },
    });
    expect(r.success).toBe(false);
  });

  test("V11: paired_rm_quantity without pairing is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false, paired_rm_quantity: 2,
    });
    expect(r.success).toBe(false);
  });

  test("V11: paired_rm_quantity of 0 is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true, paired_rm_quantity: 0,
    });
    expect(r.success).toBe(false);
  });

  test("V11: paired_rm_quantity of 2 is valid", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: true, paired_rm_quantity: 2,
    });
    expect(r.success).toBe(true);
  });

  test("quantity with 7 decimals is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      recipe: { items: [{ ...existingItem, quantity: 1.1234567 }] },
    });
    expect(r.success).toBe(false);
  });

  test("EXISTING item carrying an rm object is rejected", () => {
    const r = RequestFGBuilderSchema.safeParse({
      fg, create_paired_rm: false,
      recipe: { items: [{ mode: "EXISTING", rm: { name: "x", unit: "PCS" }, quantity: 1, use_size_calc: false }] },
    });
    expect(r.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun run --cwd packages/shared test src/inventory/fg/builder/`
Expected: FAIL — `Cannot find module './builder.schema.js'`

- [ ] **Step 3: Write the schema**

Create `packages/shared/src/inventory/fg/builder/builder.schema.ts`:

```typescript
import { z } from "zod";
import { RequestFGSchema, ResponseFGSchema } from "../fg.schema.js";
import { RequestRMSchema, RequestSupplierMaterialSchema } from "../../rm/rm.schema.js";

// Mirrors the quantity rule already enforced by the Recipe module so a recipe
// written through the builder is indistinguishable from one written directly.
const QUANTITY_SCHEMA = z.number({ message: "Kuantitas wajib berupa angka" })
  .min(0.000001, "Kuantitas minimal 0.000001")
  .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
  .refine((value) => Number(value.toFixed(6)) === value, "Kuantitas maksimal 6 angka desimal");

const RecipeItemExistingSchema = z.object({
  mode: z.literal("EXISTING"),
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: QUANTITY_SCHEMA,
  use_size_calc: z.boolean().optional().default(false),
}).strict();

// A paired RM is never a valid NEW item: the Recipe module rejects
// is_others=true materials, and the paired RM is server-derived anyway.
const RecipeItemNewSchema = z.object({
  mode: z.literal("NEW"),
  rm: RequestRMSchema.refine((rm) => rm.is_others !== true, {
    message: "Bahan baku baru tidak boleh ditandai Others",
  }),
  quantity: QUANTITY_SCHEMA,
  use_size_calc: z.boolean().optional().default(false),
}).strict();

export const RecipeItemSchema = z.discriminatedUnion("mode", [
  RecipeItemExistingSchema,
  RecipeItemNewSchema,
]);
export type RecipeItemDTO = z.input<typeof RecipeItemSchema>;

const BuilderRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(RecipeItemSchema).max(50, "Resep maksimal 50 bahan baku"),
});

export const RequestFGBuilderSchema = z.object({
  fg: RequestFGSchema,
  create_paired_rm: z.boolean().optional().default(false),
  paired_rm_quantity: QUANTITY_SCHEMA.optional(),
  paired_rm_suppliers: z.array(RequestSupplierMaterialSchema).optional(),
  recipe: BuilderRecipeSchema.nullable().optional(),
})
  // V1: the paired RM copies FG.unit, and RequestRMSchema requires a unit.
  .refine((v) => !v.create_paired_rm || (v.fg.unit != null && v.fg.unit.trim().length > 0), {
    message: "Satuan (UOM) wajib diisi saat membuat RM pasangan",
    path: ["fg", "unit"],
  })
  // V2: the paired RM copies FG.code into RawMaterial.barcode (VarChar 50).
  .refine((v) => !v.create_paired_rm || v.fg.code.length <= 50, {
    message: "Kode produk maksimal 50 karakter saat membuat RM pasangan (dipakai sebagai barcode RM)",
    path: ["fg", "code"],
  })
  // V3
  .refine((v) => v.create_paired_rm || v.paired_rm_suppliers == null, {
    message: "Supplier RM pasangan hanya berlaku bila RM pasangan dibuat",
    path: ["paired_rm_suppliers"],
  })
  // V11
  .refine((v) => v.create_paired_rm || v.paired_rm_quantity == null, {
    message: "Kuantitas RM pasangan hanya berlaku bila RM pasangan dibuat",
    path: ["paired_rm_quantity"],
  })
  // V7
  .refine(
    (v) => (v.paired_rm_suppliers ?? []).filter((s) => s.is_preferred).length <= 1,
    { message: "Hanya satu supplier yang boleh preferred", path: ["paired_rm_suppliers"] },
  )
  // V4
  .refine((v) => {
    const slugs = (v.recipe?.items ?? [])
      .filter((i): i is Extract<RecipeItemDTO, { mode: "EXISTING" }> => i.mode === "EXISTING")
      .map((i) => i.rm_slug);
    return slugs.length === new Set(slugs).size;
  }, { message: "Bahan baku dipakai lebih dari sekali", path: ["recipe", "items"] })
  // V5
  .refine((v) => {
    const names = (v.recipe?.items ?? [])
      .filter((i): i is Extract<RecipeItemDTO, { mode: "NEW" }> => i.mode === "NEW")
      .map((i) => i.rm.name.trim().toLowerCase());
    return names.length === new Set(names).size;
  }, { message: "Nama bahan baku baru dipakai lebih dari sekali", path: ["recipe", "items"] })
  // V6: a paired FG always gets a server-inserted 1:1 row, so an empty item
  // list is legitimate only in that case.
  .refine((v) => {
    if (v.recipe == null) return true;
    if (v.create_paired_rm) return true;
    return v.recipe.items.length >= 1;
  }, { message: "Resep minimal punya 1 bahan baku", path: ["recipe", "items"] });

export type RequestFGBuilderDTO = z.input<typeof RequestFGBuilderSchema>;

export const ResponseFGBuilderSchema = z.object({
  fg: ResponseFGSchema,
  paired_rm_slug: z.string().nullable(),
  recipe_item_count: z.number().int(),
  created_rm_slugs: z.array(z.string()),
  created_supplier_slugs: z.array(z.string()),
});
export type ResponseFGBuilderDTO = z.infer<typeof ResponseFGBuilderSchema>;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun run --cwd packages/shared test src/inventory/fg/builder/`
Expected: PASS, 18 tests.

If the `.strict()` test ("EXISTING item carrying an rm object") fails, Zod's discriminated union may already reject it by shape — keep the test, it documents the intent either way.

- [ ] **Step 5: Typecheck and run the whole shared suite**

Run: `bun run --cwd packages/shared gate`
Expected: exit 0, no regressions in existing contract tests.

- [ ] **Step 6: Commit — this is the contract handoff**

```bash
git add packages/shared/src/inventory/fg/builder/
git commit -m "feat(shared): add FG builder request/response contract"
```

Record this commit SHA. Both the backend track (Tasks 5-10) and frontend track (Tasks 11-18) reference it.

---

## Task 5: Backend contract re-export

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/builder/builder.schema.ts`

**REQUIRED SKILL:** `backend-schema-dto`

**Verification:** `bun run --cwd apps/api check` → exit 0

- [ ] **Step 1: Create the re-export**

Create `apps/api/src/modules/application/inventory/fg/builder/builder.schema.ts` with exactly one line, matching the existing pattern in `fg/fg.schema.ts`:

```typescript
export * from "@erp/shared/inventory/fg/builder/builder.schema";
```

No local Zod. A second schema definition here would be contract drift.

- [ ] **Step 2: Typecheck**

Run: `bun run --cwd apps/api check`
Expected: exit 0.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/builder/builder.schema.ts
git commit -m "feat(api): re-export FG builder contract"
```

---

## Task 6: Composite service — success paths (TDD)

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts`
- Test: `apps/api/src/test/inventory/fg/builder/builder.service.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.service.test.ts` → PASS

**Depends on:** Tasks 1, 2, 3, 5.

- [ ] **Step 1: Write the failing tests**

Create `apps/api/src/test/inventory/fg/builder/builder.service.test.ts`:

```typescript
import { test, expect, describe, beforeEach } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import * as builderService from "../../../../modules/application/inventory/fg/builder/builder.service.js";

const ACTOR = "tester@example.com";

const baseFG = {
  code: "FG_PX_100",
  name: "Parfum X 100ml",
  size: 100,
  gender: "UNISEX" as const,
  status: "ACTIVE" as const,
  unit: "PCS",
};

beforeEach(async () => {
  await resetDatabase();
});

describe("builder.create — success paths", () => {
  test("creates a plain FG with no RM and no recipe", async () => {
    const res = await builderService.create(
      { fg: baseFG, create_paired_rm: false }, ACTOR,
    );

    expect(res.paired_rm_slug).toBeNull();
    expect(res.recipe_item_count).toBe(0);
    expect(res.created_rm_slugs).toEqual([]);
    expect(await prisma.rawMaterial.count()).toBe(0);
    expect(await prisma.fGRecipe.count()).toBe(0);
  });

  test("creates FG with a recipe of EXISTING materials", async () => {
    const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
    await prisma.rawMaterial.create({
      data: { slug: "alkohol-96", name: "Alkohol 96%", unit_id: unit.id, is_others: false },
    });

    const res = await builderService.create({
      fg: baseFG,
      create_paired_rm: false,
      recipe: { items: [{ mode: "EXISTING", rm_slug: "alkohol-96", quantity: 2, use_size_calc: false }] },
    }, ACTOR);

    expect(res.recipe_item_count).toBe(1);
    expect(res.created_rm_slugs).toEqual([]);
    expect(await prisma.fGRecipeItem.count()).toBe(1);
  });

  test("creates FG with a NEW material and its supplier", async () => {
    const res = await builderService.create({
      fg: baseFG,
      create_paired_rm: false,
      recipe: {
        items: [{
          mode: "NEW",
          rm: {
            name: "Alkohol 96%", unit: "LITER",
            suppliers: [{ supplier: { name: "PT Kimia Jaya", country: "Indonesia" }, unit_price: 50000, is_preferred: true }],
          },
          quantity: 2, use_size_calc: false,
        }],
      },
    }, ACTOR);

    expect(res.created_rm_slugs).toHaveLength(1);
    expect(res.created_supplier_slugs).toHaveLength(1);
    expect(await prisma.supplierMaterial.count()).toBe(1);
  });

  test("creates FG with a paired RM and the automatic 1:1 recipe", async () => {
    const res = await builderService.create(
      { fg: baseFG, create_paired_rm: true }, ACTOR,
    );

    expect(res.paired_rm_slug).not.toBeNull();
    expect(res.recipe_item_count).toBe(1);

    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
    const rm = await prisma.rawMaterial.findFirstOrThrow({
      where: { paired_fg_id: fg.id }, include: { unit: true, forecast_param: true },
    });

    expect(rm.name).toBe("Parfum X 100ml");
    expect(rm.barcode).toBe("FG_PX_100");
    expect(rm.unit?.name).toBe("PCS");
    expect(rm.is_others).toBe(false);
    expect(Number(rm.forecast_param?.z_value)).toBe(1.65);

    const item = await prisma.fGRecipeItem.findFirstOrThrow({ where: { rm_id: rm.id } });
    expect(Number(item.quantity)).toBe(1);
    expect(item.use_size_calc).toBe(false);
  });

  test("honours paired_rm_quantity on the 1:1 row", async () => {
    await builderService.create(
      { fg: baseFG, create_paired_rm: true, paired_rm_quantity: 2 }, ACTOR,
    );
    const item = await prisma.fGRecipeItem.findFirstOrThrow({});
    expect(Number(item.quantity)).toBe(2);
  });

  test("creates a paired RM with suppliers", async () => {
    const res = await builderService.create({
      fg: baseFG,
      create_paired_rm: true,
      paired_rm_suppliers: [
        { supplier: { name: "PT Beli Jadi", country: "Indonesia" }, unit_price: 120000, is_preferred: true },
      ],
    }, ACTOR);

    expect(res.created_supplier_slugs).toHaveLength(1);
    expect(await prisma.supplierMaterial.count()).toBe(1);
  });

  test("combines a paired RM with additional recipe materials", async () => {
    const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
    await prisma.rawMaterial.create({
      data: { slug: "alkohol-96", name: "Alkohol 96%", unit_id: unit.id, is_others: false },
    });

    const res = await builderService.create({
      fg: baseFG,
      create_paired_rm: true,
      recipe: { items: [{ mode: "EXISTING", rm_slug: "alkohol-96", quantity: 2, use_size_calc: false }] },
    }, ACTOR);

    expect(res.recipe_item_count).toBe(2);
  });

  test("pairing works for an is_others FG", async () => {
    const res = await builderService.create(
      { fg: { ...baseFG, is_others: true }, create_paired_rm: true }, ACTOR,
    );
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
    expect(fg.is_others).toBe(true);

    const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });
    expect(rm.is_others).toBe(false);
    expect(res.paired_rm_slug).toBe(rm.slug);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.service.test.ts`
Expected: FAIL — cannot resolve `builder.service.js`.

- [ ] **Step 3: Write the service**

Create `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts`:

```typescript
import { Prisma } from "@prisma/client";
import type { GENDER, FGStatus } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { BadRequestError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { getOrCreateSize, getOrCreateCategory, getOrCreateUnit } from "../../../../../lib/get-or-create.js";
import { createRMWithParams, syncSuppliers } from "../../shared/rm-write.shared.js";
import { enqueueFGSheetSync } from "../sheet/sheet.queue.js";
import { enqueueRMSheetSync } from "../../rm/sheet/sheet.queue.js";
import { generateUniqueFGSlug, mapFGResponse, FG_INCLUDE } from "../fg.service.js";
import type { FGWithRelations } from "../fg.service.js";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "./builder.schema.js";

type CreatedRM = { id: string; slug: string };

export const create = async (
    data: RequestFGBuilderDTO,
    actorEmail: string,
): Promise<ResponseFGBuilderDTO> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // --- 1. FG -------------------------------------------------------
            const sizeRec = await getOrCreateSize(tx, Number(data.fg.size));
            const categoryRec = await getOrCreateCategory(tx, String(data.fg.category));
            const unitRec = await getOrCreateUnit(tx, data.fg.unit ?? "PCS");
            const fgSlug = await generateUniqueFGSlug(tx, data.fg.name);

            const fg = await tx.finishGood.create({
                data: {
                    code: data.fg.code,
                    slug: fgSlug,
                    name: data.fg.name,
                    gender: (data.fg.gender ?? "UNISEX") as GENDER,
                    status: (data.fg.status ?? "ACTIVE") as FGStatus,
                    size_id: sizeRec.id,
                    category_id: categoryRec.id,
                    unit_id: unitRec.id,
                    description: data.fg.description ?? null,
                    is_others: data.fg.is_others ?? false,
                    updated_by: actorEmail,
                },
            });

            await tx.finishGoodForecastParam.create({
                data: {
                    fg_id: fg.id,
                    z_value: data.fg.z_value != null ? Number(data.fg.z_value) : null,
                    lead_time: data.fg.lead_time != null ? Number(data.fg.lead_time) : null,
                    distribution_percentage: data.fg.distribution_percentage != null
                        ? Number(data.fg.distribution_percentage) : 0,
                    safety_percentage: data.fg.safety_percentage != null
                        ? Number(data.fg.safety_percentage) : 0,
                },
            });

            // --- 2. Paired RM ------------------------------------------------
            // is_others stays false on purpose: an is_others RM is excluded from
            // the RM forecast run and rejected as a recipe item, which would make
            // the pair useless.
            let pairedRM: CreatedRM | null = null;
            if (data.create_paired_rm) {
                const existingBarcode = await tx.rawMaterial.findUnique({
                    where: { barcode: data.fg.code }, select: { id: true },
                });
                if (existingBarcode) {
                    throw new BadRequestError("Kode produk sudah dipakai sebagai barcode RM lain");
                }

                pairedRM = await createRMWithParams(tx, {
                    name: data.fg.name,
                    unit: data.fg.unit!,
                    barcode: data.fg.code,
                    is_others: false,
                    paired_fg_id: fg.id,
                }, actorEmail);

                if (data.paired_rm_suppliers?.length) {
                    await syncSuppliers(tx, pairedRM.id, data.paired_rm_suppliers);
                }
            }

            // --- 3. NEW materials --------------------------------------------
            const createdRMs: CreatedRM[] = [];
            const newItemRmIds = new Map<number, string>();
            const items = data.recipe?.items ?? [];

            for (const [index, item] of items.entries()) {
                if (item.mode !== "NEW") continue;
                const created = await createRMWithParams(tx, {
                    name: item.rm.name,
                    unit: item.rm.unit,
                    barcode: item.rm.barcode ?? null,
                    min_stock: item.rm.min_stock != null ? Number(item.rm.min_stock) : null,
                    raw_mat_category: item.rm.raw_mat_category ?? null,
                    is_others: false,
                    z_value: item.rm.z_value != null ? Number(item.rm.z_value) : null,
                }, actorEmail);

                if (item.rm.suppliers?.length) {
                    await syncSuppliers(tx, created.id, item.rm.suppliers);
                }
                createdRMs.push(created);
                newItemRmIds.set(index, created.id);
            }

            // --- 4. EXISTING materials ---------------------------------------
            // FOR SHARE mirrors recipe.service.ts: it blocks concurrent soft
            // deletion of a material while this recipe references it.
            const existingSlugs = items
                .filter((i): i is Extract<typeof i, { mode: "EXISTING" }> => i.mode === "EXISTING")
                .map((i) => i.rm_slug);
            const existingRmIdBySlug = new Map<string, string>();

            if (existingSlugs.length > 0) {
                const rows = await tx.$queryRaw<Array<{ id: string; slug: string }>>(Prisma.sql`
                    SELECT id, slug FROM "raw_materials"
                    WHERE slug IN (${Prisma.join(existingSlugs)})
                      AND is_others = false AND deleted_at IS NULL
                    ORDER BY id FOR SHARE
                `);
                if (rows.length !== new Set(existingSlugs).size) {
                    throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
                }
                for (const row of rows) existingRmIdBySlug.set(row.slug, row.id);
            }

            // --- 5. Recipe ----------------------------------------------------
            const recipeRows: Array<{ fg_id: string; rm_id: string; quantity: number; use_size_calc: boolean }> = [];

            if (pairedRM) {
                recipeRows.push({
                    fg_id: fg.id,
                    rm_id: pairedRM.id,
                    quantity: data.paired_rm_quantity ?? 1,
                    use_size_calc: false,
                });
            }

            for (const [index, item] of items.entries()) {
                const rmId = item.mode === "NEW"
                    ? newItemRmIds.get(index)
                    : existingRmIdBySlug.get(item.rm_slug);
                if (!rmId) throw new BadRequestError("Bahan baku tidak valid");
                recipeRows.push({
                    fg_id: fg.id,
                    rm_id: rmId,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc ?? false,
                });
            }

            if (recipeRows.length > 0) {
                await tx.fGRecipe.create({
                    data: { fg_id: fg.id, description: data.recipe?.description ?? null, updated_by: actorEmail },
                });
                await tx.fGRecipeItem.createMany({ data: recipeRows });
            }

            const full = await tx.finishGood.findUniqueOrThrow({
                where: { id: fg.id }, include: FG_INCLUDE,
            });

            return {
                fgId: fg.id,
                pairedRM,
                createdRMs,
                response: {
                    fg: mapFGResponse(full as FGWithRelations),
                    paired_rm_slug: pairedRM?.slug ?? null,
                    recipe_item_count: recipeRows.length,
                    created_rm_slugs: createdRMs.map((rm) => rm.slug),
                    created_supplier_slugs: [] as string[],
                },
            };
        });

        // Side effects run after commit so a queue failure can never roll back
        // committed master data.
        void enqueueFGSheetSync({ action: "upsert", fgId: result.fgId });
        if (result.pairedRM) {
            void enqueueRMSheetSync({ action: "upsert", rawMaterialId: result.pairedRM.id });
        }
        for (const rm of result.createdRMs) {
            void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        }

        return result.response;
    } catch (err) {
        if (err instanceof BadRequestError) throw err;
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError("Kode FG sudah digunakan");
        }
        throw err;
    }
};
```

If `generateUniqueFGSlug`, `mapFGResponse`, `FG_INCLUDE`, or `FGWithRelations` are not exported from `fg.service.ts`, add `export` to those declarations — they are same-feature internals (FG → FG builder), not a cross-feature import, so this does not violate the service-boundary rule.

`created_supplier_slugs` is returned empty here; Task 7 fills it.

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.service.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/builder/builder.service.ts \
        apps/api/src/test/inventory/fg/builder/builder.service.test.ts \
        apps/api/src/modules/application/inventory/fg/fg.service.ts
git commit -m "feat(api): add FG builder composite service"
```

---

## Task 7: Report created supplier slugs

**Files:**
- Modify: `apps/api/src/modules/application/inventory/shared/supplier-resolve.shared.ts` (`getOrCreateSupplier` returns `created`)
- Modify: `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts` (`syncSuppliers` returns created slugs)
- Modify: `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts`
- Test: `apps/api/src/test/inventory/fg/builder/builder.service.test.ts`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Verification:** `bun run --cwd apps/api test src/test/inventory/` → PASS

**Why separate:** the Step 4 review screen promises the user a list of newly created suppliers. Without this the contract field is a lie.

- [ ] **Step 1: Write the failing test**

Append to `builder.service.test.ts`:

```typescript
describe("builder.create — created supplier reporting", () => {
  test("reports only newly created suppliers, not reused ones", async () => {
    await prisma.supplier.create({
      data: { code: "SUP001", name: "PT Lama", slug: "pt-lama", country: "Indonesia" },
    });

    const res = await builderService.create({
      fg: baseFG,
      create_paired_rm: true,
      paired_rm_suppliers: [
        { supplier_slug: "pt-lama", unit_price: 1000, is_preferred: false },
        { supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 2000, is_preferred: true },
      ],
    }, ACTOR);

    expect(res.created_supplier_slugs).toEqual(["pt-baru"]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.service.test.ts`
Expected: FAIL — received `[]`, expected `["pt-baru"]`.

- [ ] **Step 3: Make `getOrCreateSupplier` report creation**

In `supplier-resolve.shared.ts`, change the return type:

```typescript
export const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    ref: SupplierRef,
): Promise<{ id: number; slug: string; created: boolean }> => {
```

Return `{ id: existing.id, slug, created: false }` on the existing branch, and `{ id: created.id, slug, created: true }` after creating.

After Task 2 the only `syncSuppliers` definition lives in `rm-write.shared.ts`. Update the supplier-resolution branch inside it:

```typescript
        let supplierId: number;
        if (entry.supplier_slug) {
            supplierId = await resolveSupplierBySlug(tx, entry.supplier_slug);
        } else {
            const resolved = await getOrCreateSupplier(tx, entry.supplier!);
            supplierId = resolved.id;
            if (resolved.created) createdSupplierSlugs.push(resolved.slug);
        }
```

and change `syncSuppliers` to collect and return them:

```typescript
export const syncSuppliers = async (
    tx: Prisma.TransactionClient,
    rawMaterialId: string,
    suppliers: RequestSupplierMaterialDTO[],
): Promise<string[]> => {
    const createdSupplierSlugs: string[] = [];
    // ... existing body, using the block above ...
    return createdSupplierSlugs;
};
```

Existing `rm.service.ts` callers ignore the return value — no behavior change there.

- [ ] **Step 4: Collect them in the builder service**

In `builder.service.ts`, declare `const createdSupplierSlugs: string[] = [];` before the paired-RM block, push the result of each `syncSuppliers` call into it:

```typescript
                if (data.paired_rm_suppliers?.length) {
                    createdSupplierSlugs.push(...await syncSuppliers(tx, pairedRM.id, data.paired_rm_suppliers));
                }
```

```typescript
                if (item.rm.suppliers?.length) {
                    createdSupplierSlugs.push(...await syncSuppliers(tx, created.id, item.rm.suppliers));
                }
```

and return `created_supplier_slugs: [...new Set(createdSupplierSlugs)]` instead of `[]`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `bun run --cwd apps/api test src/test/inventory/`
Expected: PASS — builder tests plus unchanged RM tests.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/inventory/shared/ \
        apps/api/src/modules/application/inventory/fg/builder/builder.service.ts \
        apps/api/src/test/inventory/fg/builder/builder.service.test.ts
git commit -m "feat(api): report newly created suppliers from FG builder"
```

Note: `rm.service.ts` is untouched in this task — after Task 2 it no longer defines or calls these helpers directly, and the widened return type is backward compatible for any caller that ignores it.

---

## Task 8: Rollback and BOM-demand proof (TDD)

**Files:**
- Test: `apps/api/src/test/inventory/fg/builder/builder.service.test.ts` (append)
- Test: `apps/api/src/test/inventory/fg/builder/builder.bom.test.ts`

**REQUIRED SKILL:** `backend-testing`, `backend-service`, `backend-type-safety`

**Verification:** `bun run --cwd apps/api test src/test/inventory/fg/builder/` → PASS

**Why this matters most:** the BOM test is the only one that proves the feature achieves its business purpose. Everything else proves rows were written.

- [ ] **Step 1: Write the rollback tests**

Append to `builder.service.test.ts`:

```typescript
describe("builder.create — rollback leaves nothing behind", () => {
  const expectEmpty = async () => {
    expect(await prisma.finishGood.count()).toBe(0);
    expect(await prisma.rawMaterial.count()).toBe(0);
    expect(await prisma.fGRecipe.count()).toBe(0);
    expect(await prisma.fGRecipeItem.count()).toBe(0);
    expect(await prisma.supplierMaterial.count()).toBe(0);
  };

  test("duplicate FG code rolls everything back", async () => {
    await builderService.create({ fg: baseFG, create_paired_rm: false }, ACTOR);
    const before = await prisma.finishGood.count();

    await expect(
      builderService.create({ fg: baseFG, create_paired_rm: true }, ACTOR),
    ).rejects.toThrow();

    expect(await prisma.finishGood.count()).toBe(before);
    expect(await prisma.rawMaterial.count()).toBe(0);
  });

  test("paired RM barcode collision rolls everything back", async () => {
    const unit = await prisma.unit.create({ data: { name: "PCS", slug: "pcs" } });
    await prisma.rawMaterial.create({
      data: { slug: "lain", name: "Lain", barcode: "FG_PX_100", unit_id: unit.id },
    });

    await expect(
      builderService.create({ fg: baseFG, create_paired_rm: true }, ACTOR),
    ).rejects.toThrow("Kode produk sudah dipakai sebagai barcode RM lain");

    expect(await prisma.finishGood.count()).toBe(0);
    expect(await prisma.rawMaterial.count()).toBe(1); // only the pre-existing one
  });

  test("unknown EXISTING material rolls everything back", async () => {
    await expect(builderService.create({
      fg: baseFG, create_paired_rm: false,
      recipe: { items: [{ mode: "EXISTING", rm_slug: "tidak-ada", quantity: 1, use_size_calc: false }] },
    }, ACTOR)).rejects.toThrow("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");

    await expectEmpty();
  });

  test("is_others EXISTING material is rejected and rolls back", async () => {
    const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
    await prisma.rawMaterial.create({
      data: { slug: "rm-others", name: "RM Others", unit_id: unit.id, is_others: true },
    });

    await expect(builderService.create({
      fg: baseFG, create_paired_rm: false,
      recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-others", quantity: 1, use_size_calc: false }] },
    }, ACTOR)).rejects.toThrow();

    expect(await prisma.finishGood.count()).toBe(0);
  });

  test("soft-deleted EXISTING material is rejected and rolls back", async () => {
    const unit = await prisma.unit.create({ data: { name: "LITER", slug: "liter" } });
    await prisma.rawMaterial.create({
      data: { slug: "rm-hapus", name: "RM Hapus", unit_id: unit.id, is_others: false, deleted_at: new Date() },
    });

    await expect(builderService.create({
      fg: baseFG, create_paired_rm: false,
      recipe: { items: [{ mode: "EXISTING", rm_slug: "rm-hapus", quantity: 1, use_size_calc: false }] },
    }, ACTOR)).rejects.toThrow();

    expect(await prisma.finishGood.count()).toBe(0);
  });

  test("unknown supplier slug rolls everything back", async () => {
    await expect(builderService.create({
      fg: baseFG, create_paired_rm: true,
      paired_rm_suppliers: [{ supplier_slug: "tidak-ada", unit_price: 1000, is_preferred: false }],
    }, ACTOR)).rejects.toThrow();

    await expectEmpty();
  });
});
```

- [ ] **Step 2: Run them**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.service.test.ts`
Expected: PASS. If the barcode-collision test fails because the unique constraint fires before the explicit check, keep the explicit check — it produces the user-facing message; adjust the assertion to match whichever error surfaces first and note it in the commit.

- [ ] **Step 3: Write the BOM demand test**

Create `apps/api/src/test/inventory/fg/builder/builder.bom.test.ts`:

```typescript
import { test, expect, describe, beforeEach } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { resetDatabase } from "../../../setup.js";
import * as builderService from "../../../../modules/application/inventory/fg/builder/builder.service.js";
import { fetchBomSalesMap } from "../../../../modules/application/forecast/rm/internal/rm-forecast.bom.shared.js";
import { findEligibleRmsForRun } from "../../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";

const ACTOR = "tester@example.com";
const baseFG = {
  code: "FG_PX_100", name: "Parfum X 100ml", size: 100,
  gender: "UNISEX" as const, status: "ACTIVE" as const, unit: "PCS",
};

beforeEach(async () => {
  await resetDatabase();
});

describe("paired RM participates in RM forecasting", () => {
  test("FG issuance of 50 produces RM demand of 50 through the 1:1 recipe", async () => {
    const res = await builderService.create(
      { fg: baseFG, create_paired_rm: true }, ACTOR,
    );
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
    const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });

    await prisma.fGIssuance.create({
      data: { fg_id: fg.id, qty: 50, year: 2026, month: 1 },
    });

    const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2026, month: 1 }]);
    expect(map.get(`${rm.id}|2026|1`)).toBe(50);
    expect(res.paired_rm_slug).toBe(rm.slug);
  });

  test("paired_rm_quantity of 2 doubles the derived demand", async () => {
    await builderService.create(
      { fg: baseFG, create_paired_rm: true, paired_rm_quantity: 2 }, ACTOR,
    );
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
    const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });

    await prisma.fGIssuance.create({ data: { fg_id: fg.id, qty: 50, year: 2026, month: 1 } });

    const map = await fetchBomSalesMap(prisma, [rm.id], [{ year: 2026, month: 1 }]);
    expect(map.get(`${rm.id}|2026|1`)).toBe(100);
  });

  test("paired RM is eligible for the RM forecast run", async () => {
    await builderService.create({ fg: baseFG, create_paired_rm: true }, ACTOR);
    const fg = await prisma.finishGood.findUniqueOrThrow({ where: { code: "FG_PX_100" } });
    const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { paired_fg_id: fg.id } });

    const { rms } = await findEligibleRmsForRun(prisma, undefined);
    expect(rms.map((r) => r.id)).toContain(rm.id);
  });
});
```

Check the actual `FGIssuance` required columns before running; if the model needs a channel or outlet FK, create the minimal parent rows first. Do not weaken the assertion to make the test pass.

- [ ] **Step 4: Run the BOM test**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.bom.test.ts`
Expected: PASS, 3 tests. **If demand is 0, the feature is broken** — the 1:1 recipe row is missing or the RM is `is_others=true`. Fix the service, not the test.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/test/inventory/fg/builder/
git commit -m "test(api): cover FG builder rollback and BOM-derived RM demand"
```

---

## Task 9: Controller, route, and conditional RBAC (TDD)

**Files:**
- Create: `apps/api/src/modules/application/inventory/fg/builder/builder.controller.ts`
- Create: `apps/api/src/modules/application/inventory/fg/builder/builder.route.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.route.ts:30-34`
- Test: `apps/api/src/test/inventory/fg/builder/builder.routes.test.ts`

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`, `backend-testing`, `backend-type-safety`

**Verification:** `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.routes.test.ts` → PASS

- [ ] **Step 1: Write the failing route tests**

Create `apps/api/src/test/inventory/fg/builder/builder.routes.test.ts`. Follow the auth/token helpers already used in `apps/api/src/test/inventory/fg/fg.routes.test.ts` — read that file first and reuse its exact helper names rather than inventing new ones.

```typescript
import { test, expect, describe, beforeEach } from "bun:test";
import app from "../../../../app.js";
import { resetDatabase } from "../../../setup.js";
// Reuse the helper that fg.routes.test.ts uses to mint a token for a given
// permission set with is_system = false.
import { createTestUserToken } from "../../../helpers/auth.js";

const ENDPOINT = "/inventory/fg/builder";
const baseFG = {
  code: "FG_PX_100", name: "Parfum X 100ml", size: 100,
  gender: "UNISEX", status: "ACTIVE", unit: "PCS",
};

const post = (body: unknown, token?: string) =>
  app.request(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

beforeEach(async () => {
  await resetDatabase();
});

describe("POST /inventory/fg/builder", () => {
  test("401 without a token", async () => {
    const res = await post({ fg: baseFG, create_paired_rm: false });
    expect(res.status).toBe(401);
  });

  test("403 without inventory:fg:write", async () => {
    const token = await createTestUserToken(["inventory:fg:read"]);
    const res = await post({ fg: baseFG, create_paired_rm: false }, token);
    expect(res.status).toBe(403);
  });

  test("403 when pairing without inventory:rm:write", async () => {
    const token = await createTestUserToken(["inventory:fg:write", "forecast:recipe:write"]);
    const res = await post({ fg: baseFG, create_paired_rm: true }, token);
    expect(res.status).toBe(403);
  });

  test("403 when pairing without forecast:recipe:write", async () => {
    const token = await createTestUserToken(["inventory:fg:write", "inventory:rm:write"]);
    const res = await post({ fg: baseFG, create_paired_rm: true }, token);
    expect(res.status).toBe(403);
  });

  test("403 for a NEW recipe item without inventory:rm:write", async () => {
    const token = await createTestUserToken(["inventory:fg:write", "forecast:recipe:write"]);
    const res = await post({
      fg: baseFG, create_paired_rm: false,
      recipe: { items: [{ mode: "NEW", rm: { name: "Alkohol", unit: "LITER" }, quantity: 1, use_size_calc: false }] },
    }, token);
    expect(res.status).toBe(403);
  });

  test("403 for an inline supplier without supplier:create", async () => {
    const token = await createTestUserToken([
      "inventory:fg:write", "inventory:rm:write", "forecast:recipe:write",
    ]);
    const res = await post({
      fg: baseFG, create_paired_rm: true,
      paired_rm_suppliers: [{ supplier: { name: "PT Baru", country: "Indonesia" }, unit_price: 1, is_preferred: false }],
    }, token);
    expect(res.status).toBe(403);
  });

  test("201 for a plain FG with only inventory:fg:write", async () => {
    const token = await createTestUserToken(["inventory:fg:write"]);
    const res = await post({ fg: baseFG, create_paired_rm: false }, token);
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body.data.paired_rm_slug).toBeNull();
    expect(body.data.recipe_item_count).toBe(0);
    expect(Array.isArray(body.data.created_rm_slugs)).toBe(true);
  });

  test("201 for a paired FG with the full permission set", async () => {
    const token = await createTestUserToken([
      "inventory:fg:write", "inventory:rm:write", "forecast:recipe:write",
    ]);
    const res = await post({ fg: baseFG, create_paired_rm: true }, token);
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body.data.paired_rm_slug).not.toBeNull();
    expect(body.data.recipe_item_count).toBe(1);
  });

  test("400 carries a field path so the wizard can jump to the right step", async () => {
    const token = await createTestUserToken(["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write"]);
    const { unit: _drop, ...noUnit } = baseFG;
    const res = await post({ fg: noUnit, create_paired_rm: true }, token);
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(JSON.stringify(body)).toContain("unit");
  });

  test("/builder is not swallowed by the /:slug route", async () => {
    const token = await createTestUserToken(["inventory:fg:write"]);
    const res = await post({ fg: baseFG, create_paired_rm: false }, token);
    expect(res.status).not.toBe(404);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.routes.test.ts`
Expected: FAIL — 404 on every case.

- [ ] **Step 3: Write the controller with the conditional guard**

Create `apps/api/src/modules/application/inventory/fg/builder/builder.controller.ts`:

```typescript
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import { ForbiddenError } from "../../../../../lib/errors.js";
import * as builderService from "./builder.service.js";
import type { RequestFGBuilderDTO } from "./builder.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

// requirePerm covers the base gate; the rest depends on payload shape, so it
// is enforced here after validation. Backend stays authoritative — the FE
// <Can> gating is UX only.
const assertConditionalPerms = (c: Context, body: RequestFGBuilderDTO): void => {
    const items = body.recipe?.items ?? [];
    const hasNewRM = items.some((item) => item.mode === "NEW");
    const hasExistingRM = items.some((item) => item.mode === "EXISTING");
    const suppliers = [
        ...(body.paired_rm_suppliers ?? []),
        ...items.flatMap((item) => (item.mode === "NEW" ? item.rm.suppliers ?? [] : [])),
    ];

    const need: string[] = [];
    if (body.create_paired_rm || hasNewRM) need.push("inventory:rm:write");
    if (hasExistingRM) need.push("inventory:rm:read");
    if (body.create_paired_rm || items.length > 0) need.push("forecast:recipe:write");
    if (suppliers.some((s) => s.supplier_slug != null)) need.push("supplier:read");
    if (suppliers.some((s) => s.supplier != null)) need.push("supplier:create");

    for (const perm of new Set(need)) {
        if (!hasPerm(c, perm)) throw new ForbiddenError(`Akses ditolak: butuh permission ${perm}`);
    }
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestFGBuilderDTO>(c, "json");
    assertConditionalPerms(c, body);

    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await builderService.create(body, actorEmail);

    await logActivity(
        c, "CREATE",
        `Created FG ${body.fg.code} via builder (paired RM: ${data.paired_rm_slug ? "ya" : "tidak"}, ` +
        `${data.created_rm_slugs.length} bahan baru, ${data.recipe_item_count} item resep)`,
    );
    return sendSuccess(c, data, 201);
};
```

- [ ] **Step 4: Write the route**

Create `apps/api/src/modules/application/inventory/fg/builder/builder.route.ts`:

```typescript
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../middleware/validate.js";
import { RequestFGBuilderSchema } from "./builder.schema.js";
import { createHandler } from "./builder.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const builderRoute = new Hono<{ Variables: { user: RequestUser } }>();

builderRoute.post(
    "/",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGBuilderSchema),
    createHandler,
);

export default builderRoute;
```

Check `fg.route.ts`'s own import paths and generic signature and match them exactly; if its sub-routers use a different `Hono<...>` generic, copy that form.

- [ ] **Step 5: Mount it before `/:slug`**

In `apps/api/src/modules/application/inventory/fg/fg.route.ts`, in the sub-router block at lines 30-34:

```typescript
// Sub-routers — MUST be before /:slug
fgRoute.route("/builder", builderRoute);
fgRoute.route("/sheet", sheetRoute);
fgRoute.route("/import", importRoute);
fgRoute.route("/stock", fgStockRoute);
```

and add `import builderRoute from "./builder/builder.route.js";` to the imports.

- [ ] **Step 6: Run route tests to verify they pass**

Run: `bun run --cwd apps/api test src/test/inventory/fg/builder/builder.routes.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 7: Run the full API suite**

Run: `bun run --cwd apps/api test`
Expected: PASS. No existing FG/RM/recipe/supplier test may regress.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/builder/ \
        apps/api/src/modules/application/inventory/fg/fg.route.ts \
        apps/api/src/test/inventory/fg/builder/builder.routes.test.ts
git commit -m "feat(api): add FG builder route with conditional RBAC"
```

---

## Task 10: Backend security review gate

**Files:** none created — this is a review gate producing evidence.

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`

**Verification:** committed review evidence file; `bun run check:security` → exit 0

**Gate row.** In FULL EXECUTION this still stops after presenting findings and waits for go-ahead. In STEP-BY-STEP it stops twice: before running, and after findings.

- [ ] **Step 1: Load `backend-security-review` and run its checklist against the diff**

Focus on:
- Conditional permission guard cannot be bypassed by payload shape (e.g. empty `recipe.items` with `create_paired_rm`).
- No raw SQL interpolation outside `Prisma.sql` tagged templates.
- `FOR SHARE` / `FOR UPDATE` lock ordering matches `recipe.service.ts` so no deadlock is introduced.
- Pair uniqueness is enforced by the DB constraint, not only by application logic.
- Sheet-sync enqueues and `logActivity` run strictly after commit.
- No cross-feature service import in `builder.service.ts`.

- [ ] **Step 2: Record findings and resolutions**

Write the evidence file the security gate expects (see `backend-security-review` for the exact path/marker format). Every finding gets a resolution or an explicit accepted-risk note.

- [ ] **Step 3: Verify**

Run: `bun run check:security`
Expected: exit 0.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/reviews/
git commit -m "docs(review): record FG builder backend security review"
```

---

> **Frontend track starts here.** Tasks 11-18 depend only on the Task 4 contract commit. They run in parallel with Tasks 6-10 and must not wait for a running API.

---

## Task 11: Frontend contract import and form-only extension

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/builder.schema.ts`

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-type-safety`

**Verification:** `bun run --cwd apps/web typecheck` → exit 0

- [ ] **Step 1: Create the schema module**

Create `apps/web/src/features/inventory/fg/builder/builder.schema.ts`:

```typescript
import {
  RequestFGBuilderSchema,
  ResponseFGBuilderSchema,
  type RequestFGBuilderDTO,
  type ResponseFGBuilderDTO,
  type RecipeItemDTO,
} from "@erp/shared/inventory/fg/builder/builder.schema";
import { z } from "zod";

export { RequestFGBuilderSchema, ResponseFGBuilderSchema };
export type { RequestFGBuilderDTO, ResponseFGBuilderDTO, RecipeItemDTO };

// `has_recipe` exists only to drive step visibility. It is stripped before the
// request is sent — the server infers recipe presence from the payload.
export const FGBuilderFormSchema = RequestFGBuilderSchema.extend({
  has_recipe: z.boolean().default(false),
});
export type FGBuilderFormValues = z.input<typeof FGBuilderFormSchema>;
```

If `.extend()` is unavailable because `RequestFGBuilderSchema` ends in `.refine()` (a `ZodEffects`), wrap instead:

```typescript
export const FGBuilderFormSchema = z.object({
  has_recipe: z.boolean().default(false),
}).and(RequestFGBuilderSchema);
```

Verify which form typechecks before moving on; do not leave both.

- [ ] **Step 2: Typecheck**

Run: `bun run --cwd apps/web typecheck`
Expected: exit 0.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/builder.schema.ts
git commit -m "feat(web): import FG builder contract with form-only extension"
```

---

## Task 12: Frontend service (TDD)

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/builder.service.ts`
- Test: `apps/web/src/test/inventory/fg/builder/builder.service.test.ts`

**REQUIRED SKILL:** `frontend-service`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun run --cwd apps/web test:logic src/test/inventory/fg/builder/` → PASS

- [ ] **Step 1: Write the failing test**

Read `apps/web/src/test/inventory/fg/fg.service.test.ts` first and reuse its `apiFetch` mocking approach verbatim. Create `apps/web/src/test/inventory/fg/builder/builder.service.test.ts`:

```typescript
import { describe, test, expect, vi, beforeEach } from "vitest";
import * as builderService from "@/features/inventory/fg/builder/builder.service";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const fg = {
  code: "FG_PX_100", name: "Parfum X 100ml", size: 100,
  gender: "UNISEX" as const, status: "ACTIVE" as const, unit: "PCS",
};

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiFetch).mockResolvedValue({
    fg: {}, paired_rm_slug: null, recipe_item_count: 0,
    created_rm_slugs: [], created_supplier_slugs: [],
  });
});

describe("builderService.create", () => {
  test("POSTs to /inventory/fg/builder", async () => {
    await builderService.create({ fg, create_paired_rm: false });

    expect(apiFetch).toHaveBeenCalledWith(
      "/inventory/fg/builder",
      expect.objectContaining({ method: "POST" }),
    );
  });

  test("strips the form-only has_recipe field from the payload", async () => {
    await builderService.create({ fg, create_paired_rm: false, has_recipe: true } as never);

    const [, options] = vi.mocked(apiFetch).mock.calls[0];
    expect(JSON.stringify(options)).not.toContain("has_recipe");
  });

  test("returns the parsed response body", async () => {
    const res = await builderService.create({ fg, create_paired_rm: true });
    expect(res.recipe_item_count).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run --cwd apps/web test:logic src/test/inventory/fg/builder/`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the service**

Create `apps/web/src/features/inventory/fg/builder/builder.service.ts`:

```typescript
import { apiFetch } from "@/lib/api";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "./builder.schema";

const BASE = "/inventory/fg/builder";

// `has_recipe` drives step visibility only; the server rejects unknown keys,
// so it is removed here rather than in the component.
type WithFormOnly = RequestFGBuilderDTO & { has_recipe?: boolean };

export const create = (body: WithFormOnly): Promise<ResponseFGBuilderDTO> => {
  const { has_recipe: _formOnly, ...payload } = body;
  return apiFetch(BASE, { method: "POST", body: payload });
};
```

Match `fg.service.ts`'s `apiFetch` call shape exactly — if it serializes with `JSON.stringify` rather than passing an object, do the same.

- [ ] **Step 4: Run to verify it passes**

Run: `bun run --cwd apps/web test:logic src/test/inventory/fg/builder/`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/builder.service.ts \
        apps/web/src/test/inventory/fg/builder/builder.service.test.ts
git commit -m "feat(web): add FG builder transport service"
```

---

## Task 13: Query hooks and step visibility (TDD)

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/builder.queries.ts`
- Create: `apps/web/src/features/inventory/fg/builder/use.fg-builder.ts`
- Test: `apps/web/src/test/inventory/fg/builder/use.fg-builder.test.ts`

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun run --cwd apps/web test:logic src/test/inventory/fg/builder/` → PASS

- [ ] **Step 1: Write the failing test for step visibility**

Create `apps/web/src/test/inventory/fg/builder/use.fg-builder.test.ts`:

```typescript
import { describe, test, expect } from "vitest";
import { visibleSteps } from "@/features/inventory/fg/builder/use.fg-builder";

const none = { has_recipe: false, create_paired_rm: false, items: [] };

describe("visibleSteps", () => {
  test("plain FG shows only product and review", () => {
    expect(visibleSteps(none)).toEqual(["product", "review"]);
  });

  test("has_recipe opens the recipe step", () => {
    expect(visibleSteps({ ...none, has_recipe: true })).toEqual(["product", "recipe", "review"]);
  });

  test("pairing opens both recipe and materials", () => {
    expect(visibleSteps({ ...none, create_paired_rm: true }))
      .toEqual(["product", "recipe", "materials", "review"]);
  });

  test("a NEW item opens the materials step", () => {
    expect(visibleSteps({ has_recipe: true, create_paired_rm: false, items: [{ mode: "NEW" }] }))
      .toEqual(["product", "recipe", "materials", "review"]);
  });

  test("only EXISTING items keep the materials step hidden", () => {
    expect(visibleSteps({ has_recipe: true, create_paired_rm: false, items: [{ mode: "EXISTING" }] }))
      .toEqual(["product", "recipe", "review"]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run --cwd apps/web test:logic src/test/inventory/fg/builder/use.fg-builder.test.ts`
Expected: FAIL — `visibleSteps` is not exported.

- [ ] **Step 3: Write the queries module**

Create `apps/web/src/features/inventory/fg/builder/builder.queries.ts`:

```typescript
// The builder writes across four domains, so a successful submit must
// invalidate all four caches — a stale RM list after creating a paired RM is
// the bug this prevents.
export const FG_BUILDER_INVALIDATE_KEYS = [
  ["inventory.fg"],
  ["inventory.rm"],
  ["forecast.recipe"],
  ["suppliers"],
] as const;
```

Confirm each key prefix against the existing `*.queries.ts` files for FG, RM, recipe, and suppliers, and correct any that differ — a wrong prefix silently fails to invalidate.

- [ ] **Step 4: Write the hook module**

Create `apps/web/src/features/inventory/fg/builder/use.fg-builder.ts`:

```typescript
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/stores/notification";
import type { ApiClientError } from "@/lib/api";
import * as builderService from "./builder.service";
import { FG_BUILDER_INVALIDATE_KEYS } from "./builder.queries";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "./builder.schema";

export type BuilderStep = "product" | "recipe" | "materials" | "review";

type StepInput = {
  has_recipe: boolean;
  create_paired_rm: boolean;
  items: Array<{ mode: "EXISTING" | "NEW" }>;
};

// Pure so it can be unit-tested without rendering the wizard.
export const visibleSteps = (input: StepInput): BuilderStep[] => {
  const steps: BuilderStep[] = ["product"];
  if (input.has_recipe || input.create_paired_rm) steps.push("recipe");
  if (input.create_paired_rm || input.items.some((i) => i.mode === "NEW")) steps.push("materials");
  steps.push("review");
  return steps;
};

export function useFormFGBuilder() {
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();

  const create = useMutation<ResponseFGBuilderDTO, ApiClientError, RequestFGBuilderDTO>({
    mutationKey: ["inventory.fg.builder", "create"],
    mutationFn: (body) => builderService.create(body),
    onSuccess: (data) => {
      const extras = [
        data.paired_rm_slug ? "1 RM pasangan" : null,
        data.created_rm_slugs.length ? `${data.created_rm_slugs.length} bahan baru` : null,
        data.created_supplier_slugs.length ? `${data.created_supplier_slugs.length} supplier baru` : null,
      ].filter(Boolean).join(", ");

      setNotif({
        title: "Buat Produk Lengkap",
        message: extras ? `Produk dibuat beserta ${extras}` : "Produk berhasil dibuat",
      });

      for (const queryKey of FG_BUILDER_INVALIDATE_KEYS) {
        qc.invalidateQueries({ queryKey: [...queryKey], type: "all" });
      }
    },
  });

  return { create };
}
```

Match the notification atom import path used by `use.fg.ts`; if it differs, use that one.

- [ ] **Step 5: Add the mutation test**

Append to `use.fg-builder.test.ts` a test asserting all four cache keys are invalidated on success. Follow the `QueryClient` + `renderHook` pattern from an existing hook test in `apps/web/src/test/` — read one first and mirror it rather than inventing a harness.

- [ ] **Step 6: Run to verify they pass**

Run: `bun run --cwd apps/web test:logic src/test/inventory/fg/builder/`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/builder.queries.ts \
        apps/web/src/features/inventory/fg/builder/use.fg-builder.ts \
        apps/web/src/test/inventory/fg/builder/use.fg-builder.test.ts
git commit -m "feat(web): add FG builder mutation hook and step visibility"
```

---

## Task 14: Wizard shell and Step 1 (Product)

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/components/index.tsx`
- Create: `apps/web/src/features/inventory/fg/builder/components/step-product.tsx`
- Create: `apps/web/src/app/(application)/inventory/fg/builder/index.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

**Verification:** `bun run --cwd apps/web typecheck` → exit 0; browser: the route renders, Step 1 fields work, checkboxes toggle step visibility

**Testing scope:** presentation — browser/visual evidence, no mandatory component test (`docs/conventions/testing-policy.md`).

- [ ] **Step 1: Create the wizard shell**

Create `components/index.tsx` holding: one `useForm` with `zodResolver(FGBuilderFormSchema)`, `visibleSteps(...)` driven by `form.watch`, a stepper header, Back/Next buttons calling `form.trigger([...fieldsForCurrentStep])` before advancing, and the submit handler calling `create.mutateAsync` with `handleApiFormError(error, form.setError)` in the catch.

Default values must mirror `components/form/create.tsx:45-58` for the `fg` object, plus `has_recipe: false`, `create_paired_rm: false`, `recipe: { items: [] }`.

Keep this file under 400 lines; it owns navigation only, never field markup.

- [ ] **Step 2: Create Step 1**

Create `step-product.tsx` reusing the exact field components from `components/form/create.tsx:74-196` (`InputForm`, `SelectForm`, `EnhancedCreatableCombobox`, `TextareaForm`, `Checkbox`). Add three independent checkboxes — `Others`, `Punya resep`, `Buat RM pasangan` — and, when pairing is checked, mark UOM required and render the inline note:

> RM pasangan "«nama FG»" akan dibuat otomatis beserta resep 1:1 (qty default 1, dapat diubah di Step 2). Kode produk dipakai sebagai barcode RM.

Keep the forecast-parameter block wrapped in `<Can perm={PERMISSIONS.inventory.fgWrite}>` exactly as `create.tsx:153` does.

- [ ] **Step 3: Create the route entry**

Create `apps/web/src/app/(application)/inventory/fg/builder/index.tsx` as a thin `createFileRoute` that renders the wizard shell. Copy the route-guard shape from `apps/web/src/app/(application)/inventory/fg/index.tsx`.

- [ ] **Step 4: Verify**

Run: `bun run --cwd apps/web typecheck` → exit 0
Browser: visit `/inventory/fg/builder`; confirm Step 1 renders, the three checkboxes change which steps appear in the stepper, and UOM becomes required when pairing is checked. Capture a screenshot.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/components/ \
        "apps/web/src/app/(application)/inventory/fg/builder/"
git commit -m "feat(web): add FG builder wizard shell and product step"
```

---

## Task 15: Step 2 (Recipe) and the recipe row

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/components/step-recipe.tsx`
- Create: `apps/web/src/features/inventory/fg/builder/components/recipe-item-row.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring`

**Verification:** `bun run --cwd apps/web typecheck` → exit 0; browser: rows add/remove, mode toggle clears stale fields, paired row cannot be removed

- [ ] **Step 1: Build the recipe row**

`recipe-item-row.tsx` renders one item: a mode toggle (`RM existing` / `RM baru`), an RM selector when EXISTING, an inline name+unit when NEW, plus `quantity` and `use_size_calc`.

Mode switching must clear the other branch's fields so stale values never reach the wire:

```tsx
const onModeChange = (next: "EXISTING" | "NEW") => {
  if (next === "EXISTING") {
    form.setValue(`recipe.items.${index}`, {
      mode: "EXISTING", rm_slug: "", quantity: 1, use_size_calc: false,
    });
  } else {
    form.setValue(`recipe.items.${index}`, {
      mode: "NEW", rm: { name: "", unit: "" }, quantity: 1, use_size_calc: false,
    });
  }
};
```

- [ ] **Step 2: Build Step 2**

`step-recipe.tsx` uses `useFieldArray({ control: form.control, name: "recipe.items" })`.

When `create_paired_rm` is true, render a non-removable paired row **above** the field array. It is not a member of `recipe.items` — the server inserts it. Its quantity input binds to `paired_rm_quantity`:

```tsx
{createPairedRM && (
  <PairedRecipeRow
    fgName={form.watch("fg.name")}
    control={form.control}
    name="paired_rm_quantity"   // qty editable (D7)
    // no remove button rendered (D7)
  />
)}
```

Badge it "RM pasangan" and show helper text explaining it is created automatically and cannot be removed while pairing is active.

- [ ] **Step 3: Verify**

Run: `bun run --cwd apps/web typecheck` → exit 0
Browser: add/remove rows; toggle a row EXISTING→NEW→EXISTING and confirm no stale value persists; enable pairing and confirm the paired row has no delete button but an editable quantity. Screenshot.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/components/step-recipe.tsx \
        apps/web/src/features/inventory/fg/builder/components/recipe-item-row.tsx
git commit -m "feat(web): add FG builder recipe step"
```

---

## Task 16: Step 3 (Materials and suppliers)

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/components/step-materials.tsx`
- Create: `apps/web/src/features/inventory/fg/builder/components/rm-card.tsx`
- Create: `apps/web/src/features/inventory/fg/builder/components/supplier-rows.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`, `frontend-type-safety`

**Verification:** `bun run --cwd apps/web typecheck` → exit 0; browser: supplier rows add/remove, preferred is single-select, paired card shows no identity fields

- [ ] **Step 1: Build `supplier-rows.tsx`**

A `useFieldArray` over a caller-supplied field name, rendering per row: supplier selector (existing) or inline name+country, `unit_price`, `min_buy`, `lead_time`, and a **radio** for `is_preferred` so selecting one clears the others (D8) — not a checkbox.

Gate the inline-create option:

```tsx
<Can perm={PERMISSIONS.supplier.create}>
  <option value="__new__">+ Buat supplier baru</option>
</Can>
```

- [ ] **Step 2: Build `rm-card.tsx`**

Two variants driven by a prop:
- `variant="paired"` — header shows the derived name/barcode/unit as **read-only text**, then `<SupplierRows name="paired_rm_suppliers" />`. No identity inputs (spec §10.3).
- `variant="new"` — `barcode`, `min_stock`, `unit`, `raw_mat_category`, `z_value`, then `<SupplierRows name={\`recipe.items.${index}.rm.suppliers\`} />`.

- [ ] **Step 3: Build Step 3**

`step-materials.tsx` renders the paired card when `create_paired_rm` is true, then one `variant="new"` card per `recipe.items` entry with `mode === "NEW"`, preserving each item's array index for correct field binding.

- [ ] **Step 4: Verify**

Run: `bun run --cwd apps/web typecheck` → exit 0
Browser: add two suppliers, confirm selecting a second preferred clears the first; confirm the paired card renders no editable identity fields; confirm an account without `supplier:create` sees no inline-create option. Screenshot.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/components/step-materials.tsx \
        apps/web/src/features/inventory/fg/builder/components/rm-card.tsx \
        apps/web/src/features/inventory/fg/builder/components/supplier-rows.tsx
git commit -m "feat(web): add FG builder materials and supplier step"
```

---

## Task 17: Step 4 (Review), error routing, entry button

**Files:**
- Create: `apps/web/src/features/inventory/fg/builder/components/step-review.tsx`
- Modify: `apps/web/src/features/inventory/fg/builder/components/index.tsx` (error→step mapping, success redirect)
- Modify: `apps/web/src/features/inventory/fg/components/index.tsx` (entry button)

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Verification:** `bun run --cwd apps/web test:logic` → PASS; browser: full end-to-end create

- [ ] **Step 1: Build the review step**

`step-review.tsx` reads `form.watch()` and renders the summary from spec §10.3 — FG line, paired RM line, recipe count broken down by origin, new RM list, new supplier list. Show the slug-collision warning when a NEW `rm.name` matches an existing RM name.

- [ ] **Step 2: Add error→step routing**

In the shell, map a server field path to its step and jump there:

```tsx
const STEP_BY_FIELD_PREFIX: Array<[string, BuilderStep]> = [
  ["fg.", "product"],
  ["paired_rm_quantity", "recipe"],
  ["recipe.items", "recipe"],
  ["paired_rm_suppliers", "materials"],
];

const stepForError = (path: string): BuilderStep =>
  STEP_BY_FIELD_PREFIX.find(([prefix]) => path.startsWith(prefix))?.[1] ?? "product";
```

On submit failure, call `handleApiFormError(error, form.setError)`, then `setStep(stepForError(firstErrorPath))`. Without this, a Step 1 error surfaces on Step 4 with no way to find it.

- [ ] **Step 3: Add the success redirect**

On success, `navigate({ to: "/inventory/fg" })`. The toast already fires from the hook (Task 13).

- [ ] **Step 4: Add the entry button**

In `apps/web/src/features/inventory/fg/components/index.tsx`, next to the existing add button:

```tsx
<Can perm={PERMISSIONS.inventory.fgWrite}>
  <Button asChild variant="outline" size="sm">
    <Link to="/inventory/fg/builder">+ Buat Lengkap</Link>
  </Button>
</Can>
```

Do not modify the existing dialog button — the old flow must stay untouched.

- [ ] **Step 5: Add the error-routing test**

Add a unit test for `stepForError` covering each prefix plus an unknown path falling back to `"product"`. Export it from the shell or a small helper module so it is testable without rendering.

- [ ] **Step 6: Verify**

Run: `bun run --cwd apps/web test:logic` → PASS
Run: `bun run --cwd apps/web gate` → exit 0
Browser (API running): create a plain FG; create a paired FG with a supplier; create an FG with a mixed recipe. Confirm the redirect, the toast contents, and that a duplicate FG code jumps back to Step 1. Screenshots.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/inventory/fg/builder/ \
        apps/web/src/features/inventory/fg/components/index.tsx \
        apps/web/src/test/inventory/fg/builder/
git commit -m "feat(web): add FG builder review step and error routing"
```

---

## Task 18: Frontend security review gate

**Files:** none created — review gate producing evidence.

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`

**Verification:** committed review evidence; `bun run check:security` → exit 0

**Gate row** — same stop semantics as Task 10.

- [ ] **Step 1: Run the `frontend-security-review` checklist**

Focus on:
- No local wire-schema mirror — only `has_recipe` is form-only.
- No `any`; `ApiClientError` narrowed, not cast.
- `<Can>` gating matches the backend's conditional permission matrix exactly (Task 9 Step 3).
- No user-controlled redirect target after submit.
- Supplier/RM names rendered as text, never as HTML.

- [ ] **Step 2: Record findings and resolutions, then verify**

Run: `bun run check:security`
Expected: exit 0.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/reviews/
git commit -m "docs(review): record FG builder frontend security review"
```

---

## Task 19: Integration, regression, and browser UIT

**Files:**
- Create: `docs/testing/fg-builder-uit.md`

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `verification-before-completion`, `module-documentation`

**Verification:** every command below run fresh, exit status read

- [ ] **Step 1: Run the full gate fresh**

```bash
bun run --cwd packages/shared gate
bun run --cwd apps/api check && bun run --cwd apps/api test
bun run --cwd apps/web gate && bun run --cwd apps/web test:logic
bun run --cwd apps/web test:ui
bun run check:workflow
bun run check:security
```

Record each exit status. A cached result is not evidence — confirm fresh execution.

- [ ] **Step 2: Confirm the regression matrix**

```text
FG CRUD                           PASS
RM CRUD                           PASS
Recipe CRUD                       PASS
Supplier CRUD                     PASS
FG import / export / sheet        PASS
RM import / export / sheet        PASS
Forecast FG regular               PASS
Forecast Others                   PASS
Forecast RM run                   PASS
BOM explode (pre-existing)        PASS
```

Any failure here means the refactor in Tasks 1-2 changed behavior. Diagnose under `systematic-debugging`; do not adjust the test to match.

- [ ] **Step 3: Browser UIT**

Write `docs/testing/fg-builder-uit.md` recording results for:

```text
Plain FG (2 steps only)                        PASS
FG + recipe, EXISTING materials                PASS
FG + recipe, NEW material + inline supplier    PASS
FG + paired RM, no supplier                    PASS
FG + paired RM + existing supplier             PASS
FG + paired RM + mixed recipe                  PASS
is_others FG + paired RM                       PASS
paired quantity edited to 2                    PASS
paired recipe row cannot be deleted            PASS
duplicate FG code jumps back to Step 1         PASS
missing UOM with pairing blocks Step 1         PASS
account without supplier:create sees no inline PASS
responsive / keyboard focus / light+dark       PASS
```

- [ ] **Step 4: Verify the business outcome end to end**

In a running environment: create a paired FG, record an FG issuance of 50, run the RM forecast, and confirm the paired RM appears with demand derived from that issuance. This is the acceptance criterion the whole feature exists for (spec §13.7).

- [ ] **Step 5: Commit**

```bash
git add docs/testing/fg-builder-uit.md
git commit -m "docs(testing): record FG builder UIT results"
```

---

## Task 20: Whole-branch review and finish

**REQUIRED SKILL:** `requesting-code-review`, `receiving-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Verification:** `git log --oneline main..HEAD` → every task has a commit; Task 19 Step 1 gate re-run fresh after the last fix → all exit 0; review findings all resolved or explicitly accepted

- [ ] **Step 1: Request a whole-branch review**

Invoke `requesting-code-review` over the full `main..HEAD` range — not just the last commit. Report base SHA, the Task 4 contract commit, touched files, commands run, and visual evidence.

- [ ] **Step 2: Process findings**

Run each finding through `receiving-code-review`: read → understand → verify → evaluate → implement → re-review. Do not implement unclear feedback without clarifying it.

- [ ] **Step 3: Re-run the full gate after any fix**

Repeat Task 19 Step 1. Stale output is not evidence.

- [ ] **Step 4: Finish the branch**

Invoke `finishing-a-development-branch`. PR targets `main`.

---

## Review remediation — 2026-10-03

This section records historical evidence, not fresh verification of current
HEAD. The continuation report below owns current status.

User authorized fixing all review findings and committing all uncommitted changes.
All seven findings are addressed: business-error paths, supplier sheet enqueue,
plain-FG/inactive payload cleanup, exclusive recipe mode state, conditional
permission controls and lazy supplier queries, typed supplier form/error paths,
and success navigation. Backend and frontend regression tests were added.

Verification: monorepo gate passes (web logic 787 tests), web UI passes (675
tests), web build passes, workflow and strict parity checks report zero errors.
Backend full regression passes (2,379 tests, zero failures). Security
re-review is recorded in
`docs/superpowers/reviews/2026-10-03-fg-builder-remediation-security-evidence.md`.

Browser UIT remains incomplete: authenticated E2E credentials were unavailable;
the temporary browser harness was interrupted by the server restart before its
matrix completed. Component regression coverage is verified, but does not
substitute for authenticated UIT or certify mobile/light/dark visual acceptance.
Current verified scope and remaining acceptance work are recorded below;
this historical entry does not claim completed authenticated UIT.

## Committed implementation record

Historical task checkboxes above describe the original execution recipe;
they do not mean committed implementation must be repeated. They are not
bulk-checked because they also include baseline/RED/browser steps whose exact
historical outputs are not all available in this continuation.

| Tasks | Committed implementation evidence |
| --- | --- |
| 1–5: helpers, DB relation, shared contract, BE re-export | `b25b0495`, `fcfe4bc4`, `4b856302`, `760c2d42`, `7ce11357` |
| 6–9: composite service, rollback/BOM tests, route/RBAC | `8816f010`, `8c6b03f6`, `bc4f1fde`, forecast exposure fix `e7c085c8` |
| 11–17: FE transport/hooks/product/recipe/materials/review | `6749362b`, `b1d92262`, `07db7a15`, `ea274887`, `98df4935`, `75bfee93` |
| Review remediation | `42245419`, `e769253e`; historical security evidence under `docs/superpowers/reviews/` |
| Create grouping extension and latest hardening | `14fac75b`, `bf4fcd73`, `e4d43f70` |

## Current verification and remaining work

Authoritative fresh commands, exits and limitations:
[`docs/testing/fg-builder-uit.md`](../../testing/fg-builder-uit.md).

- Task 19: continuation quality gates and authenticated browser acceptance pass.
  Four live Save cases persist after reload; Independent/Mirror, paired RM,
  inline/existing suppliers, duplicate 400 and denied 403 are verified. January
  issuance 50 yields RM demand 50/100 for quantities 1/2; February forecast
  persists 50/100 with December/January history and preferred-supplier lead time.
  Latest seed ran in the owned isolated environment; cleanup complete. See the
  report for exact browser coverage, partial runs and cold-start behavior.
- Task 20: PR #59 inspected: open/draft, base main, remote head e4d43f70.
  That remote SOP Gate failed at frozen dependency installation before all five
  job gates. User subsequently authorized the CI fix and commit/push/delivery.
  Clean Bun 1.3.14 reproduction confirms the omitted trusted esbuild lock entry;
  one added line restores frozen installation without dependency upgrades.
  Independent whole-range backend/frontend reviews are recorded in the current
  security evidence. Two recipe presentation findings were fixed with meaningful
  RED/GREEN and desktop/mobile browser proof. Current CI must be inspected on
  the newly pushed SHA before merge readiness; no merge is authorized here.
- Final consolidated toolbar additional UIT remains skipped per prior user
  request. Existing earlier screenshots do not certify that final revision.
- Execution mode is already FULL EXECUTION. There is no missing-mode blocker.

### Delivery regression follow-up: PO candidates UI test

**REQUIRED SKILL:** systematic-debugging, frontend-testing,
frontend-type-safety, frontend-code-review, verification-before-completion.

Two complete UI runs fail the retry-button assertion while the candidate card
still renders loading; the isolated file passes. Diagnose query/test lifecycle,
preserve the error/retry assertion, and rerun focused plus complete UI coverage.
Owner: frontend review worker; root owns verification and delivery.

GREEN: focused 5/5, complete UI 692/692 in 104 files, latest frontend
typecheck exit 0. Real query error/success notifications are awaited inside
React act; retry recovery and request count 1 to 2 are asserted. No production
change or timeout increase. Independent re-review found no blocking issue.
