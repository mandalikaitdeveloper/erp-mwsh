---
name: frontend-code-review
description: Use when reviewing frontend files (.tsx, .ts, .js) in the TanStack Start app — pending-change review before commit or file-targeted review. Applies project pattern checklist, React/TanStack Router/Query best practices, Tailwind/Shadcn styling, and technical quality rules.
---

# Frontend Code Review

Two modes:
1. **Pending-change review** — inspect staged/working-tree files before commit
2. **File-targeted review** — review specific named file(s)

## Checklist

### 1. Project Patterns
- **Directory structure**: Thin routes in `app/src/app/` (`createFileRoute`, pathless `(application)` group); feature logic in `app/src/features/[module]/`. ❌ feature artifacts in `@/components/pages/...`
- **Feature layout**: Artifacts split to `[module].schema.ts` / `.service.ts` / `.queries.ts` / `use.[module].ts` / `components/` inside `@/features/[module]/`
- **DTO usage**: Components use Zod-validated DTOs for data interaction
- **Module mirror**: FE feature path mirrors `api/src/modules/application/[module]/[sub]/`

### 2. React & TanStack Best Practices
- **Hooks extraction**: Complex hooks/state in `@/features/[module]/use.[module].ts` (split READ `use[Module]` / WRITE `useForm[Module]` / ACTION `useAction[Module]` / TableState / QueryWrapper)
- **Data fetching**: Components consume `use[Module]` hooks via `queryOptions` factory; list/detail routes prefetch via `ensureQueryData`. ❌ no ad-hoc fetch in components without hook/queryOptions
- **Route entry**: `createFileRoute` with `loader`/`pendingComponent`/`errorComponent`, thin (no business logic). ❌ no `"use client"`, ❌ no Suspense-wrapper page entry
- **Framework imports — auto-block**: ❌ `next/navigation`, `next/link`, `next/*`. ✅ `@tanstack/react-router`
- **Env access — auto-block**: ❌ `process.env.NEXT_PUBLIC_*`. ✅ `import.meta.env.VITE_*`

### 3. Styling & UI
- **Tailwind only**: No `.module.css`, no inline `style={{...}}`
- **Shadcn first**: Use `Card`, `Button`, `DataTable`, form primitives from `@/components/ui/form/*`
- **Form wrapper**: `<Form methods={form}>` from `@/components/ui/form/main.tsx` — never raw `<form>`
- **Design tokens**: `bg-primary`, `text-foreground`, semantic accents (emerald/blue/red/amber/rose/slate) — no hardcoded hex

### 4. Technical Quality
- **Error handling**: Mutation error type `ApiClientError`; form-field errors (400) → `handleApiFormError(error, form.setError)` in component; success → `notificationAtom`; global error → `errorAtom`. No manual toasts in services
- **Auth**: Requests via `apiFetch` (`@/lib/api`) — injects `Authorization: Bearer` (PASETO). ❌ no `setupCSRFToken`/CSRF, ❌ no axios
- **Cache invalidation**: Mutations call `queryClient.invalidateQueries({ queryKey: ["[feature]s"], type: "all" })` on success
- **queryOptions factory**: queryKey + queryFn defined once in `[module].queries.ts`, consumed by both route loader and hook — no duplicated key/fn
- **Service return types**: Explicit `Promise<Response[Feature]DTO>` or `Promise<void>` — no inferred return
- **Mutation generic**: `useMutation<Response[Feature]DTO, ApiClientError, RequestDTO>` — never `useMutation<unknown, ...>`

### 5. Code Hygiene

**Strict typing — auto-block:**
- ❌ `any` anywhere
- ❌ `unknown` as final type (must be narrowed via type guard or `Schema.parse`)
- ❌ `as any` / `as unknown as X` casts
- ❌ `useMutation<unknown, ...>` / missing service return type annotation

**DRY:** Repeated logic (≥2 occurrences) extracted to shared util/hook/component; duplicate constants centralized; repeated JSX extracted to sub-component

**Comments:** Only for non-obvious WHY. ❌ No `// TODO`, `// FIXME`, `// removed`, `// old code`

**No dead code:** No unused imports/variables/functions/parameters; no suppressed ESLint rules; no unmounted components

**Component size:** File ≤300 lines; single responsibility per file (list / form body / dialog shell / columns — not mixed); >3 `useState` or >2 `useEffect` → extract to custom hook

## Review Process
1. Analyze for logic errors, pattern violations, styling inconsistencies
2. Group into **Urgent Issues** (bugs, security, pattern breaks) and **Suggestions** (readability, minor perf)
3. Provide actionable fix for each finding

## Output Format

**Issues found:**
```
# Code Review
Found <N> urgent issues:

## 1. [Issue Title]
FilePath: <path> line <line>
<relevant snippet>

### Suggested Fix
<fix>
---
Found <M> suggestions:
...
```

**No issues:**
```
# Code Review
No issues found.
```
