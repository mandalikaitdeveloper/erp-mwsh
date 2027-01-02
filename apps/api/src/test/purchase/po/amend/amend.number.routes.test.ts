import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { amendNowForTest } from "../../../fixtures/revision.js";
import type { RequestUser } from "../../../../types/index.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// po-number-format T8: PATCH /:slug/amend with the number change (api.md → Request, Error cases). 401,
// 403, AB5 (S05), AC23, AC26, AC29–AC35, AC41–AC43, AC50, AC53, AC56, AB4, the route refusal of a root
// po_number and of a missing idempotency key (T16), and the stale race. The clock is fixed to December 2026 (plan N5).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `anr-${RUN}-`;
// S4-1 plan T11: the draft line of the AB5 case is an item (BR18); the SKU starts with the suite prefix.
const fixture = poItemFixture(PREFIX);
let itemLine: PoItemRef = { id: "", sku: "", unitId: 0 };
const CODE = `ANR${RUN}`.slice(0, 12);
const ACTOR = "number-route@test.local";
const AMENDER = "number-route-amend@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const FIXED_NOW = new Date("2026-12-10T03:00:00Z");
const TAKEN = "Nomor PO sudah dipakai";
const BLOCK = {
    STATUS: "Tanggal dan nomor PO hanya bisa diubah saat status Ordered.",
    HAS_RECEIPT: "Tanggal dan nomor PO tidak bisa diubah: PO sudah punya penerimaan.",
    HAS_QC_INCOMING: "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming.",
} as const;

type Category = "LOCAL" | "IMPORT" | "FRAGRANCE" | "FRAGRANCE_B";
const supplierIds = new Map<Category, number>();
let warehouseId = "";
const tokens = { localAmend: "", importAmend: "", fragranceAmend: "", localWrite: "" };

const staff = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const setFragrancePrefix = (prefix: string): void => {
    (env as { PURCHASE_FRAGRANCE_PO_PREFIX: string }).PURCHASE_FRAGRANCE_PO_PREFIX = prefix;
};
const isoDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const dayOf = (value: Date): string => value.toISOString().slice(0, 10);

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: CODE } } }, select: { id: true } })).map((po) => po.id);
    await prisma.purchaseReceipt.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.qCIncoming.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
    }
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "number-route" } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI", "FOM"] }, period_key: { startsWith: "202" } } });
}

beforeEach(async () => {
    setSystemTime(FIXED_NOW);
    setFragrancePrefix("FOM");
    await cleanup();
    const create = async (category: Category, source: "LOCAL" | "IMPORT", isFragrance: boolean): Promise<void> => {
        const supplier = await prisma.supplier.create({
            data: { code: `${CODE}${category.slice(0, 1)}${category.endsWith("_B") ? "B" : ""}`, slug: `${PREFIX}${category.toLowerCase()}`, name: `ANR ${category}`, source, currency: "IDR", is_fragrance: isFragrance },
        });
        supplierIds.set(category, supplier.id);
    };
    await create("LOCAL", "LOCAL", false);
    await create("IMPORT", "IMPORT", false);
    await create("FRAGRANCE", "IMPORT", true);
    await create("FRAGRANCE_B", "LOCAL", true);
    itemLine = await fixture.createItem(`${PREFIX}item`);
    await fixture.linkSupplier(itemLine.id, supplierIds.get("LOCAL") ?? 0, 1000);
    warehouseId = (await prisma.warehouse.create({ data: { slug: `${PREFIX}wh`, name: `ANR ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } })).id;
    tokens.localAmend = await staff(["purchase:po:local:amend", "purchase:po:local:read"], AMENDER);
    tokens.importAmend = await staff(["purchase:po:import:amend", "purchase:po:import:read"], "number-route-import@test.local");
    tokens.fragranceAmend = await staff(["purchase:po:fragrance:amend", "purchase:po:fragrance:read"], "number-route-fragrance@test.local");
    tokens.localWrite = await staff(["purchase:po:local:write", "purchase:po:local:read"], "number-route-write@test.local");
});

afterEach(async () => {
    await cleanup();
    setFragrancePrefix("");
    setSystemTime();
});
afterAll(() => {
    setFragrancePrefix("");
    setSystemTime();
});

let numberedCount = 0;
/** An ORDERED PO without lines written straight to the table: a free PO with `poNumber` as its current number. */
async function numberedPo(category: Category, poNumber: string | null, poDate: string): Promise<{ id: string; slug: string; version: number }> {
    numberedCount += 1;
    return prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${numberedCount}`, po_number: poNumber, supplier_id: supplierIds.get(category) ?? 0, source: "MANUAL",
            status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: isoDate(poDate),
            total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            created_by: ACTOR, updated_by: ACTOR,
        },
        select: { id: true, slug: true, version: true },
    });
}

async function holdRetired(poId: string, numbers: readonly string[]): Promise<void> {
    const now = new Date();
    await prisma.purchaseOrderNumber.createMany({
        data: numbers.map((poNumber) => ({ po_number: poNumber, po_id: poId, current_po_id: null, assigned_at: now, assigned_by: ACTOR, retired_at: now, retired_by: ACTOR })),
    });
}
const values = (from: number, to: number): string[] =>
    Array.from({ length: to - from + 1 }, (_, index) => String(from + index).padStart(3, "0"));

const storedOf = (slug: string) =>
    prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { po_number: true, po_date: true, version: true, expected_delivery_date: true } });
