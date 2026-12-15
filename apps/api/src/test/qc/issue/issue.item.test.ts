import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupTracking, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { addFgLine, cleanupQcItemFixture, seedMainWarehouses, shipItemPo, type MainWarehouses } from "../qc-item.fixture.js";
import { seedOldRowIssue } from "../qc-old-row.fixture.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";

// S4-2b T14: the goods issue of item lots at the QC Warehouse Q (BR32, BR33, BR3, BR29). A goods issue moves GOOD to REJECT at Q in
// the item unit, one posting group per issue line; a LOAN return moves no stock; a settlement removes REJECT; each reversal posts
// the opposite entries. Every action under test goes through the route (L558); the receipt, count, and decision are set-up.
// AC42, AC43, AC35 (issue part), BR3 (goods issue reads).
// bun test --serial src/test/qc/issue/issue.item.test.ts
const BASE = "/api/app/qc/issue";
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };

fakeS3Storage();

let token = "";
let warehouses: MainWarehouses;
beforeAll(async () => {
    const perms = getAllPermissions().map((permission) => permission.key);
    token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", is_system: true, email: "superadmin@test.local", perms });
});

const cleanupAll = async () => {
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
};
beforeEach(async () => {
    await cleanupAll();
    warehouses = await seedMainWarehouses();
});
afterEach(cleanupAll);

type Body = { success: boolean; code?: string; message?: string; data?: ResponseQCIssueDTO; details?: Array<{ path: Array<string | number>; message: string }> };
const json = async (response: Response): Promise<Body> => (await response.json()) as Body;
const headers = () => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
const post = async (path: string, payload: Record<string, unknown>) => {
    const response = await app.request(`${BASE}${path}`, { method: "POST", headers: headers(), body: JSON.stringify(payload) });
    return { response, body: await json(response) };
};
const get = async (path: string) => {
    const response = await app.request(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return { response, body: await json(response) };
};

type Scenario = Awaited<ReturnType<typeof seed>>;

/** An item PO of SHR-10 (RM, ROLL × 500 = PCS) and, with `fg`, KTP-GOR (FG, PCS), shipped to W1: the incoming waits at Q. */
const seed = async (input: { rollQty?: number; fg?: number } = {}) => {
    const rollQty = input.rollQty ?? 3;
    const po = await seedItemTrackingPo({ quantities: [rollQty], lines: [ROLL_LINE] });
    const fgLine = input.fg === undefined ? null : await addFgLine(po, input.fg);
    const items = [
        { po_item_slug: po.po_item_slugs[0]!, quantity: rollQty },
        ...(fgLine ? [{ po_item_slug: fgLine.po_item_slug, quantity: input.fg! }] : []),
    ];
    const { incoming } = await shipItemPo(po, { destination: warehouses.w1.slug, items, sj_number: "SJ-ISSUE", sj_date: jakartaDate() });
    return { po, fgLine, incoming, shrId: po.item_ids[0]!, ktpId: fgLine?.item_id ?? null };
};

const versions = async (s: Scenario) => ({
    incoming: (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { version: true } })).version,
    po: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { version: true } })).version,
});
const lotsOf = (s: Scenario) => prisma.qCLot.findMany({ where: { incoming_id: s.incoming.id }, orderBy: { lot_code: "asc" } });
const lotOfItem = async (s: Scenario, itemId: string, batch?: string) =>
    (await lotsOf(s)).find((lot) => lot.item_id === itemId && (batch === undefined || lot.supplier_batch === batch))!;
const lotBySlug = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug } });

type Prepare = Array<{ po_item_slug: string; qty: number; batch?: string }>;

/** Set-up through the services: receive, count every lot to its received quantity, and decide every lot GOOD in full. */
const prepare = async (s: Scenario, rows: Prepare) => {
    let v = await versions(s);
    await incomingService.receive(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: rows.map((row) => ({ po_item_slug: row.po_item_slug, received_qty: row.qty, ...(row.batch !== undefined && { supplier_batch: row.batch }) })),
    }, SYSTEM_ACTOR);
    v = await versions(s);
    const lots = await lotsOf(s);
    await incomingService.recordCounts(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(),
        count_items: lots.map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: Number(lot.received_qty), reason: "Hitung" })),
    }, SYSTEM_ACTOR);
    v = await versions(s);
    const counted = await lotsOf(s);
    await incomingService.recordDecisions(s.incoming.slug, {
        expected_version: v.incoming, idempotency_key: crypto.randomUUID(),
        decision_items: counted.map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: Number(lot.hold_qty), reject_qty: 0 })),
    }, SYSTEM_ACTOR);
};

