import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { ResponsePurchaseReceiptSchema, type ResponsePurchaseReceiptDTO } from "@erp/shared/purchase/receipt/receipt.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import {
    cleanupGeneralReceiptFixtures,
    GR_ACTOR,
    seedGeneralPo,
    stockEffectCounts,
    type GeneralPoFixture,
} from "./general-receipt.fixture.js";

/*
 * Plan T27 (IM25, AC18, AC23, AB16, S11, D12, D14): general receipt and reversal. No QC, no lot, no stock.
 */

let receiveToken: string;
let reverseToken: string;
let bothToken: string;
let noPermToken: string;
let fragranceReceiveToken: string;
let superToken: string;

const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
const mint = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: GR_ACTOR } as never);

beforeAll(async () => {
    receiveToken = await mint(["purchase:po:local:receive"]);
    reverseToken = await mint(["purchase:po:local:reverse"]);
    bothToken = await mint(["purchase:po:local:receive", "purchase:po:local:reverse"]);
    noPermToken = await mint([]);
    fragranceReceiveToken = await mint(["purchase:po:fragrance:receive"]);
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local",
    } as never);
});

afterEach(cleanupGeneralReceiptFixtures);

type Fixture = GeneralPoFixture;

const receive = async (token: string, fixture: Fixture, body: Record<string, unknown>) =>
    app.request(`/api/app/purchase/po/${fixture.po_slug}/general-receipts`, {
        method: "POST", headers: auth(token), body: JSON.stringify(body),
    });

const lineBody = (fixture: Fixture, lines: Array<[number, number]>, extra: Record<string, unknown> = {}) => ({
    idempotency_key: crypto.randomUUID(),
    items: lines.map(([index, qty]) => ({ po_item_slug: fixture.lines[index]!.slug, qty })),
    ...extra,
});

const reverse = (token: string, fixture: Fixture, receiptSlug: string, body: Record<string, unknown>) =>
    app.request(`/api/app/purchase/po/${fixture.po_slug}/general-receipts/${receiptSlug}/reverse`, {
        method: "POST", headers: auth(token), body: JSON.stringify(body),
    });

const poStatus = async (fixture: Fixture) =>
    (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.po_id }, select: { status: true } })).status;

const data = async (res: Response): Promise<ResponsePurchaseReceiptDTO> =>
    ResponsePurchaseReceiptSchema.parse((await res.json() as { data: unknown }).data);

const code = async (res: Response) => (await res.json() as { code: string }).code;

describe("general receipt: AC18 and the stock-free path (IM25)", () => {
    test("receives a general line with no QC Incoming, no lot, and no stock effect", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });
        const before = await stockEffectCounts(fixture.lines.map((line) => line.item_id));

        const res = await receive(receiveToken, fixture, lineBody(fixture, [[0, 10]]));

        expect(res.status).toBe(201);
        const receipt = await data(res);
        expect(receipt.type).toBe("RECEIPT");
        expect(receipt.warehouse).toBeNull();
        expect(receipt.items).toHaveLength(1);
        expect(receipt.items[0]).toMatchObject({ qty: 10, type: "RECEIPT", is_reversible: true });
        expect(receipt.items[0]!.qc_lot ?? null).toBeNull();
        expect(await stockEffectCounts(fixture.lines.map((line) => line.item_id))).toEqual(before);
        const row = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { slug: receipt.items[0]!.slug } });
        expect(row.stock_movement_id).toBeNull();
        expect(await poStatus(fixture)).toBe("RECEIVED");
    });

    test("writes an activity log line for the receipt", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const res = await receive(receiveToken, fixture, lineBody(fixture, [[0, 5]]));

        expect(res.status).toBe(201);
        const logged = await prisma.loggingActivity.count({ where: { email: GR_ACTOR, description: { contains: "general receipt" } } });
        expect(logged).toBe(1);
    });

    test("refuses a stale expected_version with 409", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const res = await receive(receiveToken, fixture, lineBody(fixture, [[0, 5]], { expected_version: fixture.version + 3 }));

        expect(res.status).toBe(409);
    });

    test("refuses a PO that cannot receive (DRAFT) with 409 PURCHASE_PO_NOT_RECEIVABLE", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }], status: "DRAFT" });

        const res = await receive(receiveToken, fixture, lineBody(fixture, [[0, 5]]));

        expect(res.status).toBe(409);
        expect(await code(res)).toBe("PURCHASE_PO_NOT_RECEIVABLE");
    });

    test("answers 404 for an unknown PO and for a PO line that is not on this PO", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });
        const other = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const unknown = await app.request("/api/app/purchase/po/gr27-po-missing/general-receipts", {
            method: "POST", headers: auth(receiveToken), body: JSON.stringify(lineBody(fixture, [[0, 1]])),
        });
        const foreign = await receive(receiveToken, fixture, {
            idempotency_key: crypto.randomUUID(), items: [{ po_item_slug: other.lines[0]!.slug, qty: 1 }],
        });

        expect(unknown.status).toBe(404);
        expect(foreign.status).toBe(404);
        expect(await code(foreign)).toBe("PURCHASE_PO_ITEM_NOT_FOUND");
    });

    test("rejects a client kind flag, a missing key, and a zero quantity with 400", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const flag = await receive(receiveToken, fixture, lineBody(fixture, [[0, 1]], { is_general: true }));
        const noKey = await receive(receiveToken, fixture, { items: [{ po_item_slug: fixture.lines[0]!.slug, qty: 1 }] });
        const zero = await receive(receiveToken, fixture, lineBody(fixture, [[0, 0]]));

        expect([flag.status, noKey.status, zero.status]).toEqual([400, 400, 400]);
    });
});

