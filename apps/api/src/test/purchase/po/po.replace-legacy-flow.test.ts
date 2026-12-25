import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { traceStatements } from "../../fixtures/statements.js";
import {
    PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, markLegacyUnitsOf, releaseUnitsOf,
} from "../../forecast/sign-off/sign-off.fixtures.js";

// A3-R2-F3 (be-approve, CODE review r2): a replace that adds an allocation of a legacy WO reads the content of the legacy unit and
// sums its allocations ONCE (`resolveUnitFlows`), also when the draft holds no Recommendation allocation and BR28 passes.
const EMAIL = "wosg.rflow@wosg.test";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };

beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

const periodDate = (day: number) => new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, day));

async function approvedWorkOrder(suffix: string) {
    const approver = await createSigner(`RFlow${suffix}`, { signature: true });
    const rm = await createItemRm(suffix, "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 100, { period: PERIOD })).id, approver);
    const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: rm.id }, select: { unit_id: true } })).unit_id;
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });
    return { rm, wo, unitId, supplierSlug: link.supplier.slug };
}

describe("A3-R2-F3: one read of the legacy unit flow in a replace", () => {
    test("Given a draft without a Recommendation allocation and a replace that adds an allocation of a legacy WO of an open released unit, then the replace passes and the legacy aggregation runs once", async () => {
        const first = await approvedWorkOrder("RF1");
        const second = await approvedWorkOrder("RF2");
        await markLegacyUnitsOf([first.wo.id, second.wo.id]);
        await releaseUnitsOf([first.wo.id, second.wo.id]);
        const line = (entry: typeof first, quantity: number) => ({
            item_id: entry.rm.id, unit_id: entry.unitId, ordered_qty: quantity, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: entry.wo.id, allocated_qty: quantity }],
        });
        const draft = await createDraft({ supplier_slug: first.supplierSlug, po_date: periodDate(15), items: [line(first, 30)] }, system, undefined, EMAIL);
        const body = { supplier_slug: first.supplierSlug, po_date: periodDate(15), expected_version: draft.version, items: [line(first, 30), line(second, 20)] };

        const { statements } = await traceStatements(() => replaceDraft(draft.slug, body, system, undefined, EMAIL));

        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po: { slug: draft.slug } } } })).toBe(2);
        // The sum of `allocated_qty - cancelled_qty` of the legacy WOs (`resolveUnitFlows`) is the aggregation under test.
        expect(statements.filter((text) => text.includes("AS placed"))).toHaveLength(1);
    });
});