const shrRows = (s: Scenario, qty = 3): Prepare => [{ po_item_slug: s.po.po_item_slugs[0]!, qty }];

type IssueLine = { lot: { slug: string; version: number }; qty: number; condition?: "GOOD" | "HOLD" };
const issueBody = (type: "CONSUMPTION" | "LOAN", lines: IssueLine[]) => ({
    type, purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC",
    ...(type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: jakartaDate(7) }),
    idempotency_key: crypto.randomUUID(),
    items: lines.map((line) => ({ lot_slug: line.lot.slug, expected_lot_version: line.lot.version, source_condition: line.condition ?? "GOOD", qty: line.qty })),
});
const createIssue = (type: "CONSUMPTION" | "LOAN", lines: IssueLine[]) => post("", issueBody(type, lines));

const eventBody = (issue: ResponseQCIssueDTO, lotVersion: number, qty: number, extra: Record<string, unknown> = {}) => ({
    expected_version: issue.version, idempotency_key: crypto.randomUUID(),
    event_items: [{ issue_item_slug: issue.items![0]!.slug, qty, expected_lot_version: lotVersion }], ...extra,
});
const reverseBody = (issue: ResponseQCIssueDTO) => ({ expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });

const movementsOf = (itemId: string) => prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
const deltaOf = (movement: { qty_before: unknown; qty_after: unknown }) => Number(movement.qty_after) - Number(movement.qty_before);
const movementKinds = (movements: Awaited<ReturnType<typeof movementsOf>>) => movements.map((movement) => [movement.stock_condition, deltaOf(movement)]);
const lotNumbers = async (slug: string) => {
    const lot = await lotBySlug(slug);
    return {
        good: Number(lot.good_qty), hold: Number(lot.hold_qty), reject: Number(lot.reject_qty),
        issued: Number(lot.issued_permanent_qty), loan: Number(lot.loan_outstanding_qty), version: lot.version,
    };
};

describe("AC42: a LOAN goods issue moves GOOD to REJECT at Q, its return moves no stock, its settlement removes REJECT", () => {
    test("LOAN 1 ROLL → GOOD −500, REJECT +500 in one group; return 0.6 → no movement; settlement 0.4 → REJECT −200", async () => {
        const s = await seed();
        await prepare(s, shrRows(s));
        const lot = await lotOfItem(s, s.shrId);
        const baseline = (await movementsOf(s.shrId)).length;
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1500 });

        const created = await createIssue("LOAN", [{ lot, qty: 1 }]);

        expect(created.response.status).toBe(201);
        expect(ResponseQCIssueSchema.safeParse(created.body.data).success).toBe(true);
        const issue = created.body.data!;
        expect(issue).toMatchObject({ type: "LOAN", status: "POSTED" });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1000 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 500 });
        const issued = (await movementsOf(s.shrId)).slice(baseline);
        expect(movementKinds(issued)).toEqual([["GOOD", -500], ["REJECT", 500]]);
        expect(new Set(issued.map((movement) => movement.posting_group_id)).size).toBe(1);
        const line = await prisma.qCIssueItem.findFirstOrThrow({ where: { issue: { slug: issue.slug } } });
        expect(line.posting_group_id).toBe(issued[0]!.posting_group_id);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, loan: 1 });

        const returned = await post(`/${issue.slug}/returns`, eventBody(issue, (await lotNumbers(lot.slug)).version, 0.6));

        expect(returned.response.status).toBe(201);
        expect(returned.body.data?.status).toBe("PARTIALLY_RETURNED");
        expect(await movementsOf(s.shrId)).toHaveLength(baseline + 2);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 500 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1000 });
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, reject: 0.6, loan: 0.4 });
        expect((await prisma.qCReturn.findFirstOrThrow({ where: { issue_item: { issue: { slug: issue.slug } } } })).posting_group_id).toBeNull();

        const settled = await post(`/${issue.slug}/settlements`, { ...eventBody(returned.body.data!, (await lotNumbers(lot.slug)).version, 0.4), reason: "Habis dipakai" });

        expect(settled.response.status).toBe(201);
        expect(settled.body.data?.status).toBe("SETTLED");
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 300 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1000 });
        const settlement = (await movementsOf(s.shrId)).slice(baseline + 2);
        expect(movementKinds(settlement)).toEqual([["REJECT", -200]]);
        expect((await prisma.qCLoanSettlement.findFirstOrThrow({ where: { issue_item: { issue: { slug: issue.slug } } } })).posting_group_id).toBe(settlement[0]!.posting_group_id);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, reject: 0.6, loan: 0, issued: 0.4 });
    });

    test("a LOAN return in a quantity above the outstanding quantity is refused and nothing posts", async () => {
        const s = await seed();
        await prepare(s, shrRows(s));
        const lot = await lotOfItem(s, s.shrId);
        const issue = (await createIssue("LOAN", [{ lot, qty: 1 }])).body.data!;
        const before = (await movementsOf(s.shrId)).length;

        const { response, body } = await post(`/${issue.slug}/returns`, eventBody(issue, (await lotNumbers(lot.slug)).version, 1.5));

        expect(response.status).toBe(400);
        expect(body.code).toBe("QC_QUANTITY_MISMATCH");
        expect(await movementsOf(s.shrId)).toHaveLength(before);
    });
});

