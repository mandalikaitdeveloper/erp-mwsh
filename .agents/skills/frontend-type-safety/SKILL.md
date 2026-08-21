---
name: frontend-type-safety
description: Use when writing or reviewing any TypeScript in ERP Flamboyan frontend (apps/web/ — schema, service, queries, hooks, components) — avoiding explicit/implicit `any`, unchecked casts on JSON.parse/localStorage/API responses, index-signature escape hatches on unfinished DTOs; narrowing via Zod safeParse/type guards; TanStack Query generics, ApiClientError narrowing, react-hook-form Control<T> exception. Cross-cutting rule across all frontend-dev-flow layers.
---

# Frontend — Type Safety

Applies to all layers: schema, service, queries, hooks, components.

## Prohibited

- ❌ `any` — explicit (`x: any`) or implicit (unannotated params, untyped callbacks) — except the one documented UI-primitive exception below
- ❌ Unchecked cast on deserialized/external data — `JSON.parse(...) as X`, `localStorage.getItem(...) as X`, API response `as ResponseDTO` — must go through Zod (`Schema.parse`/`safeParse`) or a type guard first
- ❌ Index-signature trapdoor on response/DTO types — `interface X { id: string; [key: string]: unknown }` to dodge locking an unfinished backend contract
- ❌ `useMutation<unknown, ...>` / missing generic — every mutation explicit `useMutation<ResponseDTO, ApiClientError, RequestDTO>`
- ❌ Forced cast — `as any`, `as unknown as X` outside test files, without a `// reason: <technical limitation>` comment
- ❌ `z.coerce.*` in any schema (shared import or FE-only `.extend()`) — `z.coerce.number()` / `.boolean()` / `.date()` silently converts and masks type bugs. The shared contract uses strict types + explicit `z.string().transform((s) => new Date(s))` for wire dates; FE forms must convert strings→numbers/booleans before `apiFetch`. Never re-introduce coerce in FE-only schemas — see `backend-schema-dto` "Strict Schemas — NO `z.coerce()`".

## Replacements

| Case | Anti-pattern | Use instead |
|---|---|---|
| Cached/localStorage read | `JSON.parse(raw) as TableFilters` | `TableFiltersSchema.safeParse(JSON.parse(raw))` → fallback default on `.success === false` |
| API response, contract not finalized | `interface X { id: string; [key: string]: unknown }` | Name only the fields actually read, as **required**, no index signature; tighten to the real `@erp/shared` DTO the moment it lands |
| Mutation generic | `useMutation({ mutationFn: ... })` (inferred) | `useMutation<ResponseDTO, ApiClientError, RequestDTO>({ ... })` |
| Error catch | `catch (e: any)` | `catch (e)` (TS default `unknown`) → narrow via `instanceof ApiClientError` |
| Route/query param | `params.id as string` | Zod `ParamSchema.parse(params)` or the route's typed `Route.useParams()` |
| React Hook Form generic passthrough (shadcn primitives) | n/a | `control?: Control<any>` **is** the accepted exception — see below |
| Event handler arg you don't need | `(e: any) => doThing()` | Drop the param, or type it precisely (`React.MouseEvent<HTMLButtonElement>`) |

## The one accepted `any`: form control primitives

`apps/web/src/components/ui/form/*.tsx` (shadcn wrappers: `select.tsx`, `checkbox.tsx`, `slider.tsx`, `date-picker.tsx`, `multi.select.tsx`, `text.area.tsx`) type their `control` prop as `Control<any>`. Accepted **only** in these generic, schema-agnostic UI primitives — `react-hook-form`'s `Control<TFieldValues>` would otherwise force every primitive to be generic over the caller's form schema, defeating their purpose as drop-in shadcn components. Do not extend this to feature code: a component that owns its own form schema types `Control<RequestFeatureDTO>` explicitly.

Test files (`*.test.ts(x)`) are exempt for mock plumbing (`vi.fn() as any`, `(hooks.useX as any).mockReturnValue(...)`) — standard Vitest mock-typing friction, not a data-integrity risk.

## Last-resort hierarchy

1. Zod schema from `@erp/shared` (`Schema.parse`/`safeParse`) — always prefer, the FE equivalent of BE's Prisma generated types
2. Explicit type literal naming only the fields actually read, no index signature
3. `unknown` + type guard — not `any`
4. `any` — prohibited outside the form-control exception and test mocks; if truly stuck, write the narrowing type in `src/shared/types/`

## Verify before commit

```bash
bun run typecheck   # apps/web — tsc --noEmit
```

No new errors allowed. Never disable `noImplicitAny` in `tsconfig.json`.

## Common mistakes

| Mistake | Fix |
|---|---|
| `JSON.parse(localStorage.getItem(...)) as X` | Zod `safeParse` + fallback default — "same-origin, low risk" is not a reason to skip validation; a stale cache entry after a schema rename ships silently-wrong state |
| `{ [key: string]: unknown }` on an unfinished backend response | Name the fields you actually read; tighten immediately once `@erp/shared` DTO lands — don't let the trapdoor outlive the sprint that justified it |
| Leaving `// TODO(next sprint): replace with real DTO` | Not a substitute for the type being right today — see `frontend-code-review` (TODO/FIXME banned pre-merge) |
| `useMutation({ mutationFn })` with inferred generics | Explicit `useMutation<ResponseDTO, ApiClientError, RequestDTO>` — inference silently widens the moment `mutationFn`'s return type changes |

## Cross-references

`frontend-schema-dto` — importing `@erp/shared` schemas, `.safeParse` at data boundaries | `frontend-query-hooks` — mutation/query generic conventions | `frontend-service` — `ApiClientError` narrowing | `frontend-code-review` §5 — enforcement checklist points here instead of duplicating