const amendRequest = (token: string | null, slug: string, body: Record<string, unknown>) => app.request(`/api/app/purchase/po/${slug}/amend`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
});
/** One sheet open sends one idempotency key (BR17, N6). */
const keyed = (body: Record<string, unknown>) => ({ ...body, idempotency_key: randomUUID() });
type ErrorEnvelope = { code?: string; message?: string; details?: Array<{ path?: unknown; message?: string }> };
const errorOf = async (res: Response): Promise<ErrorEnvelope> => (await res.json()) as ErrorEnvelope;
const dataOf = async (res: Response) => ResponsePurchaseOrderSchema.parse(((await res.json()) as { data?: unknown }).data);

describe("PATCH /:slug/amend — auth and scope", () => {
    test("401 without a token", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const res = await amendRequest(null, po.slug, keyed({ expected_version: po.version, reason: "Geser", po_date: "2026-12-01" }));

        expect(res.status).toBe(401);
        expect((await storedOf(po.slug)).po_number).toBe("POL20261203001");
    });

    test("403 for the local write key without the amend key", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const res = await amendRequest(tokens.localWrite, po.slug, keyed({ expected_version: po.version, reason: "Geser", po_date: "2026-12-01" }));

        expect(res.status).toBe(403);
        expect((await storedOf(po.slug)).po_number).toBe("POL20261203001");
    });

    test("AB5 (S05): the import amend key cannot change the number of a fragrance PO of an IMPORT supplier", async () => {
        const po = await numberedPo("FRAGRANCE", "PO-202611-000125", "2026-11-26");

        const res = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } }));

        expect(res.status).toBe(403);
        expect((await errorOf(res)).code).toBe("FORBIDDEN");
        const stored = await storedOf(po.slug);
        expect([stored.po_number, stored.version]).toEqual(["PO-202611-000125", po.version]);
    });
});

