# Master / User Thin Selector — Documentation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Document the BE→FE contract for a thin master-data user selector (`GET /api/app/master/users` → `{id,email,first_name,last_name}`) and update every impacted doc so consumers select users from it instead of the heavy `/api/app/users`.

**Architecture:** Docs/contract only — no application code this cycle. Add a new `master/user` sub-module scope (BE README + FE integration) mirroring the `master/exchange-rate` pattern, add the missing `master` module-level index + thin FE doc, then update consumer docs (RBAC position-assign, `user` module boundary) and the Postman collection. Backend/frontend implementation is a separate later cycle driven by `backend-dev-flow`.

**Tech Stack:** Markdown docs under `docs/application/`, Mermaid diagrams, Zod schema blocks (verbatim from spec), Postman collection v2.1 JSON. Verification via `node`/`bun` (JSON parse), `wc -l` (line caps), `test -f`/`grep` (cross-links).

## Global Constraints

Carried verbatim from spec `docs/superpowers/specs/2026-06-19-master-user-thin-selector-design.md` and `module-documentation` SOP. Every task implicitly includes these:

- **Contract is locked** — endpoint `GET /api/app/master/users`; middleware `authenticate → requireActive → requirePerm('master:user:read')`; response thin `{ id, email, first_name, last_name }`; list `{ items, total, page, take }`; entity named `MasterUser` (`QueryMasterUserSchema`/`DTO`, `ResponseMasterUserSchema`/`DTO`). No `Request*`/`Param*` schema (read-only, no `:id`).
- **Filter** — `account.deleted_at IS NULL AND account.status = 'ACTIVE' AND position.is_system = false AND position.slug != 'developer'`.
- **Zod blocks verbatim** — copy schema from spec §5.2 exactly; karangan field = bug.
- **Status code** — routing tables show `200` (read), not default. Errors: 401, 403, 422.
- **No new migration** — reuses existing indexes; doc states this explicitly and names the columns.
- **Module-level FE doc ≤200 lines** — no Zod/service/hook full code at module level (only per-scope).
- **Read-only scope** — per-scope FE doc writes `N/A (read-only)` explicitly for WRITE/ACTION hooks; service exposes `list()` only.
- **Postman = upsert, not rewrite** — find `Master` folder by name, add/replace `User` sub-folder + `List` item; never rewrite collection root; validate JSON after edit.
- **Prose** — Indonesian technical; terms (DTO, Zod, middleware, queryKey) stay English. Paths relative from `api/` (repo root = this dir).
- **No CSRF** — auth is PASETO Bearer + 401-refresh; `Authorization: Bearer {{access_token}}`.

---

## File Structure

| File | New/Mod | Responsibility |
|---|---|---|
| `docs/application/master/README.md` | NEW | Master module index: sub-module table + conventions + cross-links. |
| `docs/application/master/frontend-integration.md` | NEW | Module-level thin FE doc (≤200 lines): path mirror, queryKey convention, per-scope index. |
| `docs/application/master/user/README.md` | NEW | BE scope contract §0–9 for the thin selector. |
| `docs/application/master/user/frontend-integration.md` | NEW | BE→FE contract: schema mirror, service `list()`, queries, READ+TableState hooks, flow. |
| `docs/application/rbac/frontend-integration.md` | MOD | Convention note: user-picker → `master/user`, not `/api/app/users`. |
| `docs/application/rbac/position/README.md` | MOD | Assign-position sources thin `master/user` list. |
| `docs/application/rbac/position/frontend-integration.md` | MOD | FE cross-link to `master/user` selector for assign. |
| `docs/application/user/README.md` | MOD | Boundary: `/api/app/users` admin-only heavy list, not for form select. |
| `docs/application/user/frontend-integration.md` | MOD | Same boundary note + cross-link. |
| `docs/postman/erp-mandalika.postman_collection.json` | MOD | Upsert `Master/User/List` item. |

Reference patterns to copy from (read before writing): `docs/application/master/exchange-rate/README.md` (master scope README shape), `docs/application/rbac/frontend-integration.md` (module-level thin FE doc shape), `docs/application/user/frontend-integration.md` (per-scope FE doc shape — but trim to read-only).

---

### Task 1: Master module index scaffolding

Create the two missing module-level files so the `master` module has an index + thin FE doc before the `user` scope is added. Mirrors the RBAC module-level pattern.

**Files:**
- Create: `docs/application/master/README.md`
- Create: `docs/application/master/frontend-integration.md`
- Reference: `docs/application/rbac/README.md`, `docs/application/rbac/frontend-integration.md` (shape), `docs/application/master/exchange-rate/README.md` (existing scope to list)

