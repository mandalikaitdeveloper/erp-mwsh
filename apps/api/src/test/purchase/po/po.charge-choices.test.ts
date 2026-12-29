import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createDraft, detail, replaceDraft, updateDraftFinancials } from "../../../modules/application/purchase/po/po.service.js";
import { amendNowForTest } from "../../fixtures/revision.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "./po-gate.fixture.js";
import { markTermsPaidFixture } from "./payment/payment.fixture.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";

// T8: the explicit charge choices on draft create, replace, financials, and amend (BR11, BR14,
// BR17), and the amend key (BR7). AC8, AC11, AC14, AC17, AC26, AC33, AC34, AB5, and the AC20 rows.

const RUN = Date.now().toString(36).slice(-6);
const fixture = poItemFixture(`PCC${RUN}-`);
let rm: PoItemRef;
const CODE = `PCC${RUN}`;
const ACTOR = "pcc@test.local";
const VAT_SLUG = `pcc-vat-${RUN}`;
const FREIGHT_SLUG = `pcc-freight-${RUN}`;
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseReceipt.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    await prisma.warehouse.deleteMany({ where: { slug: `pcc-${RUN}` } });
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: [VAT_SLUG, FREIGHT_SLUG] } } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `pcc-${RUN}`, name: `PCC ${RUN}`, source: "LOCAL", currency: "IDR" } });
    rm = await fixture.createItem(`PCC${RUN}-RM`);
    await fixture.linkSupplier(rm.id, supplier.id, 1000);
    await prisma.warehouse.create({ data: { slug: `pcc-${RUN}`, name: `PCC ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    await prisma.purchaseChargeCategory.create({ data: { slug: VAT_SLUG, name: `PPN ${RUN}`, treatment: "INPUT_VAT", billed_by: "SUPPLIER" } });
    await prisma.purchaseChargeCategory.create({ data: { slug: FREIGHT_SLUG, name: `Ongkir ${RUN}`, treatment: "LANDED_COST", billed_by: "SUPPLIER" } });
});
afterEach(cleanup);

const freight = { label: "Ongkir", charge_type: "FIXED" as const, fixed_amount: 5000, category_slug: FREIGHT_SLUG };
const vat = { label: "PPN", charge_type: "PERCENT" as const, percent_value: 11, category_slug: VAT_SLUG };
const draftBody = (extra: Record<string, unknown> = {}) => ({
    supplier_slug: `pcc-${RUN}`, po_date: new Date(), destination_warehouse_slug: `pcc-${RUN}`,
    items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 10, manual_qty: 10, manual_reason: "Stok", unit_price: 1000, allocations: [] }],
    ...extra,
});
// POST / needs an idempotency key (po-draft-idempotency BR1); PUT does not pick it.
const createBody = (extra: Record<string, unknown> = {}) => ({ ...draftBody(extra), idempotency_key: crypto.randomUUID() });
const create = (extra: Record<string, unknown> = {}) => createDraft(draftBody(extra) as never, system, undefined, ACTOR);
const replace = (slug: string, version: number, extra: Record<string, unknown> = {}) =>
    replaceDraft(slug, { ...draftBody(extra), expected_version: version } as never, system, undefined, ACTOR);
const financials = (slug: string, version: number, extra: Record<string, unknown>) =>
    updateDraftFinancials(slug, { expected_version: version, ...extra } as never, system, ACTOR);
const flagsOf = (slug: string) => prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { no_additional_charges: true, vat_exempt: true, version: true } });
const conflict = { statusCode: 422, code: "PO_CHARGE_CHOICE_CONFLICT" };

/** An ORDERED PO with the given charges: draft → gate → submit → approve, then the flags under test. */
async function orderedPo(flags: { no_additional_charges?: boolean; vat_exempt?: boolean }, charges: unknown[] = []): Promise<{ slug: string; version: number }> {
    const draft = await create({ charges });
    await completeDraftForGate(draft.slug);
    const pending = await submitPurchaseOrderData(draft.slug, { expected_version: 1 }, system, "pcc-submitter@test.local");
    const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: pending.version }, system, "approver@test.local");
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { no_additional_charges: flags.no_additional_charges ?? false, vat_exempt: flags.vat_exempt ?? false } });
    return { slug: ordered.slug, version: ordered.version };
}
const amend = (slug: string, version: number, extra: Record<string, unknown>, by: RequestUser = system) =>
    amendNowForTest(slug, { expected_version: version, reason: "Ubah biaya", idempotency_key: crypto.randomUUID(), ...extra } as never, by, ACTOR);

describe("AC14 / AC26: draft create", () => {
    test("omitted flags store false", async () => {
        const draft = await create();

        expect(await flagsOf(draft.slug)).toMatchObject({ no_additional_charges: false, vat_exempt: false });
        expect(draft).toMatchObject({ no_additional_charges: false, vat_exempt: false });
    });

    test("each flag alone saves", async () => {
        expect((await create({ no_additional_charges: true })).no_additional_charges).toBe(true);
        expect((await create({ vat_exempt: true, charges: [freight] })).vat_exempt).toBe(true);
    });

    test("no_additional_charges with a charge, or vat_exempt with an INPUT_VAT charge, is 422", async () => {
        await expect(create({ no_additional_charges: true, charges: [freight] })).rejects.toMatchObject(conflict);
        await expect(create({ vat_exempt: true, charges: [vat] })).rejects.toMatchObject(conflict);
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: CODE } } })).toBe(0);
    });
});

describe("AC14 / AC26: draft replace", () => {
    test("a full payload that adds a charge and omits the flags is 422 when the stored flag is true", async () => {
        const draft = await create({ no_additional_charges: true });

        await expect(replace(draft.slug, 1, { charges: [freight] })).rejects.toMatchObject(conflict);
        expect(await flagsOf(draft.slug)).toMatchObject({ no_additional_charges: true, version: 1 });
    });

    test("the same full payload without a charge saves and keeps the flag", async () => {
        const draft = await create({ no_additional_charges: true });

        const replaced = await replace(draft.slug, 1, { notes: "Catatan" });

        expect(replaced.no_additional_charges).toBe(true);
    });

    test("an explicit flag change with the charge saves; vat_exempt with an INPUT_VAT charge is 422", async () => {
        const draft = await create({ no_additional_charges: true });

        const replaced = await replace(draft.slug, 1, { charges: [freight], no_additional_charges: false });
        expect(replaced.no_additional_charges).toBe(false);

        await expect(replace(draft.slug, 2, { charges: [vat], vat_exempt: true })).rejects.toMatchObject(conflict);
    });
});

describe("AC14 / AC26 / AC33: financials", () => {
    test("only a new charge on a no_additional_charges draft is 422 and the flag stays true", async () => {
        const draft = await create({ no_additional_charges: true });

        await expect(financials(draft.slug, 1, { charges: [freight] })).rejects.toMatchObject(conflict);
        expect(await flagsOf(draft.slug)).toMatchObject({ no_additional_charges: true, version: 1 });
    });

    test("only new terms save and keep the flag true", async () => {
        const draft = await create({ no_additional_charges: true });

        const saved = await financials(draft.slug, 1, { payment_terms: [{ percent_of_total: 100, due_date: new Date(Date.now() + 30 * 86_400_000) }] });

        expect(saved.no_additional_charges).toBe(true);
    });

    test("AC33: only no_additional_charges true on a draft without charges saves", async () => {
        const draft = await create();

        const saved = await financials(draft.slug, 1, { no_additional_charges: true });

        expect(saved).toMatchObject({ no_additional_charges: true, version: 2 });
    });

    test("only vat_exempt true on a draft with a stored INPUT_VAT charge is 422", async () => {
        const draft = await create({ charges: [vat] });

        await expect(financials(draft.slug, 1, { vat_exempt: true })).rejects.toMatchObject(conflict);
        expect(await flagsOf(draft.slug)).toMatchObject({ vat_exempt: false });
    });
});

describe("AC14: the deferred trigger and a race", () => {
    test("a direct SQL insert of the conflict fails at commit", async () => {
        const draft = await create({ no_additional_charges: true });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
        const category = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: FREIGHT_SLUG } });

        const insert = prisma.$executeRaw`
            INSERT INTO purchase_order_charges (id, slug, po_id, label, charge_type, amount, amount_idr, sort_order, category_id, treatment, billed_by, created_at, updated_at)
            VALUES (${crypto.randomUUID()}, ${`poc-pcc-${RUN}`}, ${po.id}, 'X', 'FIXED', 1, 1, 0, ${category.id}, 'LANDED_COST', 'SUPPLIER', NOW(), NOW())`
            .then((count) => count);

        await expect(insert).rejects.toThrow(/purchase_order_charge_choice_check/);
        expect(await prisma.purchaseOrderCharge.count({ where: { po_id: po.id } })).toBe(0);
    });

    // CODE branch w4 F1 (T07, AC14): the race runs for both conflicts. The flag write and the conflicting charge write
    // each hold an open transaction; the deferred trigger checks at commit, so exactly one commit may succeed.
    const racePairs = [
        { name: "no_additional_charges against a LANDED_COST charge", flag: "no_additional_charges", treatment: "LANDED_COST", categorySlug: () => FREIGHT_SLUG },
        { name: "vat_exempt against an INPUT_VAT charge", flag: "vat_exempt", treatment: "INPUT_VAT", categorySlug: () => VAT_SLUG },
    ] as const;
    test.each(racePairs)("a flag write and a conflicting charge write in parallel: $name, one commits and the other fails", async ({ flag, treatment, categorySlug }) => {
        const draft = await create();
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
        const category = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: categorySlug() } });
        const flagger = new Client({ connectionString: process.env.DATABASE_URL });
        const charger = new Client({ connectionString: process.env.DATABASE_URL });
        await flagger.connect();
        await charger.connect();
        try {
            await flagger.query("BEGIN");
            await charger.query("BEGIN");
            await flagger.query(`UPDATE purchase_orders SET ${flag} = true WHERE id = $1`, [po.id]);
            await charger.query(
                "INSERT INTO purchase_order_charges (id, slug, po_id, label, charge_type, amount, amount_idr, sort_order, category_id, treatment, billed_by, created_at, updated_at) VALUES ($1, $2, $3, 'X', 'FIXED', 1, 1, 0, $4, $5, 'SUPPLIER', NOW(), NOW())",
                [crypto.randomUUID(), `poc-pcc-race-${flag}-${RUN}`, po.id, category.id, treatment]);

            const results = await Promise.allSettled([flagger.query("COMMIT"), charger.query("COMMIT")]);

            const failed = results.filter((result) => result.status === "rejected");
            expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
            // Raw SQL skips the service's PO row lock, so the two deferred triggers (each FOR UPDATE on the PO row at
            // commit) can also deadlock; Postgres then aborts one transaction. Both outcomes reject exactly one writer
            // and keep the invariant. Anything else (for example a connection error) is a defect.
            expect(String((failed[0] as PromiseRejectedResult).reason)).toMatch(/purchase_order_charge_choice_check|deadlock detected/);
            const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { no_additional_charges: true, vat_exempt: true, charges: { select: { treatment: true } } } });
            const conflict = (after.no_additional_charges && after.charges.length > 0) || (after.vat_exempt && after.charges.some((charge) => charge.treatment === "INPUT_VAT"));
            expect(conflict).toBe(false);
        } finally {
            await flagger.end();
            await charger.end();
        }
    });
});

describe("AC17 / AC26 / AC33 / BR14: amend", () => {
    test("adding a charge with no_additional_charges false succeeds; without the flag change it is 422", async () => {
        const po = await orderedPo({ no_additional_charges: true });

        await expect(amend(po.slug, po.version, { charges: [freight] })).rejects.toMatchObject(conflict);
        const { data } = await amend(po.slug, po.version, { charges: [freight], no_additional_charges: false, payment_terms: [] });

        expect(data.no_additional_charges).toBe(false);
    });

    test("adding an INPUT_VAT charge with vat_exempt false succeeds; without it 422", async () => {
        const po = await orderedPo({ no_additional_charges: false, vat_exempt: true }, [freight]);

        await expect(amend(po.slug, po.version, { charges: [freight, vat] })).rejects.toMatchObject(conflict);
        const { data } = await amend(po.slug, po.version, { charges: [freight, vat], vat_exempt: false, payment_terms: [] });

        expect(data.vat_exempt).toBe(false);
    });

    test("AC33: only vat_exempt true saves and is not refused as no change", async () => {
        const po = await orderedPo({ no_additional_charges: true });

        const { data } = await amend(po.slug, po.version, { vat_exempt: true });

        expect(data).toMatchObject({ vat_exempt: true, version: po.version + 1 });
    });

    test("AC33: only vat_exempt true against a stored INPUT_VAT charge is 422 PO_CHARGE_CHOICE_CONFLICT", async () => {
        const po = await orderedPo({}, [vat]);

        await expect(amend(po.slug, po.version, { vat_exempt: true })).rejects.toMatchObject(conflict);
    });

    test("AC33: vat_exempt true when it is already true stays 422 Tidak ada perubahan pada PO", async () => {
        const po = await orderedPo({ no_additional_charges: true, vat_exempt: true });

        await expect(amend(po.slug, po.version, { vat_exempt: true })).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", message: "Tidak ada perubahan pada PO" });
    });

    // The detail field amend_choice_changes is T9 (plan); T8 writes the row and the activity.
    test("AC34 / BR17: a flag change writes before and after into the AMENDED row and the activity", async () => {
        const po = await orderedPo({ no_additional_charges: true });

        const { activity } = await amend(po.slug, po.version, { vat_exempt: true });

        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change.before).toMatchObject({ vat_exempt: false });
        expect(change.after).toMatchObject({ vat_exempt: true });
        expect(change.before).not.toHaveProperty("no_additional_charges");
        expect(activity).toContain("Non-PPN false→true");
    });

    test("AC34: a flag change with a price change keeps both in the audit", async () => {
        const po = await orderedPo({ no_additional_charges: true });
        const item = (await detail(po.slug, system)).items?.[0];

        await amend(po.slug, po.version, { vat_exempt: true, items: [{ item_slug: item?.slug ?? "", unit_price: 1100 }], payment_terms: [] });

        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: po.slug }, type: "AMENDED" } });
        expect(change.after).toMatchObject({ vat_exempt: true, items: [{ unit_price: 1100 }] });
    });
});

describe("AC20 / AC8 / AC11 / AB5: routes", () => {
    let amendToken = "";
    let orderOnlyToken = "";
    let writeToken = "";
    let readToken = "";
    const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
    beforeAll(async () => {
        amendToken = await staff(["purchase:po:local:amend"]);
        orderOnlyToken = await staff(["purchase:po:local:order"]);
        writeToken = await staff(["purchase:po:local:write"]);
        readToken = await staff(["purchase:po:local:read"]);
    });
    afterAll(cleanup);
    const send = (token: string | null, method: string, path: string, body: unknown) => app.request(`/api/app/purchase/po${path}`, {
        method, headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
    });
    const codeOf = async (res: Response): Promise<string> => ((await res.json()) as { code: string }).code;

    describe("PATCH /:slug/amend", () => {
        test("401 without a token", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            expect((await send(null, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "x", vat_exempt: true })).status).toBe(401);
        });

        test("AC8 / AB5: 403 with order but not amend", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            const res = await send(orderOnlyToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "x", vat_exempt: true });

            expect(res.status).toBe(403);
            expect((await flagsOf(po.slug)).vat_exempt).toBe(false);
        });

        test("200 with the amend key", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            const res = await send(amendToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "Non-PPN", vat_exempt: true });

            expect(res.status).toBe(200);
        });

        test("AC11: 200 for a price amend of an open line on a PARTIALLY_RECEIVED PO", async () => {
            const po = await orderedPo({ no_additional_charges: true });
            await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { status: "PARTIALLY_RECEIVED" } });
            const item = (await detail(po.slug, system)).items?.[0];

            const res = await send(amendToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "Harga", items: [{ item_slug: item?.slug, unit_price: 1200 }], payment_terms: [] });

            expect(res.status).toBe(200);
        });

        test("422 PO_CHARGE_CHOICE_CONFLICT", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            const res = await send(amendToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "x", charges: [freight] });

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("PO_CHARGE_CHOICE_CONFLICT");
        });

        test("409 STALE_PURCHASE_ORDER_VERSION", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            const res = await send(amendToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version + 5, reason: "x", vat_exempt: true });

            expect(res.status).toBe(409);
            expect(await codeOf(res)).toBe("STALE_PURCHASE_ORDER_VERSION");
        });

        test("404 NOT_FOUND for an unknown slug", async () => {
            expect((await send(amendToken, "PATCH", `/missing-${RUN}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: 1, reason: "x", vat_exempt: true })).status).toBe(404);
        });

        test("400 AMEND_CURRENCY_REQUIRES_ALL_PRICES for a currency change without prices", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            const res = await send(amendToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "x", currency: "USD", exchange_rate: 16000 });

            expect(res.status).toBe(400);
            expect(await codeOf(res)).toBe("AMEND_CURRENCY_REQUIRES_ALL_PRICES");
        });

        test("422 VALIDATION_ERROR for a wrong status", async () => {
            const draft = await create();

            const res = await send(amendToken, "PATCH", `/${draft.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: 1, reason: "x", vat_exempt: true });

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("VALIDATION_ERROR");
        });

        test("400 VALIDATION_ERROR on a schema error", async () => {
            const po = await orderedPo({ no_additional_charges: true });

            expect((await send(amendToken, "PATCH", `/${po.slug}/amend`, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "x" })).status).toBe(400);
        });
    });

    describe("POST / (draft create)", () => {
        test("401 without a token", async () => {
            expect((await send(null, "POST", "", createBody())).status).toBe(401);
        });

        test("403 without the write key", async () => {
            expect((await send(readToken, "POST", "", createBody())).status).toBe(403);
        });

        test("201 with omitted flags stored false", async () => {
            const res = await send(writeToken, "POST", "", createBody());

            expect(res.status).toBe(201);
            expect(((await res.json()) as { data: { no_additional_charges: boolean } }).data.no_additional_charges).toBe(false);
        });

        test("422 PO_CHARGE_CHOICE_CONFLICT", async () => {
            const res = await send(writeToken, "POST", "", createBody({ no_additional_charges: true, charges: [freight] }));

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("PO_CHARGE_CHOICE_CONFLICT");
        });

        test("422 VALIDATION_ERROR for a draft rule (quantity sum)", async () => {
            const res = await send(writeToken, "POST", "", createBody({ items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 10, manual_qty: 5, manual_reason: "Stok", unit_price: 1000, allocations: [] }] }));

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("VALIDATION_ERROR");
        });

        test("404 NOT_FOUND for a deleted supplier", async () => {
            await prisma.supplier.update({ where: { code: CODE }, data: { deleted_at: new Date() } });

            expect((await send(writeToken, "POST", "", createBody())).status).toBe(404);
        });

        test("400 VALIDATION_ERROR on a schema error", async () => {
            expect((await send(writeToken, "POST", "", createBody({ no_additional_charges: "yes" }))).status).toBe(400);
        });
    });

    describe("PUT /:slug (draft replace)", () => {
        test("401 without a token", async () => {
            const draft = await create();

            expect((await send(null, "PUT", `/${draft.slug}`, { ...draftBody(), expected_version: 1 })).status).toBe(401);
        });

        test("403 without the write key", async () => {
            const draft = await create();

            expect((await send(readToken, "PUT", `/${draft.slug}`, { ...draftBody(), expected_version: 1 })).status).toBe(403);
        });

        test("200 and the flags are accepted", async () => {
            const draft = await create();

            const res = await send(writeToken, "PUT", `/${draft.slug}`, { ...draftBody(), expected_version: 1, no_additional_charges: true, vat_exempt: true });

            expect(res.status).toBe(200);
            expect(await flagsOf(draft.slug)).toMatchObject({ no_additional_charges: true, vat_exempt: true });
        });

        test("422 PO_CHARGE_CHOICE_CONFLICT", async () => {
            const draft = await create({ no_additional_charges: true });

            const res = await send(writeToken, "PUT", `/${draft.slug}`, { ...draftBody(), expected_version: 1, charges: [freight] });

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("PO_CHARGE_CHOICE_CONFLICT");
        });

        test("409 STALE_PURCHASE_ORDER_VERSION", async () => {
            const draft = await create();

            const res = await send(writeToken, "PUT", `/${draft.slug}`, { ...draftBody(), expected_version: 9 });

            expect(res.status).toBe(409);
            expect(await codeOf(res)).toBe("STALE_PURCHASE_ORDER_VERSION");
        });

        test("404 NOT_FOUND for an unknown slug", async () => {
            expect((await send(writeToken, "PUT", `/missing-${RUN}`, { ...draftBody(), expected_version: 1 })).status).toBe(404);
        });

        test("422 VALIDATION_ERROR for a draft rule (quantity sum)", async () => {
            const draft = await create();

            const res = await send(writeToken, "PUT", `/${draft.slug}`, { ...draftBody({ items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 10, manual_qty: 5, manual_reason: "Stok", unit_price: 1000, allocations: [] }] }), expected_version: 1 });

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("VALIDATION_ERROR");
        });
    });

    describe("PATCH /:slug/financials", () => {
        test("401 without a token", async () => {
            const draft = await create();

            expect((await send(null, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, no_additional_charges: true })).status).toBe(401);
        });

        test("403 without the write key", async () => {
            const draft = await create();

            expect((await send(readToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, no_additional_charges: true })).status).toBe(403);
        });

        test("AC33: 200 for a flag-only request (shared schema)", async () => {
            const draft = await create();

            const res = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, no_additional_charges: true });

            expect(res.status).toBe(200);
            expect((await flagsOf(draft.slug)).no_additional_charges).toBe(true);
        });

        test("422 PO_CHARGE_CHOICE_CONFLICT for a flag against a stored charge, not 400", async () => {
            const draft = await create({ charges: [vat] });

            const res = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, vat_exempt: true });

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("PO_CHARGE_CHOICE_CONFLICT");
        });

        test("409 STALE_PURCHASE_ORDER_VERSION", async () => {
            const draft = await create();

            const res = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 4, no_additional_charges: true });

            expect(res.status).toBe(409);
            expect(await codeOf(res)).toBe("STALE_PURCHASE_ORDER_VERSION");
        });

        test("404 NOT_FOUND for an unknown slug", async () => {
            expect((await send(writeToken, "PATCH", `/missing-${RUN}/financials`, { expected_version: 1, no_additional_charges: true })).status).toBe(404);
        });

        test("422 VALIDATION_ERROR for a draft rule (a PAID term on the draft)", async () => {
            const draft = await create({ payment_terms: [{ percent_of_total: 100, due_date: new Date(Date.now() + 30 * 86_400_000) }] });
            await markTermsPaidFixture((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } })).id, ACTOR);

            const res = await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, no_additional_charges: true });

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("VALIDATION_ERROR");
        });

        test("400 VALIDATION_ERROR for terms that do not sum to 100", async () => {
            const draft = await create();

            expect((await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1, payment_terms: [{ percent_of_total: 40, due_date: "2027-01-01" }] })).status).toBe(400);
        });

        test("400 VALIDATION_ERROR for an empty request", async () => {
            const draft = await create();

            expect((await send(writeToken, "PATCH", `/${draft.slug}/financials`, { expected_version: 1 })).status).toBe(400);
        });
    });
});
