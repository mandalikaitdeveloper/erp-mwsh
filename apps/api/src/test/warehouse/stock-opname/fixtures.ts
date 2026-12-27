import { spyOn } from "bun:test";
import type { ItemType, Prisma, StockOpnameStatus } from "@prisma/client";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../../fixtures/rbac.js";
import type { OpnameActor } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";

// Shared fixtures of the stock opname service and route tests. Every row carries the prefix of its test file.

export const month = (value: string) => new Date(`${value}-01T00:00:00.000Z`);
export const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

export const PERM = {
    read: "warehouse:opname:read",
    write: "warehouse:opname:write",
    approve: "warehouse:opname:approve",
    tolerance: "warehouse:opname:tolerance",
} as const;

export type Person = { id: string; email: string; perms: string[] };

/** An ACTIVE Account whose Role holds `perms`. */
export async function createPerson(prefix: string, key: string, perms: string[]): Promise<Person> {
    const role = await createRoleFixture(prefix, key, { permissions: perms });
    const id = await createAccountFixture(prefix, key, role.roleId);
    return { id, email: `${prefix}-${key}@test.local`, perms };
}

export const actorOf = (person: Person): OpnameActor => ({ id: person.id, email: person.email, is_system: false, perms: person.perms });
export const systemActor: OpnameActor = { id: TEST_SUPERADMIN_ID, email: "superadmin@test.local", is_system: true, perms: [] };

/**
 * Removes the opname rows of the warehouses with `slugPrefix` and of the one QC Warehouse (BR35, `ensureQcWarehouse`):
 * item movements of an opname post, corrections, decisions, and lines first.
 */
export async function cleanupOpnames(slugPrefix: string): Promise<void> {
    const warehouse = { OR: [{ slug: { startsWith: slugPrefix } }, { stock_role: "QC_INCOMING" as const }] };
    const where = { stock_opname: { warehouse } };
    await prisma.itemStockMovement.deleteMany({ where });
    await prisma.stockOpnameCountCorrection.deleteMany({ where });
    await prisma.stockOpnameDecision.deleteMany({ where });
    await prisma.stockOpnameItem.deleteMany({ where });
    await prisma.stockOpname.deleteMany({ where: { warehouse } });
}

export { cleanupRbacFixtures };

/**
 * Records the row count of every statement the pg client answers (S22). The spy forwards to the real client; no response is mocked.
 * `stop()` restores the client. A list that reads every line before its page shows a count above `take`.
 */
export function trackResultRows(): { sizes: number[]; stop: () => void } {
    const original = Client.prototype.query as unknown as (this: Client, ...args: unknown[]) => unknown;
    const sizes: number[] = [];
    const record = (answer: { rows?: unknown[] } | undefined) => {
        if (Array.isArray(answer?.rows)) sizes.push(answer.rows.length);
    };
    // The pool calls the client with a callback; a direct call gets a promise. Both forms are recorded.
    const spy = spyOn(Client.prototype, "query").mockImplementation(function (this: Client, ...args: unknown[]) {
        const last = args.length - 1;
        const callback = args[last];
        if (typeof callback === "function") {
            args[last] = (error: unknown, answer: { rows?: unknown[] } | undefined) => {
                record(answer);
                return (callback as (error: unknown, answer: unknown) => unknown)(error, answer);
            };
            return original.apply(this, args);
        }
        const result = original.apply(this, args);
        if (!(result instanceof Promise)) return result;
        return result.then((answer: { rows?: unknown[] }) => {
            record(answer);
            return answer;
        });
    } as never);
    spy.mockClear();
    return { sizes, stop: () => spy.mockRestore() };
}

// Held-lock race helpers (L042): a PrismaPromise is lazy, so start it with .then() before you wait for its lock.
export async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

export async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

let planSeq = 0;
export type PlanRowOptions = {
    warehouseId: string;
    pjId: string;
    scheduledOn?: string;
    /** Ignored since S12f: an ITEM header has no stock period. Kept so a caller keeps compiling. */
    period?: string;
    status?: StockOpnameStatus;
    tolerance?: Prisma.Decimal.Value;
    countRound?: number;
    /** Ignored since S12f: an ITEM header has no count month. */
    countMonth?: string | null;
};

/** Inserts an opname row directly, so a test starts from any status without the service under test. */
export async function createPlanRow(options: PlanRowOptions) {
    planSeq += 1;
    const status = options.status ?? "PLANNED";
    const number = `SO-999901-${String(planSeq).padStart(5, "0")}`;
    return prisma.stockOpname.create({
        data: {
            slug: `${number.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`,
            document_number: `${number}-${crypto.randomUUID().slice(0, 4)}`,
            warehouse_id: options.warehouseId,
            // S12f (BR34): no LEGACY document exists after the script, so this helper builds an ITEM header (no period, no count month).
            stock_domain: "ITEM",
            status,
            scheduled_on: day(options.scheduledOn ?? "2026-11-20"),
            stock_period: null,
            count_month: null,
            count_round: options.countRound ?? 1,
            tolerance_pct: options.tolerance ?? 0,
            pic_account_id: options.pjId,
            created_by_id: TEST_SUPERADMIN_ID,
            create_idempotency_key: crypto.randomUUID(),
            create_request_hash: "0".repeat(64),
        },
    });
}

/**
 * A LEGACY header with its stock period and count month (S12f: `createPlanRow` builds ITEM headers). No LEGACY document exists
 * after the script; tests that prove a guard for any domain or a refusal of the LEGACY domain build one with this helper.
 */
