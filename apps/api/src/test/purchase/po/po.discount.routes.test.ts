import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { ResponsePurchaseOrderSchema as PreDiscountResponseSchema } from "@erp/shared/purchase/po/compat-pre-discount/po.schema.frozen";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { makeDiscountFixture } from "./po-discount.fixture.js";

// T5: the PO routes with a discount charge. README AC5 (route), AC13, AC25 (route), AB2 (create, replace, financials, amend), AB4.
// AB2 amend: RequestPurchaseOrderAmendSchema is strict and the route validates with 400, so a top-level total is refused.
const fx = makeDiscountFixture("pdr");

let writeToken = "";
let readToken = "";
let otherCategoryToken = "";
let amendToken = "";
const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: fx.actor });

beforeAll(async () => {
    writeToken = await staff(["purchase:po:local:write", "purchase:po:local:read"]);
    readToken = await staff(["purchase:po:local:read"]);
    otherCategoryToken = await staff(["purchase:po:import:write", "purchase:po:import:read"]);
    amendToken = await staff(["purchase:po:local:amend", "purchase:po:local:read"]);
});
beforeEach(fx.setup);
afterAll(fx.cleanup);

// The collection root has no trailing slash: "/" → "/api/app/purchase/po", "/?q" → "/api/app/purchase/po?q".
const send = (token: string | null, method: string, path: string, body?: unknown) => app.request(`/api/app/purchase/po${path.replace(/^\/(?=\?|$)/, "")}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
type Envelope = { code?: string; data?: unknown };
const parsedData = async (res: Response) => ResponsePurchaseOrderSchema.parse(((await res.json()) as Envelope).data);
const money = (value: { toFixed: (digits: number) => string }) => value.toFixed(2);
const body = (extra: Record<string, unknown> = {}) => JSON.parse(JSON.stringify(fx.draftBody(extra))) as Record<string, unknown>;
// POST / needs an idempotency key (po-draft-idempotency BR1); PUT does not pick it.
const createBody = (extra: Record<string, unknown> = {}) => ({ ...body(extra), idempotency_key: crypto.randomUUID() });

describe("AC13 / AC25: detail", () => {
    test("AC13: a PO with a discount has charge_discount and the BR7 landed cost; it parses with the shared schema", async () => {
        const draft = await fx.create({ charges: [fx.discount(100_000), fx.thirdParty(50_000)] });

        const res = await send(readToken, "GET", `/${draft.slug}`);

        expect(res.status).toBe(200);
        const detail = await parsedData(res);
        expect(detail.charge_discount).toEqual({ amount: 100_000, amount_idr: 100_000 });
        expect(detail.charge_breakdown?.landed_cost).toEqual({ amount: 950_000, amount_idr: 950_000 });
        expect(detail.charges?.map((charge) => [charge.treatment, charge.amount])).toEqual([["DISCOUNT", 100_000], ["LANDED_COST", 50_000]]);
    });

    test("AC25: a PO without a discount row has no charge_discount and passes the frozen pre-discount schema", async () => {
        const draft = await fx.create({ charges: [fx.thirdParty(50_000)] });

        const detailRes = await send(readToken, "GET", `/${draft.slug}`);
        const listRes = await send(readToken, "GET", `/?supplier_slug=${encodeURIComponent(fx.run)}&scope=draft`);

        expect([detailRes.status, listRes.status]).toEqual([200, 200]);
        const detail = ((await detailRes.json()) as Envelope).data as Record<string, unknown>;
        expect("charge_discount" in detail).toBe(false);
        expect(JSON.stringify(detail)).not.toContain("DISCOUNT");
        expect(PreDiscountResponseSchema.safeParse(detail).success).toBe(true);
        const list = ((await listRes.json()) as Envelope).data as { items: Array<Record<string, unknown>> };
        expect(list.items.length).toBeGreaterThan(0);
        for (const row of list.items) {
            expect("charge_discount" in row).toBe(false);
            expect(PreDiscountResponseSchema.safeParse(row).success).toBe(true);
        }
    });
});

describe("AC5: 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL on each draft writer route", () => {
    test("POST / with a discount above the subtotal", async () => {
        const res = await send(writeToken, "POST", "/", createBody({ charges: [fx.discount(1_000_001)] }));

        expect(res.status).toBe(422);
        expect(((await res.json()) as Envelope).code).toBe("PO_DISCOUNT_EXCEEDS_SUBTOTAL");
    });

    test("PUT /:slug and PATCH /:slug/financials with a discount above the subtotal", async () => {
        const draft = await fx.create();

        const replaced = await send(writeToken, "PUT", `/${draft.slug}`, { ...body({ charges: [fx.discount(1_000_001)] }), expected_version: 1 });
        const financials = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, charges: [fx.discount(1_000_001)] });

        expect([replaced.status, financials.status]).toEqual([422, 422]);
        expect([((await replaced.json()) as Envelope).code, ((await financials.json()) as Envelope).code]).toEqual(["PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PO_DISCOUNT_EXCEEDS_SUBTOTAL"]);
        expect((await fx.stored(draft.slug)).version).toBe(1);
    });

    test("401 without a token", async () => {
        expect((await send(null, "POST", "/", createBody({ charges: [fx.discount(100)] }))).status).toBe(401);
    });
});

describe("AB2: tampered treatment, billed_by, amount, or totals", () => {
    const tampered = (amount: number) => ({ ...fx.discount(amount), treatment: "LANDED_COST", billed_by: "THIRD_PARTY", amount: 1, amount_idr: 1 });

    test("create drops the unknown charge keys and the top-level total; the snapshot equals the master", async () => {
        const res = await send(writeToken, "POST", "/", { ...createBody({ charges: [tampered(100_000)] }), total_amount: 1 });

        expect(res.status).toBe(201);
        const created = await parsedData(res);
        const po = await fx.stored(created.slug);
        expect(po.charges.map((charge) => [charge.treatment, charge.billed_by, money(charge.amount)])).toEqual([["DISCOUNT", "SUPPLIER", "100000.00"]]);
        expect(money(po.total_amount)).toBe("900000.00");
    });

    test("replace drops the unknown keys; the stored totals equal the server formula", async () => {
        const draft = await fx.create();

        const res = await send(writeToken, "PUT", `/${draft.slug}`, { ...body({ charges: [tampered(200_000)] }), expected_version: 1, supplier_payable_amount: 1 });

        expect(res.status).toBe(200);
        const po = await fx.stored(draft.slug);
        expect(po.charges.map((charge) => [charge.treatment, charge.billed_by])).toEqual([["DISCOUNT", "SUPPLIER"]]);
        expect([money(po.total_amount), money(po.supplier_payable_amount)]).toEqual(["800000.00", "800000.00"]);
    });

    test("financials drops the unknown charge keys, and refuses an unknown top-level key", async () => {
        const draft = await fx.create();

        const refused = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, charges: [fx.discount(100_000)], total_amount: 1 });
        const accepted = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, charges: [tampered(300_000)] });

        expect(refused.status).toBeGreaterThanOrEqual(400);
        expect(refused.status).toBeLessThan(500);
        expect(((await refused.json()) as Envelope).code).toBe("VALIDATION_ERROR");
        expect(accepted.status).toBe(200);
        const po = await fx.stored(draft.slug);
        expect(po.charges.map((charge) => [charge.treatment, charge.billed_by, money(charge.amount)])).toEqual([["DISCOUNT", "SUPPLIER", "300000.00"]]);
        expect(money(po.total_amount)).toBe("700000.00");
    });

    test("amend on an ORDERED PO refuses an unknown top-level total and drops the unknown charge keys; the stored totals equal the server values", async () => {
        const ordered = await fx.orderedPo({ charges: [fx.discount(100_000)] });

        const refused = await send(amendToken, "PATCH", `/${ordered.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: ordered.version, reason: "Ubah diskon", charges: [fx.discount(250_000)], total_amount: 1 });

        expect(refused.status).toBe(400);
        expect(((await refused.json()) as Envelope).code).toBe("VALIDATION_ERROR");
        const unchanged = await fx.stored(ordered.slug);
        expect([unchanged.version, money(unchanged.total_amount), money(unchanged.supplier_payable_amount)]).toEqual([ordered.version, "900000.00", "900000.00"]);

        const res = await send(amendToken, "PATCH", `/${ordered.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: ordered.version, reason: "Ubah diskon", charges: [tampered(250_000)] });

        expect(res.status).toBe(200);
        const po = await fx.stored(ordered.slug);
        expect([po.status, po.version]).toEqual(["ORDERED", ordered.version + 1]);
        expect(po.charges.map((charge) => [charge.treatment, charge.billed_by, money(charge.amount), money(charge.amount_idr)])).toEqual([["DISCOUNT", "SUPPLIER", "250000.00", "250000.00"]]);
        expect([money(po.total_amount), money(po.total_amount_idr), money(po.supplier_payable_amount), money(po.supplier_payable_amount_idr)])
            .toEqual(["750000.00", "750000.00", "750000.00", "750000.00"]);
    });
});

describe("AB4: an actor without the PO category key", () => {
    test("draft replace and financials with a discount are 403 FORBIDDEN; the stored charges and totals are unchanged", async () => {
        const draft = await fx.create({ charges: [fx.thirdParty(50_000)] });

        const replaced = await send(otherCategoryToken, "PUT", `/${draft.slug}`, { ...body({ charges: [fx.discount(500_000)] }), expected_version: 1 });
        const financials = await send(otherCategoryToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, charges: [fx.discount(500_000)] });

        expect([replaced.status, financials.status]).toEqual([403, 403]);
        expect([((await replaced.json()) as Envelope).code, ((await financials.json()) as Envelope).code]).toEqual(["FORBIDDEN", "FORBIDDEN"]);
        const po = await fx.stored(draft.slug);
        expect([po.version, money(po.total_amount), po.charges.map((charge) => charge.treatment)]).toEqual([1, "1050000.00", ["LANDED_COST"]]);
    });

    test("financials with a discount and no token is 401; the stored charges and totals are unchanged", async () => {
        const draft = await fx.create({ charges: [fx.thirdParty(50_000)] });

        const res = await send(null, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, charges: [fx.discount(500_000)] });

        expect(res.status).toBe(401);
        const po = await fx.stored(draft.slug);
        expect([po.version, money(po.total_amount), po.charges.map((charge) => charge.treatment)]).toEqual([1, "1050000.00", ["LANDED_COST"]]);
    });
});
