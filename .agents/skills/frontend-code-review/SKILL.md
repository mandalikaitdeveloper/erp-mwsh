---
name: frontend-code-review
description: "Use when melakukan review file frontend (.tsx, .ts, .js) di TanStack Start app — pending-change review pre-commit atau file-targeted review. Pakai checklist project pattern, React/TanStack Router/Query best practice, styling Tailwind/Shadcn, dan technical quality."
---

# Frontend Code Review

## Intent
Use this skill whenever the user asks to review frontend code (especially `.tsx`, `.ts`, or `.js` files). Support two review modes:

1. **Pending-change review** – inspect staged/working-tree files slated for commit and flag checklist violations before submission.
2. **File-targeted review** – review the specific file(s) the user names and report the relevant checklist findings.

## Mandatory SOP Gate

This review is the **last gate** in `frontend-dev-flow`'s Checklist Sebelum Commit — run it after `frontend-security-review` and `frontend-testing`, not standalone.

1. Read [`docs/conventions/frontend-sop-design-rules.md`](../../../docs/conventions/frontend-sop-design-rules.md) — the binding rule catalog (`F001-F007`, `FS1`, `FL1-FL3`, `FN1`). Cite the rule ID in any finding that maps to one, e.g. `## 1 Local schema mirror (F005)`.
2. Confirm these gates were actually applied — don't re-derive them, flag Urgent if visibly skipped:
   - `frontend-security-review` — token storage, redirect safety, XSS, `VITE_*` env (only if the diff touches auth/tokens/redirect/`dangerouslySetInnerHTML`)
   - `rbac-permissions` Checklist B (FE section) — new/changed route has `beforeLoad` guard, write controls wrapped in `<Can perm={...}>`, sidebar entry has `perm:`. Missing any of the three is Urgent — "works only for superadmin" is a shipped bug, not a nit
   - `frontend-testing` — Vitest + RTL coverage exists for the changed behavior
3. Inline checks — most-missed in practice:

| Rule ID | Check | Urgent if |
|---|---|---|
| F005 (BLOCKING) | No local `z.object(...)` for Request/Response/Query/Param — imported from `@erp/shared` | Local schema object for a wire-contract shape |
| FS1 | No cross-feature `.service.ts` import (cross-feature `.queries.ts`/hook/type import is fine) | `import ... from "@/features/<other>/*.service"` |
| FL1-FL3 | Layer direction within a feature: `schema → service → queries → hooks → components`, never reversed | A lower layer imports an upper one |
| FN1 | Sub-module filenames use leaf-prefix only, no repeated ancestor folder name | e.g. `inventory.fg.schema.ts` inside `features/inventory/fg/` |

## Checklist

### 1. Project Patterns
- **Directory Structure**: Thin routes di `apps/web/src/app/` (file-based `createFileRoute`, pathless `(application)` group); feature logic di `apps/web/src/features/[module]/`. ❌ feature artefak di `@/components/pages/...` atau `app/(application)/.../server/`.
- **Feature Layout**: Apakah artefak fitur dipisah ke `[module].schema.ts` / `.service.ts` / `.queries.ts` (queryOptions factory) / `use.[module].ts` / `components/...` di dalam `@/features/[module]/`? (See `frontend-dev-flow`.)
- **DTO Usage**: Does the component use Zod-validated DTOs for data interaction? (See `frontend-schema-dto`.)
- **Module Mirror**: Does frontend feature path mirror backend `apps/api/src/modules/application/[module]/[sub]/`? (See `frontend-dev-flow`.)

### 2. React & TanStack Best Practices
- **Hooks Extraction**: Are complex hooks/state extracted to `@/features/[module]/use.[module].ts` (split READ `use[Module]` / WRITE `useForm[Module]` / ACTION `useAction[Module]` / TableState `use[Module]TableState` / Query-wrapper `use[Module]Query`)?
- **Data Fetching**: Components consume `use[Module]` hooks (yang pakai `queryOptions` factory); list/detail routes prefetch via loader `ensureQueryData`. ❌ jangan fetch ad-hoc di komponen tanpa hook/queryOptions.
- **Performance**: Are `useMemo` and `useCallback` used appropriately for expensive operations or stable callbacks?
- **Hydration**: Any potential hydration mismatches (e.g., `new Date()` directly in render, `Math.random()` in render)?
- **Route Entry**: Route file pakai `createFileRoute` dengan `loader`/`pendingComponent`/`errorComponent`, thin (tanpa business logic). ❌ no `"use client"`, ❌ no Suspense-wrapper page entry.
- **Framework imports — auto-block**: ❌ `next/navigation`, `next/link`, `next/*`, `page.tsx` Next semantics. ✅ `@tanstack/react-router` (`useNavigate` / `Link` / `useRouterState` / `useSearch`).
- **Env access — auto-block**: ❌ `process.env.NEXT_PUBLIC_*`. ✅ `import.meta.env.VITE_*`.