describe("PATCH /:slug/amend — request validation (AC29, AC30, T16)", () => {
    // T16 (S10, L216): the route schema answers a root po_number as an unknown field, before the service.
    test("AC29, AB7: a root po_number is 400 from the route, alone or with another field, and nothing is saved", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        const importAmend = await staff(["purchase:po:import:amend", "purchase:po:import:read"], AMENDER);

        for (const extra of [{}, { expected_delivery_date: "2026-12-20" }]) {
            const res = await amendRequest(importAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor lama", po_number: "PO-202612-000050", ...extra }));

            expect(res.status).toBe(400);
            const body = await errorOf(res);
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details).toContainEqual(expect.objectContaining({ code: "unrecognized_keys", keys: ["po_number"], path: [] }));
        }
        const stored = await storedOf(po.slug);
        expect([stored.po_number, stored.version, stored.expected_delivery_date]).toEqual(["POI20261203001", po.version, null]);
        expect(await prisma.loggingActivity.count({ where: { email: AMENDER } })).toBe(0);
    });

    // T16 (BR17, S11, L121): every amend carries one idempotency key; without it the route answers 400.
    test("BR17: an amend without idempotency_key is 400 on idempotency_key and nothing is saved", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        const importAmend = await staff(["purchase:po:import:amend", "purchase:po:import:read"], AMENDER);

        const res = await amendRequest(importAmend, po.slug, { expected_version: po.version, reason: "Tanpa kunci", expected_delivery_date: "2026-12-20" });

        expect(res.status).toBe(400);
        const body = await errorOf(res);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details).toEqual([expect.objectContaining({ path: ["idempotency_key"] })]);
        const stored = await storedOf(po.slug);
        expect([stored.po_number, stored.version, stored.expected_delivery_date]).toEqual(["POI20261203001", po.version, null]);
        expect(await prisma.loggingActivity.count({ where: { email: AMENDER } })).toBe(0);
        expect(await prisma.purchaseOrderDecisionRequest.count({ where: { idempotency_scope: { startsWith: `po:${po.id}:amend:` } } })).toBe(0);
    });

    test("AC29: a MANUAL sequence 000, 0050, or 05 is 400 on po_number_change.sequence", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        for (const sequence of ["000", "0050", "05"]) {
            const res = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor", po_number_change: { mode: "MANUAL", sequence } }));

            expect(res.status).toBe(400);
            const body = await errorOf(res);
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details).toContainEqual(expect.objectContaining({ path: ["po_number_change", "sequence"], message: "Urutan nomor PO: 3 digit, 001–999" }));
        }
        expect((await storedOf(po.slug)).po_number).toBe("POI20261203001");
    });

    test("AC30, AB6: an extra field inside po_number_change is 400 on po_number_change in both modes", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        const changes = [
            { mode: "AUTOMATIC", prefix: "POL" },
            { mode: "AUTOMATIC", po_number: "POI20261203050" },
            { mode: "MANUAL", sequence: "050", prefix: "POL" },
            { mode: "MANUAL", sequence: "050", po_number: "POI20261203050" },
        ];

        for (const change of changes) {
            const res = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor", po_number_change: change }));

            expect(res.status).toBe(400);
            const body = await errorOf(res);
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details).toContainEqual(expect.objectContaining({ path: ["po_number_change"] }));
        }
        expect((await storedOf(po.slug)).po_number).toBe("POI20261203001");
    });

    test("AC25 (po-number-edit): an empty or blank reason is refused by the shared schema and writes nothing", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        for (const reason of ["", "   "]) {
            const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason, po_date: "2026-12-01" }));

            expect(res.status).toBe(400);
            const body = await errorOf(res);
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details ?? []).toContainEqual(expect.objectContaining({ path: ["reason"], message: "Catatan amend wajib diisi" }));
        }
        const stored = await storedOf(po.slug);
        expect([dayOf(stored.po_date), stored.version, stored.po_number]).toEqual(["2026-12-03", po.version, "POL20261203001"]);
        expect(await prisma.loggingActivity.count({ where: { email: AMENDER } })).toBe(0);
    });
});