export async function createLegacyPlanRow(options: { warehouseId: string; pjId: string; status: StockOpnameStatus }) {
    const row = await createPlanRow(options);
    const firstOfMonth = month("2026-11");
    return prisma.stockOpname.update({ where: { id: row.id }, data: { stock_domain: "LEGACY", stock_period: firstOfMonth, count_month: firstOfMonth } });
}

export type ItemOpnameLineOptions = {
    itemId: string;
    itemType: ItemType;
    systemQty: Prisma.Decimal.Value;
    countedQty?: Prisma.Decimal.Value | null;
    initialCountedQty?: Prisma.Decimal.Value | null;
};

export type ItemOpnameRowOptions = {
    warehouseId: string;
    pjId: string;
    status?: StockOpnameStatus;
    lines?: ItemOpnameLineOptions[];
    scheduledOn?: string;
    tolerance?: Prisma.Decimal.Value;
    /** A returned round: `countRound` above 1 with `finishedAt` set keeps the result visible while COUNTING. */
    countRound?: number;
    finishedAt?: Date | null;
};

/**
 * Inserts an ITEM opname directly (S7c2): header stock_domain ITEM, no stock_period or count_month, and lines with the item
 * identity. T8 builds the real start flow; until then a test starts from any status without the service under test.
 */
export async function createItemOpnameRow(options: ItemOpnameRowOptions) {
    planSeq += 1;
    const status = options.status ?? "COUNTING";
    const number = `SO-999902-${String(planSeq).padStart(5, "0")}`;
    const header = await prisma.stockOpname.create({
        data: {
            slug: `${number.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`,
            document_number: `${number}-${crypto.randomUUID().slice(0, 4)}`,
            warehouse_id: options.warehouseId,
            stock_domain: "ITEM",
            status,
            scheduled_on: day(options.scheduledOn ?? "2026-11-20"),
            stock_period: null,
            count_month: null,
            started_by_id: status === "PLANNED" ? null : TEST_SUPERADMIN_ID,
            started_at: status === "PLANNED" ? null : new Date(),
            count_round: options.countRound ?? 1,
            finished_at: options.finishedAt ?? null,
            tolerance_pct: options.tolerance ?? 0,
            pic_account_id: options.pjId,
            created_by_id: TEST_SUPERADMIN_ID,
            create_idempotency_key: crypto.randomUUID(),
            create_request_hash: "0".repeat(64),
        },
    });
    if (options.lines && options.lines.length > 0) {
        await prisma.stockOpnameItem.createMany({
            data: options.lines.map((line) => ({
                stock_opname_id: header.id,
                stock_domain: "ITEM" as const,
                item_id: line.itemId,
                item_type: line.itemType,
                system_qty: line.systemQty,
                counted_qty: line.countedQty ?? null,
                initial_counted_qty: line.initialCountedQty ?? null,
            })),
        });
    }
    return header;
}

const ALL_SCOPE = { all: true } as const;

/** A PLANNED ITEM opname at the Warehouse, then the real "Mulai hitung" (T8): the Warehouse is frozen and the cutoff is stored. */
export async function startItemOpname(warehouseId: string, pj: Person) {
    const row = await createItemOpnameRow({ warehouseId, pjId: pj.id, status: "PLANNED" });
    await countService.start(row.slug, actorOf(pj), ALL_SCOPE);
    return row;
}

/**
 * Runs a real ITEM opname from start to POSTED (T8–T10 services, no hand-written balance). Every line counts its system quantity,
 * except an item in `counts` (item id → counted quantity). The posting leaves every reservation alone (BR61).
 */
export async function postItemOpname(options: { warehouseId: string; counts: Record<string, number>; pj: Person; approver: Person }) {
    return postStartedItemOpname(await startItemOpname(options.warehouseId, options.pj), options);
}

/** The count, finish, and approve of an opname that `startItemOpname` started. A test checks the frozen window before this call. */
export async function postStartedItemOpname(row: { id: string; slug: string }, options: { counts: Record<string, number>; pj: Person; approver: Person }) {
    const lines = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: row.id }, select: { id: true, item_id: true, system_qty: true } });
    const items = lines.map((line) => ({ line_id: line.id, counted_qty: line.item_id !== null && line.item_id in options.counts ? options.counts[line.item_id]! : line.system_qty.toNumber() }));
    await countService.saveCounts(row.slug, { items }, actorOf(options.pj), ALL_SCOPE);
    const finished = await countService.finish(row.slug, actorOf(options.pj), ALL_SCOPE);
    // A count with no difference beyond the tolerance is COUNTED: the PJ posts it. Otherwise the approver approves it.
    if (finished.status === "COUNTED") await decisionService.post(row.slug, { idempotency_key: crypto.randomUUID() }, actorOf(options.pj), ALL_SCOPE);
    // BR32: an approve confirms the server's own extreme count (the finish summary).
    else await decisionService.approve(row.slug, { idempotency_key: crypto.randomUUID(), extreme_confirmed_count: finished.summary.extreme_count ?? 0 }, actorOf(options.approver), ALL_SCOPE);
    return row;
}

/** Ends an active opname without posting (cancel with a reason): the Warehouse is unfrozen. */
export const cancelItemOpname = (slug: string, by: Person) =>
    decisionService.cancel(slug, { reason: "Uji freeze transfer" }, actorOf(by), ALL_SCOPE);
