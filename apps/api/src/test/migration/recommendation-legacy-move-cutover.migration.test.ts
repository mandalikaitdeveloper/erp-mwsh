import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { Client } from "pg";
import { runLegacyBackfill } from "../../../scripts/recommendation-legacy-backfill.js";
import { runLegacyMove } from "../../../scripts/recommendation-legacy-move.js";
import { resolveUnitFlows } from "../../modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import type { SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { createReplayDatabase, insertRow, migrationNames, readMigration, type ReplayDatabase } from "./qc-migration-replay.js";

// T16 (be-legacy): AC19 (README BR13). A production database that never ran the PU1 cutover: the old flow wrote its rows, then every later
// migration runs, then the release steps `recommendation:legacy-backfill` and `recommendation:legacy-move --apply` run on it.
//   NODE_ENV=test bun test --serial src/test/migration/recommendation-legacy-move-cutover.migration.test.ts
// A disposable database holds the real migrations up to the one before `20261230000000_recommendation_enums` (the helper of the QC
// back-merge tests). The old rows are written there; the test database is never changed. Parent rows are written with foreign keys off
// (`session_replication_role = replica`); the CHECK rules and the unique indexes stay on.
const FIRST_NEW_MIGRATION = "20261230000000_recommendation_enums";
const BEFORE = migrationNames().filter((name) => name < FIRST_NEW_MIGRATION).at(-1) as string;
const LATER = migrationNames().filter((name) => name > BEFORE);
const SLOW = 300_000;
const MOVER = "t16.mover@example.com";

type Over = Record<string, unknown>;
type Counts = { workOrders: number; allocations: number; purchaseOrders: number; purchaseOrderItems: number; signOffs: number };

let replay: ReplayDatabase;
let client: Client;
let db: PrismaClient;
let before: Counts;
let allocationsBefore: Array<{ id: string; work_order_id: number; po_item_id: string; allocated_qty: string; cancelled_qty: string }>;
let ids: { openGeneral: number; finishedGeneral: number; discontinue: number };

const prismaOn = (url: string): PrismaClient => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

const countRows = async (): Promise<Counts> => {
    const count = async (table: string) => Number((await client.query<{ n: string }>(`SELECT count(*) AS n FROM "${table}"`)).rows[0]!.n);
    return {
        workOrders: await count("rm_work_orders"), allocations: await count("po_work_order_allocations"), purchaseOrders: await count("purchase_orders"),
        purchaseOrderItems: await count("purchase_order_items"), signOffs: await count("recommendation_sign_offs"),
    };
};

const readAllocations = async () => (await client.query(
    `SELECT id, work_order_id, po_item_id, allocated_qty::text AS allocated_qty, cancelled_qty::text AS cancelled_qty FROM po_work_order_allocations ORDER BY id`,
)).rows as typeof allocationsBefore;

// ---------------------------------------------------------------------------------------------------------------------
// The rows of the old flow

let nextWorkOrderId = 5000;
const workOrder = async (over: Over): Promise<number> => {
    const id = nextWorkOrderId++;
    await insertRow(client, "rm_work_orders", { id, month: 11, year: 2026, quantity: 10, status: "DRAFT", source: "GENERAL", item_type: "RM", ...over });
    return id;
};
const signOffPair = async (shape: Over): Promise<void> => {
    for (const role of ["MAKER", "APPROVER"]) {
        await insertRow(client, "recommendation_sign_offs", { id: randomUUID(), role, month: 11, year: 2026, signed_at: "2026-11-20 10:00:00", ...shape });
    }
};
const purchaseLine = async (itemId: string, orderedQty: number, allocations: Array<{ workOrderId: number; qty: number }>): Promise<void> => {
    const poId = randomUUID();
    const lineId = randomUUID();
    await insertRow(client, "purchase_orders", { id: poId, slug: `t16-po-${poId}`, po_number: `T16-${poId.slice(0, 8)}`, status: "ORDERED", currency: "IDR", exchange_rate: 1, version: 1 });
    await insertRow(client, "purchase_order_items", { id: lineId, slug: `t16-line-${lineId}`, po_id: poId, item_id: itemId, item_type: "RM", unit_id: 1, ordered_qty: orderedQty, cancelled_qty: 0, manual_qty: 0, unit_price: 10, item_unit_ratio_n: 1, item_unit_ratio_d: 1 });
    for (const allocation of allocations) {
        await insertRow(client, "po_work_order_allocations", { id: randomUUID(), work_order_id: allocation.workOrderId, po_item_id: lineId, allocated_qty: allocation.qty, cancelled_qty: 0 });
    }
};

