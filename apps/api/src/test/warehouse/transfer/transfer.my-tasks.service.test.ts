import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import { detail, list } from "../../../modules/application/warehouse/transfer/transfer.service.js";
import { QueryStockTransferSchema, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import type { TransferActor } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { scopeOfActor } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { freeDifferenceTransferIds } from "../../../modules/application/warehouse/transfer/internal/transfer-next-steps.shared.js";
import type { Prisma } from "@prisma/client";
import { warehouseRoleKeys } from "@erp/shared/rbac/warehouse-roles";
import { transfers } from "../../fixtures/transfer-api.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { cleanupTransferFixtures, seedItemStock, seedTransferFixture, TRF_PREFIX, type TransferFixture } from "../../fixtures/transfer.js";
import { PERM, cancelItemOpname, cleanupOpnames, cleanupRbacFixtures, createPerson, postItemOpname, startItemOpname, type Person } from "../stock-opname/fixtures.js";

// "Perlu Tindakan Saya" (README BR16, flow.md → Next steps). The sby, bdg, and cbb Warehouses are the fixture
// Warehouses. Actors hold the keys of the Peran Gudang presets (`warehouseRoleKeys`) and a scope key per Warehouse.
// The filter `status_group=my_tasks` and the detail `next_steps` come from one set of conditions (N3).

type Actors = {
    ani: TransferActor; ani2: TransferActor; budi: TransferActor; citra: TransferActor; dedi: TransferActor;
    sysA: TransferActor; sysB: TransferActor;
};

let fx: TransferFixture;
let A: Actors;
let cbb: { id: string; slug: string };

const staff = (id: string, email: string, scope: string[]): TransferActor =>
    ({ id, email, perms: [...warehouseRoleKeys("staff"), ...scope.map((slug) => `warehouse:read:${slug}`)], is_system: false });
const head = (id: string, email: string, scope: string[]): TransferActor =>
    ({ id, email, perms: [...warehouseRoleKeys("head"), ...scope.map((slug) => `warehouse:read:${slug}`)], is_system: false });
const system = (id: string, email: string): TransferActor => ({ id, email, perms: [], is_system: true });

const key = () => crypto.randomUUID();
const parse = (over: Record<string, unknown> = {}) => QueryStockTransferSchema.parse({ status_group: "my_tasks", take: 500, ...over });
const tasksOf = async (actor: TransferActor, over: Record<string, unknown> = {}): Promise<string[]> =>
    (await list(parse(over), actor)).items.map((item) => item.slug).sort();
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;
const firstLine = async (slug: string) => (await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug } } })).id;
const linesOf = (t: ResponseStockTransferDTO) => (t.items ?? []).map((item) => item.id);
const stepsOf = async (slug: string, actor: TransferActor) => (await detail(slug, actor)).next_steps ?? [];
const brief = (steps: Awaited<ReturnType<typeof stepsOf>>) => steps.map((step) => [step.code, step.can_act, step.reason]);

// The documents are ITEM documents (BR49). Flow helpers: the wrappers in transfer-api fill expected_version for the actions that take it.
async function draft(creator: TransferActor, qty = 40, source = fx.source, destination = fx.destination): Promise<ResponseStockTransferDTO> {
    return transfers.create({
        entity_type: "RM", source_warehouse_slug: source.slug, destination_warehouse_slug: destination.slug,
        items: [{ item_id: fx.itemRm.id, qty }], idempotency_key: key(),
    }, creator);
}

/** A transfer waiting for the send approval; the preparer prepares and requests the send. */
async function requested(creator: TransferActor, preparer: TransferActor, source = fx.source, destination = fx.destination): Promise<ResponseStockTransferDTO> {
    const created = await draft(creator, 40, source, destination);
    const submitted = await transfers.submit(created.slug, { idempotency_key: key() }, creator);
    const prepared = await transfers.prepare(submitted.slug, { items: linesOf(submitted).map((line_id) => ({ line_id, prepared_qty: 35 })), idempotency_key: key() }, preparer);
    return transfers.requestSend(prepared.slug, { idempotency_key: key() }, preparer);
}

