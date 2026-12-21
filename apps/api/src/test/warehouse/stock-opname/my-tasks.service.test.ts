import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import { jakartaToday, type OpnameActor } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";
import { resolveWarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { QueryStockOpnameSchema, type QueryStockOpnameDTO, type ResponseStockOpnameListItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, createPlanRow, systemActor, type Person } from "./fixtures.js";

// "Perlu Tindakan Saya" of Stock Opname (BR20, flow.md → Next steps, N3, N4). The list filter `view=my_tasks` and the
// detail `next_steps` come from one set of conditions. Fixtures follow the flow.md example: PJ Ani, approver Budi.
// The database allows one COUNTING, COUNTED, or WAITING_APPROVAL opname per Warehouse (stock_opnames_one_active_per_warehouse),
// so each active opname gets its own Warehouse. PLANNED, POSTED, and CANCELLED rows may share one.

const PREFIX = "sopmts";
const WH = "sopmts-wh-";

const today = jakartaToday(new Date()).today;
const addDays = (day: string, count: number): string =>
    new Date(Date.parse(`${day}T00:00:00.000Z`) + count * 86_400_000).toISOString().slice(0, 10);
const tomorrow = addDays(today, 1);

const people = {} as Record<"ani" | "budi" | "citra" | "dedi", Person>;
const wh = {} as Record<"sby" | "sby2" | "sby3" | "sby4" | "sby5" | "bdg", { id: string; slug: string }>;
const rows = {} as Record<"waitingAni" | "waitingBudi" | "planTomorrow" | "planToday" | "counting" | "counted" | "cancelled" | "posted" | "waitingBdg" | "itemWaitingBudi", { slug: string }>;

const aniScope = () => [wh.sby, wh.sby2, wh.sby3, wh.sby5].map((item) => `warehouse:read:${item.slug}`);
const budiScope = () => [wh.sby, wh.sby2, wh.sby3, wh.sby4, wh.sby5].map((item) => `warehouse:read:${item.slug}`);

async function clean() {
    await cleanupOpnames(WH);
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    const make = (key: keyof typeof wh, name: string) => prisma.warehouse.create({ data: { slug: `${WH}${key}`, name, type: ["FINISH_GOODS"] }, select: { id: true, slug: true } });
    wh.sby = await make("sby", "SOPMT SBY");
    wh.sby2 = await make("sby2", "SOPMT SBY 2");
    wh.sby3 = await make("sby3", "SOPMT SBY 3");
    wh.sby4 = await make("sby4", "SOPMT SBY 4");
    wh.sby5 = await make("sby5", "SOPMT SBY 5");
    wh.bdg = await make("bdg", "SOPMT BDG");
    people.ani = await createPerson(PREFIX, "ani", [PERM.read, PERM.write, ...aniScope()]);
    people.budi = await createPerson(PREFIX, "budi", [PERM.read, PERM.write, PERM.approve, ...budiScope()]);
    people.citra = await createPerson(PREFIX, "citra", [PERM.read, PERM.write, PERM.approve, `warehouse:read:${wh.bdg.slug}`]);
    people.dedi = await createPerson(PREFIX, "dedi", [PERM.read, PERM.write, `warehouse:read:${wh.bdg.slug}`]);
});

/** The flow.md fixtures. Written again before each test: the cleanup runs after each. */
async function seed() {
    rows.waitingAni = await createPlanRow({ warehouseId: wh.sby.id, pjId: people.ani.id, status: "WAITING_APPROVAL", scheduledOn: "2026-11-20" });
    rows.planTomorrow = await createPlanRow({ warehouseId: wh.sby.id, pjId: people.ani.id, status: "PLANNED", scheduledOn: tomorrow });
    rows.planToday = await createPlanRow({ warehouseId: wh.sby.id, pjId: people.ani.id, status: "PLANNED", scheduledOn: today });
    rows.cancelled = await createPlanRow({ warehouseId: wh.sby.id, pjId: people.ani.id, status: "CANCELLED" });
    rows.posted = await createPlanRow({ warehouseId: wh.sby.id, pjId: people.ani.id, status: "POSTED" });
    rows.counting = await createPlanRow({ warehouseId: wh.sby2.id, pjId: people.ani.id, status: "COUNTING" });
    rows.counted = await createPlanRow({ warehouseId: wh.sby3.id, pjId: people.ani.id, status: "COUNTED" });
    rows.waitingBudi = await createPlanRow({ warehouseId: wh.sby4.id, pjId: people.budi.id, status: "WAITING_APPROVAL", scheduledOn: "2026-11-20" });
    rows.waitingBdg = await createPlanRow({ warehouseId: wh.bdg.id, pjId: people.dedi.id, status: "WAITING_APPROVAL", scheduledOn: "2026-11-20" });
}

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

