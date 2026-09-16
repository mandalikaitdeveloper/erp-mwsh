# Master FG/RM Core Sidebar Design

## Context

The sidebar currently places the Finished Good and Raw Material master lists
under `Modules > Inventory`. The Core group already contains foundational
master entry points such as `Gudang` and `Toko / Outlet`. Users need the FG and
RM master lists to be directly alongside those Core entries.

## Decision

Move only the two master list leaf items into the `Core` sidebar group:

```text
Core
├── Dashboard
├── Gudang
├── Toko / Outlet
├── Daftar Produk FG
└── Daftar RM
```

Keep inventory operations under `Modules > Inventory`:

```text
Inventory
├── Produk Jadi (FG)
│   ├── Stok FG
│   ├── Summary Stok FG
│   └── Import Stok FG
├── Bahan Baku (RM)
│   ├── Stok RM
│   ├── Summary Stok RM
│   └── Import Stok RM
└── Issuance
```

The moved items keep their existing URLs, icons, and permission gates:

| Item | URL | Permission |
| --- | --- | --- |
| Daftar Produk FG | `/inventory/fg` | `inventory:fg:read` |
| Daftar RM | `/inventory/rm` | `inventory:rm:read` |

The `Inventory` group remains gated by the union of its operational inventory
permissions. A user with only `inventory:fg:read` or `inventory:rm:read` can see
the corresponding Core item without needing the Inventory group to render.

## Scope

- Modify the static sidebar configuration in `apps/web/src/components/layout/sidebar.config.ts`.
- Update sidebar permission and structure tests that assert the current tree.
- Preserve all route paths, permission keys, and inventory operational menus.
- Do not change backend behavior, route files, or feature page components.

## Acceptance criteria

1. Super-admin sees both master items directly in `Core`.
2. An FG reader sees `Daftar Produk FG` in `Core` and does not see `Daftar RM`.
3. An RM reader sees `Daftar RM` in `Core` and does not see `Daftar Produk FG`.
4. Inventory stock, import, and issuance permissions continue to filter their own menus.
5. Active path detection continues to mark `/inventory/fg` and `/inventory/rm` correctly.
6. Sidebar tests and frontend typecheck pass.