### 3. Styling & UI
- **Tailwind only**: No `.module.css`, no inline `style={{...}}`. (See `frontend-ui-design` → Color Rules, Layout Rules.)
- **Shadcn first**: Standard UI components (`Card`, `Button`, `DataTable`, form primitives in `@/components/ui/form/*`) used instead of raw HTML.
- **No native browser UI** (Urgent in `features/**` and `app/**`, DS-N01–N03): `<select>`, native `type="date|checkbox|radio|range|time"`, raw `<button>`/`<input>`/`<textarea>`, `window.alert/confirm/prompt`, `<dialog>`, `<details>`, `<progress>`, `title=` tooltips, browser validation bubbles. Each must use its shadcn replacement from the table in `frontend-ui-design` → Native Browser UI Ban. A missing component is added to `components/ui/` via the shadcn registry or composed from shadcn primitives. Never a native fallback or a third-party UI kit.
- **Form wrapper**: `<Form methods={form}>` from `@/components/ui/form/main.tsx` — never raw `<form>`. (See `frontend-ui-design` → Native Browser UI Ban.)
- **Design tokens** (DS-C01–C07): Use `bg-primary`, `text-foreground`, and semantic status tokens (`success`/`warning`/`info`/`destructive`). Named Tailwind palettes (`slate-*`, `emerald-*`, `blue-*`, `amber-*`, `red-*`, …), `bg-white`/`text-white`, and hardcoded hex are Urgent in screen UI. Canonical rules: `docs/DESIGN.md`.

### 4. Technical Quality
- **Error Handling**: Mutation error type `ApiClientError` (`@/lib/api`); form-field error (400) → `handleApiFormError(error, form.setError)` in the component; success → `notificationAtom`, global error → `errorAtom` — NOT manual toasts in services. (`FetchError`/`ResponseError` = axios legacy, jangan dipakai. See `frontend-service` API Client & Error Handling.)
- **Auth (Bearer)**: requests go through `apiFetch` (`@/lib/api`, fetch wrapper — BUKAN axios) yang inject `Authorization: Bearer <accessToken>` (PASETO via authBridge) — NO `setupCSRFToken`/CSRF (backend has no csrf middleware). Public endpoints (login/register) excepted.
- **Cache invalidation**: Mutations call `queryClient.invalidateQueries({ queryKey: ["[feature]s"], type: "all" })` on success.
- **queryOptions factory**: queryKey + queryFn defined once in `[module].queries.ts`, consumed by BOTH route loader (`ensureQueryData`) and hook (`useQuery`) — no duplicated key/fn between loader and hook.
- **Combined LIST+DETAIL hook gating**: if `use[Module]` bundles list+detail and exposes a combined `refetch()`, the two `useQuery` calls MUST gate via `skipToken` in `queryFn`, not `enabled: !!x` — `enabled` doesn't block manual `.refetch()` in TanStack Query v5, so a "Refresh" button wired to the combined `refetch` will also fire the inactive query (e.g. `detail.refetch()` with an empty id/slug → stray 404). See `frontend-query-hooks` Step 4 gotcha.
- **Service return types**: Every service method has explicit `Promise<Response[Feature]DTO>` or `Promise<void>` — no inferred return.
- **Mutation generic**: `useMutation<Response[Feature]DTO, ApiClientError, RequestDTO>` — never `useMutation<unknown, ...>` atau `ResponseError` (axios legacy).

### 5. Code Hygiene (per `frontend-dev-flow` Code Hygiene SOP)

**Strict typing — auto-block.** Full rules, replacement table, accepted exceptions (form `Control<any>`, test mocks): `frontend-type-safety`. Auto-block on sight:
- ❌ `any` anywhere (no escape hatch outside the documented exceptions)
- ❌ `unknown` as final type (must be narrowed via type guard or `Schema.parse`)
- ❌ `as any` / `as unknown as X` casts, incl. unchecked casts on `JSON.parse`/`localStorage`/API responses
- ❌ `useMutation<unknown, ...>` / missing service return type annotation
- ❌ Index-signature trapdoor (`{ [key: string]: unknown }`) to dodge an unfinished backend contract

**Security — auto-block.** Full checklist: `frontend-security-review`. Auto-block on sight:
- ❌ Access/refresh token written to `localStorage`/`sessionStorage`
- ❌ `navigate()`/`window.location`/`<a href>` driven by an unvalidated query-string value (open redirect)
- ❌ `dangerouslySetInnerHTML` without a sanitizer allowlist
- ❌ New `VITE_*` env var holding a real secret/credential

**DRY:**
- Repeated logic (≥ 2 occurrences) extracted to shared util/hook/component?
- Duplicate constants centralized to `constants.ts`?
- Repeated JSX extracted to sub-component?

**Komentar:**
- Komentar hanya untuk WHY non-obvious (workaround, hidden invariant, business rule).
- ❌ No `// TODO`, `// FIXME`, `// removed`, `// old code`, `// commented out` — clean before merge.
- ❌ No docstring panjang menjelaskan WHAT yang sudah jelas dari nama/type.

**No dead code:**
- ❌ Unused imports/variables/functions/parameters (ESLint clean, no `eslint-disable` suppress).
- ❌ Unused `useEffect` / `useMemo` / `useCallback` dependencies.
- ❌ Components defined but never mounted in the tree.

**Komponen pendek:**
- File komponen ≤ 400 baris. Lebih → split per `component-refactoring`.
- Single responsibility per file (list orchestrator / form body / dialog shell / columns — tidak campur).
- > 3 `useState` atau > 2 `useEffect` dalam satu komponen → evaluasi extract ke custom hook.

## Review Process
1. Apply the **Mandatory SOP Gate** first.
2. Analyze the code for logic errors, pattern violations, and styling inconsistencies.
3. Group findings into **Urgent Issues** (bugs, security, pattern breaks) and **Suggestions** (readability, minor perf).
4. Provide clear, actionable suggested fixes for each finding, citing the rule ID in the title when applicable (e.g. `## 1 Local schema mirror (F005)`).

## Required Output Format

### If issues are found:
```
# Code Review
Found <N> urgent issues:

## 1 [Issue Title]
FilePath: <path> line <line>
<relevant snippet>

### Suggested Fix
<fix code or description>

---

Found <M> suggestions for improvement:
...
```

### If no issues are found:
```
# Code Review
No issues found.
```

