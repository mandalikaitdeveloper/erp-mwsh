---
name: module-documentation
description: Use when designing a new feature or module in ERP Flamboyan BEFORE writing backend or frontend code — to lock the BE↔FE contract (schema, endpoints, errors, auth) and prevent contract drift when apps/api and apps/web are built in parallel in this monorepo. Also use when asked to document a module/scope, generate Postman collection, or bootstrap global convention docs.
---

# Module / Contract Documentation (Design-First)

Lock the data contract before coding starts. The schema itself is a single source in `@erp/shared` (both sides import it); this doc captures the surrounding contract — endpoints, errors, auth, flows — not a schema to mirror.

**This is a monorepo (`apps/api` + `apps/web` + `packages/shared`) — `backend-dev-flow` and `frontend-dev-flow` are NOT sequential steps.** Once §C's contract is locked (schema in `@erp/shared` committed, endpoint table + errors documented), both start **immediately and in parallel**: FE only needs the shared schema to compile against, not a running BE. The only genuine BE-internal sequencing is Database (migration) → Schema → Service → Controller/Routes → Testing (see `backend-dev-flow`) — that ordering is internal to the backend, not a gate FE waits behind.

**Order:** `superpowers:brainstorming` (what & why) → **`module-documentation`** (contract) → `backend-dev-flow` ∥ `frontend-dev-flow` (parallel, both start once §C is locked)

```dot
digraph flow {
    rankdir=LR;
    "Brainstorming" [shape=box];
    "Global docs exist?" [shape=diamond];
    "§A Bootstrap globals" [shape=box];
    "§B Per-scope contract" [shape=box];
    "§C Integration gate" [shape=diamond];
    "Implement BE (backend-dev-flow)" [shape=box];
    "Implement FE (frontend-dev-flow)" [shape=box];

    "Brainstorming" -> "Global docs exist?";
    "Global docs exist?" -> "§A Bootstrap globals" [label="no"];
    "Global docs exist?" -> "§B Per-scope contract" [label="yes"];
    "§A Bootstrap globals" -> "§B Per-scope contract";
    "§B Per-scope contract" -> "§C Integration gate";
    "§C Integration gate" -> "Implement BE (backend-dev-flow)" [label="pass — parallel"];
    "§C Integration gate" -> "Implement FE (frontend-dev-flow)" [label="pass — parallel"];
    "§C Integration gate" -> "§B Per-scope contract" [label="gap found"];
}
```

FE's only hard dependency on BE finishing is §C gate item 3 (parse-test against a *real* BE response) and actual E2E/browser verification — everything else (service/queries/hooks/components, typechecking) proceeds against the shared schema alone. Use gate item 5 (FE mock) if FE needs to demo before BE is live.

## §A. Global Docs (once per project)

Write once, referenced by every scope doc — never duplicated per scope. Location: `apps/api/docs/`.

| File | Content |
|---|---|
| `CONVENTIONS.md` | Casing at boundary (response stays `snake_case`), date format (ISO 8601 UTC, shared `zDate` helper — never `z.coerce.date()`), pagination params (`page`/`take`, max 100), filter/sort param names, `null` vs absent vs empty string rules |
| `ERROR_HANDLING.md` | Uniform error shape from `ApiError` (copy from `src/lib/errors/api.error.ts`); HTTP status mapping (link `backend-controller-routes`); domain error catalog per module |
| `AUTH.md` | PASETO v3.local Bearer + httpOnly refresh-token rotation; NO cookie-session/CSRF; 401 → FE refresh once → retry/redirect; 403 = FORBIDDEN; role/permission matrix (write "TBD" if RBAC not yet implemented) |
| `DATABASE.md` | Mermaid `erDiagram` of Prisma models + FKs + enums; flag soft-delete fields (`deleted_at`); tenant/scope fields explicit |

## §B. Per-Scope Contract (main deliverable)

File structure mirrors `apps/api/src/modules/`:

```
apps/api/docs/application/<module>/<scope>/
  README.md                  # BE scope doc
  frontend-integration.md    # BE→FE contract
apps/api/docs/postman/erp-flamboyan.postman_collection.json  # single global collection
```

### BE Scope README — required sections (in order)