const query = (over: Partial<QueryStockOpnameDTO> = {}): QueryStockOpnameDTO => QueryStockOpnameSchema.parse({ take: 100, ...over });
const actorOfPerson = (who: keyof typeof people): OpnameActor => actorOf(people[who]);
const listOf = (actor: OpnameActor, over: Partial<QueryStockOpnameDTO> = {}) =>
    planService.list(query(over), resolveWarehouseScope(actor), actor);
const stepsOf = async (slug: string, actor: OpnameActor) =>
    (await planService.detail(slug, resolveWarehouseScope(actor), actor)).next_steps ?? [];
const brief = (steps: Awaited<ReturnType<typeof stepsOf>>) => steps.map((step) => [step.code, step.can_act, step.reason]);
/** The slugs of this test's rows in the items, sorted. Other rows of the shared database are left out. */
const mine = (items: ResponseStockOpnameListItemDTO[]) => {
    const own = new Set(Object.values(rows).map((row) => row.slug));
    return items.map((item) => item.slug).filter((slug) => own.has(slug)).sort();
};

describe("Perlu Tindakan Saya of Stock Opname", () => {
    test("AC26: Budi sees SO-1 in WAITING_APPROVAL in my_tasks, and the PJ Ani does not", async () => {
        await seed();
        const budi = await listOf(actorOfPerson("budi"), { view: "my_tasks" });
        const ani = await listOf(actorOfPerson("ani"), { view: "my_tasks" });
        expect(mine(budi.items)).toContain(rows.waitingAni.slug);
        expect(mine(ani.items)).not.toContain(rows.waitingAni.slug);
    });

    test("AC26: the approver is never the PJ, so Budi does not see his own waiting opname (BR18)", async () => {
        await seed();
        const budi = await listOf(actorOfPerson("budi"), { view: "my_tasks" });
        expect(mine(budi.items)).toEqual([rows.waitingAni.slug]);
    });

    test("AC27: SO-2 PLANNED with the scheduled date tomorrow is not listed for the PJ Ani", async () => {
        await seed();
        const ani = await listOf(actorOfPerson("ani"), { view: "my_tasks" });
        expect(mine(ani.items)).not.toContain(rows.planTomorrow.slug);
    });

    test("AC27: SO-2 PLANNED on its scheduled date is listed for the PJ Ani", async () => {
        await seed();
        const ani = await listOf(actorOfPerson("ani"), { view: "my_tasks" });
        expect(mine(ani.items)).toContain(rows.planToday.slug);
    });

    test("C6: view=my_tasks lists the PJ's START, COUNT, and POST steps, and not CANCELLED or POSTED", async () => {
        await seed();
        const ani = await listOf(actorOfPerson("ani"), { view: "my_tasks" });
        expect(mine(ani.items)).toEqual([rows.counted.slug, rows.counting.slug, rows.planToday.slug].sort());
    });

    test("C6: view=active returns COUNTING, COUNTED, and WAITING_APPROVAL only", async () => {
        await seed();
        const budi = await listOf(actorOfPerson("budi"), { view: "active" });
        expect(mine(budi.items)).toEqual([rows.counted.slug, rows.counting.slug, rows.waitingAni.slug, rows.waitingBudi.slug].sort());
        expect(budi.items.every((item) => ["COUNTING", "COUNTED", "WAITING_APPROVAL"].includes(item.status))).toBe(true);
    });

    test("C6: view_counts.my_tasks equals the total of the my_tasks tab", async () => {
        await seed();
        const ani = await listOf(actorOfPerson("ani"));
        const tab = await listOf(actorOfPerson("ani"), { view: "my_tasks" });
        expect(ani.view_counts?.my_tasks).toBe(tab.total);
        expect(tab.total).toBe(3);
    });

    test("N4: a system position that is not the PJ gets only S4 rows in my_tasks", async () => {
        await seed();
        const system = await listOf(systemActor, { view: "my_tasks" });
        expect(mine(system.items)).toEqual([rows.waitingAni.slug, rows.waitingBdg.slug, rows.waitingBudi.slug].sort());
        for (const item of system.items) {
            if (!mine([item]).length) continue;
            expect(item.next_steps?.map((step) => step.code)).toEqual(["DECIDE"]);
        }
    });

    test("SEC-3: a system position that is not the PJ sees no PJ step in a list row, and the detail keeps S1–S3 (N3, N4)", async () => {
        await seed();
        // planToday (PLANNED, due today) and counting (COUNTING) belong to PJ Ani; the system position passes the PJ rule.
        const all = await listOf(systemActor);
        const pjCodes = ["START", "COUNT", "POST"];
        for (const item of all.items) {
            if (!mine([item]).length) continue;
            expect(item.next_steps?.filter((step) => pjCodes.includes(step.code)) ?? []).toEqual([]);
        }
        // The list and the view agree: neither shows Ani's rows to the system position (N3).
        expect(mine((await listOf(systemActor, { view: "my_tasks" })).items).includes(rows.counting.slug)).toBe(false);
        // The detail keeps the system rule (N4): the system position can act on the PJ's COUNTING row.
        expect(brief(await stepsOf(rows.counting.slug, systemActor))).toEqual([["COUNT", true, null]]);
    });

    test("C7: detail of SO-2 for the PJ gives START with NOT_YET and the PJ name (BR20, N4)", async () => {
        await seed();
        const steps = await stepsOf(rows.planTomorrow.slug, actorOfPerson("ani"));
        expect(steps).toHaveLength(1);
        expect(steps[0]).toMatchObject({ code: "START", label: "Mulai hitung", role: "pic", can_act: false, reason: "NOT_YET", pic_name: "ani" });
    });

    test("C7: detail of SO-3 on its scheduled date gives START with can_act true for the PJ", async () => {
        await seed();
        expect(brief(await stepsOf(rows.planToday.slug, actorOfPerson("ani")))).toEqual([["START", true, null]]);
    });

    test("C7: detail of a COUNTING opname gives COUNT, and of a COUNTED opname gives POST, for the PJ", async () => {
        await seed();
        expect(brief(await stepsOf(rows.counting.slug, actorOfPerson("ani")))).toEqual([["COUNT", true, null]]);
        expect(brief(await stepsOf(rows.counted.slug, actorOfPerson("ani")))).toEqual([["POST", true, null]]);
    });

    test("C7: detail of SO-1 gives DECIDE for the approver Budi, and NO_PERMISSION for the PJ Ani", async () => {
        await seed();
        const budi = await stepsOf(rows.waitingAni.slug, actorOfPerson("budi"));
        expect(budi).toMatchObject([{ code: "DECIDE", role: "head", can_act: true, reason: null }]);
        expect(budi[0]?.pic_name).toBeUndefined();
        // AC67: no step carries the old keys.
        expect(Object.keys(budi[0] ?? {})).not.toContain("peran");
        expect(Object.keys(budi[0] ?? {})).not.toContain("pj_name");
        expect(brief(await stepsOf(rows.waitingAni.slug, actorOfPerson("ani")))).toEqual([["DECIDE", false, "NO_PERMISSION"]]);
    });

    test("C7: detail of the approver's own opname gives DECIDE false with ACTOR_RULE (BR18)", async () => {
        await seed();
        expect(brief(await stepsOf(rows.waitingBudi.slug, actorOfPerson("budi")))).toEqual([["DECIDE", false, "ACTOR_RULE"]]);
    });

    test("N4: a system position gets NOT_YET on the PJ's PLANNED opname before its date, and DECIDE on SO-1", async () => {
        await seed();
        expect(brief(await stepsOf(rows.planTomorrow.slug, systemActor))).toEqual([["START", false, "NOT_YET"]]);
        expect(brief(await stepsOf(rows.waitingAni.slug, systemActor))).toEqual([["DECIDE", true, null]]);
    });

    test("N3: the list filter and the detail function agree for each non-system actor on the same fixtures", async () => {
        await seed();
        for (const who of ["ani", "budi", "citra", "dedi"] as const) {
            const actor = actorOfPerson(who);
            const all = await listOf(actor);
            const expected: string[] = [];
            for (const item of all.items.filter((row) => mine([row]).length > 0)) {
                const steps = await stepsOf(item.slug, actor);
                const acting = steps.filter((step) => step.can_act).map((step) => step.code);
                // A list row carries only the steps the actor can take now (C4).
                expect(item.next_steps?.map((step) => step.code) ?? []).toEqual(acting);
                if (acting.length > 0) expected.push(item.slug);
            }
            const filtered = await listOf(actor, { view: "my_tasks" });
            expect(mine(filtered.items)).toEqual(expected.sort());
        }
    });

    test("N3: the warehouse scope keeps Citra on BDG only: the SBY waiting opname is not in her my_tasks", async () => {
        await seed();
        const citra = await listOf(actorOfPerson("citra"), { view: "my_tasks" });
        expect(mine(citra.items)).toEqual([rows.waitingBdg.slug]);
    });
});