/** A transfer in transit: the approver approves the send and the sender sends it. */
async function inTransit(preparer: TransferActor, approver: TransferActor, sender: TransferActor): Promise<ResponseStockTransferDTO> {
    const pending = await requested(preparer, preparer);
    const approved = await transfers.approveSend(pending.slug, { idempotency_key: key() }, approver);
    return transfers.send(approved.slug, { idempotency_key: key() }, sender);
}

/** A receipt check of the first line, saved by `actor` (approval switch on: it waits as PENDING_APPROVAL). */
async function receiptBy(slug: string, actor: TransferActor, qty: number): Promise<ResponseStockTransferDTO> {
    const line = await firstLine(slug);
    return transfers.saveReceipt(slug, { items: [{ line_id: line, qty }], expected_version: await versionOf(slug), idempotency_key: key() }, actor);
}

/** A loss of the first line, recorded by `actor`: it waits as PENDING and adds to the pending quantity. */
async function lossBy(slug: string, actor: TransferActor, qty: number): Promise<ResponseStockTransferDTO> {
    const line = await firstLine(slug);
    return transfers.recordResolution(slug, { line_id: line, kind: "LOSS", qty, reason: "Barang rusak", expected_version: await versionOf(slug), idempotency_key: key() }, actor);
}

const OPNAME_PREFIX = "mtf";
let pj: Person;
let approver: Person;