describe("BR33: each reversal posts the opposite entries", () => {
    test("the settlement reversal puts REJECT back, the return reversal moves no stock, the issue reversal restores GOOD", async () => {
        const s = await seed();
        await prepare(s, shrRows(s));
        const lot = await lotOfItem(s, s.shrId);
        const baseline = (await movementsOf(s.shrId)).length;
        const issue = (await createIssue("LOAN", [{ lot, qty: 1 }])).body.data!;
        const returned = (await post(`/${issue.slug}/returns`, eventBody(issue, (await lotNumbers(lot.slug)).version, 0.6))).body.data!;
        const settled = (await post(`/${issue.slug}/settlements`, { ...eventBody(returned, (await lotNumbers(lot.slug)).version, 0.4), reason: "Habis dipakai" })).body.data!;
        const afterSettlement = (await movementsOf(s.shrId)).length;

        const settlementReversed = await post(`/${issue.slug}/settlements/${settled.items![0]!.settlements[0]!.slug}/reverse`, reverseBody(settled));

        expect(settlementReversed.response.status).toBe(201);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 500 });
        const settlementMovements = (await movementsOf(s.shrId)).slice(afterSettlement);
        expect(movementKinds(settlementMovements)).toEqual([["REJECT", 200]]);
        const settlementCorrection = await prisma.qCIssueCorrection.findFirstOrThrow({ where: { issue: { slug: issue.slug }, kind: "SETTLEMENT" } });
        expect(settlementCorrection.posting_group_id).toBe(settlementMovements[0]!.posting_group_id);
        expect(await lotNumbers(lot.slug)).toMatchObject({ reject: 0.6, loan: 0.4, issued: 0 });

        const afterReopen = (await movementsOf(s.shrId)).length;
        const returnReversed = await post(`/${issue.slug}/returns/${returned.items![0]!.returns[0]!.slug}/reverse`, reverseBody(settlementReversed.body.data!));

        expect(returnReversed.response.status).toBe(201);
        expect(await movementsOf(s.shrId)).toHaveLength(afterReopen);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, reject: 0, loan: 1 });
        expect((await prisma.qCIssueCorrection.findFirstOrThrow({ where: { issue: { slug: issue.slug }, kind: "RETURN" } })).posting_group_id).toBeNull();

        const afterReturnReversal = (await movementsOf(s.shrId)).length;
        const reversed = await post(`/${issue.slug}/reverse`, reverseBody(returnReversed.body.data!));

        expect(reversed.response.status).toBe(201);
        expect(reversed.body.data?.status).toBe("REVERSED");
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1500 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 0 });
        const issueReversal = (await movementsOf(s.shrId)).slice(afterReturnReversal);
        expect(movementKinds(issueReversal)).toEqual([["GOOD", 500], ["REJECT", -500]]);
        expect(new Set(issueReversal.map((movement) => movement.posting_group_id)).size).toBe(1);
        const line = await prisma.qCIssueItem.findFirstOrThrow({ where: { issue: { slug: issue.slug } } });
        expect(line.reverse_posting_group_id).toBe(issueReversal[0]!.posting_group_id);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 3, reject: 0, loan: 0 });
        expect(afterSettlement).toBeGreaterThan(baseline);
    });
});

