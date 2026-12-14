import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import {
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingListSchema,
    ResponsePurchaseTrackingRemarkResultSchema,
} from "../../../modules/application/purchase/tracking/tracking.schema.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupTracking, seedItemTrackingPo as seedTrackingPo } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.remark.test.ts
// PATCH /:poSlug/remark (shipment-arrival T10): BR21, BR22, AC28–AC33, X8, 401, 403, 404, stale version, replay.
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const CATEGORY_READ = [P.importRead, P.localRead, P.fragranceRead];
const tokens = { writer: "", reader: "", noCategory: "" };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });

beforeAll(async () => {
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...CATEGORY_READ]);
    tokens.reader = await token([P.trackingRead, ...CATEGORY_READ]);
    tokens.noCategory = await token([P.trackingRead, P.trackingWrite]);
});

const cleanup = async () => {
    // The remark row restricts its PO (L290): it goes before the PO rows that cleanupTracking removes.
    await prisma.purchaseTrackingPoRemark.deleteMany();
    await cleanupTracking();
};
beforeEach(cleanup);
afterEach(cleanup);

const key = (): string => crypto.randomUUID();
const patch = (t: string | null, poSlug: string, payload: Record<string, unknown>) =>
    app.request(`${BASE}/${poSlug}/remark`, {
        method: "PATCH",
        headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), "content-type": "application/json" },
        body: JSON.stringify(payload),
    });
const get = (t: string, path: string) => app.request(`${BASE}${path}`, { headers: { Authorization: `Bearer ${t}` } });
const data = async (response: Response) => (await response.json() as { data: unknown }).data;
const failure = async (response: Response) => await response.json() as { code?: string; details?: Array<{ path: Array<string | number>; message: string }> };
const body = (over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_version: 0, remark: "Supplier minta DP 30% sebelum kirim", ...over });

describe("save and read (AC28, AC29)", () => {
    test("AC28: the first save creates version 1; the detail and the list show the text", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await patch(tokens.writer, po.po_slug, body());

        expect(response.status).toBe(200);
        const result = ResponsePurchaseTrackingRemarkResultSchema.parse(await data(response));
        expect(result.remark).toMatchObject({ text: "Supplier minta DP 30% sebelum kirim", version: 1, updated_by: "staff@test.local" });
        const detail = ResponsePurchaseTrackingDetailSchema.parse(await data(await get(tokens.writer, `/${po.po_slug}`)));
        expect(detail.remark).toMatchObject({ text: "Supplier minta DP 30% sebelum kirim", version: 1 });
        const { po_number } = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.po_slug }, select: { po_number: true } });
        const list = ResponsePurchaseTrackingListSchema.parse(await data(await get(tokens.writer, `?search=${po_number}`)));
        expect(list.items.find((row) => row.slug === po.po_slug)?.remark?.text).toBe("Supplier minta DP 30% sebelum kirim");
    });

    test("a PO without a remark row reads remark null", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const detail = ResponsePurchaseTrackingDetailSchema.parse(await data(await get(tokens.writer, `/${po.po_slug}`)));

        expect(detail.remark).toBeNull();
    });

    test("AC29, X8: a replacement raises the version; the history keeps the old and the new text with the actor", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await patch(tokens.writer, po.po_slug, body());

        const response = await patch(tokens.writer, po.po_slug, body({ expected_version: 1, remark: "DP sudah dibayar 2026-12-14" }));

        expect(response.status).toBe(200);
        expect(ResponsePurchaseTrackingRemarkResultSchema.parse(await data(response)).remark).toMatchObject({ text: "DP sudah dibayar 2026-12-14", version: 2 });
        const changes = ResponsePurchaseTrackingChangeListSchema.parse(await data(await get(tokens.writer, `/${po.po_slug}/changes`)));
        const [latest, first] = changes.items;
        expect(latest).toMatchObject({ target: "REMARK", operation: "SET", actor_email: "staff@test.local" });
        expect(latest!.before).toMatchObject({ remark: "Supplier minta DP 30% sebelum kirim", version: 1 });
        expect(latest!.after).toMatchObject({ remark: "DP sudah dibayar 2026-12-14", version: 2 });
        expect(first).toMatchObject({ target: "REMARK", before: null });
    });

    test("an empty text clears the remark; the row and the history stay", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await patch(tokens.writer, po.po_slug, body());

        const response = await patch(tokens.writer, po.po_slug, body({ expected_version: 1, remark: "   " }));

        expect(response.status).toBe(200);
        expect(ResponsePurchaseTrackingRemarkResultSchema.parse(await data(response)).remark).toMatchObject({ text: "", version: 2 });
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, target: "REMARK" } })).toBe(2);
    });

    test("an unchanged text writes no version and no history", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await patch(tokens.writer, po.po_slug, body());

        const response = await patch(tokens.writer, po.po_slug, body({ expected_version: 1 }));

        expect(response.status).toBe(200);
        expect(ResponsePurchaseTrackingRemarkResultSchema.parse(await data(response)).remark.version).toBe(1);
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, target: "REMARK" } })).toBe(1);
    });

    test("a replay of the same key returns the first response and writes nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const payload = body();
        await patch(tokens.writer, po.po_slug, payload);

        const response = await patch(tokens.writer, po.po_slug, payload);

        expect(response.status).toBe(200);
        expect(ResponsePurchaseTrackingRemarkResultSchema.parse(await data(response))).toMatchObject({ replayed: true, remark: { version: 1 } });
        expect(await prisma.purchaseTrackingChange.count({ where: { po_id: po.po_id, target: "REMARK" } })).toBe(1);
    });

    test("the same key with another text is an idempotency conflict", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        const payload = body();
        await patch(tokens.writer, po.po_slug, payload);

        const response = await patch(tokens.writer, po.po_slug, { ...payload, remark: "Lain" });

        expect(response.status).toBe(409);
        expect((await failure(response)).code).toBe("IDEMPOTENCY_CONFLICT");
    });
});

