# SPEC — FG Recipe Builder, Forecast Others, and Optional FG↔RM Pairing

> **Source:** approved PRD.
>
> **Key correction:** `FG.is_others`, Recipe, and paired RM are separate concerns.

---

## 1. Architecture

Implement two composite feature boundaries plus one classification rule.

### A. Recipe Builder

```text
packages/shared/src/inventory/fg/recipe-builder/
apps/api/src/modules/application/inventory/fg/recipe-builder/
apps/web/src/features/inventory/fg/recipe-builder/
```

Purpose:
- create FG;
- create Recipe;
- reuse Existing RM;
- create New RM;
- optional Supplier for New RM.

### B. Paired RM

```text
packages/shared/src/inventory/fg/paired-rm/
apps/api/src/modules/application/inventory/fg/paired-rm/
```

Frontend stays integrated into the existing single FG form.

Purpose:
- optionally create/update one paired RM;
- maintain SupplierMaterial;
- maintain strict 1:1 identity.

### C. Forecast Others

No paired-RM side-effect.

`FG.is_others` remains a classification field consumed by Forecast logic.

---

## 2. Database Design

Add one explicit unique FG↔RM pair relation.

Recommended semantic direction:

```prisma
RawMaterial {
  paired_fg_id String? @unique
  paired_fg    FinishGood? @relation(...)
}
```

Add the reverse relation on `FinishGood`.

Requirements:
- one RM pairs with at most one FG;
- one FG has at most one paired RM;
- pair identity is never derived from Recipe;
- Recipe remains independent.

No new Recipe relation is required.

---

## 3. Recipe Builder Contract

Canonical:

`@erp/shared/inventory/fg/recipe-builder/recipe-builder.schema`

Existing item:

```ts
{
  mode: "EXISTING",
  rm_slug: string,
  quantity: number,
  use_size_calc: boolean
}
```

New item:

```ts
{
  mode: "NEW",
  rm: RequestRMDTO,
  quantity: number,
  use_size_calc: boolean
}
```

Root:

```ts
{
  fg: RequestFGDTO,
  recipe: {
    description?: string | null,
    items: Array<Existing | New>
  }
}
```

Important:
- do not force FG `is_others=false`;
- Recipe Builder accepts either Forecast classification;
- New RM remains governed by `RequestRMSchema`.

---

## 4. Paired RM Contract

Canonical:

`@erp/shared/inventory/fg/paired-rm/paired-rm.schema`

Create request:

```ts
{
  fg: RequestFGDTO,
  create_paired_rm: boolean,
  paired_rm_suppliers?: RequestSupplierMaterialDTO[]
}
```

Update semantics:
- `create_paired_rm = true` → pair must exist after mutation;
- `create_paired_rm = false` on new FG → no pair is created;
- `create_paired_rm = false` on an already-paired FG must not silently detach/delete the pair.

Detaching an existing pair is out of scope and requires a future explicit business action.

Supplier semantics:
- omitted on update → preserve existing SupplierMaterial;
- `[]` → clear SupplierMaterial;
- supplied rows → synchronize SupplierMaterial.

Response:

```ts
{
  fg_slug: string,
  paired_rm_slug: string | null
}
```

---

## 5. Paired RM Create Algorithm

Recommended endpoint:

`POST /inventory/fg/with-pair`

Base permission:
- `inventory:fg:write`

Conditional:
- `create_paired_rm=true` → `inventory:rm:write`;
- Existing Supplier → `supplier:read`;
- Inline Supplier → `supplier:create`.

Transaction:

```text
1. Create FG
2. Create FG forecast params
3. If create_paired_rm=false:
   return FG
4. Create paired RM:
   name          = FG.name
   unit          = FG.unit
   is_others     = true
   barcode       = null
   category      = null
   min_stock     = null
   z_value       = canonical RM default
   paired_fg_id  = FG.id
5. Create RM forecast params
6. Resolve/create Supplier records
7. Create SupplierMaterial
8. Commit
```

No Recipe mutation occurs.

Post-commit:
- FG sheet sync;
- paired RM sheet sync;
- new Supplier sheet sync where applicable;
- one activity log.

---

## 6. Paired RM Update Algorithm

Recommended endpoint:

`PATCH /inventory/fg/with-pair/:slug`

### Case A — FG has no pair and `create_paired_rm=false`

Normal FG update.

### Case B — FG has no pair and `create_paired_rm=true`

- update FG;
- create paired RM from current FG values.

### Case C — FG already has pair