describe("PATCH /:slug/amend — the number change", () => {
    test("AC23, BR12: AUTOMATIC replaces an old number; the detail lists the old number as retired", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000124", "2026-11-26");

        // PU3 T31 (N10): a number change waits for approval; the route stores the request and the fixture applies it as the approve does.
        const body = { expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } };
        const res = await amendRequest(tokens.localAmend, po.slug, keyed(body));
        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ po_number: "PO-202611-000124", version: po.version });
        await amendNowForTest(po.slug, { ...body, idempotency_key: randomUUID() } as never, system, AMENDER);
        expect(await storedOf(po.slug)).toMatchObject({ po_number: "POL20261126001", version: po.version + 1 });
        const detail = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: { Authorization: `Bearer ${tokens.localAmend}` } });
        expect(detail.status).toBe(200);
        expect((await dataOf(detail)).retired_po_numbers).toEqual(["PO-202611-000124"]);
    });

    test("AC25 (po-number-edit): a valid change answers 200 and writes one activity log that names it", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01" }));

        // PU3 T31 (N10): the change waits for approval, so the PO keeps its number and version; the one activity log names the request.
        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ po_number: "POL20261203001", version: po.version });
        const logs = await prisma.loggingActivity.findMany({ where: { email: AMENDER, activity: "UPDATE" }, select: { description: true } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.description).toContain(`Revisi Purchase Order diajukan ${po.slug}`);
        expect(logs[0]?.description).toContain("po_date");
    });

    test("AC26: AUTOMATIC on a conforming number is 422 on po_number_change and keeps the number", async () => {
        const po = await numberedPo("LOCAL", "POL20261126001", "2026-11-26");

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } }));

        expect(res.status).toBe(422);
        expect(await errorOf(res)).toMatchObject({ code: "VALIDATION_ERROR", details: [{ path: ["po_number_change"], message: "Nomor PO sudah sesuai format" }] });
        expect((await storedOf(po.slug)).po_number).toBe("POL20261126001");
    });

    test("AC41: AUTOMATIC with a new PO date is 422 on po_number_change and nothing changes", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000124", "2026-11-26");

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Format baru", po_date: "2026-11-20", po_number_change: { mode: "AUTOMATIC" } }));

        expect(res.status).toBe(422);
        expect(await errorOf(res)).toMatchObject({ code: "VALIDATION_ERROR", details: [{ path: ["po_number_change"], message: "Format baru hanya bisa dipilih tanpa mengubah Tanggal PO" }] });
        const stored = await storedOf(po.slug);
        expect([stored.po_number, dayOf(stored.po_date), stored.version]).toEqual(["PO-202611-000124", "2026-11-26", po.version]);
    });

    test("AC31, BR14: a manual value of a current number of another PO is 409 at the sequence field", async () => {
        await numberedPo("IMPORT", "POI20261203002", "2026-12-03");
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const res = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "002" } }));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_TAKEN", message: TAKEN, details: [{ path: ["po_number_change", "sequence"], message: TAKEN }] });
        expect((await storedOf(po.slug)).po_number).toBe("POI20261203001");
    });

    test("AC32, AB8: a manual value of a retired number of another PO is 409", async () => {
        await holdRetired((await numberedPo("IMPORT", null, "2026-12-03")).id, ["POI20261203007"]);
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const res = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "007" } }));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_TAKEN", message: TAKEN });
    });

    test("AC33: a fragrance manual value held on another date of the same year is 409", async () => {
        await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");
        const po = await numberedPo("FRAGRANCE", "FOM01102026-001", "2026-10-01");

        const res = await amendRequest(tokens.fragranceAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "026" } }));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_TAKEN", message: TAKEN });
        expect((await storedOf(po.slug)).po_number).toBe("FOM01102026-001");
    });

    test("AC42, AB8: a manual value that rebuilds an own retired number is 409", async () => {
        const po = await numberedPo("IMPORT", "POI20261203007", "2026-12-03");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { po_number: "POI20261203001" } });

        const res = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor lama", po_number_change: { mode: "MANUAL", sequence: "007" } }));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_TAKEN", message: TAKEN });
        expect((await storedOf(po.slug)).po_number).toBe("POI20261203001");
    });

    test("AC43: a manual value equal to the stored number saves the other change; alone it is 422 Tidak ada perubahan", async () => {
        const po = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");

        const withEta = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version, reason: "Jadwal kirim", expected_delivery_date: "2026-12-20", po_number_change: { mode: "MANUAL", sequence: "001" } }));
        const alone = await amendRequest(tokens.importAmend, po.slug, keyed({ expected_version: po.version + 1, reason: "Tidak berubah", po_number_change: { mode: "MANUAL", sequence: "001" } }));

        expect(withEta.status).toBe(200);
        expect(await dataOf(withEta)).toMatchObject({ po_number: "POI20261203001", version: po.version + 1 });
        expect(alone.status).toBe(422);
        expect((await errorOf(alone)).message).toBe("Tidak ada perubahan pada PO");
    });

    test("AC34 (BR15): a PARTIALLY_RECEIVED PO refuses AUTOMATIC with the status block text", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000050", "2026-11-20");
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "PARTIALLY_RECEIVED" } });

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } }));

        expect(res.status).toBe(422);
        expect(await errorOf(res)).toMatchObject({ message: BLOCK.STATUS, details: [{ path: ["po_number_change"], message: BLOCK.STATUS }] });
        expect((await storedOf(po.slug)).po_number).toBe("PO-202611-000050");
    });

    test("AC35 (BR15): a PO with a non-cancelled QC incoming refuses AUTOMATIC", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000051", "2026-11-20");
        await prisma.qCIncoming.create({ data: {
            slug: `${PREFIX}incoming`, incoming_number: `${PREFIX}INC`.slice(0, 30), po_id: po.id, qc_warehouse_id: warehouseId,
            delivery_note_number: `${PREFIX}SJ`, delivery_note_date: isoDate("2026-11-25"), created_by: ACTOR, created_by_id: ACTOR,
        } });

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } }));

        expect(res.status).toBe(422);
        expect(await errorOf(res)).toMatchObject({ message: BLOCK.HAS_QC_INCOMING, details: [{ path: ["po_number_change"], message: BLOCK.HAS_QC_INCOMING }] });
        expect((await storedOf(po.slug)).po_number).toBe("PO-202611-000051");
    });

    test("AC53 (BR15): an ORDERED PO with a purchase receipt refuses AUTOMATIC with the HAS_RECEIPT text", async () => {
        const po = await numberedPo("LOCAL", "PO-202611-000052", "2026-11-20");
        await prisma.purchaseReceipt.create({ data: {
            slug: `${PREFIX}receipt`, receipt_number: `${PREFIX}RCP`.slice(0, 20), po_id: po.id, warehouse_id: warehouseId,
            type: "RECEIPT", receipt_date: isoDate("2026-11-25"), idempotency_key: randomUUID(),
            request_hash: "a".repeat(64), po_version: 1, created_by: ACTOR,
        } });

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } }));

        expect(res.status).toBe(422);
        expect(await errorOf(res)).toMatchObject({ message: BLOCK.HAS_RECEIPT, details: [{ path: ["po_number_change"], message: BLOCK.HAS_RECEIPT }] });
        expect((await storedOf(po.slug)).po_number).toBe("PO-202611-000052");
    });

    test("AC50 (BR8): without a fragrance prefix a fragrance date move is 409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET", async () => {
        setFragrancePrefix("");
        const po = await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");

        const res = await amendRequest(tokens.fragranceAmend, po.slug, keyed({ expected_version: po.version, reason: "Salah tanggal", po_date: "2026-09-20" }));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", message: "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." });
        const stored = await storedOf(po.slug);
        expect([stored.po_number, dayOf(stored.po_date), stored.version]).toEqual(["FOM22092026-026", "2026-09-22", po.version]);
    });

    test("AC56 (BR6): a move to a day whose POL values 001-999 are held is 409 EXHAUSTED and nothing changes", async () => {
        await holdRetired((await numberedPo("LOCAL", null, "2026-12-01")).id, values(1, 999).map((value) => `POL20261201${value}`));
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        const res = await amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Salah tanggal", po_date: "2026-12-01" }));

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain." });
        const stored = await storedOf(po.slug);
        expect([stored.po_number, dayOf(stored.po_date), stored.version]).toEqual(["POL20261203001", "2026-12-03", po.version]);
        expect(await prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix: "POL", period_key: "20261201" } } })).toBeNull();
    });

    test("a legacy number answers 200 to AUTOMATIC and the detail reads the audit (BR16)", async () => {
        const po = await numberedPo("LOCAL", "PRO20260827001", "2026-08-27");

        // PU3 T31 (N10): the route stores the request; the fixture applies it as the approve does.
        const body = { expected_version: po.version, reason: "Format baru", po_number_change: { mode: "AUTOMATIC" } };
        const res = await amendRequest(tokens.localAmend, po.slug, keyed(body));

        expect(res.status).toBe(200);
        expect((await dataOf(res)).po_number).toBe("PRO20260827001");
        await amendNowForTest(po.slug, { ...body, idempotency_key: randomUUID() } as never, system, AMENDER);
        const detail = await app.request(`/api/app/purchase/po/${po.slug}`, { headers: { Authorization: `Bearer ${tokens.localAmend}` } });
        const entry = (await dataOf(detail)).timeline?.find((row) => row.type === "AMENDED");
        expect(entry).toMatchObject({ before: { po_number: "PRO20260827001" }, after: { po_number: "POL20260827001" } });
    });
});