**Interfaces:**
- Consumes: nothing (first task).
- Produces: module index tables that Tasks 2–3 link into (`master/user` rows), and the per-scope index that Task 6 flips to `✅`/Postman-ready.

- [ ] **Step 1: Read the reference docs**

Read `docs/application/rbac/README.md` and `docs/application/rbac/frontend-integration.md` for the module-index + thin-FE-doc shape. Read `docs/application/master/exchange-rate/README.md` to copy the exchange-rate row accurately.

- [ ] **Step 2: Write `docs/application/master/README.md`**

Module index. Must contain:
- Title `# Master Module` + 1–2 sentence description (master data = thin reference lists for form accessibility + scheduled external data).
- Base path `/api/app/master`, source `src/modules/application/master/`, aggregator `master.route.ts`.
- Sub-module table:

```markdown
| Sub | Mount path | Source | Status | Dok |
| :-- | :--------- | :----- | :----- | :-- |
| Exchange Rate | `/api/app/master/exchange-rates` | `src/modules/application/master/exchange-rate` | ✅ Done | [exchange-rate/README.md](./exchange-rate/README.md) |
| User | `/api/app/master/users` | `src/modules/application/master/user` | 🚧 Contract (docs only) | [user/README.md](./user/README.md) |
```
- Module conventions block: layer SOP (schema→service→controller→routes), thin read-only selectors, perm-gated access, soft-delete aware.
- Cross-links: `frontend-integration.md`, `docs/CONVENTIONS.md`, Postman folder `Master`.

- [ ] **Step 3: Write `docs/application/master/frontend-integration.md` (≤200 lines)**

Module-level thin FE doc (mirror `rbac/frontend-integration.md`). Must contain:
- Header: backend base `/api/app/master`, FE feature `app/src/features/master/`, FE route `app/src/app/(application)/master/`, status note.
- §1 Path mirror table (Module / Scope `<a>` rows, backend ↔ frontend).
- §2 Module conventions: `apiFetch` Bearer (no CSRF), queryOptions factory, **queryKey naming `["master.<scope>", params]`**, hook 5-split rule, design tokens (link global), thin-client.
- §3 Per-scope FE index table:

```markdown
| Scope | BE README | FE Integration | Status FE |
| :---- | :-------- | :------------- | :-------- |
| `exchange-rate` | [./exchange-rate/README.md](./exchange-rate/README.md) | [./exchange-rate/frontend-integration.md](./exchange-rate/frontend-integration.md) | ✅ Ready |
| `user` | [./user/README.md](./user/README.md) | [./user/frontend-integration.md](./user/frontend-integration.md) | 🚧 TBD |
```
- §4 Cross-links.
- NO Zod/service/hook full code (those live per-scope).

- [ ] **Step 4: Verify line cap + link targets**

Run:
```bash
wc -l docs/application/master/frontend-integration.md
test -f docs/application/master/exchange-rate/README.md && echo "exchange-rate link ok"
```
Expected: `frontend-integration.md` ≤ 200 lines; `exchange-rate link ok`. (The `user/` links resolve after Tasks 2–3 — acceptable forward refs within the same cycle.)

- [ ] **Step 5: Commit**

```bash
rtk git add docs/application/master/README.md docs/application/master/frontend-integration.md
rtk git commit -m "docs(master): add module index + module-level FE doc"
```

---

### Task 2: Master/User BE scope README

The backend contract document — source of truth for the Zod schema, routing, filter, and error catalog. Copies Zod verbatim from spec §5.2.

**Files:**
- Create: `docs/application/master/user/README.md`
- Reference: spec §5–§8, `docs/application/master/exchange-rate/README.md` (scope README shape), `docs/application/user/README.md` (Account/User/Position model snippet to reuse)

**Interfaces:**
- Consumes: module index row from Task 1.
- Produces: the canonical `QueryMasterUserSchema` / `ResponseMasterUserSchema` blocks + endpoint table that Task 3 (FE doc) mirrors and Task 4–5 cross-link to.

- [ ] **Step 1: Read spec §5–§8 and the reference README**

Read `docs/superpowers/specs/2026-06-19-master-user-thin-selector-design.md` §5 (contract), §6 (service/index), §7 (errors), §8 (testing). Read `docs/application/master/exchange-rate/README.md` for section ordering.

- [ ] **Step 2: Write the scope README §0–§9**

