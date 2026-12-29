import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { makeDiscountFixture } from "./po-discount.fixture.js";

// T3: POST /api/app/purchase/po with idempotency_key (docs/modules/purchase/po-draft-idempotency/README.md
// AC1, AC2, AC3, AC5, AC7, AB1–AB4; replace and cancel ignore the key).
const fx = makeDiscountFixture("pdir");
const otherActor = "pdir-other@test.local";

let writeToken = "";
let writeOnlyToken = "";
let readToken = "";
let orderToken = "";
let otherActorToken = "";
const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: fx.actor });

beforeAll(async () => {
    writeToken = await staff(["purchase:po:local:write", "purchase:po:local:read"]);
    writeOnlyToken = await staff(["purchase:po:local:write"]);
    readToken = await staff(["purchase:po:local:read"]);
    orderToken = await staff(["purchase:po:local:order", "purchase:po:local:read"]);
    otherActorToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: ["purchase:po:local:write", "purchase:po:local:read"], is_system: false, email: otherActor });
});
beforeEach(fx.setup);
afterAll(async () => {
    await fx.cleanup();
    await prisma.loggingActivity.deleteMany({ where: { email: otherActor } });
});

const send = (token: string | null, method: string, path: string, body?: unknown) => app.request(`/api/app/purchase/po${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
type Envelope = { code?: string; data?: unknown };
const parsedData = async (res: Response) => ResponsePurchaseOrderSchema.parse(((await res.json()) as Envelope).data);
// One fixed po_date: draftBody() takes new Date() per call, and a replay needs the same body.
const PO_DATE = new Date().toISOString().slice(0, 10);
const body = (key: string | undefined, qty?: number) =>
    ({ ...(JSON.parse(JSON.stringify(fx.draftBody({ po_date: PO_DATE }, qty))) as Record<string, unknown>), ...(key === undefined ? {} : { idempotency_key: key }) });
const poCount = () => prisma.purchaseOrder.count({ where: { supplier: { code: fx.code } } });
const keyRowCount = (key: string) => prisma.purchaseCandidateDraftRequest.count({ where: { idempotency_key: key } });

describe("AC1: the key is required and must be a UUID", () => {
    test("a create without idempotency_key is 400 and writes no PO", async () => {
        const res = await send(writeToken, "POST", "", body(undefined));

        expect(res.status).toBe(400);
        expect(await poCount()).toBe(0);
    });

    test("a create with a key that is not a UUID is 400 and writes no PO", async () => {
        const res = await send(writeToken, "POST", "", body("not-a-uuid"));

        expect(res.status).toBe(400);
        expect(await poCount()).toBe(0);
    });
});

describe("AC2 / AB1: a replay with the same key and body", () => {
    test("returns 201 with the same slug; one PO and one CREATE activity row", async () => {
        const key = randomUUID();

        const first = await send(writeToken, "POST", "", body(key));
        const second = await send(writeToken, "POST", "", body(key));

        expect([first.status, second.status]).toEqual([201, 201]);
        const firstPo = await parsedData(first);
        expect((await parsedData(second)).slug).toBe(firstPo.slug);
        expect(await poCount()).toBe(1);
        expect(await keyRowCount(key)).toBe(1);
        const activity = await prisma.loggingActivity.count({ where: { email: fx.actor, activity: "CREATE", description: `Purchase Order draft dibuat ${firstPo.slug}` } });
        expect(activity).toBe(1);
    });
});

describe("AC3 / AB2: the same key with another body", () => {
    test("is 409 IDEMPOTENCY_CONFLICT; the PO count does not change", async () => {
        const key = randomUUID();
        await send(writeToken, "POST", "", body(key));

        const res = await send(writeToken, "POST", "", body(key, 999));

        expect(res.status).toBe(409);
        expect(((await res.json()) as Envelope).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await poCount()).toBe(1);
    });
});

describe("AC5 / AB3: the same key from two actors", () => {
    test("gives two POs; the second actor never gets the first actor's PO", async () => {
        const key = randomUUID();

        const mine = await send(writeToken, "POST", "", body(key));
        const theirs = await send(otherActorToken, "POST", "", body(key));

        expect([mine.status, theirs.status]).toEqual([201, 201]);
        expect((await parsedData(theirs)).slug).not.toBe((await parsedData(mine)).slug);
        expect(await poCount()).toBe(2);
    });
});

describe("AC7 / AB4: a replay without read permission on the PO category", () => {
    test("is 403 and writes no new PO", async () => {
        const key = randomUUID();
        expect((await send(writeToken, "POST", "", body(key))).status).toBe(201);

        const res = await send(writeOnlyToken, "POST", "", body(key));

        expect(res.status).toBe(403);
        expect(await poCount()).toBe(1);
    });
});

describe("replace and cancel ignore idempotency_key", () => {
    test("PUT /:slug with a key replaces the draft and writes no key row", async () => {
        const draft = await fx.create();
        const key = randomUUID();

        const res = await send(writeToken, "PUT", `/${draft.slug}`, { ...body(key, 500), expected_version: draft.version });

        expect(res.status).toBe(200);
        expect((await parsedData(res)).version).toBe(2);
        expect(await keyRowCount(key)).toBe(0);
    });

    // T14 (BR23): the cancel is a request. Its key lives in the decision request table, never in the draft key table.
    test("PATCH /:slug/cancel with a key requests the cancel (PO stays ORDERED) and writes no draft key row", async () => {
        const ordered = await fx.orderedPo();
        const key = randomUUID();
        const item = ordered.items?.[0];

        const res = await send(orderToken, "PATCH", `/${ordered.slug}/cancel`, {
            expected_version: ordered.version,
            reason: "Tidak jadi",
            cancellations: [{ item_slug: item?.slug, cancel_qty: 1000, allocation_cancellations: [], manual_cancel_qty: 1000 }],
            idempotency_key: key,
        });

        expect(res.status).toBe(200);
        expect((await parsedData(res)).status).toBe("ORDERED");
        expect(await keyRowCount(key)).toBe(0);
    });
});

describe("401 and 403", () => {
    test("401 without a token", async () => {
        expect((await send(null, "POST", "", body(randomUUID()))).status).toBe(401);
    });

    test("403 with a read-only token; no PO is written", async () => {
        const res = await send(readToken, "POST", "", body(randomUUID()));

        expect(res.status).toBe(403);
        expect(await poCount()).toBe(0);
    });
});