describe("general receipt: AC23 partial receipts on a mixed PO", () => {
    test("receives 3 then 7 of 10; the RM line still waits for QC and the PO status counts both lines", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }, { kind: "rm", qty: 4 }] });

        const first = await receive(receiveToken, fixture, lineBody(fixture, [[0, 3]]));
        expect(first.status).toBe(201);
        expect(await poStatus(fixture)).toBe("PARTIALLY_RECEIVED");

        const second = await receive(receiveToken, fixture, lineBody(fixture, [[0, 7]]));
        expect(second.status).toBe(201);
        // The general line is received in full, the RM line has no receipt: the PO is not RECEIVED.
        expect(await poStatus(fixture)).toBe("PARTIALLY_RECEIVED");
        const rmReceipts = await prisma.purchaseReceiptItem.count({ where: { po_item_id: fixture.lines[1]!.id } });
        expect(rmReceipts).toBe(0);
        const generalNet = await prisma.purchaseReceiptItem.aggregate({
            where: { po_item_id: fixture.lines[0]!.id }, _sum: { qty: true },
        });
        expect(Number(generalNet._sum.qty)).toBe(10);
    });

    test("refuses a receipt above the remaining quantity with 409 and writes nothing", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });
        await receive(receiveToken, fixture, lineBody(fixture, [[0, 3]]));

        const res = await receive(receiveToken, fixture, lineBody(fixture, [[0, 8]]));

        expect(res.status).toBe(409);
        expect(await code(res)).toBe("PURCHASE_RECEIPT_QTY_EXCEEDS_OPEN");
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
    });

    test("a parallel pair over the remaining quantity lets one through and refuses the other", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });

        const results = await Promise.all([
            receive(receiveToken, fixture, lineBody(fixture, [[0, 6]])),
            receive(receiveToken, fixture, lineBody(fixture, [[0, 6]])),
        ]);

        expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
        const net = await prisma.purchaseReceiptItem.aggregate({
            where: { po_item_id: fixture.lines[0]!.id }, _sum: { qty: true },
        });
        expect(Number(net._sum.qty)).toBe(6);
    });
});

describe("general receipt: idempotency (S11)", () => {
    test("a replay with the same key and payload returns the first receipt and writes one row", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });
        const body = lineBody(fixture, [[0, 4]]);

        const first = await receive(receiveToken, fixture, body);
        const replay = await receive(receiveToken, fixture, body);

        expect(first.status).toBe(201);
        expect(replay.status).toBe(201);
        expect((await data(replay)).slug).toBe((await data(first)).slug);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
        expect(await prisma.loggingActivity.count({ where: { email: GR_ACTOR, description: { contains: "general receipt" } } })).toBe(1);
    });

    test("the same key with another payload answers 409 PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });
        const key = crypto.randomUUID();
        await receive(receiveToken, fixture, { idempotency_key: key, items: [{ po_item_slug: fixture.lines[0]!.slug, qty: 2 }] });

        const res = await receive(receiveToken, fixture, { idempotency_key: key, items: [{ po_item_slug: fixture.lines[0]!.slug, qty: 3 }] });

        expect(res.status).toBe(409);
        expect(await code(res)).toBe("PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT");
    });

    test("two parallel identical requests produce one effect", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });
        const body = lineBody(fixture, [[0, 10]]);

        const results = await Promise.all([receive(receiveToken, fixture, body), receive(receiveToken, fixture, body)]);

        expect(results.map((res) => res.status)).toEqual([201, 201]);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(1);
    });
});

