# Frontend SOP Design Rules — Design-Time Checklist

Load this when brainstorming, or writing a spec/plan, for frontend work under
`apps/web/src/features/**`. The gate ID in each rule links to its commit-time
enforcer in [frontend-architecture-tests.md](./frontend-architecture-tests.md) /
[frontend-check-conventions.md](./frontend-check-conventions.md) — design rule
and commit gate are the same rule.

## Type safety (frontend-dev-flow Code Hygiene SOP §1)
- No explicit `any` — ban total di `src/features/`, `src/components/`, `src/lib/`,
  `src/hooks/`. **(F001)**
- No `as any` assertions. **(F001)**
- No `Record<string, any>` — ganti `Record<string, unknown>` atau generic type. **(F001)**
- No bare `Function` as type — gunakan function signature eksplisit. **(F001)**
- No `instanceof Function` — ganti `typeof val === "function"`. **(F001, manual review)**
- No `/* eslint-disable @typescript-eslint/no-explicit-any */` — ganti control type dengan
  `Control<FormType>` dari react-hook-form. **(F001)**
- `unknown` hanya untuk catch clause, Prisma raw query row types, dan form field value
  sebelum validasi — jangan dipakai lazy sebagai pengganti `any`. **(F006, warn)**
- Exported function return type tidak boleh mengandung `unknown` — pakai DTO
  spesifik. `Promise<unknown>` / `Record<string, unknown>` di return type
  exported function = warn. **(F006, warn)**

## Hooks (frontend-query-hooks)
- Hooks that call `useMutation` are named `useForm*`/`useAction*` — not a bare `use[X]`. **(F002)**
- Every `useMutation` call has an explicit `<ResponseDTO, ApiClientError, RequestDTO>` generic. **(F004)**

## Components (component-refactoring)
- Component files stay ≤ 400 lines. **(F003, advisory — not yet blocking)**

## Schema (frontend-schema-dto) — STRICT: No Local Mirrors

**All** wire-contract schemas (Request/Response/Query/Param/Enums) are the single-source property of `@erp/shared`. The FE imports them directly — no hand-copied mirror, no drift.

### Hard rules
1. **No local `z.object({...})` for Request/Response/Query/Param** — import from `@erp/shared/<path>/[feature].schema`. **(F005, BLOCKING)**
2. **No export `* as ...` from local schema that re-exports shared** — just import directly from `@erp/shared` where needed.
3. **Enums from `@erp/shared` only** — never `@/shared/types`, never local copy.
4. **FE-only form fields** → use `.extend()` on the shared schema, keep in a minimal local file named `[feature].form.schema.ts`. Never re-declare the base schema.
5. **No local file that only re-exports shared** — delete it, import directly.

### What is allowed in a local FE file
- `WAREHOUSE_TYPE_LABELS`-style UI constants (label maps, formatting helpers — NOT schemas).
- Form-only extensions via `.extend()`: `export const CreateFormSchema = Request<F>Schema.extend({ confirm: z.string() })`.
- FE-only query wrappers or list wrapper types.

### Violation = code-review rejection
Any PR that adds a local `z.object(...)` for a schema that exists (or should exist) in `@erp/shared` will be rejected at review. If you find existing mirrors (17 detected as of July 2026), flag them for migration — do NOT add new ones.

### NO `z.coerce.*` — strict contract, FE converts at the form boundary **(F007, BLOCKING, machine-gated)**
- `z.coerce.number()` / `.boolean()` / `.date()` (and any `z.coerce.*`) is **FORBIDDEN** across
  all production TS/TSX.
- Machine gate: `apps/web/scripts/conventions/f007-no-coerce.ts` (F007, `error`) runs in the FE `gate`;
  the shared contract is gated by R009 in `packages/shared/scripts/conventions/`.
- JSON Request DTOs use `z.input`; numeric/boolean fields stay strict `z.number()` / `z.boolean()`.
- Query and Param DTOs use validated output via `z.infer`; URL conversion uses shared
  `zQueryNumber` / `zQueryBool`, not raw `transform(Number)` examples.
- Response DTOs use `z.infer`; date fields use shared `zDate`, which accepts native `Date` or a
  validated ISO date/date-time wire string and outputs `Date`.
- FE forms must convert strings→numbers/booleans **before** `apiFetch` (e.g. `valueAsNumber`,
  `Number()`); the request body sent to the API is already strictly typed, so the schema stays strict.
- Do NOT re-introduce coerce in FE-only schemas to "fix" a form value — convert at the form/input
  boundary instead. See `backend-schema-dto` "Strict Schemas — NO `z.coerce()`".

## Cross-feature imports (frontend-dev-flow)
- No cross-feature `.service.ts` import. Cross-feature `.queries.ts`/hook/type import is fine (DRY-mandated reuse — see `frontend-query-hooks`). **(FS1)**

## Structure (frontend-dev-flow)
- Layer direction within a feature: `schema.ts` → `service.ts` → `queries.ts` → hooks → components (lower layers never import upper). **(FL1-FL3)**
- No dotted-compound sub-module filenames repeating an ancestor folder (e.g. `inventory.fg.schema.ts` inside `features/inventory/fg/`). **(FN1)**

---

## Testing scope

Apply [testing-policy.md](./testing-policy.md) before applying generic TDD
rules. Backend/shared contracts and frontend service, query, hook, and other
meaningful logic require RED → GREEN → REFACTOR evidence. Presentation-only
changes (layout, styling, typography, labels, and standard wiring) do not
require new component tests; verify them through the browser or visual review,
including relevant loading, error, empty, responsive, keyboard/focus, and
contrast states. Existing tests and quality gates remain mandatory.

For optional external checks, follow the `frontend-testing` skill's confirmation
gate before running TestSprite; a missing, negative, or ambiguous answer means
the check is skipped and recorded as such.

---

## SOP Compliance (mandatory in every frontend spec/plan — see root `CLAUDE.md` "Frontend SOP — design-time enforcement")

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | | |
| Return type `unknown` — use specific DTO (F006) | | |
| Mutation-hook naming (F002) | | |
| Component ≤400 lines (F003, advisory) | | |
| useMutation explicit generic (F004) | | |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | | |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | | |
| No cross-feature .service.ts import (FS1) | | |
| Layer direction (FL1-FL3) | | |
| Leaf-prefix naming (FN1) | | |
