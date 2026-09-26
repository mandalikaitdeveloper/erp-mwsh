# PRD — FG Recipe Builder, Forecast Others, and Optional FG↔RM Pairing

> **Purpose:** define three related but independent Finished Goods capabilities:
>
> 1. FG + Recipe Builder,
> 2. Forecast classification using `FG.is_others`,
> 3. optional 1:1 FG↔RM pairing.
>
> **Target readers:** Business Analyst, Developer, QA, and AI coding agents.
>
> **Critical rule:** `is_others` and `paired RM` are independent concepts.

---

## 1. Domain Model

```text
Finished Good
├── Forecast classification
│   └── is_others: true | false
├── Recipe
│   └── 1..N Raw Materials
└── Optional paired RM
    └── 0..1 Raw Material
```

### 1.1 `is_others`

`FG.is_others` only determines Forecast grouping:

```text
is_others = false → regular Forecast population
is_others = true  → Forecast Others population
```

It does **not** determine Recipe structure.

An FG with `is_others = true` may still have a complete multi-RM Recipe.

### 1.2 Recipe

Recipe remains independent from Forecast classification.

Both are valid:

```text
FG is_others = false
└── Recipe
    ├── RM A
    └── RM B
```

```text
FG is_others = true
└── Recipe
    ├── RM A
    ├── RM B
    └── RM C
```

### 1.3 Paired RM

Paired RM is an optional master-data feature:

```text
FG
↕ optional 1:1
RM
```

Valid combinations:

| FG | `is_others` | Paired RM | Recipe |
|---|---:|---:|---|
| A | false | no | normal Recipe |
| B | true | no | normal Recipe |
| C | false | yes | normal Recipe |
| D | true | yes | normal Recipe |

---

## 2. Goals

### Flow A — FG + Recipe Builder

Add a separate guided workflow to create:

- one FG;
- one Recipe;
- Existing RM and/or New RM;
- optional SupplierMaterial for New RM;
- optional Inline New Supplier.

The existing single FG form remains available.

### Flow B — Forecast Others

Allow `FG.is_others = true` to classify the FG into Forecast Others.

This must not auto-create RM or force a 1:1 Recipe.

### Flow C — Optional FG↔RM Pairing

Extend the single FG Create/Edit form with:

`Create Paired RM`

This option is independent of `is_others`.

When enabled:

- system creates or maintains exactly one paired RM;
- Supplier RM fields become available in the same FG form;
- paired RM identity is maintained through an explicit 1:1 relation.

---

## 3. Non-Goals

This work does not:

- make `is_others = true` automatically create RM;
- make `is_others = true` force Recipe 1:1;
- replace RM Master;
- replace Supplier Master;
- replace normal Recipe maintenance;
- create stock movement;
- create purchase orders;
- create resumable drafts;
- infer FG↔RM pairing from Recipe Items.

---

## 4. Flow A — FG + Recipe Builder

Entry:

`Inventory → Finished Goods → FG + Recipe`

Wizard:

```text
1. FG
2. Recipe
3. New RM & Supplier
4. Review
```

### Step 1 — FG

Reuse current canonical FG fields.

`is_others` remains available because Forecast classification is independent from Recipe.

### Step 2 — Recipe

Each Recipe Item has exactly one mode.

**EXISTING**
- `rm_slug`
- `quantity > 0`
- `use_size_calc`

**NEW**
- new RM payload
- `quantity > 0`
- `use_size_calc`

Rules:
- minimum one Recipe Item;
- duplicate Existing RM is rejected;
- changing EXISTING ↔ NEW clears incompatible stale values.

### Step 3 — New RM & Supplier

Only NEW Recipe Items appear.

Supplier is optional.

Supplier may be:
- Existing Supplier;
- Inline New Supplier.

SupplierMaterial fields:
- `unit_price`
- `min_buy`
- `lead_time`
- `is_preferred`

Maximum one preferred Supplier per RM.

Existing RM is read-only in this workflow.

### Step 4 — Review

Review:
- FG;
- `is_others`;
- Recipe;
- Existing/New RM;
- Supplier assignments;
- records to be created.

Final action:

`Create All`

One request, one transaction.

---

## 5. Flow B — Forecast Others

`FG.is_others` remains a normal FG property.

```text
is_others = false → regular Forecast
is_others = true  → Forecast Others
```

Rules:

- `is_others` does not alter Recipe cardinality;
- `is_others` does not auto-create RM;
- `is_others` does not enable/disable paired RM;
- paired RM may exist for either value.

Forecast implementation may consume `is_others` for filtering/grouping, but must not derive master-data mutations from it.

---

## 6. Flow C — Optional FG↔RM Pairing

### 6.1 Single FG Form

Add a separate control:

```text
Is Others          [ ]
Create Paired RM   [ ]
```

The two controls are independent.

When `Create Paired RM = false`, the existing FG form behaves normally.

When `Create Paired RM = true`, show:

```text
PAIRED RM SUPPLIERS

Supplier
Unit Price
MOQ
Lead Time
Preferred

[ + Supplier ]
```

The user does not fill a second complete RM form.

### 6.2 Paired RM Derivation

| RM field | Source |
|---|---|
| `name` | FG `name` |
| `unit` | FG `unit` |
| `is_others` | `true` |
| `barcode` | `null` |
| `raw_mat_category` | `null` |
| `min_stock` | `null` |
| `z_value` | canonical RM default |
| `suppliers` | Paired RM Supplier section |

Important:

