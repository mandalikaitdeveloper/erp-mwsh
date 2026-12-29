import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import prisma from "../../../config/prisma.js";
import { resolveDetail } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createSigner, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import { discontinueUnit } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { dataOf, getJson, postJson, tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { createSupplier } from "../../fixtures/legacy-move.fixture.js";
import { APPROVE_URL, cleanupDeleteFlow } from "./recommendation-approval/recommendation-approval.delete.fixtures.js";
import { only, waitingUnit, type ItemSpec } from "./recommendation-approval/recommendation-approval.fixtures.js";

// T39 (be-approve): the PO detail read adds `has_recommendation_lines` and `recommendation_lines` (BR18, BR22, api.md →
// Changed behavior of existing endpoints): per line slug, the Priority snapshot of the allocation and the source units with
// their WO ids. Units are Discontinue units of 2087, far from the periods of the other files.
const YEAR = 2087;
const system: RequestUser = { id: "system", role: "staff", perms: [], email: "t39-detail@test.local", is_system: true };

let manager: SignerFixture;
let reader: SignerFixture;
let approveToken: string;
let readToken: string;

beforeEach(async () => {
    await cleanupDeleteFlow();
    manager = await createSigner("dr-manager");
    reader = await createSigner("dr-reader");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    readToken = await tokenFor(reader, ["purchase:po:local:read"]);
});
afterAll(cleanupDeleteFlow);

type UnitSpec = { month: number; items: ItemSpec["priority"][] };
/** One Draft PO of one approve request: a Discontinue unit per entry, one item per Priority of the entry, one supplier. */
async function recommendationDraft(units: readonly UnitSpec[], supplierKey = "r") {
    const supplier = await createSupplier(supplierKey, "LOCAL");
    const entries = [];
    for (const unit of units) {
        const specs = unit.items.map((priority, index): ItemSpec => ({ suffix: `R${unit.month}${index}`, quantity: 5, supplierId: supplier.id, ...(priority ? { priority } : {}) }));
        entries.push((await waitingUnit(discontinueUnit(unit.month, YEAR), specs)).entry);
    }
    const res = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), grouping: "MERGE", units: entries }, approveToken);
    if (res.status !== 200) throw new Error(`The approve answered ${res.status}`);
    return only(await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id } }));
}

// L641: the refusal names the constraint; Prisma keeps the Postgres constraint name in the error meta.
const constraintOf = (error: unknown): string | null => {
    const message = (error as { meta?: { driverAdapterError?: { cause?: { originalMessage?: string } } } }).meta?.driverAdapterError?.cause?.originalMessage ?? "";
    return /unique constraint "([^"]+)"/.exec(message)?.[1] ?? null;
};

const linesOf = (poId: string) => prisma.purchaseOrderItem.findMany({
    where: { po_id: poId }, include: { allocations: { include: { work_order: true } } }, orderBy: { created_at: "asc" },
});
const detailOf = async (slug: string) => {
    const res = await getJson(`/api/app/purchase/po/${slug}`, readToken);
    expect(res.status).toBe(200);
    return ResponsePurchaseOrderSchema.parse(await dataOf(res));
};