`docs/application/master/user/README.md` with sections in fixed order:

- **§0 Meta** — base path `/api/app/master/users`; source `src/modules/application/master/user/` (planned); tests `src/test/master/user/` (planned); Prisma models `Account`, `User`, `Position`; middleware `authenticate → requireActive → requirePerm('master:user:read')`; 1-line description; note **status: contract only, BE not yet implemented**.
- **§1 Scope & Fitur** — table: `List & search users (selector) | GET | /api/app/master/users`. Out of scope: mutations (→ `user` module), self-service (→ `me`), hydration-by-id/status override (YAGNI).
- **§2 Arsitektur & Flow** — layer map (route→controller→service→prisma) + Mermaid `List flow` (FE → controller → service → `Account ⋈ User ⋈ Position` → thin DTO → 200).
- **§3 DTO / Schema (SSOT)** — paste **verbatim** the `QueryMasterUserSchema` and `ResponseMasterUserSchema` blocks from spec §5.2 (do not retype/alter). Field table per spec §5.3. Note `MasterUser` naming rationale (collision-avoidance vs heavy `user`). State: no `Request*`/`Param*` (read-only, no `:id`); list = `Array<ResponseMasterUserDTO>` at consumer.
- **§4 Routing** — table: `GET | / | QueryMasterUserDTO | — | { items, total, page, take } (200) | 401, 403, 422`. Middleware row. Response wrapper `{ status, data }`.
- **§5 Database / Index** — Account/User/Position snippet (copy from `docs/application/user/README.md` §5). Name the columns used in `where`/`orderBy`/join (§ spec 6.1). State **no new migration** — existing indexes (`Account [email,status]`, `[position_id]`, `[deleted_at]`; `User [first_name]`, `[first_name,last_name]`; `Position.slug @unique`) cover it.
- **§6 Error Catalog** — table per spec §7: 401 `UNAUTHORIZED`, 403 `FORBIDDEN` (missing `master:user:read`), 422 `VALIDATION_ERROR`.
- **§7 Testing** — per spec §8: service unit `src/test/master/user/service.test.ts` (filter ACTIVE/non-restricted, search name/email, paginate, total); route integration `src/test/master/user/route.test.ts` (200 thin shape, 401, 403, 422). Command `rtk bun test src/test/master/user/`.
- **§8 Checklist menambah fitur** — schema/TDD/index/doc/`rtk tsc --noEmit`/run test.
- **§9 Referensi Silang** — `docs/CONVENTIONS.md`, `docs/ERROR_HANDLING.md`, `docs/AUTH.md`, `docs/application/user/README.md` (heavy boundary), `docs/application/rbac/position/README.md` (consumer), `frontend-integration.md`.

- [ ] **Step 3: Verify Zod blocks match spec verbatim + sections present**

Run:
```bash
grep -c "ResponseMasterUserSchema\|QueryMasterUserSchema" docs/application/master/user/README.md
grep -n "no new migration\|tidak ada migration\|Tidak ada migration" docs/application/master/user/README.md
grep -n "^## " docs/application/master/user/README.md | wc -l
```
Expected: both schema names present; a no-migration statement found; ≥10 `##` sections (§0–§9). Manually confirm the pasted Zod equals spec §5.2 (no extra/renamed fields; `last_name` `.nullable()`; `take` `.max(100)`).

- [ ] **Step 4: Commit**

```bash
rtk git add docs/application/master/user/README.md
rtk git commit -m "docs(master): add user thin-selector BE scope contract"
```

---

### Task 3: Master/User frontend-integration.md

The BE→FE contract: schema mirror, service (read-only `list()`), queryOptions factory + loader, READ + TableState hooks (WRITE/ACTION explicitly N/A), select flow Mermaid.

**Files:**
- Create: `docs/application/master/user/frontend-integration.md`
- Reference: `docs/application/user/frontend-integration.md` (per-scope FE doc shape — trim to read-only), Task 2 README (schema source)

**Interfaces:**
- Consumes: `QueryMasterUserSchema`/`ResponseMasterUserSchema` + endpoint table from Task 2.
- Produces: FE feature path `app/src/features/master/user/` contract (service `list`, `masterUserQueries.list`, `useMasterUser`, `useMasterUserTableState`) referenced by consumer docs in Tasks 4–5.

- [ ] **Step 1: Read the reference FE doc**

Read `docs/application/user/frontend-integration.md` for structure (header, schema BE verbatim, FE mirror, endpoint table, service code, queries, hooks, flow, edge cases, cross-link). Note what to DROP for read-only: create/update/action service fns, WRITE/ACTION hooks, mutation flows.