- update FG;
- paired RM remains attached;
- synchronize RM `name` and `unit`;
- keep RM `is_others=true`;
- sync SupplierMaterial only when supplier field is present.

Do not use `create_paired_rm=false` to silently delete/detach an established pair.

---

## 7. Forecast Others Rule

`FG.is_others` is persisted through the existing FG contract.

Forecast consumers may filter/group by it.

Forbidden coupling:

```text
FG.is_others → create paired RM
```

Forbidden coupling:

```text
FG.is_others → force Recipe 1:1
```

`is_others` is classification only.

---

## 8. Recipe Independence

Paired RM and Recipe are separate relationships.

Example:

```text
FG A
├── paired RM: RM-A
└── Recipe
    ├── RM-X
    ├── RM-Y
    └── RM-A   (optional, only if business adds it)
```

The paired RM does not have to appear in Recipe.

Normal Recipe CRUD remains valid for both:
- `is_others=false`;
- `is_others=true`.

---

## 9. Single FG Form UI

Add independent controls:

```text
Is Others          [ ]
Create Paired RM   [ ]
```

### `Is Others`

Only changes Forecast classification.

### `Create Paired RM`

When enabled, display:

```text
PAIRED RM SUPPLIERS

Supplier
Price
MOQ
Lead Time
Preferred

[ + Supplier ]
```

No second RM identity form.

For an existing FG with an established pair:
- paired state is shown as enabled;
- pair cannot be silently disabled;
- Supplier rows are loaded from paired RM.

---

## 10. Recipe Builder UI

Keep four steps:

```text
1. FG
2. Recipe
3. New RM & Supplier
4. Review
```

Step 1 includes `is_others`.

Recipe composition does not change based on its value.

Use one React Hook Form state and one canonical shared request contract.

---

## 11. Service Boundaries

Composite services may import Prisma.

They must not import:
- `rm.service.ts`;
- `recipe.service.ts`;
- `supplier.service.ts`.

Reusable helpers must be domain-neutral.

No queue/sheet-sync side-effect may run inside a database transaction.

---

## 12. Validation

Frontend:
- one canonical shared contract per flow;
- strict numbers/booleans;
- no `z.coerce.*`.

Backend:
- same shared contracts through route validation.

Recipe Builder mode switching:
- EXISTING clears `rm`;
- NEW clears `rm_slug`.

Supplier switching:
- Existing clears inline Supplier object;
- New clears `supplier_slug`.

---

## 13. RBAC

### Recipe Builder
- `inventory:fg:write`
- `forecast:recipe:write`
- conditional RM/Supplier permissions

### Paired RM
- FG-only mutation: `inventory:fg:write`
- create/update pair: `inventory:rm:write`
- Supplier selection: `supplier:read`
- Supplier creation: `supplier:create`

No Recipe permission is required for pairing.

403 tests must use `is_system=false`.

---

## 14. Testing

### Shared

Recipe Builder:
- Existing/New/mixed;
- duplicate RM;
- quantity;
- `is_others=true` FG accepted.

Paired RM:
- pair false;
- pair true without Supplier;
- pair true with Existing Supplier;
- pair true with Inline Supplier;
- invalid mixed Supplier branch.

### Backend Recipe Builder
- normal FG;
- Others FG;
- Existing/New RM mix;
- rollback;
- conditional permissions;
- no paired-RM side-effect.

### Backend Paired RM
- create FG without pair;
- create non-Others FG with pair;
- create Others FG with pair;
- update FG name → paired RM name;
- update FG unit → paired RM unit;
- changing FG `is_others` does not create/remove pair;
- create pair later for previously unpaired FG;
- omitted suppliers preserve;
- empty suppliers clear;
- pair uniqueness conflict;
- rollback;
- no Recipe mutation.

### Frontend
- `is_others` independent from pair checkbox;
- Supplier section tied only to pair checkbox;
- normal FG submission;
- pair submission;
- existing pair cannot be silently detached;
- Recipe Builder unaffected by `is_others`.

### Regression
- FG CRUD;
- RM CRUD;
- Recipe CRUD;
- Supplier CRUD;
- Forecast filtering/grouping.

---

## 15. SOP Compliance

| Area | Rule |
|---|---|
| Wire contracts | `@erp/shared` only |
| `z.coerce` | forbidden |
| Prisma | service layer only |
| Composite writes | one transaction |
| Cross-feature service imports | forbidden |
| RBAC | backend authoritative |
| Activity log | required |
| Sheet sync | post-commit |
| Pair identity | explicit unique DB relation |
| Recipe | independent from pairing |
| `is_others` | Forecast classification only |