beforeAll(async () => {
    replay = await createReplayDatabase("pe_cutover", BEFORE);
    client = replay.client;
    await client.query("SET session_replication_role = replica");

    await insertRow(client, "accounts", { id: randomUUID(), email: MOVER });
    await insertRow(client, "item_categories", { id: 9101, slug: "fragrance-oil", name: "Fragrance Oil" });
    await insertRow(client, "item_categories", { id: 9102, slug: "packaging-t16", name: "Packaging T16" });
    const ffo = randomUUID();
    const imported = randomUUID();
    await insertRow(client, "items", { id: ffo, sku: "T16-FFO", type: "RM", name: "T16 FFO item", category_id: 9101, unit_id: 1 });
    await insertRow(client, "items", { id: imported, sku: "T16-IMP", type: "RM", name: "T16 import item", category_id: 9102, unit_id: 1 });

    // FFO November 2026: an unfinished unit. WO of 1,000, APPROVED, 400 on an ORDERED PO; the unit has an active maker and approver.
    const openGeneral = await workOrder({ item_id: ffo, quantity: 1000, status: "APPROVED", approved_at: "2026-11-02 10:00:00" });
    await purchaseLine(ffo, 400, [{ workOrderId: openGeneral, qty: 400 }]);
    await signOffPair({ scope: "RM_GROUP", planning_group: "FFO" });
    // FP_IMPORT November 2026: a finished unit. WO of 10, APPROVED, fully allocated; its sign-offs stay active.
    const finishedGeneral = await workOrder({ item_id: imported, quantity: 10, status: "APPROVED", approved_at: "2026-11-02 10:00:00" });
    await purchaseLine(imported, 10, [{ workOrderId: finishedGeneral, qty: 10 }]);
    await signOffPair({ scope: "RM_GROUP", planning_group: "FP_IMPORT" });
    // Discontinue November 2026: an unfinished unit. WO APPROVED without allocation, with an active maker and approver.
    const discontinue = await workOrder({ item_id: ffo, source: "DISCONTINUE", quantity: 20, status: "APPROVED", approved_at: "2026-11-02 10:00:00" });
    await signOffPair({ scope: "DISCONTINUE", planning_group: null });
    ids = { openGeneral, finishedGeneral, discontinue };

    before = await countRows();
    allocationsBefore = await readAllocations();

    // The deploy: every later migration in order, one simple query each (an enum value commits before the next file uses it).
    for (const name of LATER) {
        try {
            await client.query(readMigration(name));
        } catch (error) {
            throw new Error(`deploy of ${name} failed: ${(error as Error).message}`);
        }
    }
    await client.query("SET session_replication_role = origin");
    const url = new URL(process.env.DATABASE_URL as string);
    url.pathname = `/${(await client.query<{ name: string }>("SELECT current_database() AS name")).rows[0]!.name}`;
    db = prismaOn(url.toString());
}, SLOW);

afterAll(async () => {
    try {
        await db?.$disconnect();
    } finally {
        await replay?.drop();
    }
}, SLOW);