- [ ] **Step 2: Write the FE integration doc**

`docs/application/master/user/frontend-integration.md`:
- Header — backend path `api/src/modules/application/master/user/`, FE feature `app/src/features/master/user/`, endpoint base `/api/app/master/users`, **Status FE: 🚧 TBD**; dependency links (CONVENTIONS, BE README, AUTH).
- §1 Schema BE (verbatim) — paste `QueryMasterUserSchema` + `ResponseMasterUserSchema` from Task 2 + field table.
- §2 FE Schema Mirror — `app/src/features/master/user/user.schema.ts` (🚧 TBD): same two schemas, `z.input` for Query DTO, `z.infer` for Response DTO. State **Diff vs BE: empty**.
- §3 Routing — endpoint table: `GET / | QueryMasterUserDTO | { items: Array<ResponseMasterUserDTO>, total, page, take } (200) | 401,403,422`. Header `Authorization: Bearer` (no CSRF).
- §4 Service — FULL CODE, `list()` only:

```ts
import { apiFetch } from "@/lib/api";
import type { QueryMasterUserDTO, ResponseMasterUserDTO } from "./user.schema";

const BASE = "/master/users";

export const list = (
  params: QueryMasterUserDTO,
): Promise<{ items: Array<ResponseMasterUserDTO>; total: number; page: number; take: number }> =>
  apiFetch(BASE, { searchParams: params });
```
State explicitly: **WRITE/ACTION = N/A (read-only selector)** — no create/update/delete service fns.

- §5 queryOptions factory + route loader:

```ts
import { queryOptions } from "@tanstack/react-query";
import * as masterUserService from "./user.service";
import type { QueryMasterUserDTO } from "./user.schema";

export const masterUserQueries = {
  list: (params: QueryMasterUserDTO) =>
    queryOptions({
      queryKey: ["master.user", params],
      queryFn: () => masterUserService.list(params),
    }),
};
```
Note: selector is usually loaded on-demand inside a combobox (no route loader needed) — loader shown only if a page lists users.

- §6 Hooks — READ + TableState only; WRITE/ACTION/Query-wrapper marked N/A:

```ts
// READ
export function useMasterUser(params: QueryMasterUserDTO) {
  const q = useQuery(masterUserQueries.list(params));
  return { users: q.data?.items ?? [], total: q.data?.total ?? 0, isLoading: q.isLoading, isError: q.isError, isFetching: q.isFetching };
}

// TableState — debounced search via TanStack Router (for a selector: local debounce + params)
export function useMasterUserSelect() {
  const [searchInput, setSearchInput] = useState("");
  const debounced = useDebounce(searchInput, 500);
  const params = useMemo<QueryMasterUserDTO>(() => ({ search: debounced || undefined, page: 1, take: 20 }), [debounced]);
  const { users, isLoading } = useMasterUser(params);
  return { search: searchInput, setSearch: setSearchInput, options: users, isLoading };
}
```
State: **WRITE (useForm) = N/A; ACTION = N/A; Query-wrapper = N/A** (read-only).

- §7 Mermaid — select flow (combobox typeahead → `useMasterUserSelect` → service.list → BE → thin options).
- §8 Edge cases — debounce 500ms; empty `search` returns first page (paginate); restricted/non-active users never appear (BE filter); `last_name` nullable → label = `first_name + (last_name ?? "")`; permission 403 → caller shows "tidak punya akses memilih user".
- §9 Cross-link — BE README, CONVENTIONS, AUTH, consumers (rbac position).

- [ ] **Step 3: Verify read-only markers + mirror claim**

Run:
```bash
grep -n "N/A (read-only)\|read-only" docs/application/master/user/frontend-integration.md
grep -n "Diff vs BE: empty\|diff vs BE = empty" docs/application/master/user/frontend-integration.md
grep -c "useMasterUser\|masterUserQueries\|master.user" docs/application/master/user/frontend-integration.md
```
Expected: read-only markers present; diff-empty statement present; hook/query/queryKey names present. Manually confirm no create/update/delete service fns and no useForm/useAction hooks leaked in.

- [ ] **Step 4: Commit**

```bash
rtk git add docs/application/master/user/frontend-integration.md
rtk git commit -m "docs(master): add user thin-selector FE integration contract"
```

---

### Task 4: RBAC consumer doc updates

Point the RBAC position-assign user-picker at the `master/user` selector instead of the heavy `/api/app/users`. Update three RBAC docs.