describe("general receipt: AB16 kind from the database, under the item lock", () => {
    test("refuses an RM-role line and an FG-only line with 400 QC_RECEIPT_REQUIRED and no receipt", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "rm", qty: 5 }, { kind: "fg", qty: 5 }, { kind: "general", qty: 5 }] });

        const rm = await receive(receiveToken, fixture, lineBody(fixture, [[0, 1]]));
        const fg = await receive(receiveToken, fixture, lineBody(fixture, [[1, 1]]));
        const mixed = await receive(receiveToken, fixture, lineBody(fixture, [[2, 1], [0, 1]]));

        expect([rm.status, fg.status, mixed.status]).toEqual([400, 400, 400]);
        expect(await code(rm)).toBe("QC_RECEIPT_REQUIRED");
        expect(await code(mixed)).toBe("QC_RECEIPT_REQUIRED");
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(0);
    });

    test("waits for the item row lock before it reads the kind (held-lock race)", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });
        const itemId = fixture.lines[0]!.item_id;
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
            locked();
            await gate;
        });
        await lockTaken;

        let settled = false;
        const pending = receive(receiveToken, fixture, lineBody(fixture, [[0, 5]])).then((res) => { settled = true; return res; });
        await Bun.sleep(400);
        const waitedWhileHeld = !settled;
        release();
        await holder;
        const res = await pending;

        expect(waitedWhileHeld).toBe(true);
        expect(res.status).toBe(201);
    });
});

describe("general receipt reversal (D12)", () => {
    const seedReceived = async (qty = 10, received = 10) => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty }, { kind: "rm", qty: 2 }] });
        const res = await receive(receiveToken, fixture, lineBody(fixture, [[0, received]]));
        return { fixture, receipt: await data(res) };
    };

    test("reverses with a reason: a REVERSAL receipt, no stock, the quantity reopened, an activity log line", async () => {
        const { fixture, receipt } = await seedReceived();
        const before = await stockEffectCounts(fixture.lines.map((line) => line.item_id));

        const res = await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "Barang salah kirim" });

        expect(res.status).toBe(201);
        const reversal = await data(res);
        expect(reversal.type).toBe("REVERSAL");
        expect(reversal.warehouse).toBeNull();
        expect(reversal.items[0]).toMatchObject({ qty: 10, type: "REVERSAL", reversal_reason: "Barang salah kirim", reversal_of_item_slug: receipt.items[0]!.slug });
        expect(await stockEffectCounts(fixture.lines.map((line) => line.item_id))).toEqual(before);
        expect(await poStatus(fixture)).toBe("ORDERED");
        expect(await prisma.loggingActivity.count({ where: { email: GR_ACTOR, description: { contains: "general receipt" } } })).toBe(2);
        // The remaining quantity is open again: the full quantity can be received once more.
        const again = await receive(receiveToken, fixture, lineBody(fixture, [[0, 10]]));
        expect(again.status).toBe(201);
    });

    test("a partial receipt reversed leaves the other receipt standing", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 10 }] });
        const first = await data(await receive(receiveToken, fixture, lineBody(fixture, [[0, 3]])));
        await receive(receiveToken, fixture, lineBody(fixture, [[0, 7]]));
        expect(await poStatus(fixture)).toBe("RECEIVED");

        const res = await reverse(reverseToken, fixture, first.slug, { idempotency_key: crypto.randomUUID(), reason: "Hitung ulang" });

        expect(res.status).toBe(201);
        expect(await poStatus(fixture)).toBe("PARTIALLY_RECEIVED");
    });

    test("requires a reason and a key (400)", async () => {
        const { fixture, receipt } = await seedReceived();

        const noReason = await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID() });
        const blank = await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "   " });
        const noKey = await reverse(reverseToken, fixture, receipt.slug, { reason: "Salah" });

        expect([noReason.status, blank.status, noKey.status]).toEqual([400, 400, 400]);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id, type: "REVERSAL" } })).toBe(0);
    });

    test("a replay with the same key returns the first reversal; one effect", async () => {
        const { fixture, receipt } = await seedReceived();
        const body = { idempotency_key: crypto.randomUUID(), reason: "Salah kirim" };

        const first = await reverse(reverseToken, fixture, receipt.slug, body);
        const replay = await reverse(reverseToken, fixture, receipt.slug, body);

        expect(replay.status).toBe(201);
        expect((await data(replay)).slug).toBe((await data(first)).slug);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id, type: "REVERSAL" } })).toBe(1);
    });

    test("the same key with another reason answers 409 PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT", async () => {
        const { fixture, receipt } = await seedReceived();
        const key = crypto.randomUUID();
        await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: key, reason: "Salah kirim" });

        const res = await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: key, reason: "Alasan lain" });

        expect(res.status).toBe(409);
        expect(await code(res)).toBe("PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT");
    });

    test("a second reversal of the same receipt with a new key answers 409 PURCHASE_RECEIPT_ALREADY_REVERSED", async () => {
        const { fixture, receipt } = await seedReceived();
        await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "Pertama" });

        const res = await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "Kedua" });

        expect(res.status).toBe(409);
        expect(await code(res)).toBe("PURCHASE_RECEIPT_ALREADY_REVERSED");
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id, type: "REVERSAL" } })).toBe(1);
    });

    test("two parallel reversals with different keys: one 201 and one 409", async () => {
        const { fixture, receipt } = await seedReceived();

        const results = await Promise.all([
            reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "A" }),
            reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "B" }),
        ]);

        expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id, type: "REVERSAL" } })).toBe(1);
    });

    test("refuses to reverse a reversal receipt (409) and an unknown receipt (404)", async () => {
        const { fixture, receipt } = await seedReceived();
        const reversal = await data(await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "Pertama" }));

        const again = await reverse(reverseToken, fixture, reversal.slug, { idempotency_key: crypto.randomUUID(), reason: "Balik" });
        const unknown = await reverse(reverseToken, fixture, "receipt-missing", { idempotency_key: crypto.randomUUID(), reason: "Hilang" });

        expect(again.status).toBe(409);
        expect(unknown.status).toBe(404);
    });

    test("refuses to reverse a QC receipt (a receipt with a warehouse) through this endpoint with 400 QC_RECEIPT_REQUIRED", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "rm", qty: 5 }] });
        const warehouse = await prisma.warehouse.create({
            data: { slug: `gr27-wh-${Date.now().toString(36)}`, name: "GR27 warehouse", type: ["RAW_MATERIAL"], updated_by: GR_ACTOR },
        });
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: `gr27-rcpt-${Date.now().toString(36)}`, receipt_number: `GR27-${Date.now().toString(36)}`.slice(0, 20),
                po_id: fixture.po_id, warehouse_id: warehouse.id, type: "RECEIPT", receipt_date: new Date(),
                idempotency_key: crypto.randomUUID(), request_hash: "x", po_version: 1, created_by: GR_ACTOR,
            },
        });
        await prisma.purchaseReceiptItem.create({
            data: { slug: `gr27-ri-${Date.now().toString(36)}`, receipt_id: receipt.id, po_id: fixture.po_id, po_item_id: fixture.lines[0]!.id, type: "RECEIPT", qty: 2, created_by: GR_ACTOR },
        });

        const res = await reverse(reverseToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "Coba" });

        expect(res.status).toBe(400);
        expect(await code(res)).toBe("QC_RECEIPT_REQUIRED");
    });
});

