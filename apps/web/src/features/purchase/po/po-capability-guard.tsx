import { redirect } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import type { jotaiStore } from "@/lib/store";
import {
    missingPurchaseCapabilityPermissions,
    type PurchaseCapability,
} from "@erp/shared/rbac/purchase-capabilities";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { PERMISSIONS } from "@/shared/permissions";
import { PurchaseOrderRoutePending } from "./components/po-route-boundary";

export type PurchaseOrderCapabilityAuthSnapshot = {
    permissions: readonly string[];
    isSuperAdmin: boolean;
};

export function purchaseOrderCapabilityAuth(store: typeof jotaiStore): PurchaseOrderCapabilityAuthSnapshot | null {
    const user = store.get(currentUserAtom);
    return user ? { permissions: user.permissions ?? [], isSuperAdmin: store.get(isSuperAdminAtom) } : null;
}

export type PurchaseOrderCapabilityResolution =
    | { status: "pending" }
    | { status: "allowed"; missing: [] }
    | { status: "denied"; missing: ReturnType<typeof missingPurchaseCapabilityPermissions> };

export function resolvePurchaseOrderCapability(
    category: PurchaseOrderCategoryDTO,
    capability: PurchaseCapability,
    auth: PurchaseOrderCapabilityAuthSnapshot | null,
): PurchaseOrderCapabilityResolution {
    if (!auth) return { status: "pending" };
    const missing = missingPurchaseCapabilityPermissions(category, capability, auth.permissions, auth.isSuperAdmin);
    return missing.length === 0 ? { status: "allowed", missing: [] } : { status: "denied", missing };
}

const CATEGORY_PRIORITY = ["FRAGRANCE", "IMPORT", "LOCAL"] as const satisfies readonly PurchaseOrderCategoryDTO[];
const categoryReadPermissions = {
    FRAGRANCE: PERMISSIONS.purchase.fragranceRead,
    IMPORT: PERMISSIONS.purchase.importRead,
    LOCAL: PERMISSIONS.purchase.localRead,
} satisfies Record<PurchaseOrderCategoryDTO, string>;

export function firstReadablePurchaseOrderCategory(
    auth: PurchaseOrderCapabilityAuthSnapshot,
): PurchaseOrderCategoryDTO | null {
    if (auth.isSuperAdmin) return CATEGORY_PRIORITY[0];
    return CATEGORY_PRIORITY.find((category) =>
        resolvePurchaseOrderCapability(category, "read", auth).status === "allowed",
    ) ?? null;
}

export function firstDraftPurchaseOrderCategory(
    auth: PurchaseOrderCapabilityAuthSnapshot,
): PurchaseOrderCategoryDTO | null {
    if (auth.isSuperAdmin) return CATEGORY_PRIORITY[0];
    return CATEGORY_PRIORITY.find((category) =>
        resolvePurchaseOrderCapability(category, "draft", auth).status === "allowed",
    ) ?? null;
}

/** Route guard used after the application shell has bootstrapped the session. */
export function requirePurchaseOrderCapability(
    store: typeof jotaiStore,
    category: PurchaseOrderCategoryDTO,
    capability: PurchaseCapability,
): boolean {
    const auth = purchaseOrderCapabilityAuth(store);
    if (!auth) return false;
    const result = resolvePurchaseOrderCapability(category, capability, auth);
    if (result.status === "denied") {
        throw new ApiClientError(403, `Permission required: ${result.missing.join(", ")}`);
    }
    return result.status === "allowed";
}

export function requireAnyPurchaseOrderCapability(
    store: typeof jotaiStore,
    capability: PurchaseCapability,
): boolean {
    const auth = purchaseOrderCapabilityAuth(store);
    if (!auth) return false;
    if (CATEGORY_PRIORITY.some((category) =>
        resolvePurchaseOrderCapability(category, capability, auth).status === "allowed",
    )) return true;

    const firstHeldCategory = CATEGORY_PRIORITY.find((category) =>
        auth.isSuperAdmin || auth.permissions.includes(categoryReadPermissions[category]),
    ) ?? CATEGORY_PRIORITY[0];
    const missing = missingPurchaseCapabilityPermissions(firstHeldCategory, capability, auth.permissions, auth.isSuperAdmin);
    throw new ApiClientError(403, `Permission required: ${missing.join(", ")}`);
}

/**
 * Guard of the manual draft route. A category in the URL needs its draft capability. Without one, go to the first
 * category the user can draft in, and refuse (403) a user who can draft in none.
 */
export function requireManualDraftCategory(
    store: typeof jotaiStore,
    search: { category?: PurchaseOrderCategoryDTO | undefined; step?: string | undefined },
): void {
    if (search.category) {
        requirePurchaseOrderCapability(store, search.category, "draft");
        return;
    }
    const auth = purchaseOrderCapabilityAuth(store);
    if (!auth) return;
    const first = firstDraftPurchaseOrderCategory(auth);
    if (first === null) throw new ApiClientError(403, "Permission required: draft capability of a Purchase category");
    throw redirect({ to: "/purchase/po/new", search: { ...search, category: first } });
}

/**
 * Guard of the main PO list. A category in the URL needs its read capability. Without one, go to the first readable
 * category: the list never shows several categories at once (user decision 2026-12-02, no "Semua kategori").
 */
export function requirePurchaseOrderListCategory(
    store: typeof jotaiStore,
    search: { category?: PurchaseOrderCategoryDTO | undefined },
): void {
    if (!requireAnyPurchaseOrderCapability(store, "read")) return;
    if (search.category) {
        requirePurchaseOrderCapability(store, search.category, "read");
        return;
    }
    const user = store.get(currentUserAtom);
    if (!user) return;
    const first = firstReadablePurchaseOrderCategory({ permissions: user.permissions ?? [], isSuperAdmin: store.get(isSuperAdminAtom) });
    if (first === null) return;
    throw redirect({ to: "/purchase/po", search: { ...search, category: first } });
}

/** Fail closed during auth bootstrap and never mount protected lookup children before permission checks pass. */
export function usePurchaseOrderCapability(category: PurchaseOrderCategoryDTO, capability: PurchaseCapability): PurchaseOrderCapabilityResolution {
    const user = useAtomValue(currentUserAtom);
    const isSuperAdmin = useAtomValue(isSuperAdminAtom);
    return resolvePurchaseOrderCapability(category, capability, user ? { permissions: user.permissions ?? [], isSuperAdmin } : null);
}

export function PurchaseOrderCapabilityGuard({
    category,
    capability,
    children,
}: {
    category: PurchaseOrderCategoryDTO;
    capability: PurchaseCapability;
    children: ReactNode;
}) {
    const result = usePurchaseOrderCapability(category, capability);

    if (result.status === "pending") return <PurchaseOrderRoutePending />;
    if (result.status === "denied") {
        throw new ApiClientError(403, `Permission required: ${result.missing.join(", ")}`);
    }
    return children;
}

export function PurchaseOrderAuthReadyGuard({ children }: { children: ReactNode }) {
    const user = useAtomValue(currentUserAtom);
    if (!user) return <PurchaseOrderRoutePending />;
    return children;
}