describe("AC43: a consumption posts GOOD to REJECT at Q in the item unit", () => {
    test("CONSUMPTION 3 PCS of KTP-GOR → GOOD −3, REJECT +3; its reversal moves 3 back", async () => {
        const s = await seed({ fg: 3 });
        await prepare(s, [...shrRows(s), { po_item_slug: s.fgLine!.po_item_slug, qty: 3 }]);
        const lot = await lotOfItem(s, s.ktpId!);
        const baseline = (await movementsOf(s.ktpId!)).length;

        const created = await createIssue("CONSUMPTION", [{ lot, qty: 3 }]);

        expect(created.response.status).toBe(201);
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 0 });
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 3 });
        expect(movementKinds((await movementsOf(s.ktpId!)).slice(baseline))).toEqual([["GOOD", -3], ["REJECT", 3]]);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 0, issued: 3 });

        const reversed = await post(`/${created.body.data!.slug}/reverse`, reverseBody(created.body.data!));

        expect(reversed.response.status).toBe(201);
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 3 });
        expect(await itemBalance(s.ktpId!, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 0 });
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 3, issued: 0 });
    });

    test("4 PCS with remaining GOOD 3 → 400 STOCK_INSUFFICIENT and nothing is written", async () => {
        const s = await seed({ fg: 3 });
        await prepare(s, [...shrRows(s), { po_item_slug: s.fgLine!.po_item_slug, qty: 3 }]);
        const lot = await lotOfItem(s, s.ktpId!);
        const before = (await movementsOf(s.ktpId!)).length;

        const { response, body } = await createIssue("CONSUMPTION", [{ lot, qty: 4 }]);

        expect(response.status).toBe(400);
        expect(body.code).toBe("STOCK_INSUFFICIENT");
        expect(await movementsOf(s.ktpId!)).toHaveLength(before);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 3, issued: 0 });
    });

    test("BR15: an FG quantity of 2.5 PCS is refused with 422 QC_ITEM_UNIT_QTY_INVALID at items.0.qty and nothing posts", async () => {
        const s = await seed({ fg: 3 });
        await prepare(s, [...shrRows(s), { po_item_slug: s.fgLine!.po_item_slug, qty: 3 }]);
        const lot = await lotOfItem(s, s.ktpId!);
        const before = (await movementsOf(s.ktpId!)).length;

        const { response, body } = await createIssue("CONSUMPTION", [{ lot, qty: 2.5 }]);

        expect(response.status).toBe(422);
        expect(body.code).toBe("QC_ITEM_UNIT_QTY_INVALID");
        expect(body.details?.[0]?.path).toEqual(["items", 0, "qty"]);
        expect(await movementsOf(s.ktpId!)).toHaveLength(before);
    });
});