describe("general receipt: auth matrix (S01, PO category keys)", () => {
    test("401 without a token on both endpoints", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const post = await app.request(`/api/app/purchase/po/${fixture.po_slug}/general-receipts`, {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(lineBody(fixture, [[0, 1]])),
        });
        const rev = await app.request(`/api/app/purchase/po/${fixture.po_slug}/general-receipts/x/reverse`, {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idempotency_key: crypto.randomUUID(), reason: "x" }),
        });

        expect([post.status, rev.status]).toEqual([401, 401]);
    });

    test("403 for a token without any receive or reverse key", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const post = await receive(noPermToken, fixture, lineBody(fixture, [[0, 1]]));
        const rev = await reverse(noPermToken, fixture, "x", { idempotency_key: crypto.randomUUID(), reason: "x" });

        expect([post.status, rev.status]).toEqual([403, 403]);
    });

    test("403 when the key belongs to another PO category (fragrance key on a local PO)", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const res = await receive(fragranceReceiveToken, fixture, lineBody(fixture, [[0, 1]]));

        expect(res.status).toBe(403);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: fixture.po_id } })).toBe(0);
    });

    test("receive does not allow reverse and reverse does not allow receive", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });
        const receipt = await data(await receive(receiveToken, fixture, lineBody(fixture, [[0, 5]])));

        const reverseWithReceiveKey = await reverse(receiveToken, fixture, receipt.slug, { idempotency_key: crypto.randomUUID(), reason: "x" });
        const receiveWithReverseKey = await receive(reverseToken, fixture, lineBody(fixture, [[0, 1]]));

        expect([reverseWithReceiveKey.status, receiveWithReverseKey.status]).toEqual([403, 403]);
    });

    test("the exact keys and a system token succeed", async () => {
        const fixture = await seedGeneralPo({ lines: [{ kind: "general", qty: 5 }] });

        const byKey = await receive(bothToken, fixture, lineBody(fixture, [[0, 2]]));
        const bySystem = await receive(superToken, fixture, lineBody(fixture, [[0, 3]]));

        expect([byKey.status, bySystem.status]).toEqual([201, 201]);
    });
});
