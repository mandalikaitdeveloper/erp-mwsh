# <Module name> — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/<module>/`. Routes:
`apps/web/src/app/(application)/<module>/`. UIT document: `docs/testing/<scope>-fe-uit.md`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/<module>/<feature>` (`app/(application)/<module>/<feature>/index.tsx`) | List | `<module>:<feature>:read` | archive (`<module>:<feature>:delete`) | planned |
| `/<module>/<feature>/$slug` | Detail | `<module>:<feature>:read` | approve (`<module>:<feature>:approve`) | planned |

## Wireframes

One block per screen or dialog: layout and labels only (`design-board/references/wireframe.md`).

### List `/<module>/<feature>`

```wireframe
Sidebar @sidebar | <Module name> @primary
Search | Status | + Tambah @primary
Table @table
< 1 2 3 > @muted
```

## List loading mode (user decision, FD04)

Ask the user for every list screen: "Mode daftar untuk <screen>? 1 = paginasi (default),
2 = infinite scroll, 3 = infinite scroll + virtualisasi". Never pick silently.

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| list | paged | 20 | – | 30 s | <date, by user> |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `search` | search input | empty |
| `status` | select | all |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| create | names only, for example `supplier_id`, `items` | 409 → field, 422 → fields | planned |

## States

Loading, empty, error, and no-permission states for each screen. Note any state that differs
from the standard in `docs/DESIGN.md`.
