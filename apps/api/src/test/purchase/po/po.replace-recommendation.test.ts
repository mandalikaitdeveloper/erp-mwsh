import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { discontinueUnit } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { codeOf, postJson, tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, createWorkOrder, markLegacyUnitsOf, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import { createPoLine, createSupplier } from "./candidates/prodev-source.fixture.js";
import { cleanupDeleteFlow, makeRecommendationDraft } from "./recommendation-approval/recommendation-approval.delete.fixtures.js";
import { addItem, holdUnit, sleep } from "./recommendation-approval/recommendation-approval.fixtures.js";

// T40 (be-approve): the Draft PO replace and the active PO check on a Draft PO that the approve made (README BR26, BR28;
// flow.md → Mixing the two flows). A real approve makes the Draft PO, and the replace and the create run through the routes.
// Units are Discontinue units of 2088, far from the periods of the other files. The lock order of the replace is in
// `recommendation-approval/recommendation-approval.replace.lock.test.ts`.
const YEAR = 2088;
const LOCKED = { status: 409, code: "RECOMMENDATION_ALLOCATION_LOCKED" };
const FLOW_UNIT = { status: 409, code: "RECOMMENDATION_FLOW_UNIT" };

let manager: SignerFixture;
let purchaser: SignerFixture;
let approveToken: string;
let writeToken: string;

// The cleanup removes every "@wosg.test" account, so the signers are made again after it for each test.
beforeEach(async () => {
    await cleanupDeleteFlow();
    manager = await createSigner("rr-manager");
    purchaser = await createSigner("rr-purchaser");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    writeToken = await tokenFor(purchaser, ["purchase:po:local:write"]);
});
afterAll(cleanupDeleteFlow);

type LineBody = { item_id: string; unit_id: number; ordered_qty: number; manual_qty: number; manual_reason?: string; unit_price: number; allocations: Array<{ work_order_id: number; allocated_qty: number }> };

const recommendationDraft = (months: number[] = [1]) => makeRecommendationDraft({ year: YEAR, months, approveToken });

/** The stored draft as a replace body: every line and allocation as it is, so a test changes only what it names. */
async function bodyOf(poId: string, changes: (lines: LineBody[]) => LineBody[] = (lines) => lines) {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { id: poId },
        include: { supplier: { select: { slug: true } }, items: { include: { allocations: true }, orderBy: { created_at: "asc" } } },
    });
    const lines: LineBody[] = po.items.map((line) => ({
        item_id: line.item_id as string, unit_id: line.unit_id as number, ordered_qty: line.ordered_qty.toNumber(), manual_qty: line.manual_qty.toNumber(),
        ...(line.manual_reason === null ? {} : { manual_reason: line.manual_reason }), unit_price: line.unit_price.toNumber(),
        allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty.toNumber() })),
    }));
    return { supplier_slug: po.supplier.slug, po_date: po.po_date.toISOString().slice(0, 10), expected_version: po.version, items: changes(lines) };
}

const replace = (slug: string, body: unknown, token = writeToken): Promise<Response> =>
    Promise.resolve(app.request(`/api/app/purchase/po/${slug}`, { method: "PUT", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));

/** A legacy WO of `itemId` in the month of the draft: its unit holds a legacy row and no allocation, so it is unfinished. */
async function legacyWorkOrder(itemId: string, quantity: number, month = 1) {
    const workOrder = await createWorkOrder(itemId, quantity, { period: { month, year: YEAR }, status: "APPROVED" });
    await prisma.rMWorkOrder.update({ where: { id: workOrder.id }, data: { approved_by: "legacy@wosg.test", approved_at: new Date("2020-01-01T00:00:00Z") } });
    await markLegacyUnitsOf([workOrder.id]);
    return workOrder;
}

/** The allocations of a draft in a stable order: the line item, the WO, the quantity, and the two Recommendation columns. */
const storedAllocations = async (poId: string) => (await prisma.pOWorkOrderAllocation.findMany({
    where: { po_item: { po_id: poId } }, orderBy: [{ work_order_id: "asc" }, { id: "asc" }],
    select: { id: true, work_order_id: true, allocated_qty: true, recommendation_sign_off_id: true, work_order_priority: true, po_item: { select: { item_id: true, slug: true } } },
})).map((row) => ({ ...row, allocated_qty: row.allocated_qty.toNumber() }));
const creationEvents = () => prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_CREATED", actor_email: { endsWith: "@wosg.test" } }, orderBy: { id: "asc" } });
const poState = async (poId: string) => ({
    po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true, total_amount: true, source: true } }),
    lines: await prisma.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { id: true, slug: true, ordered_qty: true, manual_qty: true }, orderBy: { id: "asc" } }),
    allocations: await storedAllocations(poId),
});

