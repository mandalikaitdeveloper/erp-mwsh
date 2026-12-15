import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupDirectScenario } from "../../qc/incoming/incoming.direct.fixture.js";
import { fakeS3Storage } from "../../qc/incoming/incoming.fixture.js";
import { receiveAtQc, seedItemQcContext, shipToQc } from "../../qc/qc-item.fixture.js";

// S4-2b T19: the PO detail receipts of an ITEM receipt at Q (po-qc-items BR29, AC35 PO detail part). The receipt row carries the
// item identity and the item-unit quantity, and no RM or FG field. The rows come from the real flow (shipment save, Terima Fisik),
// and every read goes through the route (L558).
// bun test --serial src/test/purchase/po/po.receipts-item.test.ts
fakeS3Storage();
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };
const OLD_KEYS = ["rm", "rm_slug", "rm_code", "rm_name", "uom", "paired_fg", "fg"];

const tokenOf = async (): Promise<string> =>
    encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", is_system: true, email: "superadmin@test.local", perms: getAllPermissions().map((permission) => permission.key) });

const readDetail = async (poSlug: string) => {
    const res = await app.request(`/api/app/purchase/po/${poSlug}`, { headers: { Authorization: `Bearer ${await tokenOf()}` } });
    return { status: res.status, body: (await res.json()) as { data: Record<string, unknown> } };
};

type ReceiptRow = Record<string, unknown> & { items: Array<Record<string, unknown>> };

describe("AC35: the PO detail receipt row of an item lot (BR29)", () => {
    test("AC35: 3 ROLL of SHR-10 received at Q shows item.sku, ROLL, ratio 500/1, item unit PCS, item_unit_qty 1500, and no RM field", async () => {
        const ctx = await seedItemQcContext({ ordered: [3], lines: [ROLL_LINE] });
        const created = await shipToQc(ctx, 3);
        await receiveAtQc(ctx, created.slug, [{ qty: 3 }]);

        const { status, body } = await readDetail(ctx.po.po_slug);

        expect(status).toBe(200);
        const parsed = ResponsePurchaseOrderSchema.safeParse(body.data);
        expect(parsed.success).toBe(true);
        const receipts = body.data.receipts as ReceiptRow[];
        expect(receipts).toHaveLength(1);
        const row = receipts[0]!.items[0]!;
        const { sku } = await prisma.item.findUniqueOrThrow({ where: { id: ctx.po.item_ids[0]! }, select: { sku: true } });
        expect(row).toMatchObject({
            po_item_slug: ctx.po.po_item_slugs[0]!, type: "RECEIPT", qty: 3,
            item: { id: ctx.po.item_ids[0]!, sku },
            unit: { name: "ROLL" }, item_unit_ratio: { n: "500", d: "1" }, item_unit: { name: "PCS" }, item_unit_qty: 1500,
        });
        for (const key of OLD_KEYS) expect(Object.keys(row)).not.toContain(key);
        expect(receipts[0]!.warehouse).toMatchObject({ slug: ctx.qcWarehouse.slug });
    });

    test("AC35: item_unit_qty follows the received quantity of the line (2 ROLL gives 1,000 PCS)", async () => {
        const ctx = await seedItemQcContext({ ordered: [2], lines: [ROLL_LINE] });
        const created = await shipToQc(ctx, 2);
        await receiveAtQc(ctx, created.slug, [{ qty: 2 }]);

        const { body } = await readDetail(ctx.po.po_slug);

        const row = (body.data.receipts as ReceiptRow[])[0]!.items[0]!;
        expect(row.item_unit_qty).toBe(1000);
        expect(row.qty).toBe(2);
    });
});