describe("AC19, BR13: the release on a database where the PU1 cutover did not run", () => {
    test("every migration after the old flow deployed; the release time is still empty", async () => {
        expect(LATER[0]).toBe(FIRST_NEW_MIGRATION);
        const { rows } = await client.query<{ approval_released_at: Date | null }>(`SELECT approval_released_at FROM recommendation_release_settings WHERE id = 1`);
        expect(rows).toEqual([{ approval_released_at: null }]);
        expect(await client.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'recommendation_legacy_units' AND column_name = 'moved_at'`).then((res) => res.rowCount)).toBe(1);
    });

    test("recommendation:legacy-backfill answers RELEASED and names the General units", async () => {
        const run = await runLegacyBackfill(db);

        expect(run.outcome).toBe("RELEASED");
        // FFO and FP_IMPORT of November 2026; the Discontinue unit was named by SQL in the migration.
        expect(run.inserted_units).toBe(2);
        const stored = (await client.query<{ scope: string; planning_group: string | null; moved_at: Date | null }>(`SELECT scope, planning_group, moved_at FROM recommendation_legacy_units`)).rows;
        // Sorted in JavaScript: the SQL order of an enum column is the order of its values, not the alphabet (L410).
        const units = [...stored].sort((left, right) => `${left.scope}:${left.planning_group}`.localeCompare(`${right.scope}:${right.planning_group}`));
        expect(units).toEqual([
            { scope: "DISCONTINUE", planning_group: null, moved_at: null },
            { scope: "RM_GROUP", planning_group: "FFO", moved_at: null },
            { scope: "RM_GROUP", planning_group: "FP_IMPORT", moved_at: null },
        ]);
    });

    test("recommendation:legacy-move --apply answers MOVED, keeps the finished unit, and a second run answers NOTHING_TO_MOVE", async () => {
        const run = await runLegacyMove(db, { actor: MOVER, apply: true });

        expect(run.outcome).toBe("MOVED");
        expect(run.moved_units).toEqual({ RM_GROUP: 1, PRODEV: 0, DISCONTINUE: 1 });
        expect(run.finished_kept).toBe(1);
        expect(run.signoffs_ended).toBe(4);
        expect(run.work_orders_reset).toBe(2);
        expect((await runLegacyMove(db, { actor: MOVER, apply: true })).outcome).toBe("NOTHING_TO_MOVE");
    });

    test("no legacy unit with moved_at null is unfinished; the moved units are DRAFT units of the new flow", async () => {
        const unmoved = await db.recommendationLegacyUnit.findMany({ where: { moved_at: null } });
        const units: SignOffUnit[] = unmoved.map((row) => (row.scope === "RM_GROUP"
            ? { scope: "RM_GROUP", group: row.planning_group as "FP_IMPORT", month: row.month, year: row.year }
            : { scope: "DISCONTINUE", month: row.month, year: row.year }));
        expect(units).toEqual([{ scope: "RM_GROUP", group: "FP_IMPORT", month: 11, year: 2026 }]);

        const flows = await resolveUnitFlows(db, units);
        expect([...flows.values()].map((flow) => [flow.flow, flow.finished])).toEqual([["LEGACY", true]]);
        const moved = await db.recommendationLegacyUnit.findMany({ where: { moved_at: { not: null } } });
        expect(moved.map((row) => row.scope).sort()).toEqual(["DISCONTINUE", "RM_GROUP"]);
        expect(await db.rMWorkOrder.findMany({ where: { id: { in: [ids.openGeneral, ids.discontinue] } }, select: { status: true } })).toEqual([{ status: "DRAFT" }, { status: "DRAFT" }]);
        expect((await db.rMWorkOrder.findUniqueOrThrow({ where: { id: ids.finishedGeneral } })).status).toBe("APPROVED");
        expect(await db.recommendationSignOff.count({ where: { ended_at: null } })).toBe(2);
        expect(await db.recommendationUnitEvent.count({ where: { event_type: "LEGACY_MOVED", actor_email: MOVER } })).toBe(2);
    });

    test("the counts of WOs, allocations, POs, and sign-offs are equal before and after; every allocation is unchanged", async () => {
        expect(await countRows()).toEqual(before);
        expect(await readAllocations()).toEqual(allocationsBefore);
    });
});