describe("the Recommendation fields of the PO detail (BR18, BR22)", () => {
    useApprovalRelease();

    test("P3-R3-F9, AC15c: Given a Draft PO with lines of two units and a Priority WO, when the WO Priority changes by a direct update, then the detail still shows the Priority snapshot, and each line lists its source units with their WO ids", async () => {
        // Unit January: a PRIORITY item and a NON_PRIORITY item. Unit February: one item.
        const po = await recommendationDraft([{ month: 1, items: ["PRIORITY", "NON_PRIORITY"] }, { month: 2, items: ["NON_PRIORITY"] }]);
        const lines = await linesOf(po.id);
        expect(lines).toHaveLength(3);
        const byMonth = (month: number, priority: string) => lines.find((line) => line.allocations.some((allocation) => allocation.work_order.month === month && allocation.work_order_priority === priority))!;
        const priorityLine = byMonth(1, "PRIORITY");
        const plainLine = byMonth(1, "NON_PRIORITY");
        const februaryLine = byMonth(2, "NON_PRIORITY");
        // PU2 BR12, D2: one Recommendation allocation per line. Each unit keeps its own line.
        const februaryAllocation = februaryLine.allocations[0]!;
        // The WO Priority changes after the approve: the allocation keeps its snapshot (BR11).
        await prisma.rMWorkOrder.update({ where: { id: priorityLine.allocations[0]!.work_order_id }, data: { priority: "NON_PRIORITY" } });

        const detail = await detailOf(po.slug);

        expect(detail.has_recommendation_lines).toBe(true);
        expect(Object.keys(detail.recommendation_lines ?? {}).sort()).toEqual([februaryLine.slug, plainLine.slug, priorityLine.slug].sort());
        expect(detail.recommendation_lines?.[priorityLine.slug]).toEqual({
            priority: "PRIORITY",
            source_units: [
                // PU3 T41 (BR10): a DRAFT also lists the allocation of each WO, in the line unit.
                { label: "Discontinue Januari 2087", work_order_ids: [priorityLine.allocations[0]!.work_order_id], allocations: [{ work_order_id: priorityLine.allocations[0]!.work_order_id, allocated_qty: "5.00" }] },
            ],
        });
        expect(detail.recommendation_lines?.[februaryLine.slug]).toEqual({
            priority: "NON_PRIORITY",
            source_units: [{ label: "Discontinue Februari 2087", work_order_ids: [februaryAllocation.work_order_id], allocations: [{ work_order_id: februaryAllocation.work_order_id, allocated_qty: "5.00" }] }],
        });
        expect(detail.recommendation_lines?.[plainLine.slug]).toEqual({
            priority: "NON_PRIORITY",
            source_units: [{ label: "Discontinue Januari 2087", work_order_ids: [plainLine.allocations[0]!.work_order_id], allocations: [{ work_order_id: plainLine.allocations[0]!.work_order_id, allocated_qty: "5.00" }] }],
        });
    });

    test("P3-R3-F9, AC15c: Given a Recommendation line, when the allocation of another unit joins it, then the write is refused by the key po_work_order_allocations_line_recommendation_key", async () => {
        const po = await recommendationDraft([{ month: 1, items: ["PRIORITY"] }, { month: 2, items: ["NON_PRIORITY"] }]);
        const [januaryLine, februaryLine] = await linesOf(po.id);

        // PU2 BR12, D2: one Recommendation allocation per line
        const error = await prisma.pOWorkOrderAllocation.update({ where: { id: februaryLine!.allocations[0]!.id }, data: { po_item_id: januaryLine!.id } }).then(() => null, (reason: unknown) => reason);

        expect(error).not.toBeNull();
        expect(constraintOf(error)).toBe("po_work_order_allocations_line_recommendation_key");
    });

    test("BR22: Given a line that holds two WOs of one unit, when the second allocation joins the line, then the write is refused by the key po_work_order_allocations_line_recommendation_key", async () => {
        const po = await recommendationDraft([{ month: 1, items: ["NON_PRIORITY", "NON_PRIORITY"] }]);
        const [first, second] = await linesOf(po.id);

        // PU2 BR12, D2: one Recommendation allocation per line
        const error = await prisma.pOWorkOrderAllocation.update({ where: { id: second!.allocations[0]!.id }, data: { po_item_id: first!.id } }).then(() => null, (reason: unknown) => reason);

        expect(error).not.toBeNull();
        expect(constraintOf(error)).toBe("po_work_order_allocations_line_recommendation_key");
    });

    test("BR18: Given a draft whose allocations carry no Recommendation link, then has_recommendation_lines is false and the map is empty", async () => {
        const po = await recommendationDraft([{ month: 1, items: ["NON_PRIORITY"] }]);
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { recommendation_sign_off_id: null, work_order_priority: null } });

        const detail = await detailOf(po.slug);

        expect(detail.has_recommendation_lines).toBe(false);
        expect(detail.recommendation_lines).toEqual({});
    });

    // D09: the number of queries does not depend on the number of lines.
    test("D09: Given one line and many lines of two units, then the detail runs the same number of queries and both answer the map", async () => {
        const single = await recommendationDraft([{ month: 1, items: ["PRIORITY"] }]);
        const many = await recommendationDraft([{ month: 3, items: ["PRIORITY", "NON_PRIORITY", "NON_PRIORITY"] }, { month: 4, items: ["NON_PRIORITY", "NON_PRIORITY"] }], "r2");
        const pool = new Pool({ connectionString: process.env.DATABASE_URL });
        const logged = new PrismaClient({ adapter: new PrismaPg(pool), log: [{ emit: "event", level: "query" }] });
        const queries: string[] = [];
        logged.$on("query", (event) => { queries.push(event.query); });
        try {
            const run = async (slug: string) => {
                queries.length = 0;
                const data = await resolveDetail(slug, system, false, logged);
                return { data, statements: [...queries] };
            };

            const one = await run(single.slug);
            const several = await run(many.slug);

            expect(Object.keys(one.data.recommendation_lines ?? {})).toHaveLength(1);
            expect(Object.keys(several.data.recommendation_lines ?? {})).toHaveLength(5);
            expect(several.statements.length).toBe(one.statements.length);
        } finally {
            await logged.$disconnect();
            await pool.end();
        }
    });
});