describe("a replace that keeps the Recommendation allocation (BR12, BR28, AC47)", () => {
    useApprovalRelease();

    test("P3-R4-F2, AC47: Given a Draft PO of the approve, when Purchase replaces it with the allocation unchanged, then 200, the allocation keeps its sign-off link and Priority, the line keeps its slug, and the DRAFT_PO_CREATED rows stay as they are", async () => {
        const { po } = await recommendationDraft();
        const before = await storedAllocations(po.id);
        const lineBefore = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id }, select: { slug: true } });
        const eventsBefore = await creationEvents();
        expect(before).toHaveLength(1);
        expect(before[0]!.recommendation_sign_off_id).not.toBeNull();
        expect(eventsBefore).toHaveLength(1);

        const res = await replace(po.slug, await bodyOf(po.id));

        expect(res.status).toBe(200);
        const after = await storedAllocations(po.id);
        expect(after).toHaveLength(1);
        expect(after[0]).toMatchObject({
            work_order_id: before[0]!.work_order_id, allocated_qty: before[0]!.allocated_qty,
            recommendation_sign_off_id: before[0]!.recommendation_sign_off_id, work_order_priority: before[0]!.work_order_priority,
        });
        expect((await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id }, select: { slug: true } })).slug).toBe(lineBefore.slug);
        expect(await creationEvents()).toEqual(eventsBefore);
    });

    test("P3-R4-F2: Given the same draft, when Purchase raises the Recommendation allocation, then 409 RECOMMENDATION_FLOW_UNIT and the draft is unchanged", async () => {
        const { po } = await recommendationDraft();
        const before = await poState(po.id);

        const res = await replace(po.slug, await bodyOf(po.id, (lines) => lines.map((line) => ({
            ...line, ordered_qty: 8, allocations: line.allocations.map((allocation) => ({ ...allocation, allocated_qty: 8 })),
        }))));

        expect(res.status).toBe(FLOW_UNIT.status);
        expect(await codeOf(res)).toBe(FLOW_UNIT.code);
        expect(await poState(po.id)).toEqual(before);
    });

    test("P3-R4-F2: Given a draft with a Recommendation line, when a direct create adds an allocation of a WO that a new-flow unit holds, then 409 RECOMMENDATION_FLOW_UNIT and no PO is written", async () => {
        const { po, supplier } = await recommendationDraft();
        const allocation = (await storedAllocations(po.id))[0]!;
        const posBefore = await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } });

        const res = await postJson("/api/app/purchase/po", {
            idempotency_key: crypto.randomUUID(), supplier_slug: supplier.slug, po_date: po.po_date.toISOString().slice(0, 10),
            items: [{ item_id: allocation.po_item.item_id, unit_id: (await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } })).unit_id, ordered_qty: 2, manual_qty: 0, unit_price: 10, allocations: [{ work_order_id: allocation.work_order_id, allocated_qty: 2 }] }],
        }, writeToken);

        expect(res.status).toBe(FLOW_UNIT.status);
        expect(await codeOf(res)).toBe(FLOW_UNIT.code);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } })).toBe(posBefore);
    });

    test("A3-R1-F4, S05: Given a token with the write permission of the IMPORT category only and a held unit lock of the LOCAL draft, then the replace answers 403 at once and does not wait for the unit lock", async () => {
        const { po } = await recommendationDraft();
        const body = await bodyOf(po.id);
        const foreign = await createSigner("rr-foreign");
        const foreignToken = await tokenFor(foreign, ["purchase:po:import:write"]);
        const holder = await holdUnit(discontinueUnit(1, YEAR), async () => undefined);
        let answer: number | "waiting" = "waiting";
        const replacing = replace(po.slug, body, foreignToken);
        try {
            answer = await Promise.race([replacing.then((res) => res.status), sleep(1500).then((): "waiting" => "waiting")]);
        } finally {
            holder.release();
            await holder.done.catch(() => undefined);
            await replacing.catch(() => undefined);
        }

        expect(answer).toBe(403);
    });
});