// T9 security review (A10, E04): the bodies of the new codes carry the fixed envelope only: no SQL text,
// no constraint or trigger name, no stack, and no environment value.
describe("PATCH /:slug/amend — error bodies of the number codes (E04)", () => {
    // Case-sensitive: table and trigger names are lower case, SQL keywords upper case; the codes are upper case.
    const LEAK = /purchase_order|constraint|trigger|series_guard|SELECT |INSERT |UPDATE |stack|Prisma|P20\d\d|23505|\bat \S+ \(/;
    const envelopeKeys = (body: Record<string, unknown>) => Object.keys(body).sort();

    test("409 TAKEN, 409 EXHAUSTED, 409 PREFIX_NOT_SET, and the root po_number 400 render only the fixed envelope", async () => {
        await numberedPo("IMPORT", "POI20261203002", "2026-12-03");
        const taken = await numberedPo("IMPORT", "POI20261203001", "2026-12-03");
        await holdRetired((await numberedPo("LOCAL", null, "2026-12-01")).id, values(1, 999).map((value) => `POL20261201${value}`));
        const exhausted = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");
        const fragrance = await numberedPo("FRAGRANCE", "FOM22092026-026", "2026-09-22");
        const rootNumber = await numberedPo("LOCAL", "POL20261204001", "2026-12-04");

        const takenRes = await amendRequest(tokens.importAmend, taken.slug, keyed({ expected_version: taken.version, reason: "Nomor", po_number_change: { mode: "MANUAL", sequence: "002" } }));
        const exhaustedRes = await amendRequest(tokens.localAmend, exhausted.slug, keyed({ expected_version: exhausted.version, reason: "Geser", po_date: "2026-12-01" }));
        setFragrancePrefix("");
        const prefixRes = await amendRequest(tokens.fragranceAmend, fragrance.slug, keyed({ expected_version: fragrance.version, reason: "Geser", po_date: "2026-09-20" }));
        const rootRes = await amendRequest(tokens.localAmend, rootNumber.slug, keyed({ expected_version: rootNumber.version, reason: "Nomor", po_number: "PO-202612-000050" }));

        const cases = [
            { res: takenRes, status: 409, code: "PURCHASE_ORDER_NUMBER_TAKEN", keys: ["code", "details", "error", "message", "requestId", "success"] },
            { res: exhaustedRes, status: 409, code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", keys: ["code", "error", "message", "requestId", "success"] },
            { res: prefixRes, status: 409, code: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET", keys: ["code", "error", "message", "requestId", "success"] },
            { res: rootRes, status: 400, code: "VALIDATION_ERROR", keys: ["code", "details", "error", "message", "requestId", "success"] },
        ];
        for (const row of cases) {
            const body = (await row.res.json()) as Record<string, unknown>;
            // The request id is random; every other field is matched against the leak pattern.
            const { requestId: _requestId, ...rendered } = body;

            expect(row.res.status).toBe(row.status);
            expect(body.code).toBe(row.code);
            expect(envelopeKeys(body)).toEqual(row.keys);
            expect(JSON.stringify(rendered)).not.toMatch(LEAK);
        }
    });
});

describe("PATCH /:slug/amend — races", () => {
    test("AB4: two fragrance POs of two dates save the manual value 030 in parallel; one owns 030 in 2026", async () => {
        const first = await numberedPo("FRAGRANCE", "FOM01102026-001", "2026-10-01");
        const second = await numberedPo("FRAGRANCE_B", "FOM05102026-002", "2026-10-05");
        const fragranceAmend = await staff(["purchase:po:fragrance:amend", "purchase:po:fragrance:read"], AMENDER);

        const responses = await Promise.all([first, second].map((po) =>
            amendRequest(fragranceAmend, po.slug, keyed({ expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "030" } }))));

        // PU3 T31 (N10): a number change waits for approval. Both requests pass the lock; the one-owner rule holds at the apply, so the
        // fixture applies each stored request the way the approve does. One apply owns 030; the other is 409.
        expect(responses.map((res) => res.status)).toEqual([200, 200]);
        const applied = await Promise.all([first, second].map((po) =>
            amendNowForTest(po.slug, { expected_version: po.version, reason: "Nomor kantor", po_number_change: { mode: "MANUAL", sequence: "030" }, idempotency_key: randomUUID() } as never, system, AMENDER)
                .then(() => 200, (error: { code?: string }) => (error.code === "PURCHASE_ORDER_NUMBER_TAKEN" ? 409 : 500))));
        expect(applied.sort()).toEqual([200, 409]);
        const owners = await prisma.purchaseOrderNumber.findMany({ where: { series_key: "FOM:2026", series_value: 30 }, select: { po_id: true, po_number: true } });
        expect(owners).toHaveLength(1);
        expect(["FOM01102026-030", "FOM05102026-030"]).toContain(owners[0]?.po_number ?? "");
    });

    test("AC27, AB2 (po-number-edit): two parallel changes on one version give one 200 and one stale 409", async () => {
        const po = await numberedPo("LOCAL", "POL20261203001", "2026-12-03");

        // PU3 T31 (N10): a change of the PO date waits for approval and leaves the version, so the stale check of two parallel
        // changes runs on the ETA, which applies at once. Two waiting date requests answer 409 PO_REVISION_PENDING
        // (`revision/revision.request.races.test.ts`).
        const [first, second] = await Promise.all([
            amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Geser", expected_delivery_date: "2027-01-10" })),
            amendRequest(tokens.localAmend, po.slug, keyed({ expected_version: po.version, reason: "Geser", expected_delivery_date: "2027-01-11" })),
        ]);

        expect([first.status, second.status].sort()).toEqual([200, 409]);
        const loser = first.status === 409 ? first : second;
        expect(await loser.json()).toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
        const stored = await storedOf(po.slug);
        expect(stored.version).toBe(po.version + 1);
        expect(["2027-01-10", "2027-01-11"]).toContain(dayOf(stored.expected_delivery_date as Date));
        expect(dayOf(stored.po_date)).toBe("2026-12-03");
        // The registry holds only the current number: no number moved (the old test counted the retired number too).
        expect(await prisma.purchaseOrderNumber.count({ where: { po_id: po.id } })).toBe(1);
    });

    test("AB5 (po-number-edit): a po_number in the draft replace body does not write it", async () => {
        const manualLine = { item_id: itemLine.id, unit_id: itemLine.unitId, ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] };
        const draft = await createDraft({ supplier_slug: `${PREFIX}local`, po_date: isoDate("2026-12-03"), items: [manualLine] } as never, system, undefined, ACTOR);

        const res = await app.request(`/api/app/purchase/po/${draft.slug}`, {
            method: "PUT",
            headers: { "content-type": "application/json", Authorization: `Bearer ${tokens.localWrite}` },
            body: JSON.stringify({ supplier_slug: `${PREFIX}local`, po_date: "2026-12-04", items: [manualLine], expected_version: 1, po_number: "POL20261204099" }),
        });

        expect(res.status).toBe(200);
        const stored = await storedOf(draft.slug);
        // po-date-lock BR2: the replace keeps the stored PO date and ignores the `po_date` of the body.
        expect([stored.po_number, dayOf(stored.po_date)]).toEqual([null, "2026-12-03"]);
        expect(await prisma.purchaseOrderNumber.count({ where: { po_number: "POL20261204099" } })).toBe(0);
    });
});