describe("refusals", () => {
    test("AC30: 1,001 characters are refused with a field error and the old remark stays", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await patch(tokens.writer, po.po_slug, body());

        const response = await patch(tokens.writer, po.po_slug, body({ expected_version: 1, remark: "x".repeat(1001) }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["remark"] })]);
        expect((await prisma.purchaseTrackingPoRemark.findUniqueOrThrow({ where: { po_id: po.po_id } })).remark).toBe("Supplier minta DP 30% sebelum kirim");
    });

    test("a stale expected_version answers 409 STALE_VERSION and changes nothing", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await patch(tokens.writer, po.po_slug, body());

        const response = await patch(tokens.writer, po.po_slug, body({ expected_version: 0, remark: "Lain" }));

        expect(response.status).toBe(409);
        expect((await failure(response)).code).toBe("STALE_VERSION");
        expect((await prisma.purchaseTrackingPoRemark.findUniqueOrThrow({ where: { po_id: po.po_id } })).version).toBe(1);
    });

    test("expected_version above 0 without a row is stale", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await patch(tokens.writer, po.po_slug, body({ expected_version: 2 }));

        expect([response.status, (await failure(response)).code]).toEqual([409, "STALE_VERSION"]);
    });

    test("AC32: a cancelled PO answers 409 PO_NOT_EDITABLE", async () => {
        const po = await seedTrackingPo({ quantities: [100], status: "CANCELLED" });

        const response = await patch(tokens.writer, po.po_slug, body());

        expect([response.status, (await failure(response)).code]).toEqual([409, "PO_NOT_EDITABLE"]);
        expect(await prisma.purchaseTrackingPoRemark.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC33: a completed PO without a correction note is refused at note", async () => {
        const po = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });

        const response = await patch(tokens.writer, po.po_slug, body());

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["note"] })]);
        expect(await prisma.purchaseTrackingPoRemark.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("AC33: a completed PO with a correction note saves it; the note is the reason of the history row", async () => {
        const po = await seedTrackingPo({ quantities: [100], status: "RECEIVED" });

        const response = await patch(tokens.writer, po.po_slug, body({ note: "Koreksi setelah audit" }));

        expect(response.status).toBe(200);
        expect((await prisma.purchaseTrackingChange.findFirstOrThrow({ where: { po_id: po.po_id, target: "REMARK" } })).reason).toBe("Koreksi setelah audit");
    });

    test("clearing a PO that has no remark is refused at remark", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        const response = await patch(tokens.writer, po.po_slug, body({ remark: "" }));

        expect(response.status).toBe(422);
        expect((await failure(response)).details).toEqual([expect.objectContaining({ path: ["remark"] })]);
    });

    test("404 for an unknown PO", async () => {
        const response = await patch(tokens.writer, "prcv-tst-missing", body());

        expect(response.status).toBe(404);
    });
});

describe("401 and 403 (AC31)", () => {
    test("401 without a token", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        expect((await patch(null, po.po_slug, body())).status).toBe(401);
    });

    test("AC31: 403 with the read key only; nothing is written", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        expect((await patch(tokens.reader, po.po_slug, body())).status).toBe(403);
        expect(await prisma.purchaseTrackingPoRemark.count({ where: { po_id: po.po_id } })).toBe(0);
    });

    test("403 without a PO category read grant", async () => {
        const po = await seedTrackingPo({ quantities: [100] });

        expect((await patch(tokens.noCategory, po.po_slug, body())).status).toBe(403);
    });
});
