// Permission keys — 1:1 mirror of api-erp-flamboyan/src/lib/permissions.ts
// (`_PERMISSIONS`). BE owns the catalog; the FE never manages permissions (per
// BE: no RBAC admin UI — the FE only consumes keys to gate on).
//
// These typed constants exist so gating code (`<Can>`, route guards, the
// sidebar) references symbols instead of magic strings. The user's *granted*
// keys arrive in the token / `/me` payload and are matched against these.
//
// This is a hand-maintained mirror, so it can drift from BE. The drift guard in
// `src/test/shared/permissions.drift.test.ts` reconciles these keys against the
// BE source and fails the build if a gated key no longer exists upstream.

export const PERMISSIONS = {
    inventory: {
        // ── Active flamboyan FG contract (origin/staging d94278e) ──
        // The inventory domain was reworked: FG now gates on a dedicated
        // inventory:fg:* group, and forecast params (z/lead/dist/safety) are
        // gated separately so they can be hidden from accounts without the key.
        fgRead: "inventory:fg:read",
        fgWrite: "inventory:fg:write",
        fgDelete: "inventory:fg:delete",
        fgForecastRead: "inventory:fg-forecast:read",
        fgForecastWrite: "inventory:fg-forecast:write",

        // ── Active flamboyan RM contract (origin/staging 489b4d0) ──
        // Raw Material gates on a dedicated inventory:rm:* group. `write` covers
        // both create and update; `delete` covers soft-delete, restore, force,
        // and clean (the BE route uses these three keys only).
        rmRead: "inventory:rm:read",
        rmWrite: "inventory:rm:write",
        rmDelete: "inventory:rm:delete",

        // ── ⚠️ LEGACY / PENDING BE REMOVAL ──
        // The generic inventory:* keys were dropped from the flamboyan catalog in
        // the inventory rework (d94278e), but the not-yet-migrated FE (warehouse /
        // outlet, still api-erp-shaped) still gates on them. Retained and
        // quarantined in `permissions.drift.test.ts` (PENDING_BE_REMOVAL); delete
        // once those surfaces are migrated to the new contract.
        view: "inventory:view",
        create: "inventory:create",
        update: "inventory:update",
        delete: "inventory:delete",
        forceDelete: "inventory:force_delete",
    },
    system: {
        divisionManage: "system:division:manage",
        positionManage: "system:position:manage",
        accountAssign: "system:account:assign",
    },
    // ── User Management (/api/app/users, per-route requirePerm sejak 2026-07-15) ──
    // Replaces the old requireSystem gate; `update` covers profile, position,
    // status (suspend/unsuspend), and reset-password.
    user: {
        read: "user:read",
        create: "user:create",
        update: "user:update",
        delete: "user:delete",
    },
    master: {
        exchangeRateRefresh: "master:exchange_rate:refresh",
        userRead: "master:user:read",
    },
    activityLog: {
        read: "activity_log:read",
        clean: "activity_log:clean",
    },
    // ── Suppliers (top-level /api/app/suppliers, flamboyan 489b4d0) ──
    // Lean master CRUD with a trash lifecycle. RM embeds suppliers by slug.
    //
    // The fragrance:* keys (flamboyan 69b3036) gate the Supplier Fragrance
    // sub-module (/api/app/suppliers/fragrance) — the same Supplier table
    // partitioned by `is_fragrance`. Kept as flat keys (not a nested object) so
    // the two-level `LeafValues<LeafValues<>>` flatten below stays valid.
    supplier: {
        read: "supplier:read",
        create: "supplier:create",
        update: "supplier:update",
        delete: "supplier:delete",
        restore: "supplier:restore",
        fragranceRead: "supplier:fragrance:read",
        fragranceCreate: "supplier:fragrance:create",
        fragranceUpdate: "supplier:fragrance:update",
        fragranceDelete: "supplier:fragrance:delete",
        fragranceRestore: "supplier:fragrance:restore",
    },
    // ── Warehouse (top-level /api/app/warehouse, flamboyan 190c124) ──
    // Lean master CRUD (Gudang) with a trash lifecycle, gated on a dedicated
    // top-level warehouse:* group (NOT the legacy inventory:* keys the old
    // api-erp warehouse page used).
    warehouse: {
        read: "warehouse:read",
        create: "warehouse:create",
        update: "warehouse:update",
        delete: "warehouse:delete",
        restore: "warehouse:restore",
    },
    // ── Outlet (top-level /api/app/outlet, flamboyan 496581e) ──
    // Lean master CRUD (Toko / Outlet) with a trash lifecycle and a mandatory
    // FG-warehouse supply route. Gated on a dedicated top-level outlet:* group
    // (NOT the legacy inventory:* keys the old api-erp outlet page used).
    outlet: {
        read: "outlet:read",
        create: "outlet:create",
        update: "outlet:update",
        delete: "outlet:delete",
        restore: "outlet:restore",
    },
} as const;

// Flatten the two-level const into the union of all permission string literals.
// Conditional types distribute over the group union, so this stays correct even
// though each group has disjoint keys.
type LeafValues<T> = T extends Record<string, infer V> ? V : never;
export type PermissionKey = LeafValues<LeafValues<typeof PERMISSIONS>>;

/** Wildcard perm — if a token ever carries it, the user passes every check. */
export const WILDCARD_PERMISSION = "*";

/**
 * Role/position slugs that bypass all permission checks. Both backends seed a
 * `developer` position (`is_system`, full permissions); treat it as super-admin
 * so a dev account can never lock itself out of the admin UI.
 */
export const SUPER_ADMIN_ROLES: readonly string[] = ["developer"];

/** All known permission keys (for dev tooling / completeness checks). */
export function getAllPermissionKeys(): PermissionKey[] {
    return Object.values(PERMISSIONS).flatMap(
        (group) => Object.values(group) as PermissionKey[],
    );
}