beforeEach(async () => {
    await cleanupRbacFixtures(OPNAME_PREFIX);
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    pj = await createPerson(OPNAME_PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    approver = await createPerson(OPNAME_PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
    // Stock covers every send of the fixtures below (35 per transfer, several transfers per test).
    await seedItemStock(fx.itemRm, "RM", fx.source.id, 1000);
    // The gfg-cbb Warehouse of AB2: it supplies Pusat SBY and holds stock to send.
    cbb = await prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}cbb-${fx.source.slug.slice(-8)}`, name: "TRF-T CBB", type: ["RAW_MATERIAL"] }, select: { id: true, slug: true } });
    await prisma.warehouseSupply.create({ data: { warehouse_id: fx.source.id, supplier_warehouse_id: cbb.id } });
    await seedItemStock(fx.itemRm, "RM", cbb.id, 1000);
    // Scope of the README accounts: Ani and Dedi are staff, Budi and Citra are heads; Ani and Budi hold sby, Citra and Dedi hold bdg.
    A = {
        ani: staff("cccccccc-0000-4000-8000-0000000000a1", "ani@test.local", [fx.source.slug]),
        ani2: staff("cccccccc-0000-4000-8000-0000000000a7", "ani2@test.local", [fx.source.slug]),
        budi: head("cccccccc-0000-4000-8000-0000000000a2", "budi@test.local", [fx.source.slug]),
        citra: head("cccccccc-0000-4000-8000-0000000000a3", "citra@test.local", [fx.destination.slug]),
        dedi: staff("cccccccc-0000-4000-8000-0000000000a4", "dedi@test.local", [fx.destination.slug]),
        sysA: system("cccccccc-0000-4000-8000-0000000000a5", "sys-a@test.local"),
        sysB: system("cccccccc-0000-4000-8000-0000000000a6", "sys-b@test.local"),
    };
});
afterEach(async () => { await cleanupOpnames(TRF_PREFIX); await cleanupTransferFixtures(); await resetTransferPolicy(); await cleanupRbacFixtures(OPNAME_PREFIX); });

describe("Perlu Tindakan Saya: the filter (BR16, AC18–AC21, AB2, A2)", () => {
    test("AC18: Budi lists T1 waiting for the send approval; Ani and Citra do not", async () => {
        const t1 = await requested(A.ani, A.ani);

        expect(await tasksOf(A.budi)).toEqual([t1.slug]);
        expect(await tasksOf(A.ani)).toEqual([]);
        expect(await tasksOf(A.citra)).toEqual([]);
    });

    test("AC19: Budi, the preparer of T3, does not list T3 and still lists T1 of Ani", async () => {
        const t1 = await requested(A.ani, A.ani);
        const t3 = await requested(A.budi, A.budi);

        expect(await tasksOf(A.budi)).toEqual([t1.slug]);
        expect(brief(await stepsOf(t3.slug, A.budi))).toEqual([["APPROVE_SEND", false, "ACTOR_RULE"]]);
    });

    test("AC20: Dedi lists T1 in transit; after his receipt check Citra lists it and Dedi does not", async () => {
        const t1 = await inTransit(A.ani, A.budi, A.ani);
        expect(await tasksOf(A.dedi)).toEqual([t1.slug]);

        await receiptBy(t1.slug, A.dedi, 10);
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: t1.slug }, status: "PENDING_APPROVAL" } })).toBe(1);
        expect(await tasksOf(A.citra)).toEqual([t1.slug]);
        expect(await tasksOf(A.dedi)).toEqual([]);
    });

    test("AC21: Citra lists the loss that Dedi recorded; Dedi does not", async () => {
        const t1 = await inTransit(A.ani, A.budi, A.ani);
        await lossBy(t1.slug, A.dedi, 35);

        expect(await tasksOf(A.citra)).toEqual([t1.slug]);
        expect(await tasksOf(A.dedi)).toEqual([]);
    });

    test("AB2: Citra with source_warehouse gfg-cbb gets no row of gfg-cbb → gfg-sby, and keeps her own row", async () => {
        const own = await inTransit(A.ani, A.budi, A.ani);
        await lossBy(own.slug, A.dedi, 35);
        // A loss on a gfg-cbb → gfg-sby transfer: a step that Citra would take if the scope were missing.
        const outside = await requested(A.sysA, A.sysA, cbb, fx.source);
        await transfers.approveSend(outside.slug, { idempotency_key: key() }, A.sysB);
        await transfers.send(outside.slug, { idempotency_key: key() }, A.sysB);
        await lossBy(outside.slug, A.sysA, 35);

        expect(await tasksOf(A.citra)).toEqual([own.slug]);
        expect(await tasksOf(A.citra, { source_warehouse: cbb.slug })).toEqual([]);
    });

    test("A2: a DRAFT counts only for its creator; another staff holder of the source does not see it", async () => {
        const d = await draft(A.ani);

        expect(await tasksOf(A.ani)).toEqual([d.slug]);
        expect(await tasksOf(A.ani2)).toEqual([]);
        expect((await list(parse({ status_group: undefined }), A.ani2)).items.map((item) => item.slug)).toContain(d.slug);
        expect(brief(await stepsOf(d.slug, A.ani2))).toEqual([["SUBMIT", false, "ACTOR_RULE"]]);
    });

    test("a system position passes the key and the scope but not the actor rule (BR6)", async () => {
        const tAni = await requested(A.ani, A.ani);
        const tSystem = await requested(A.sysA, A.sysA);

        expect(await tasksOf(A.sysA)).toEqual([tAni.slug]);
        expect(brief(await stepsOf(tSystem.slug, A.sysA))).toEqual([["APPROVE_SEND", false, "ACTOR_RULE"]]);
    });

    test("group_counts.my_tasks equals the total of the Perlu Tindakan Saya tab (C4)", async () => {
        const t1 = await requested(A.ani, A.ani);
        await requested(A.budi, A.budi);

        const all = await list(QueryStockTransferSchema.parse({ take: 500 }), A.budi);
        const tab = await list(parse(), A.budi);
        expect(all.group_counts.my_tasks).toBe(1);
        expect(all.group_counts.my_tasks).toBe(tab.total);
        expect(tab.items.map((item) => item.slug)).toEqual([t1.slug]);
    });

    test("a list row carries only the steps Budi can take now (C4, N3)", async () => {
        const t1 = await requested(A.ani, A.ani);
        const page = await list(parse({ status_group: undefined }), A.budi);
        const row = page.items.find((item) => item.slug === t1.slug);

        expect(row?.next_steps?.map((step) => [step.code, step.can_act, step.reason])).toEqual([["APPROVE_SEND", true, null]]);
    });
});

describe("Perlu Tindakan Saya: the detail steps (C5, N3)", () => {
    test("detail next_steps holds each open step in flow order, with the first failing reason", async () => {
        const t = await inTransit(A.ani, A.budi, A.ani);
        await receiptBy(t.slug, A.citra, 10);
        await lossBy(t.slug, A.dedi, 10);

        // Citra checked the receipt: she is barred at T7 and T8 (BR13, BR17). T6 waits for the pending receipt.
        expect(brief(await stepsOf(t.slug, A.citra))).toEqual([["APPROVE_RECEIPT", false, "ACTOR_RULE"], ["APPROVE_LOSS", false, "ACTOR_RULE"]]);
        // Budi holds the keys but not the destination Warehouse: OUT_OF_SCOPE comes before ACTOR_RULE.
        expect(brief(await stepsOf(t.slug, A.budi))).toEqual([["APPROVE_RECEIPT", false, "OUT_OF_SCOPE"], ["APPROVE_LOSS", false, "OUT_OF_SCOPE"]]);
        // Dedi holds no approval key: NO_PERMISSION comes first.
        expect(brief(await stepsOf(t.slug, A.dedi))).toEqual([["APPROVE_RECEIPT", false, "NO_PERMISSION"], ["APPROVE_LOSS", false, "NO_PERMISSION"]]);
        expect((await stepsOf(t.slug, A.citra)).find((step) => step.code === "APPROVE_RECEIPT")?.warehouse).toEqual({ slug: fx.destination.slug, name: expect.any(String) });
        expect(await tasksOf(A.citra)).toEqual([]);
    });

    test("AC67: a transfer step waiting for the Kepala Gudang approval has role head and no peran or pj_name key", async () => {
        const t = await inTransit(A.ani, A.budi, A.ani);
        await receiptBy(t.slug, A.citra, 10);

        const step = (await stepsOf(t.slug, A.citra)).find((candidate) => candidate.code === "APPROVE_RECEIPT");

        expect(step?.role).toBe("head");
        expect(step?.pic_name).toBeUndefined();
        expect(Object.keys(step ?? {})).not.toContain("peran");
        expect(Object.keys(step ?? {})).not.toContain("pj_name");
    });

    test("BR17: a head who recorded the loss is barred at APPROVE_LOSS and the list omits the row", async () => {
        const t = await inTransit(A.ani, A.budi, A.ani);
        await lossBy(t.slug, A.citra, 35);

        expect(brief(await stepsOf(t.slug, A.citra))).toEqual([["APPROVE_LOSS", false, "ACTOR_RULE"]]);
        expect(await tasksOf(A.citra)).toEqual([]);
    });

    test("T1 SUBMIT is open for the creator of a DRAFT (A2): detail shows it with can_act true", async () => {
        const d = await draft(A.ani);

        expect(brief(await stepsOf(d.slug, A.ani))).toEqual([["SUBMIT", true, null]]);
    });
});

describe("Perlu Tindakan Saya: the filter and the detail function agree on the same fixtures (N3)", () => {
    test("for every actor, the my_tasks ids equal the transfers whose detail has a can_act step", async () => {
        await requested(A.ani, A.ani);
        await requested(A.budi, A.budi);
        await draft(A.ani);
        const receiptCase = await inTransit(A.ani, A.budi, A.ani);
        await receiptBy(receiptCase.slug, A.dedi, 10);
        const lossCase = await inTransit(A.ani, A.budi, A.ani);
        await lossBy(lossCase.slug, A.dedi, 35);
        const movingCase = await inTransit(A.ani, A.budi, A.ani);

        let total = 0;
        for (const actor of [A.ani, A.ani2, A.budi, A.citra, A.dedi, A.sysA, A.sysB]) {
            const rows = (await list(parse({ status_group: undefined }), actor)).items;
            const fromFunction: string[] = [];
            for (const row of rows) {
                const steps = (await detail(row.slug, actor)).next_steps ?? [];
                if (steps.some((step) => step.can_act)) fromFunction.push(row.slug);
            }
            const fromFilter = await tasksOf(actor);
            expect(fromFilter).toEqual(fromFunction.sort());
            total += fromFilter.length;
        }
        // The fixtures give actors work: a guard against an empty agreement.
        expect(total).toBeGreaterThan(0);
        expect(await tasksOf(A.dedi)).toEqual([movingCase.slug]);
    });
});

describe("SEC-1: the free-difference ids keep only the actor's Warehouse scope (API4, S22)", () => {
    const idOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;

    test("a transfer in transit to a Warehouse outside the scope is not in the ids; one inside the scope is", async () => {
        const toBdg = await inTransit(A.ani, A.budi, A.ani);
        // A transfer gfg-cbb → gfg-sby in transit: its destination is outside Citra's scope (bdg only).
        const outside = await requested(A.sysA, A.sysA, cbb, fx.source);
        await transfers.approveSend(outside.slug, { idempotency_key: key() }, A.sysB);
        const toSby = await transfers.send(outside.slug, { idempotency_key: key() }, A.sysB);
        expect(toSby.status).toBe("IN_TRANSIT");

        const ids = await freeDifferenceTransferIds(prisma, scopeOfActor(A.citra), A.citra.id);
        expect(ids).toContain(await idOf(toBdg.slug));
        expect(ids).not.toContain(await idOf(toSby.slug));
    });

    test("a system position with no scope limit gets the ids of every Warehouse", async () => {
        const toBdg = await inTransit(A.ani, A.budi, A.ani);
        const outside = await requested(A.sysA, A.sysA, cbb, fx.source);
        await transfers.approveSend(outside.slug, { idempotency_key: key() }, A.sysB);
        await transfers.send(outside.slug, { idempotency_key: key() }, A.sysB);

        const ids = await freeDifferenceTransferIds(prisma, scopeOfActor(A.sysA), A.sysA.id);
        expect(ids).toContain(await idOf(toBdg.slug));
        expect(ids).toContain(await idOf(outside.slug));
    });

    test("an actor with an empty Warehouse scope gets [] without a query", async () => {
        const noQuery = { $queryRaw: () => { throw new Error("no query expected for an empty scope"); } } as unknown as Prisma.DefaultPrismaClient;
        expect(await freeDifferenceTransferIds(noQuery, { all: false, slugs: [] }, A.citra.id)).toEqual([]);
    });
});

describe("FREE_DIFFERENCE_ID_LIMIT: the free-difference ids are bounded (S22, D10)", () => {
    const idOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;

    test("a limit of 1 keeps one id, logs one warning, and the my_tasks list still succeeds", async () => {
        const first = await inTransit(A.ani, A.budi, A.ani);
        const second = await inTransit(A.ani, A.budi, A.ani);
        const candidates = [await idOf(first.slug), await idOf(second.slug)];
        const warn = spyOn(logger, "warn");
        warn.mockClear();
        try {
            const ids = await freeDifferenceTransferIds(prisma, scopeOfActor(A.dedi), A.dedi.id, 1);

            expect(ids).toHaveLength(1);
            expect(ids.every((id) => candidates.includes(id))).toBe(true);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn).toHaveBeenCalledWith("free-difference ids cut at the limit", { actor_id: A.dedi.id, limit: 1 });

            // The default limit covers two transfers: the list shows both and logs nothing more.
            expect(await tasksOf(A.dedi)).toEqual([first.slug, second.slug].sort());
            expect(warn).toHaveBeenCalledTimes(1);
        } finally {
            warn.mockRestore();
        }
    });
});

describe("S7c2: Perlu Tindakan Saya leaves out frozen and held steps (BR57, BR61, ARC decisions 5, 6, 9)", () => {
    test("a frozen source hides the source steps from the filter, the count, and the list row; the detail keeps them with WAREHOUSE_FROZEN", async () => {
        const t1 = await requested(A.ani, A.ani);
        expect(await tasksOf(A.budi)).toEqual([t1.slug]);
        const opname = await startItemOpname(fx.source.id, pj);

        expect(await tasksOf(A.budi)).toEqual([]);
        const all = await list(QueryStockTransferSchema.parse({ take: 500 }), A.budi);
        expect(all.group_counts.my_tasks).toBe(0);
        expect(all.items.find((row) => row.slug === t1.slug)?.next_steps).toEqual([]);
        expect(brief(await stepsOf(t1.slug, A.budi))).toEqual([["APPROVE_SEND", false, "WAREHOUSE_FROZEN"]]);

        await cancelItemOpname(opname.slug, pj);
        expect(await tasksOf(A.budi)).toEqual([t1.slug]);
    });

    test("a frozen destination hides RECEIVE and APPROVE_RECEIPT; APPROVE_LOSS has no Warehouse check and stays", async () => {
        const lossCase = await inTransit(A.ani, A.budi, A.ani);
        await lossBy(lossCase.slug, A.dedi, 35);
        const receiveCase = await inTransit(A.ani, A.budi, A.ani);
        const checked = await inTransit(A.ani, A.budi, A.ani);
        await receiptBy(checked.slug, A.dedi, 10);
        expect(await tasksOf(A.dedi)).toEqual([receiveCase.slug]);
        // A head also holds the RECEIVE key, so Citra lists the free transfer too.
        expect(await tasksOf(A.citra)).toEqual([lossCase.slug, receiveCase.slug, checked.slug].sort());
        await startItemOpname(fx.destination.id, pj);

        expect(await tasksOf(A.dedi)).toEqual([]);
        expect(brief(await stepsOf(receiveCase.slug, A.dedi))).toEqual([["RECEIVE", false, "WAREHOUSE_FROZEN"]]);
        expect(brief(await stepsOf(checked.slug, A.citra))).toEqual([["APPROVE_RECEIPT", false, "WAREHOUSE_FROZEN"]]);
        expect(brief(await stepsOf(lossCase.slug, A.citra))).toEqual([["APPROVE_LOSS", true, null]]);
        expect(await tasksOf(A.citra)).toEqual([lossCase.slug]);
        expect((await list(QueryStockTransferSchema.parse({ take: 500 }), A.citra)).group_counts.my_tasks).toBe(1);
    });

    test("a held transfer leaves the filter and the count (APPROVE_SEND, SUBMIT) and shows BOOKING_SHORTAGE; a transfer of another Warehouse stays", async () => {
        const pending = await requested(A.ani, A.ani);
        const d = await draft(A.ani);
        const outside = await requested(A.sysA, A.sysA, cbb, fx.source);
        expect(await tasksOf(A.budi)).toEqual([pending.slug]);
        expect(await tasksOf(A.ani)).toEqual([d.slug]);

        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 30 }, pj, approver });

        expect(await tasksOf(A.budi)).toEqual([]);
        expect(await tasksOf(A.ani)).toEqual([]);
        expect(await tasksOf(A.sysB)).toEqual([outside.slug]);
        const page = await list(QueryStockTransferSchema.parse({ take: 500 }), A.budi);
        expect(page.group_counts.my_tasks).toBe(0);
        expect(page.items.find((row) => row.slug === pending.slug)).toMatchObject({ held: true, next_steps: [] });
        expect(brief(await stepsOf(pending.slug, A.budi))).toEqual([["APPROVE_SEND", false, "BOOKING_SHORTAGE"]]);
        expect(brief(await stepsOf(d.slug, A.ani))).toEqual([["SUBMIT", false, "BOOKING_SHORTAGE"]]);
    });

    test("every one of several held drafts of the same key leaves the filter", async () => {
        const rows: ResponseStockTransferDTO[] = [];
        for (let index = 0; index < 6; index += 1) rows.push(await draft(A.ani, 2));
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 5 }, pj, approver });

        // 6 drafts of 2 = Dipesan 12 over on hand 5: every draft is held and none is a task.
        expect(await tasksOf(A.ani)).toEqual([]);
        expect(rows).toHaveLength(6);
    });
});
