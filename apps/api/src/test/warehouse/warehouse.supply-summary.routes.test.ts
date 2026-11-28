import { describe, test, expect, beforeAll, afterEach, spyOn } from "bun:test";
import { Client } from "pg";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { buildWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import { z } from "zod";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

// List supply summary (docs/modules/warehouse/ux-flow/api.md C1, data.md; BR1, BR2): AC2, AC3, N2.
const PREFIX = "rt-t7-";
const NAME_TAG = "RT-T7";
const BASE = "/api/app/warehouse";
const ALL_PERMS = getAllPermissions().map((p) => p.key);
const LIST = `${BASE}?search=${NAME_TAG}&sortBy=name&sortOrder=asc`;

// The list row contract of @erp/shared: slug and supply_summary only (no mirror type in the test).
const ListRowSchema = ResponseWarehouseSchema.pick({ slug: true, supply_summary: true });
type ListRow = z.infer<typeof ListRowSchema>;

let superToken: string;
const tokenWith = async (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "staff@test.local" });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const listRows = async (token: string, url = LIST): Promise<ListRow[]> => {
    const res = await app.request(url, { headers: auth(token) });
    expect(res.status).toBe(200);
    const body = await res.json() as { data: { items: unknown } };
    return ListRowSchema.array().parse(body.data.items);
};

// The SQL text of every statement the run sends (the repo pattern: spy on pg Client.prototype.query).
const sqlOf = async (run: () => Promise<unknown>): Promise<{ text: string; count: number }> => {
    const spy = spyOn(Client.prototype, "query");
    spy.mockClear();
    try {
        await run();
        return { text: spy.mock.calls.map((call) => JSON.stringify(call[0])).join("\n"), count: spy.mock.calls.length };
    } finally {
        spy.mockRestore();
    }
};
const rowOf = (rows: ListRow[], key: string) => rows.find((r) => r.slug === `${PREFIX}${key}`);

async function seedNetwork() {
    const sby = await prisma.warehouse.create({
        data: { slug: `${PREFIX}sby`, name: `${NAME_TAG} Pusat SBY`, type: ["FINISH_GOODS"] },
        select: { id: true },
    });
    const bdg = await prisma.warehouse.create({
        data: { slug: `${PREFIX}bdg`, name: `${NAME_TAG} Pusat BDG`, type: ["FINISH_GOODS"] },
        select: { id: true },
    });
    const o1 = await prisma.outlet.create({
        data: { slug: `${PREFIX}o1`, code: `${NAME_TAG}-O1`, name: `${NAME_TAG} O1` },
        select: { id: true },
    });
    await prisma.outletWarehouse.create({ data: { outlet_id: o1.id, warehouse_id: sby.id, priority: 1 } });
    // bdg is supplied from sby (warehouse_supplies: warehouse_id = bdg, supplier = sby).
    await prisma.warehouseSupply.create({ data: { warehouse_id: bdg.id, supplier_warehouse_id: sby.id } });
    // T1 open (PENDING_SEND_APPROVAL) and T2 closed (COMPLETED), both sby -> bdg.
    await prisma.stockTransfer.create({
        data: {
            slug: `${PREFIX}t1`, document_number: `TRF-${NAME_TAG}-T1`, entity_type: "FG", status: "PENDING_SEND_APPROVAL",
            source_warehouse_id: sby.id, destination_warehouse_id: bdg.id, created_by_id: "u1", created_by: "u1@test.local",
        },
    });
    await prisma.stockTransfer.create({
        data: {
            slug: `${PREFIX}t2`, document_number: `TRF-${NAME_TAG}-T2`, entity_type: "FG", status: "COMPLETED",
            source_warehouse_id: sby.id, destination_warehouse_id: bdg.id, created_by_id: "u1", created_by: "u1@test.local",
            // stock_transfers_send_check: COMPLETED needs the send posting group, the sender, and the send time.
            send_posting_group_id: crypto.randomUUID(), sent_by_id: "u1", sent_by: "u1@test.local", sent_at: new Date(),
        },
    });
}