`paired RM.is_others = true` is a classification rule for the generated RM and is independent from `FG.is_others`.

### 6.3 Pairing Lifecycle

Once an FG owns a paired RM:

- FG is source of truth for paired RM `name`;
- FG is source of truth for paired RM `unit`;
- paired RM remains `is_others = true`;
- SupplierMaterial may be edited from the FG form;
- pair identity remains explicit and unique;
- unrelated RM must never be mutated.

### 6.4 Recipe Behavior

Creating a paired RM does **not** replace the FG Recipe.

The FG Recipe remains independently managed.

If the paired RM is needed inside the FG Recipe, it is represented as a normal Recipe Item and follows normal Recipe rules.

Pair identity is not inferred from Recipe.

---

## 7. Business Rules

| ID | Rule |
|---|---|
| BR-01 | `FG.is_others` only controls Forecast classification. |
| BR-02 | `FG.is_others` does not force any Recipe shape. |
| BR-03 | `Create Paired RM` is independent from `FG.is_others`. |
| BR-04 | Recipe Builder supports both `is_others=true` and `false`. |
| BR-05 | Recipe Builder may mix Existing RM and New RM. |
| BR-06 | Existing RM is read-only inside Recipe Builder. |
| BR-07 | New RM Supplier is optional. |
| BR-08 | Maximum one preferred Supplier per RM. |
| BR-09 | Paired RM is optional and exactly 1:1 when enabled. |
| BR-10 | One paired RM cannot belong to multiple FG. |
| BR-11 | Pair identity must be stored explicitly; never infer it from Recipe. |
| BR-12 | Paired RM `name` and `unit` follow FG updates. |
| BR-13 | Paired RM remains `is_others=true`. |
| BR-14 | Pairing does not automatically modify Recipe. |
| BR-15 | Recipe Builder final save is atomic. |
| BR-16 | FG paired-RM create/update is atomic. |
| BR-17 | FE and BE consume canonical Zod contracts from `@erp/shared`. |

---

## 8. Authorization

### Recipe Builder

| Capability | Permission |
|---|---|
| Create FG | `inventory:fg:write` |
| Create Recipe | `forecast:recipe:write` |
| Select Existing RM | `inventory:rm:read` |
| Create New RM | `inventory:rm:write` |
| Select Existing Supplier | `supplier:read` |
| Create Inline Supplier | `supplier:create` |

### Paired RM

Base FG create/update:

`inventory:fg:write`

When `Create Paired RM = true`:
- `inventory:rm:write`

Conditional Supplier:
- Existing Supplier → `supplier:read`
- Inline Supplier → `supplier:create`

No Recipe permission is required merely for pairing because pairing does not auto-create or modify Recipe.

Backend authorization is authoritative.

---

## 9. Canonical Contracts

### Recipe Builder

`packages/shared/src/inventory/fg/recipe-builder/recipe-builder.schema.ts`

Reuses:
- `RequestFGSchema`
- `RequestRMSchema`

### Paired RM

`packages/shared/src/inventory/fg/paired-rm/paired-rm.schema.ts`

Conceptual request:

```ts
{
  fg: RequestFGDTO,
  create_paired_rm: boolean,
  paired_rm_suppliers?: RequestSupplierMaterialDTO[]
}
```

Rules:
- Supplier payload is only meaningful when `create_paired_rm = true`;
- paired RM identity fields are server-derived;
- no duplicated FE wire schema;
- no `z.coerce.*`.

---

## 10. API

### Recipe Builder

`POST /inventory/fg/recipe-builder`

Success: `201 Created`

### Single FG + Optional Pairing

Recommended endpoints:

```text
POST  /inventory/fg/with-pair
PATCH /inventory/fg/with-pair/:slug
```

The frontend may keep one visual FG form while choosing transport according to `create_paired_rm`.

Normal FG without pairing may continue to use existing FG endpoints.

---

## 11. Data Model

Recipe Builder requires no new entity.

Paired RM requires an explicit persistent 1:1 identity relation.

Recommended direction:

```text
RawMaterial.paired_fg_id UNIQUE NULLABLE
```

The exact Prisma relation naming is an implementation detail.

---

## 12. Failure Behavior

| Failure | Result |
|---|---|
| Wizard step invalid | Stay on current step. |
| Existing RM invalid | Reject Recipe Builder; create nothing. |
| New RM invalid | Reject Recipe Builder; create nothing. |
| Supplier failure | Roll back the related composite transaction. |
| Pair uniqueness conflict | Reject; do not attach unrelated RM. |
| Paired RM create/update fails | Roll back FG composite mutation. |
| Missing permission | 403; create nothing. |

---

## 13. Acceptance Criteria

1. Existing normal single FG flow remains available.
2. FG Recipe Builder supports `is_others=true` and `false`.
3. `is_others=true` may have a complete multi-RM Recipe.
4. `is_others` does not auto-create RM.
5. Single FG form contains independent `Create Paired RM`.
6. `Create Paired RM` works for both `is_others=true` and `false`.
7. Enabling pairing shows Supplier RM fields.
8. Paired RM is created automatically from FG name/unit.
9. Paired RM remains `is_others=true`.
10. Updating FG name/unit updates paired RM.
11. Pairing does not auto-create or overwrite Recipe.
12. Pair identity is explicit and unique in DB.
13. Supplier remains optional.
14. FE/BE use shared contracts.
15. Composite writes are atomic.
16. Regression proves normal FG/RM/Recipe behavior is unchanged.
