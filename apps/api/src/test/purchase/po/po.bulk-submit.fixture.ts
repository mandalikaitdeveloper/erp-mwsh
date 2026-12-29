import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../types/index.js";
import { completeDraftForGate } from "./po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";

// Fixture of the bulk submit suites (PU1 T28): one buyer actor, drafts of three supplier categories, and the
// scoped cleanup of the bulk claim rows. Test code only.
export const BULK_ACTOR_EMAIL = "bulk-submit@test.local";
/** The policy revision of an environment that never changed the approval setting (approval on by default). */
export const INHERITED_POLICY_REVISION = "inherited:enabled";

export type BulkActors = { buyer: RequestUser; other: RequestUser; system: RequestUser };

export function bulkSubmitFixture(prefix: string) {
    const item = poItemFixture(prefix);
    const upper = prefix.toUpperCase();
    const actorIds = new Set<string>();
    let rm: PoItemRef;
    let warehouseSlug = "";

    /** A non-system buyer: reads and orders the local category, orders nothing else. */
    const actor = (perms: readonly string[] = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localOrder]): RequestUser => {
        const user: RequestUser = { id: randomUUID(), role: "staff", perms: [...perms], email: BULK_ACTOR_EMAIL, is_system: false };
        actorIds.add(user.id);
        return user;
    };

    async function cleanup(): Promise<void> {
        await prisma.purchaseOrderBulkRequest.deleteMany({ where: { idempotency_scope: { in: [...actorIds].map((id) => `po-bulk-submit:${id}`) } } });
        await item.cleanup();
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: `${prefix.toLowerCase()}wh` } } });
    }

    async function setup(): Promise<void> {
        await cleanup();
        const local = await item.createSupplier("L");
        const imported = await prisma.supplier.create({ data: { code: `${upper}S-I`, slug: `${prefix.toLowerCase()}supplier-i`, name: `${upper}S I`, source: "IMPORT", currency: "IDR" } });
        const fragrance = await prisma.supplier.create({ data: { code: `${upper}S-F`, slug: `${prefix.toLowerCase()}supplier-f`, name: `${upper}S F`, source: "LOCAL", is_fragrance: true, currency: "IDR" } });
        rm = await item.createItem(`${prefix}RM`);
        for (const supplier of [local, imported, fragrance]) await item.linkSupplier(rm.id, supplier.id, 1000);
        warehouseSlug = `${prefix.toLowerCase()}wh`;
        await prisma.warehouse.create({ data: { slug: warehouseSlug, name: `${upper} WH`, type: ["RAW_MATERIAL"], updated_by: BULK_ACTOR_EMAIL } });
    }

    const supplierSlug = (category: "L" | "I" | "F"): string => `${prefix.toLowerCase()}supplier-${category.toLowerCase()}`;

    /** A manual draft with one line and no WO allocation; `complete` adds the gate inputs (delivery date, choices, term). */
    async function draft(category: "L" | "I" | "F", complete: boolean): Promise<{ slug: string; version: number }> {
        const created = await createDraft({
            supplier_slug: category === "L" ? `${prefix.toLowerCase()}supplier-l` : supplierSlug(category), po_date: new Date(), destination_warehouse_slug: warehouseSlug,
            items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 10, manual_qty: 10, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] }],
        }, { id: "system", role: "staff", perms: [], email: BULK_ACTOR_EMAIL, is_system: true }, undefined, BULK_ACTOR_EMAIL);
        if (complete) await completeDraftForGate(created.slug);
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { version: true } });
        return { slug: created.slug, version: row.version };
    }

    /** The state that a bulk request must or must not change: status, version, and the decision rows of the PO. */
    async function stateOf(slug: string): Promise<{ status: string; version: number; decisions: number }> {
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, status: true, version: true } });
        return { status: po.status, version: po.version, decisions: await prisma.purchaseOrderDecisionRequest.count({ where: { po_id: po.id } }) };
    }

    return { actor, setup, cleanup, draft, stateOf, supplierSlug };
}