async function cleanup() {
    await prisma.stockTransfer.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outletWarehouse.deleteMany({ where: { outlet: { slug: { startsWith: PREFIX } } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouseSupply.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouseSupply.deleteMany({ where: { supplier_warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    await cleanup();
});
afterEach(cleanup);

describe("GET /warehouse supply_summary", () => {
    test("AC2: Pusat SBY shows Dipasok dari 0, Memasok 1 gudang and 1 outlet", async () => {
        await seedNetwork();
        const rows = await listRows(superToken);
        const sby = rowOf(rows, "sby");
        expect(sby?.supply_summary?.supplied_from_count).toBe(0);
        expect(sby?.supply_summary?.supplies_to_count).toBe(1);
        expect(sby?.supply_summary?.outlet_count).toBe(1);
    });

    test("AC2: Transfer aktif of Pusat SBY is 1, counting T1 and not the COMPLETED T2", async () => {
        await seedNetwork();
        const rows = await listRows(superToken);
        expect(rowOf(rows, "sby")?.supply_summary?.active_transfer_count).toBe(1);
        expect(rowOf(rows, "bdg")?.supply_summary?.supplied_from_count).toBe(1);
    });

    test("AC3: a Role with warehouse:read and no transfer key sees no Transfer aktif count and no active_transfer_count key", async () => {
        await seedNetwork();
        const token = await tokenWith(["warehouse:read"]);
        let text = "";
        const sql = await sqlOf(async () => {
            const res = await app.request(LIST, { headers: auth(token) });
            expect(res.status).toBe(200);
            text = await res.text();
        });
        expect(text).not.toContain("active_transfer_count");
        // The supply counts stay for this reader.
        const rows = ListRowSchema.array().parse((JSON.parse(text) as { data: { items: unknown } }).data.items);
        expect(rowOf(rows, "sby")?.supply_summary?.supplies_to_count).toBe(1);
        // The transfer table is not read without the key.
        expect(sql.text).not.toContain("stock_transfers");
    });

    test("AC3: the same reader with warehouse:transfer:read sees active_transfer_count", async () => {
        await seedNetwork();
        const rows = await listRows(await tokenWith(["warehouse:read", "warehouse:transfer:read"]));
        expect(rowOf(rows, "sby")?.supply_summary?.active_transfer_count).toBe(1);
    });

    test("scoped reader of Pusat SBY only lists SBY, and its supplies_to_count still counts BDG outside its scope", async () => {
        await seedNetwork();
        const rows = await listRows(await tokenWith([buildWarehouseReadKey(`${PREFIX}sby`)]));
        expect(rows.map((r) => r.slug)).toEqual([`${PREFIX}sby`]);
        expect(rowOf(rows, "sby")?.supply_summary?.supplies_to_count).toBe(1);
    });

    test("N2: the query batch per page does not grow with the number of rows on the page", async () => {
        await seedNetwork();
        await prisma.warehouse.create({ data: { slug: `${PREFIX}extra`, name: `${NAME_TAG} Extra`, type: ["FINISH_GOODS"] } });
        // Warm-up run, so one-time statements (session setup) do not count in the two runs below.
        await listRows(superToken, `${LIST}&take=1`);
        const one = await sqlOf(() => listRows(superToken, `${LIST}&take=1`));
        const many = await sqlOf(() => listRows(superToken, `${LIST}&take=25`));
        // The count batch of N2 runs: supply, outlet, and transfer counts are read for the page.
        expect(one.text).toContain("warehouse_supplies");
        expect(one.text).toContain("outlet_warehouses");
        expect(one.text).toContain("stock_transfers");
        // The page holds 1 row, then 3 rows; the statement count does not grow with the rows.
        expect(many.count).toBe(one.count);
    });

    test("401 without a token", async () => {
        const res = await app.request(LIST);
        expect(res.status).toBe(401);
    });
});