// BR60: the PJ of an ITEM opname who holds the approve key may approve it, so DECIDE is open for the PJ. A LEGACY opname keeps BR18.
// Budi holds the approve key. `rows.waitingBudi` is his LEGACY opname; `rows.itemWaitingBudi` is his ITEM opname at another Warehouse.
describe("DECIDE for the PJ of an ITEM opname (BR60)", () => {
    async function seedWithItemOpname() {
        await seed();
        rows.itemWaitingBudi = await createItemOpnameRow({ warehouseId: wh.sby5.id, pjId: people.budi.id, status: "WAITING_APPROVAL" });
    }

    test("the detail of an ITEM opname in WAITING_APPROVAL gives DECIDE with can_act true to its PJ who holds the approve key", async () => {
        await seedWithItemOpname();

        expect(brief(await stepsOf(rows.itemWaitingBudi.slug, actorOfPerson("budi")))).toEqual([["DECIDE", true, null]]);
    });

    test("the detail of the LEGACY opname of the same PJ keeps DECIDE false with ACTOR_RULE", async () => {
        await seedWithItemOpname();

        expect(brief(await stepsOf(rows.waitingBudi.slug, actorOfPerson("budi")))).toEqual([["DECIDE", false, "ACTOR_RULE"]]);
    });

    test("my_tasks of that PJ lists the ITEM opname and not the LEGACY one, and the list row carries DECIDE", async () => {
        await seedWithItemOpname();

        const budi = await listOf(actorOfPerson("budi"), { view: "my_tasks" });

        expect(mine(budi.items)).toEqual([rows.itemWaitingBudi.slug, rows.waitingAni.slug].sort());
        expect(mine(budi.items)).not.toContain(rows.waitingBudi.slug);
        const row = budi.items.find((item) => item.slug === rows.itemWaitingBudi.slug);
        expect(row?.next_steps?.map((step) => [step.code, step.can_act])).toEqual([["DECIDE", true]]);
    });

    test("the PJ of an ITEM opname without the approve key still gets NO_PERMISSION", async () => {
        await seed();
        rows.itemWaitingBudi = await createItemOpnameRow({ warehouseId: wh.sby5.id, pjId: people.ani.id, status: "WAITING_APPROVAL" });

        expect(brief(await stepsOf(rows.itemWaitingBudi.slug, actorOfPerson("ani")))).toEqual([["DECIDE", false, "NO_PERMISSION"]]);
    });
});
