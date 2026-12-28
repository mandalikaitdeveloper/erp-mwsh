import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft, createManualDraft, replaceDraft, updateDraftFinancials, type CandidateDraftHooks } from "../../../modules/application/purchase/po/po.service.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";

// T20 (be-draft): the history rows of the draft writers (BR13; AC16, AC31; AB6; N7). One DRAFT_* row per save, in the same
// transaction as the PO change, with only the changed values. The Recommendation approve (AC35) and the legacy candidate writer have their own tests.

const RUN = Date.now().toString(36).slice(-6);
const CODE = `DHT${RUN}`;
const fixture = poItemFixture(`${CODE}-`);
const ACTOR = "draft-history@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const SUPPLIER_SLUG = `dht-${RUN}`;
let rm: PoItemRef;

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
    await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: CODE } });
}

beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(async () => { setSystemTime(); await cleanup(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: SUPPLIER_SLUG, name: `DHT ${RUN}`, source: "LOCAL", currency: "IDR" } });
    rm = await fixture.createItem(`${CODE}-RM`);
    await fixture.linkSupplier(rm.id, supplier.id, 1000);
});

type LineInput = Record<string, unknown>;
const line = (extra: LineInput = {}): LineInput => fixture.itemLine(rm, { ordered_qty: 5, manual_qty: 5, manual_reason: "Stok", unit_price: 1500, ...extra });
const body = (items: LineInput[], extra: Record<string, unknown> = {}) => ({ supplier_slug: SUPPLIER_SLUG, expected_delivery_date: new Date("2027-01-10"), items, ...extra });
const create = (items: LineInput[] = [line()], extra: Record<string, unknown> = {}) => createDraft(body(items, extra) as never, system, undefined, ACTOR);
const replace = (slug: string, version: number, items: LineInput[], extra: Record<string, unknown> = {}, hooks?: CandidateDraftHooks) =>
    replaceDraft(slug, { ...body(items, extra), expected_version: version } as never, system, hooks, ACTOR);
// The clock is frozen, so rows of one run share created_at. The stored after.version rises with every save: it breaks the tie in write order.
const rows = async (slug: string) => {
    const found = await prisma.purchaseOrderChange.findMany({ where: { po: { slug } }, orderBy: { created_at: "asc" } });
    const versionOf = (row: (typeof found)[number]): number => (row.after as { version?: number } | null)?.version ?? 0;
    return found.sort((a, b) => a.created_at.getTime() - b.created_at.getTime() || versionOf(a) - versionOf(b));
};
const lineSlug = async (slug: string) => (await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } }, select: { slug: true } })).slug;