describe("a replace that drops, lowers, or adds an allocation (BR28, AC41, AC41b, AC41c, AB9, AB14)", () => {
    useApprovalRelease();

    test("AC41, AB9: Given a Draft PO of the approve, when Purchase replaces it and drops the allocation of the line (manual quantity instead), then 409 RECOMMENDATION_ALLOCATION_LOCKED and the draft is unchanged", async () => {
        const { po } = await recommendationDraft();
        const before = await poState(po.id);

        const res = await replace(po.slug, await bodyOf(po.id, (lines) => lines.map((line) => ({ ...line, manual_qty: line.ordered_qty, manual_reason: "Tanpa alokasi", allocations: [] }))));

        expect(res.status).toBe(LOCKED.status);
        expect(await codeOf(res)).toBe(LOCKED.code);
        expect(await poState(po.id)).toEqual(before);
    });

    test("AC41, AB9: Given the same draft, when Purchase replaces it with no line at all for the Recommendation item (another line only), or with a lower allocation, then both answer 409 RECOMMENDATION_ALLOCATION_LOCKED and the draft is unchanged", async () => {
        const { po } = await recommendationDraft();
        const before = await poState(po.id);
        const other = await addItem(discontinueUnit(2, YEAR), { suffix: "RR-OTHER", quantity: 3 });
        const itemUnit = (await prisma.item.findUniqueOrThrow({ where: { id: other.item.id }, select: { unit_id: true } })).unit_id;
        const dropped = await bodyOf(po.id, () => [{ item_id: other.item.id, unit_id: itemUnit, ordered_qty: 1, manual_qty: 1, manual_reason: "Stok", unit_price: 10, allocations: [] }]);
        const lowered = await bodyOf(po.id, (lines) => lines.map((line) => ({ ...line, ordered_qty: 3, allocations: line.allocations.map((allocation) => ({ ...allocation, allocated_qty: 3 })) })));

        for (const body of [dropped, lowered]) {
            const res = await replace(po.slug, body);
            expect(res.status).toBe(LOCKED.status);
            expect(await codeOf(res)).toBe(LOCKED.code);
        }
        expect(await poState(po.id)).toEqual(before);
    });

    test("AC41b, AB14: Given a Recommendation line with an allocation of 5, when Purchase replaces the draft and adds an allocation of 20 from a legacy WO to the same line, then 409 RECOMMENDATION_ALLOCATION_LOCKED and the line keeps one allocation", async () => {
        const { po } = await recommendationDraft();
        const before = await poState(po.id);
        const itemId = before.allocations[0]!.po_item.item_id as string;
        const legacy = await legacyWorkOrder(itemId, 20);

        const res = await replace(po.slug, await bodyOf(po.id, (lines) => lines.map((line) => ({
            ...line, ordered_qty: 25, allocations: [...line.allocations, { work_order_id: legacy.id, allocated_qty: 20 }],
        }))));

        expect(res.status).toBe(LOCKED.status);
        expect(await codeOf(res)).toBe(LOCKED.code);
        expect(await poState(po.id)).toEqual(before);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item: { po_id: po.id } } })).toBe(1);
    });

    test("AC41c, BR28: Given a Recommendation Draft PO, when Purchase replaces it and adds a new line with an allocation of a legacy WO, then 409 RECOMMENDATION_ALLOCATION_LOCKED; a new line with a manual quantity and no allocation passes", async () => {
        const { po } = await recommendationDraft();
        const before = await poState(po.id);
        const other = await addItem(discontinueUnit(2, YEAR), { suffix: "RR-NEW", quantity: 3 });
        const otherUnit = (await prisma.item.findUniqueOrThrow({ where: { id: other.item.id }, select: { unit_id: true } })).unit_id;
        const legacy = await legacyWorkOrder(other.item.id, 6);
        const legacyLine: LineBody = { item_id: other.item.id, unit_id: otherUnit, ordered_qty: 6, manual_qty: 0, unit_price: 10, allocations: [{ work_order_id: legacy.id, allocated_qty: 6 }] };
        const manualLine: LineBody = { item_id: other.item.id, unit_id: otherUnit, ordered_qty: 4, manual_qty: 4, manual_reason: "Stok cadangan", unit_price: 10, allocations: [] };

        const refused = await replace(po.slug, await bodyOf(po.id, (lines) => [...lines, legacyLine]));

        expect(refused.status).toBe(LOCKED.status);
        expect(await codeOf(refused)).toBe(LOCKED.code);
        expect(await poState(po.id)).toEqual(before);
        const allowed = await replace(po.slug, await bodyOf(po.id, (lines) => [...lines, manualLine]));
        expect(allowed.status).toBe(200);
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { item_id: true, manual_qty: true } });
        expect(lines).toHaveLength(2);
        const stored = await storedAllocations(po.id);
        expect(stored).toHaveLength(1);
        expect(stored[0]!.recommendation_sign_off_id).toBe(before.allocations[0]!.recommendation_sign_off_id);
    });

    test("A3-R1-F3, BR28: Given a legacy WO of 6 that a PO line already covers (a finished legacy unit), when Purchase replaces a Recommendation draft and adds a new line with an allocation of 6 from that WO, then 409 RECOMMENDATION_ALLOCATION_LOCKED, not RECOMMENDATION_LEGACY_CLOSED", async () => {
        const { po } = await recommendationDraft();
        const before = await poState(po.id);
        const other = await addItem(discontinueUnit(2, YEAR), { suffix: "RR-FIN", quantity: 3 });
        const otherUnit = (await prisma.item.findUniqueOrThrow({ where: { id: other.item.id }, select: { unit_id: true } })).unit_id;
        const legacy = await legacyWorkOrder(other.item.id, 6);
        const holder = await createSupplier("fin", "LOCAL");
        await createPoLine({ key: "fin", supplierId: holder.id, currency: "IDR", itemId: other.item.id, allocations: [{ workOrderId: legacy.id, qty: 6 }] });
        const legacyLine: LineBody = { item_id: other.item.id, unit_id: otherUnit, ordered_qty: 6, manual_qty: 0, unit_price: 10, allocations: [{ work_order_id: legacy.id, allocated_qty: 6 }] };

        const res = await replace(po.slug, await bodyOf(po.id, (lines) => [...lines, legacyLine]));

        expect(res.status).toBe(LOCKED.status);
        expect(await codeOf(res)).toBe(LOCKED.code);
        expect(await poState(po.id)).toEqual(before);
    });

    test("P3-R6-F6, BR28: Given a draft that holds a Recommendation line and a manual line, when Purchase replaces it and adds an allocation of a legacy WO to the manual line, then 409 RECOMMENDATION_ALLOCATION_LOCKED and the stored lines and allocations are unchanged", async () => {
        const { po } = await recommendationDraft();
        const other = await addItem(discontinueUnit(2, YEAR), { suffix: "RR-MAN", quantity: 3 });
        const otherUnit = (await prisma.item.findUniqueOrThrow({ where: { id: other.item.id }, select: { unit_id: true } })).unit_id;
        const manualLine: LineBody = { item_id: other.item.id, unit_id: otherUnit, ordered_qty: 4, manual_qty: 4, manual_reason: "Stok cadangan", unit_price: 10, allocations: [] };
        expect((await replace(po.slug, await bodyOf(po.id, (lines) => [...lines, manualLine]))).status).toBe(200);
        const before = await poState(po.id);
        const legacy = await legacyWorkOrder(other.item.id, 6);

        const res = await replace(po.slug, await bodyOf(po.id, (lines) => lines.map((line) => (line.item_id === other.item.id
            ? { ...line, ordered_qty: 10, allocations: [{ work_order_id: legacy.id, allocated_qty: 6 }] }
            : line))));

        expect(res.status).toBe(LOCKED.status);
        expect(await codeOf(res)).toBe(LOCKED.code);
        expect(await poState(po.id)).toEqual(before);
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: legacy.id } })).toBe(0);
    });

    test("BR28: Given a draft with no Recommendation allocation (an ordinary allocation only), when Purchase replaces it and lowers the allocation, then it works as before", async () => {
        const { po } = await recommendationDraft();
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { recommendation_sign_off_id: null, work_order_priority: null } });

        const res = await replace(po.slug, await bodyOf(po.id, (lines) => lines.map((line) => ({
            ...line, manual_qty: 2, manual_reason: "Sisa manual", allocations: line.allocations.map((allocation) => ({ ...allocation, allocated_qty: 3 })),
        }))));

        expect(res.status).toBe(200);
        expect((await storedAllocations(po.id)).map((row) => [row.allocated_qty, row.recommendation_sign_off_id])).toEqual([[3, null]]);
    });
});

