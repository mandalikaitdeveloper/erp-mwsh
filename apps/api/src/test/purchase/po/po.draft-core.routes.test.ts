import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { makeDiscountFixture } from "./po-discount.fixture.js";

// T21 (be-draft): the draft save routes (docs/modules/purchase/draft-po-management/api.md → Create and replace).
// BR8, BR13; AC10, AC26; AB1, AB10. The service rules have their own files (po.draft-core.service.test.ts, po.draft-history.test.ts).
const fx = makeDiscountFixture("pdcr");
let writeToken = "";
let readToken = "";
const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: fx.actor });

beforeAll(async () => {
    writeToken = await staff(["purchase:po:local:write", "purchase:po:local:read"]);
    readToken = await staff(["purchase:po:local:read"]);
});
beforeEach(fx.setup);
afterAll(fx.cleanup);

const send = (token: string | null, method: string, path: string, body?: unknown) => app.request(`/api/app/purchase/po${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const PO_DATE = new Date().toISOString().slice(0, 10);
const line = (extra: Record<string, unknown> = {}) => JSON.parse(JSON.stringify(fx.draftBody().items[0])) as Record<string, unknown> & { item_id: string; unit_id: number } & typeof extra;
const createBody = (extra: Record<string, unknown> = {}) => ({ supplier_slug: fx.run, po_date: PO_DATE, items: [line()], idempotency_key: randomUUID(), ...extra });
const poCount = () => prisma.purchaseOrder.count({ where: { supplier: { code: fx.code } } });
const bodyText = async (res: Response) => JSON.stringify(await res.json());
const activity = (description: string) => prisma.loggingActivity.count({ where: { email: fx.actor, description } });

describe("401 and 403", () => {
    test("401 without a token on create and replace", async () => {
        expect((await send(null, "POST", "", createBody())).status).toBe(401);
        expect((await send(null, "PUT", "/any-slug", { expected_version: 1 })).status).toBe(401);
    });

    test("403 with a read-only token; no PO is written", async () => {
        expect((await send(readToken, "POST", "", createBody())).status).toBe(403);
        expect((await send(readToken, "PUT", "/any-slug", { supplier_slug: fx.run, items: [], expected_version: 1 })).status).toBe(403);
        expect(await poCount()).toBe(0);
    });
});

describe("BR8, AC9: a draft without lines and a line without quantity or price", () => {
    test("a create with 0 lines answers 201, a DRAFT without a PO number", async () => {
        const res = await send(writeToken, "POST", "", createBody({ items: [] }));

        expect(res.status).toBe(201);
        const data = ((await res.json()) as { data: { status: string; po_number: string | null; items: unknown[] } }).data;
        expect([data.status, data.po_number, data.items.length]).toEqual(["DRAFT", null, 0]);
    });

    test("a line without quantity and price answers 201 and a replace may leave them empty", async () => {
        const created = await send(writeToken, "POST", "", createBody({ items: [{ item_id: line().item_id, unit_id: line().unit_id }] }));
        expect(created.status).toBe(201);
        const draft = ((await created.json()) as { data: { slug: string; version: number } }).data;

        const replaced = await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [{ item_id: line().item_id, unit_id: line().unit_id, ordered_qty: null, unit_price: null }], expected_version: draft.version });

        expect(replaced.status).toBe(200);
    });
});

describe("AC10, AC26, BR8: a refused save", () => {
    test("AC10: no supplier answers 400 on supplier_slug and writes nothing", async () => {
        const res = await send(writeToken, "POST", "", createBody({ supplier_slug: undefined, notes: "Urgent" }));

        expect(res.status).toBe(400);
        expect(await bodyText(res)).toContain("supplier_slug");
        expect(await poCount()).toBe(0);
    });

    test("AC26: a second row without an item answers 400 on items.1.item_id", async () => {
        const res = await send(writeToken, "POST", "", createBody({ items: [line(), { unit_id: line().unit_id, ordered_qty: 1, unit_price: 1 }] }));

        expect(res.status).toBe(400);
        const details = ((await res.json()) as { details: Array<{ path: Array<string | number> }> }).details;
        expect(details.map((detail) => detail.path.join("."))).toContain("items.1.item_id");
        expect(await poCount()).toBe(0);
    });

    test("a sync_master_price on an empty price answers 400 on that row's price", async () => {
        const res = await send(writeToken, "POST", "", createBody({ items: [{ ...line(), unit_price: null, sync_master_price: true }] }));

        expect(res.status).toBe(400);
        expect(await bodyText(res)).toContain("unit_price");
    });

    test("AB9, BB46: a sync_master_price on an empty-string price answers 400 on that row's price and the master price stays", async () => {
        const res = await send(writeToken, "POST", "", createBody({ items: [{ ...line(), unit_price: "", sync_master_price: true }] }));

        expect(res.status).toBe(400);
        const details = ((await res.json()) as { details: Array<{ path: Array<string | number> }> }).details;
        expect(details.map((detail) => detail.path.join("."))).toContain("items.0.unit_price");
        const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: fx.item().id, supplier: { code: fx.code } } });
        expect(link.unit_price.toNumber()).toBe(1000);
        expect(await poCount()).toBe(0);
    });
});

describe("AB1, AB10, S10: forged keys", () => {
    test.each([["source"], ["before"], ["after"], ["type"], ["created_by"], ["actor"], ["status"], ["version"]])("a create with %s answers 400", async (key) => {
        const res = await send(writeToken, "POST", "", createBody({ [key]: "FORGED" }));

        expect(res.status).toBe(400);
        expect(await poCount()).toBe(0);
    });

    test.each([["source"], ["before"], ["after"], ["type"], ["created_by"], ["actor"]])("a replace with %s answers 400 and the draft stays", async (key) => {
        const draft = await fx.create();

        const res = await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [], expected_version: draft.version, [key]: "FORGED" });

        expect(res.status).toBe(400);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).version).toBe(draft.version);
    });

    test("po_number, total_amount, and supplier_payable_amount are dropped, never stored (a draft has no PO number)", async () => {
        const res = await send(writeToken, "POST", "", createBody({ po_number: "POL20260101001", total_amount: 1, supplier_payable_amount: 1 }));

        expect(res.status).toBe(201);
        const data = ((await res.json()) as { data: { po_number: string | null; total_amount: number } }).data;
        expect(data.po_number).toBeNull();
        expect(data.total_amount).not.toBe(1);
    });

    test("a forged line key such as manual_priority is dropped by the line schema; the server writes the Priority from `priority` only", async () => {
        const res = await send(writeToken, "POST", "", createBody({ items: [{ ...line(), manual_priority: "PRIORITY" }] }));

        expect(res.status).toBe(201);
        const slug = ((await res.json()) as { data: { slug: string } }).data.slug;
        expect((await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } } })).manual_priority).toBe("NON_PRIORITY");
    });

    test("the deployed web keys destination_warehouse_slug and idempotency_key on PUT stay accepted and ignored (H06)", async () => {
        const draft = await fx.create();

        const res = await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [], expected_version: draft.version, destination_warehouse_slug: "x", idempotency_key: randomUUID() });

        expect(res.status).toBe(200);
    });
});

describe("S26, BR13: change_reason", () => {
    test("above 500 characters answers 400", async () => {
        const draft = await fx.create();

        const res = await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [], expected_version: draft.version, change_reason: "a".repeat(501) });

        expect(res.status).toBe(400);
    });

    test("control characters are removed before the history row stores it", async () => {
        const draft = await fx.create();

        const res = await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [], expected_version: draft.version, change_reason: "Harga\u0000 baru\u0007" });

        expect(res.status).toBe(200);
        const row = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: draft.slug }, type: "DRAFT_UPDATED" } });
        expect(row.reason).toBe("Harga baru");
    });

    test("a reason of control characters only is stored as null", async () => {
        const draft = await fx.create();

        await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [], expected_version: draft.version, change_reason: "\u0000\u0007" });

        expect((await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: draft.slug }, type: "DRAFT_UPDATED" } })).reason).toBeNull();
    });
});

describe("S02: each write calls logActivity", () => {
    test("create, replace, and financials each write one activity row", async () => {
        const created = await send(writeToken, "POST", "", createBody({ items: [] }));
        const draft = ((await created.json()) as { data: { slug: string; version: number } }).data;
        expect(await activity(`Purchase Order draft dibuat ${draft.slug}`)).toBe(1);

        const replaced = await send(writeToken, "PUT", `/${draft.slug}`, { supplier_slug: fx.run, items: [], notes: "n", expected_version: draft.version });
        expect(replaced.status).toBe(200);
        expect(await activity(`Purchase Order draft diganti ${draft.slug}`)).toBe(1);

        const financials = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: draft.version + 1, no_additional_charges: true });
        expect(financials.status).toBe(200);
        expect(await activity(`Biaya/termin Purchase Order draft diubah ${draft.slug}`)).toBe(1);
    });
});