describe("BR13: a manual create", () => {
    test("writes one DRAFT_CREATED row with before.version 0 and the actor", async () => {
        const draft = await create();

        const [row, ...others] = await rows(draft.slug);
        expect(others).toEqual([]);
        expect(row).toMatchObject({ type: "DRAFT_CREATED", created_by: ACTOR, reason: null, po_item_id: null, before: { version: 0 } });
        const after = row?.after as { version: number; header: Record<string, unknown>; lines: Record<string, Record<string, unknown>> };
        expect(after.version).toBe(1);
        expect(after.header).toMatchObject({ supplier: SUPPLIER_SLUG, currency: "IDR", expected_delivery_date: "2027-01-10" });
        expect(after.lines[await lineSlug(draft.slug)]).toMatchObject({ ordered_qty: "5.00", unit_price: "1500.0000", manual_priority: "NON_PRIORITY" });
    });

    test("the stored after leaves out every empty value (no null, empty text, or empty array)", async () => {
        const draft = await create();

        const after = (await rows(draft.slug))[0]?.after as { header: Record<string, unknown>; lines: Record<string, Record<string, unknown>> };
        const values = [...Object.values(after.header), ...Object.values(after.lines).flatMap((stored) => Object.values(stored))];
        expect(values.filter((value) => value === null || value === "" || (Array.isArray(value) && value.length === 0))).toEqual([]);
        expect(after.header).not.toHaveProperty("charges");
        expect(after.header).not.toHaveProperty("payment_terms");
    });

    test("a draft with 0 lines still writes its row", async () => {
        const draft = await create([]);

        expect((await rows(draft.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
    });

    test("createManualDraft writes the row once; a replay of its key writes none", async () => {
        const key = crypto.randomUUID();
        const first = await createManualDraft({ ...body([line()]), idempotency_key: key } as never, system, ACTOR);
        const second = await createManualDraft({ ...body([line()]), idempotency_key: key } as never, system, ACTOR);

        expect(second.replayed).toBe(true);
        expect((await rows(first.data.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
    });
});

describe("AC16, AC31, BR13: a replace", () => {
    test("AC16: a price change writes one DRAFT_UPDATED row with the actor, before 1500.0000, after 1450.0000", async () => {
        const draft = await create();
        const slug = await lineSlug(draft.slug);

        await replace(draft.slug, draft.version, [line({ unit_price: 1450 })]);

        const updated = (await rows(draft.slug)).filter((row) => row.type === "DRAFT_UPDATED");
        expect(updated).toHaveLength(1);
        expect(updated[0]).toMatchObject({
            created_by: ACTOR, reason: null, po_item_id: null,
            before: { version: 1, lines: { [slug]: { unit_price: "1500.0000" } } },
            after: { version: 2, lines: { [slug]: { unit_price: "1450.0000" } } },
        });
        expect((updated[0]?.before as { header?: unknown }).header).toBeUndefined();
    });

    test("AC31: an ETA change without a reason stores reason null and the two dates", async () => {
        const draft = await create();

        await replace(draft.slug, draft.version, [line()], { expected_delivery_date: new Date("2027-01-15") });

        const [, updated] = await rows(draft.slug);
        expect(updated).toMatchObject({
            type: "DRAFT_UPDATED", reason: null,
            before: { header: { expected_delivery_date: "2027-01-10" } }, after: { header: { expected_delivery_date: "2027-01-15" } },
        });
    });

    test("a change_reason is stored on the row", async () => {
        const draft = await create();

        await replace(draft.slug, draft.version, [line({ unit_price: 1400 })], { change_reason: "Harga baru dari supplier" });

        expect((await rows(draft.slug))[1]?.reason).toBe("Harga baru dari supplier");
    });

    test("S26 (T22 F1): a change_reason above 500 characters answers 400 on change_reason at the service too, and nothing changes", async () => {
        const draft = await create();

        const error = await replace(draft.slug, draft.version, [line({ unit_price: 1400 })], { change_reason: "a".repeat(501) }).then(() => null, (thrown: unknown) => thrown);

        expect(error).toMatchObject({ statusCode: 400 });
        expect(JSON.stringify((error as { details?: unknown }).details)).toContain("change_reason");
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).version).toBe(1);
        expect((await rows(draft.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
    });

    test("a save with no change writes no row but keeps the version rule", async () => {
        const draft = await create();

        const saved = await replace(draft.slug, draft.version, [line()]);

        expect((await rows(draft.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
        expect(saved.version).toBe(2);
    });

    test("a line added and a line removed are null on the other side", async () => {
        const second = await fixture.createItem(`${CODE}-RM2`);
        await fixture.linkSupplier(second.id, (await prisma.supplier.findFirstOrThrow({ where: { code: CODE } })).id, 1000);
        const draft = await create();
        const oldSlug = await lineSlug(draft.slug);

        await replace(draft.slug, draft.version, [fixture.itemLine(second, { ordered_qty: 2, manual_qty: 2, manual_reason: "Stok", unit_price: 1000 })]);

        const lastRow = (await rows(draft.slug))[1];
        const before = lastRow?.before as { lines: Record<string, unknown> };
        const after = lastRow?.after as { lines: Record<string, unknown> };
        expect(before.lines[oldSlug]).toMatchObject({ unit_price: "1500.0000" });
        expect(after.lines[oldSlug]).toBeNull();
        const added = Object.keys(after.lines).find((key) => key !== oldSlug) as string;
        expect(before.lines[added]).toBeNull();
        expect(after.lines[added]).toMatchObject({ unit_price: "1000.0000" });
    });
});

describe("N7: the financials PATCH", () => {
    test("writes a DRAFT_UPDATED row when a value changed", async () => {
        const draft = await create();

        await updateDraftFinancials(draft.slug, { expected_version: draft.version, no_additional_charges: true } as never, system, ACTOR);

        const [, updated] = await rows(draft.slug);
        expect(updated).toMatchObject({
            type: "DRAFT_UPDATED", reason: null, created_by: ACTOR,
            before: { version: 1, header: { no_additional_charges: false } }, after: { version: 2, header: { no_additional_charges: true } },
        });
    });

    test("writes no row when nothing changed", async () => {
        const draft = await create();

        await updateDraftFinancials(draft.slug, { expected_version: draft.version } as never, system, ACTOR);

        expect((await rows(draft.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
    });
});

describe("AB6, D03: no row without a change", () => {
    test("AB6: a replace on PENDING_APPROVAL answers 422 and writes no row", async () => {
        const draft = await create();
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { status: "PENDING_APPROVAL" } });

        const error = await replace(draft.slug, draft.version, [line({ unit_price: 1450 })]).then(() => null, (thrown: unknown) => thrown);

        expect(error).toMatchObject({ statusCode: 422, message: "Hanya draft yang dapat diganti" });
        expect((await rows(draft.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
    });

    test("a failed replace leaves no row: a throw after the write rolls the row back with the PO change", async () => {
        const draft = await create();
        const hooks: CandidateDraftHooks = { assert: async () => undefined, afterWrite: async () => { throw new Error("late failure"); } };

        const error = await replace(draft.slug, draft.version, [line({ unit_price: 1450 })], {}, hooks).then(() => null, (thrown: unknown) => thrown);

        expect((error as Error).message).toBe("late failure");
        expect((await rows(draft.slug)).map((row) => row.type)).toEqual(["DRAFT_CREATED"]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).version).toBe(1);
    });

    test("a failed create leaves no PO and no row", async () => {
        const hooks: CandidateDraftHooks = { assert: async () => undefined, afterWrite: async () => { throw new Error("late failure"); } };

        await createDraft(body([line()]) as never, system, hooks, ACTOR).then(() => null, () => null);

        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: CODE } } })).toBe(0);
        expect(await prisma.purchaseOrderChange.count({ where: { created_by: ACTOR } })).toBe(0);
    });
});
