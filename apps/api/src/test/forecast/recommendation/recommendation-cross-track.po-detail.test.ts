import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { APPROVE_URL, cleanupDeleteFlow } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { only, waitingUnit, type ItemSpec } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { createSigner } from "../sign-off/sign-off.fixtures.js";
import { postJson, tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";

// T95 (integration, BE): the staging merge proof of plan SE3 on the merged branch. One PO holds a Recommendation allocation (a real approve made
// it) and a partial D9 cancel (the real cancel route made it). One GET of the detail answers the Recommendation fields of T39
// (`has_recommendation_lines`, `recommendation_lines` with `priority` and `source_units[]`) and the D9 fields of `bugfix/po-cancel-allocation-unit`
// in the same body. The D9 fields sit in the PO-level map `cancel_capacity` (`room_qty` per line slug, `allocations[work_order_id]` = the
// `active_line_qty`; api.md → PO detail): no item or allocation object gets a new key (H06, L034). Units are Discontinue units of 2089.
//   M95-1  the D9 pass-through of `mapPurchaseOrderDetail`        M95-2  the Recommendation fields of `mapPurchaseOrderDetail`
//   M95-3  the `active_line_qty` formula of `resolveDetail`       M95-4  the Recommendation map of `resolveDetail`
const YEAR = 2089;
const ACTOR = "t95.po-detail@wosg.test";

let approveToken: string;
let readToken: string;
let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(async () => {
    await cleanupDeleteFlow();
    const manager = await createSigner("t95-manager");
    const reader = await createSigner("t95-reader");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    readToken = await tokenFor(reader, ["purchase:po:local:read"]);
});
afterAll(cleanupDeleteFlow);
useApprovalRelease();

type RawDetail = {
    has_recommendation_lines?: boolean;
    recommendation_lines?: Record<string, { priority: string; source_units: Array<{ label: string; work_order_ids: number[] }> }>;
    cancel_capacity?: Record<string, { room_qty: number; allocations: Record<string, number> }>;
    items: Array<Record<string, unknown> & { slug: string; allocations: Array<Record<string, unknown>> }>;
};

const authed = (token: string, body?: unknown) => ({
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

describe("T95 / SE3: the PO detail of one PO with a Recommendation allocation and a partial D9 cancel", () => {
    test("Given a PO of a real approve with a partial cancel (the real route), when the detail is read, then one body holds the Recommendation fields and the D9 cancel fields, each with its value", async () => {
        const supplier = await createSupplier("t95", "LOCAL");
        const spec = (suffix: string, quantity: number, priority: ItemSpec["priority"]): ItemSpec => ({ suffix, quantity, supplierId: supplier.id, priority });
        // Unit January: a PRIORITY item of 10 and a NON_PRIORITY item of 8. Unit February: one NON_PRIORITY item of 6.
        const january = await waitingUnit(discontinueUnit(1, YEAR), [spec("T95A", 10, "PRIORITY"), spec("T95B", 8, "NON_PRIORITY")]);
        const february = await waitingUnit(discontinueUnit(2, YEAR), [spec("T95C", 6, "NON_PRIORITY")]);
        const approved = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: [january.entry, february.entry] }, approveToken);
        expect(approved.status).toBe(200);
        const po = only(await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id } }));
        const lines = await prisma.purchaseOrderItem.findMany({
            where: { po_id: po.id }, include: { allocations: { include: { work_order: true } } }, orderBy: { created_at: "asc" },
        });
        expect(lines).toHaveLength(3);
        const lineOf = (month: number, priority: string) => lines.find((line) => line.allocations.some((allocation) => allocation.work_order.month === month && allocation.work_order_priority === priority))!;
        const priorityLine = lineOf(1, "PRIORITY");
        const januaryPlain = lineOf(1, "NON_PRIORITY");
        const februaryPlain = lineOf(2, "NON_PRIORITY");
        const priorityWo = priorityLine.allocations[0]!.work_order_id;
        const januaryPlainWo = januaryPlain.allocations[0]!.work_order_id;
        const februaryWo = februaryPlain.allocations[0]!.work_order_id;
        expect(priorityLine.allocations[0]!.allocated_qty.toNumber()).toBe(10);

        // The D9 state: the PO is ORDERED (no route makes an ORDERED PO of a Draft without the PO flow), then the real cancel takes 4 of 10 from the PRIORITY line.
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "ORDERED", ordered_by: ACTOR, ordered_at: new Date(), version: { increment: 1 } } });
        const current = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } });
        // T14 (BR23): the cancel endpoint stores a request; the effect runs through the core of the approve.
        const cancelled = await cancelRemainderResponseForTest(po.slug, {
            expected_version: current.version, reason: "Supplier kurang stok",
            cancellations: [{ item_slug: priorityLine.slug, cancel_qty: 4, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [{ work_order_id: priorityWo, cancel_qty: 4 }] }],
        });
        expect(cancelled.status).toBe(200);
        // The stored D9 state: the line and its allocation hold the 4, and the two other lines are untouched.
        const stored = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: po.id } }, select: { work_order_id: true, allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true } });
        const storedOf = (woId: number) => stored.find((row) => row.work_order_id === woId)!;
        expect([storedOf(priorityWo).allocated_qty.toNumber(), storedOf(priorityWo).cancelled_qty.toNumber(), storedOf(priorityWo).cancelled_line_qty.toNumber()]).toEqual([10, 4, 4]);
        expect([storedOf(januaryPlainWo).cancelled_qty.toNumber(), storedOf(februaryWo).cancelled_qty.toNumber()]).toEqual([0, 0]);

        const res = await app.request(`/api/app/purchase/po/${po.slug}`, authed(readToken));
        expect(res.status).toBe(200);
        const detail = ((await res.json()) as { data: RawDetail }).data;

        // The Recommendation fields of T39: the flag, and per line the Priority snapshot and the source units with their WO ids.
        expect(detail.has_recommendation_lines).toBe(true);
        expect(Object.keys(detail.recommendation_lines ?? {}).sort()).toEqual([februaryPlain.slug, januaryPlain.slug, priorityLine.slug].sort());
        expect(detail.recommendation_lines?.[priorityLine.slug]).toEqual({ priority: "PRIORITY", source_units: [{ label: "Discontinue Januari 2089", work_order_ids: [priorityWo] }] });
        expect(detail.recommendation_lines?.[januaryPlain.slug]).toEqual({ priority: "NON_PRIORITY", source_units: [{ label: "Discontinue Januari 2089", work_order_ids: [januaryPlainWo] }] });
        expect(detail.recommendation_lines?.[februaryPlain.slug]).toEqual({ priority: "NON_PRIORITY", source_units: [{ label: "Discontinue Februari 2089", work_order_ids: [februaryWo] }] });
        // The D9 fields, in the same body: the line room (ordered − cancelled) and the active_line_qty of each allocation (allocated − cancelled, ratio 1/1).
        expect(detail.cancel_capacity).toEqual({
            [priorityLine.slug]: { room_qty: 6, allocations: { [String(priorityWo)]: 6 } },
            [januaryPlain.slug]: { room_qty: 8, allocations: { [String(januaryPlainWo)]: 8 } },
            [februaryPlain.slug]: { room_qty: 6, allocations: { [String(februaryWo)]: 6 } },
        });
        // H06: neither branch adds a key to the strict item object or to its allocation entries.
        for (const item of detail.items) {
            expect(Object.keys(item)).not.toContain("cancel_room_qty");
            expect(Object.keys(item)).not.toContain("active_line_qty");
            expect(Object.keys(item)).not.toContain("recommendation_lines");
            for (const allocation of item.allocations) {
                expect(Object.keys(allocation)).not.toContain("active_line_qty");
                expect(Object.keys(allocation)).not.toContain("cancel_room_qty");
            }
        }
    }, 90_000);
});