describe("BR32: one posting group per issue line", () => {
    test("two lots of one item in one issue → two posting groups, one per qc_issue_items row", async () => {
        const s = await seed();
        await prepare(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 2, batch: "B1" }, { po_item_slug: s.po.po_item_slugs[0]!, qty: 1, batch: "B2" }]);
        const lot1 = await lotOfItem(s, s.shrId, "B1");
        const lot2 = await lotOfItem(s, s.shrId, "B2");
        const baseline = (await movementsOf(s.shrId)).length;

        const { response, body } = await createIssue("CONSUMPTION", [{ lot: lot1, qty: 1 }, { lot: lot2, qty: 1 }]);

        expect(response.status).toBe(201);
        const lines = await prisma.qCIssueItem.findMany({ where: { issue: { slug: body.data!.slug } } });
        expect(lines).toHaveLength(2);
        expect(new Set(lines.map((line) => line.posting_group_id)).size).toBe(2);
        const posted = (await movementsOf(s.shrId)).slice(baseline);
        expect(posted).toHaveLength(4);
        expect([...new Set(posted.map((movement) => movement.posting_group_id))].sort()).toEqual(lines.map((line) => line.posting_group_id!).sort());
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 500 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 1000 });

        const reversed = await post(`/${body.data!.slug}/reverse`, reverseBody(body.data!));

        expect(reversed.response.status).toBe(201);
        const reversedLines = await prisma.qCIssueItem.findMany({ where: { issue: { slug: body.data!.slug } } });
        expect(new Set(reversedLines.map((line) => line.reverse_posting_group_id)).size).toBe(2);
        expect(await itemBalance(s.shrId, warehouses.qc.id, "GOOD")).toMatchObject({ qty: 1500 });
        expect(await itemBalance(s.shrId, warehouses.qc.id, "REJECT")).toMatchObject({ qty: 0 });
    });
});

describe("AC35 issue part: the lot reference carries the item fields and no RM or FG identity (BR29)", () => {
    test("a lot of 1 ROLL shows item_unit_qty 500 and no rm, fg, or uom", async () => {
        const s = await seed({ rollQty: 1 });
        await prepare(s, shrRows(s, 1));
        const lot = await lotOfItem(s, s.shrId);

        const created = await createIssue("CONSUMPTION", [{ lot, qty: 1 }]);
        const detail = await get(`/${created.body.data!.slug}`);

        expect(detail.response.status).toBe(200);
        const reference = detail.body.data!.items![0]!.lot as unknown as Record<string, unknown>;
        expect(reference).toMatchObject({
            item: { id: s.shrId }, unit: { name: "ROLL" }, item_unit_ratio: { n: "500", d: "1" }, item_unit: { name: "PCS" }, item_unit_qty: 500,
        });
        expect("rm" in reference).toBe(false);
        expect("fg" in reference).toBe(false);
        expect("uom" in reference).toBe(false);
        // T32: the issue line carries issued_qty in the item unit (1 ROLL × 500/1).
        expect(detail.body.data!.items![0]!.item_unit_qty).toBe(500);
    });
});

describe("BR3: an old-row goods issue is hidden", () => {
    test("the list omits the old issue and its detail answers 404; the item issue stays listed", async () => {
        const s = await seed();
        await prepare(s, shrRows(s));
        const lot = await lotOfItem(s, s.shrId);
        const created = await createIssue("CONSUMPTION", [{ lot, qty: 1 }]);
        const old = await seedOldRowIssue();

        const list = await app.request(`${BASE}?take=50`, { headers: { Authorization: `Bearer ${token}` } });
        const listed = ((await list.json()) as { data: { items: Array<{ slug: string }>; total: number } }).data;

        expect(list.status).toBe(200);
        expect(listed.items.some((row) => row.slug === old.issue_slug)).toBe(false);
        expect(listed.items.some((row) => row.slug === created.body.data!.slug)).toBe(true);
        expect(listed.total).toBe(1);
        const detail = await get(`/${old.issue_slug}`);
        expect(detail.response.status).toBe(404);
        expect(detail.body.code).toBe("QC_DOCUMENT_NOT_FOUND");
        const reverse = await post(`/${old.issue_slug}/reverse`, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });
        expect(reverse.response.status).toBe(404);
    });

    test("an old lot in a new issue answers 404 and nothing posts", async () => {
        const old = await seedOldRowIssue();

        const { response, body } = await post("", issueBody("CONSUMPTION", [{ lot: { slug: old.lot_slug, version: 1 }, qty: 1, condition: "HOLD" }]));

        expect(response.status).toBe(404);
        expect(body.code).toBe("QC_DOCUMENT_NOT_FOUND");
        expect(await prisma.qCIssue.count()).toBe(1);
    });
});