| # | Section | Minimum content |
|---|---|---|
| 0 | Meta | Base path, source folder, tests path, Prisma model, 1-2 sentence description |
| 1 | Scope & Features | Feature→endpoint table; explicit Out of scope list |
| 2 | Architecture & Flow | Layer map + ≥1 Mermaid flow diagram |
| 3 | DTO / Schema (SSOT) | **Verbatim Zod block** from `packages/shared/src/<path>/[feature].schema.ts` (the source; BE re-exports it) + field table + `z.input`/`z.infer` DTOs + `@erp/shared` enums. No fabrication. |
| 4 | Routing | Method, Path, Body/Query, status codes (201 create, 202 enqueue, 200 read), main errors |
| 5 | Database / Index | Prisma model snippet + `@@index` + special migrations |
| 6 | Error catalog | HTTP code → message → trigger, verbatim from `ApiError(...)` |
| 7 | Testing | Test location, suite names, `bun test <path>` command |
| 8 | Add-feature checklist | Schema, TDD, index/migration, doc update, `rtk tsc --noEmit`, run tests |
| 9 | Cross-references | Links to global docs + related modules |

### Per-scope `frontend-integration.md` — BE→FE contract

Include: the shared Zod schema location (`@erp/shared/<path>/[feature].schema`) + field table (no FE mirror to restate — both sides import it); enums from `@erp/shared`; endpoint table with status codes matching controller; **full service code** (exported functions, not class); **5 hooks full code** (READ/WRITE/ACTION/TableState/QueryWrapper) with queryKey + invalidation; Mermaid CRUD flows; BE edge cases (debounce, trash mode, FK pre-check, import wizard).

**Exclude:** React/JSX components → `frontend-dev-flow`; FE tests → `frontend-testing`; styling → `frontend-ui-design`. Global conventions → link, don't duplicate.

## §C. Integration-Ready Gate (DoD)

An endpoint is not ready for frontend until ALL are met:

1. **Documented** — request + response schema in `frontend-integration.md` (verbatim BE Zod + FE mirror)
2. **Single source** — BE and FE import the same `@erp/shared/<path>/[feature].schema`. There is no mirror to diff (drift is impossible by construction).
3. **Parse test passes** — a real BE response passes `@erp/shared` `ResponseSchema.safeParse()` in `bun test` (validates the shared schema against actual serialized output)
4. **Postman entry** — scope folder + endpoint items in the collection
5. *(Optional)* FE mock — if FE must run before BE: mock with same schema shape

## Sources — Read Before Writing

Never fabricate. Unknown field → write `TBD <!-- verify -->`.

| Source | For |
|---|---|
| `packages/shared/src/<path>/*.schema.ts` (source; BE `apps/api/.../*.schema.ts` re-exports) | Verbatim Zod → §B #3 |
| `*.service.ts` | Business logic, error catalog, limits → #6 |
| `*.controller.ts` | Status codes from `ApiResponse.sendSuccess(c, data, <code>)` → #4 |
| `*.route.ts` | Endpoint list + middleware → #4 |
| `apps/api/prisma/schema.prisma` | Fields, indexes, relations, enums → #5 |
| `apps/web/src/features/<module>/**` | Diff FE schema vs BE → §C #2 |

## Postman Rules

Single file: `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (v2.1). Structure: root → Module folder → Scope folder → endpoint items. Variables: `base_url`, `access_token`, `refresh_token` (auto-set by Tests script in Login/Refresh). Header: `Authorization: Bearer {{access_token}}`, no CSRF. **Upsert by folder name — never rewrite root** (other scopes would be lost). Validate JSON after edit.

## Common Mistakes

| Mistake | Fix |
|---|---|
| DTO fields fabricated without reading `.schema.ts` | Read schema first — it is the single source of truth |
| Schema section has TS interface, no Zod chain | Verbatim Zod block + field table + `z.input`/`z.infer` |
| All status codes assumed 200 | Read controller: 201 create, 202 enqueue, 200 read |
| Missing endpoints in routing table | Grep `\.(get\|post\|put\|patch\|delete)\(` in `*.route.ts` |
| Global conventions duplicated per scope | Write once in `CONVENTIONS.md`; per-scope links only |
| FE doc includes React components or tests | Out of scope — remove; delegate to `frontend-dev-flow`/`frontend-testing` |
| FE re-declaring a schema instead of importing `@erp/shared` | Import the shared schema directly; there is no mirror to diff |
| Postman root rewritten (other scopes lost) | Upsert per folder, never replace root `item` array |

## Cross-references

- `superpowers:brainstorming` — Step 0 partner (design before contract)
- `backend-dev-flow`, `backend-schema-dto`, `backend-controller-routes` — BE implementation after contract
- `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks` — FE implementation mirroring contract
- `backend-export-csv` — round-trip contract test pattern (§C #3 reference)