describe("BR26: a Recommendation line is outside the one active PO per item per month rule (AC34, AC34b)", () => {
    useApprovalRelease();

    /** An ordinary active PO of another supplier with one line of `itemId` and no allocation, dated in the month of the draft. */
    async function ordinaryPo(itemId: string, unitId: number, poDate: Date, status: Prisma.PurchaseOrderCreateInput["status"] = "ORDERED") {
        const other = await createSupplier("c", "LOCAL");
        const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { sku: true, name: true } });
        return prisma.purchaseOrder.create({
            data: {
                slug: `t15-c-po-${crypto.randomUUID()}`, supplier_id: other.id, source: "FORECAST_WORK_ORDER", status, currency: "IDR", exchange_rate: 1, po_date: poDate,
                total_amount: 10, total_amount_idr: 10, supplier_payable_amount: 10, supplier_payable_amount_idr: 10, created_by: "rr@wosg.test", updated_by: "rr@wosg.test",
                items: { create: { slug: `t15-c-line-${crypto.randomUUID()}`, item_id: itemId, item_type: "RM", unit_id: unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: item.sku, rm_name_snapshot: item.name, ordered_qty: 1, unit_price: 10 } },
            },
        });
    }

    test("AC34b: Given a Recommendation Draft PO with item X and an active ordinary PO of the same month that holds X, when Purchase replaces the draft with the allocation unchanged, then 200 and the link stays", async () => {
        const { po } = await recommendationDraft();
        const allocation = (await storedAllocations(po.id))[0]!;
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } });
        await ordinaryPo(line.item_id as string, line.unit_id as number, po.po_date);

        const res = await replace(po.slug, await bodyOf(po.id));

        expect(res.status).toBe(200);
        expect((await storedAllocations(po.id))[0]).toMatchObject({ recommendation_sign_off_id: allocation.recommendation_sign_off_id, work_order_priority: allocation.work_order_priority });
    });

    test("AC34, PK5: Given the same payload of an ordinary PO with item X in the month, when the compare PO holds X as a Recommendation line, then the create succeeds; when the compare PO is an ordinary PO, then 422 as before", async () => {
        const { po, supplier } = await recommendationDraft();
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po_id: po.id } });
        const itemId = line.item_id as string;
        const workOrder = await legacyWorkOrder(itemId, 7);
        // A new key for each save; the WO is free again after the first PO is removed below.
        const createBody = () => ({
            idempotency_key: crypto.randomUUID(), supplier_slug: supplier.slug, po_date: po.po_date.toISOString().slice(0, 10),
            items: [{ item_id: itemId, unit_id: line.unit_id as number, ordered_qty: 7, manual_qty: 0, unit_price: 10, allocations: [{ work_order_id: workOrder.id, allocated_qty: 7 }] }],
        });

        const accepted = await postJson("/api/app/purchase/po", createBody(), writeToken);

        expect(accepted.status).toBe(201);
        // The created PO is a compare PO too: remove it, so only the kind of the Recommendation draft changes between the two saves.
        const createdSlug = ((await accepted.json()) as { data: { slug: string } }).data.slug;
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: createdSlug } } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: createdSlug } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: createdSlug } } });
        await prisma.purchaseOrder.deleteMany({ where: { slug: createdSlug } });
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { recommendation_sign_off_id: null, work_order_priority: null } });
        const refused = await postJson("/api/app/purchase/po", createBody(), writeToken);
        expect(refused.status).toBe(422);
        expect(((await refused.json()) as { message: string }).message).toContain("sudah masuk PO aktif");
    });
});