**Files:**
- Modify: `docs/application/rbac/frontend-integration.md`
- Modify: `docs/application/rbac/position/README.md`
- Modify: `docs/application/rbac/position/frontend-integration.md`
- Reference: `src/modules/application/rbac/position/position.controller.ts:71` (assign handler), Task 2 README

**Interfaces:**
- Consumes: `GET /api/app/master/users` contract (Task 2) + `useMasterUserSelect` (Task 3).
- Produces: nothing downstream (leaf updates).

- [ ] **Step 1: Locate insertion points**

Run:
```bash
grep -n "assign\|Assign\|account\|user-picker\|select" docs/application/rbac/position/README.md
grep -n "## \|Konvensi" docs/application/rbac/frontend-integration.md
```
Read the surrounding context so notes land in the right section (RBAC FE → §2 conventions; position README → near assign/§ scope).

- [ ] **Step 2: Add convention note to `rbac/frontend-integration.md` §2**

Append a bullet under module conventions:
> **User-picker (assign position):** untuk memilih user (mis. assign position ke account), gunakan **master/user selector** (`GET /api/app/master/users`, hook `useMasterUserSelect`) — **JANGAN** `GET /api/app/users` (heavy + `requireSystem`-only). Lihat [master/user FE](../master/user/frontend-integration.md).

- [ ] **Step 3: Add note to `rbac/position/README.md`**

Near the assign/scope section, add:
> **Assign position ke account** — handler `assignPositionToAccount` (`position.controller.ts:71`, route belum di-wire). UI memilih account/user lewat **thin master/user selector** (`GET /api/app/master/users`), bukan list user admin. Kontrak: [master/user README](../../master/user/README.md).

- [ ] **Step 4: Add cross-link to `rbac/position/frontend-integration.md`**

In the cross-link / edge-cases section, add:
> User-picker untuk assign → `master/user` selector ([FE](../../master/user/frontend-integration.md)). Hindari heavy `/api/app/users`.

- [ ] **Step 5: Verify links resolve**

Run:
```bash
test -f docs/application/master/user/frontend-integration.md && echo "fe ok"
test -f docs/application/master/user/README.md && echo "readme ok"
grep -rn "master/user" docs/application/rbac | wc -l
```
Expected: `fe ok`, `readme ok`, ≥3 references added.

- [ ] **Step 6: Commit**

```bash
rtk git add docs/application/rbac/frontend-integration.md docs/application/rbac/position/README.md docs/application/rbac/position/frontend-integration.md
rtk git commit -m "docs(rbac): point position-assign user-picker at master/user selector"
```

---

### Task 5: User module boundary doc updates

Clarify that `/api/app/users` is the admin-only heavy list (not for generic form selection) and point form-select use to `master/user`.

**Files:**
- Modify: `docs/application/user/README.md`
- Modify: `docs/application/user/frontend-integration.md`
- Reference: Task 2 README

**Interfaces:**
- Consumes: `master/user` contract (Task 2).
- Produces: nothing downstream (leaf updates).

- [ ] **Step 1: Locate insertion points**

Run:
```bash
grep -n "Out of scope\|requireSystem\|## 1\|Base path" docs/application/user/README.md
grep -n "## 8\|Edge Cases\|Cross-link\|## 9" docs/application/user/frontend-integration.md
```

- [ ] **Step 2: Add boundary note to `user/README.md`**

Under the intro/auth-guard or "Out of scope" block, add:
> **Bukan untuk form selector.** `GET /api/app/users` adalah list admin **berat** (`requireSystem` — developer/`is_system` only, payload penuh position+profile). Untuk memilih user di form mana pun, gunakan **thin master/user selector** (`GET /api/app/master/users`, perm `master:user:read`). Lihat [master/user](../master/user/README.md).

- [ ] **Step 3: Add boundary note to `user/frontend-integration.md`**

In §8 Edge Cases (or a new "Boundary" note near the top), add:
> **Selector vs admin list:** modul ini = manajemen admin (berat, `requireSystem`). User-picker generik → [master/user selector](../master/user/frontend-integration.md) (`useMasterUserSelect`). Jangan pakai `userQueries.list` untuk dropdown.

- [ ] **Step 4: Verify**

Run:
```bash
grep -rn "master/user\|master/users" docs/application/user | wc -l
test -f docs/application/master/user/README.md && echo "ok"
```
Expected: ≥2 references; `ok`.

- [ ] **Step 5: Commit**