describe("BR19, AC34, AB1: the Priority of a Recommendation line (T19)", () => {
    useApprovalRelease();
    const actor: RequestUser = { id: "system", role: "staff", perms: [], email: "rr-priority@wosg.test", is_system: true };
    const serviceReplace = (slug: string, body: Awaited<ReturnType<typeof bodyOf>>, priority: "PRIORITY" | "NON_PRIORITY") =>
        replaceDraft(slug, { ...body, items: body.items.map((line) => ({ ...line, priority })) } as never, actor, undefined, actor.email);

    test("AC34: Given a line with the snapshot PRIORITY, when a replace sends NON_PRIORITY, then 409 PO_LINE_PRIORITY_LOCKED, the snapshot stays, and nothing changes", async () => {
        const { po } = await recommendationDraft();
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { work_order_priority: "PRIORITY" } });
        const before = await poState(po.id);

        const error = await serviceReplace(po.slug, await bodyOf(po.id), "NON_PRIORITY").then(() => null, (thrown: unknown) => thrown);

        expect(error).toMatchObject({ statusCode: 409, code: "PO_LINE_PRIORITY_LOCKED" });
        expect(await poState(po.id)).toEqual(before);
        expect((await storedAllocations(po.id))[0]?.work_order_priority).toBe("PRIORITY");
    });

    test("BR5: Given the same line, when a replace sends PRIORITY, then it passes and stores no manual_priority", async () => {
        const { po } = await recommendationDraft();
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po_id: po.id } }, data: { work_order_priority: "PRIORITY" } });

        await serviceReplace(po.slug, await bodyOf(po.id), "PRIORITY");

        const [line] = await prisma.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { manual_priority: true } });
        expect(line?.manual_priority).toBeNull();
        expect((await storedAllocations(po.id))[0]?.work_order_priority).toBe("PRIORITY");
    });
});