```bash
rtk git add docs/application/user/README.md docs/application/user/frontend-integration.md
rtk git commit -m "docs(user): mark /api/app/users admin-only, route selector to master/user"
```

---

### Task 6: Postman upsert + master index finalize

Add the `Master/User/List` request to the Postman collection (upsert, validate JSON), and confirm the master module index per-scope status is coherent.

**Files:**
- Modify: `docs/postman/erp-mandalika.postman_collection.json`
- Possibly Modify: `docs/application/master/README.md` (status cell, if adjusting)
- Reference: existing `Master` / `Exchange Rate` folder in the collection (copy item shape)

**Interfaces:**
- Consumes: endpoint contract from Task 2.
- Produces: Postman `List` item under `Master/User`.

- [ ] **Step 1: Inspect current collection structure**

Run:
```bash
node -e "const c=require('./docs/postman/erp-mandalika.postman_collection.json'); const f=c.item.find(i=>i.name==='Master'); console.log(f? JSON.stringify(f.item.map(s=>s.name)) : 'NO Master folder');"
```
Expected: prints the Master sub-folders (e.g. `["Exchange Rate"]`) or `NO Master folder`. Note whether `Master` exists (upsert) or must be created.

- [ ] **Step 2: Add the `User` sub-folder + `List` item (upsert)**

Within the `Master` folder's `item` array, add (do NOT rewrite root or other folders):

```json
{
  "name": "User",
  "item": [
    {
      "name": "List",
      "request": {
        "method": "GET",
        "header": [
          { "key": "Authorization", "value": "Bearer {{access_token}}" }
        ],
        "url": {
          "raw": "{{base_url}}/api/app/master/users?search=",
          "host": ["{{base_url}}"],
          "path": ["api", "app", "master", "users"],
          "query": [{ "key": "search", "value": "" }]
        }
      }
    }
  ]
}
```
If `Master` folder is absent, create it with this `User` sub-folder inside `c.item`.

- [ ] **Step 3: Validate JSON**

Run:
```bash
node -e "JSON.parse(require('fs').readFileSync('docs/postman/erp-mandalika.postman_collection.json','utf8')); console.log('valid')"
node -e "const c=require('./docs/postman/erp-mandalika.postman_collection.json'); const f=c.item.find(i=>i.name==='Master').item.find(s=>s.name==='User'); console.log(f.item[0].request.url.raw);"
```
Expected: `valid`; prints `{{base_url}}/api/app/master/users?search=`. Confirm no other Master sub-folder was dropped (re-run Step 1 command — Exchange Rate still present).

- [ ] **Step 4: Commit**

```bash
rtk git add docs/postman/erp-mandalika.postman_collection.json docs/application/master/README.md
rtk git commit -m "docs(postman): add Master/User/List request"
```

---

## Self-Review

**1. Spec coverage:**
- Contract (spec §5) → Task 2 §3/§4 + Task 3 §1–§3. ✅
- Service/filter/index (spec §6) → Task 2 §5 + §2 flow. ✅
- Error catalog (spec §7) → Task 2 §6. ✅
- Testing plan (spec §8) → Task 2 §7 (documented; impl deferred). ✅
- Deliverables NEW (spec §9) → Tasks 1–3. ✅
- Deliverables UPDATE (spec §9): rbac → Task 4; user → Task 5; Postman → Task 6. ✅
- SOP Compliance (spec §10) → lives in the spec; plan Global Constraints carry the gate-relevant rules (R004/R005/R006, D1, index, status codes, type safety). ✅
- `master:user:read` in `lib/permissions.ts` (spec §6.2) → documented in Task 2 §0/§5; actual code add deferred to impl cycle (out of scope this cycle, noted). ✅

**2. Placeholder scan:** No "TBD/TODO" as work-deferral inside steps; `🚧 TBD` tags are intentional FE-status markers per `module-documentation` SOP. Every code/Zod block is shown in full. ✅

**3. Type consistency:** `QueryMasterUserDTO` / `ResponseMasterUserDTO` / `MasterUser` schema names, `master.user` queryKey, `useMasterUser` / `useMasterUserSelect` / `masterUserQueries.list` / `list()` used consistently across Tasks 2→3→4→5. Endpoint `/api/app/master/users` and `BASE = "/master/users"` consistent. ✅

Note: This is a documentation cycle, so the TDD red→green loop is replaced by a draft→verify (link/line/JSON/Zod-verbatim)→commit loop per task. No application code or `bun test` suites are produced here; those land in the later `backend-dev-flow` implementation cycle.
