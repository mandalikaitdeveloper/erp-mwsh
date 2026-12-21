import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseStockOpnameListSchema, ResponseStockOpnameSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { jakartaToday } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, type Person } from "./fixtures.js";

// "Perlu Tindakan Saya" of Stock Opname over HTTP (BR20, AC26, AC27; api.md C6, C7). Real accounts and real tokens.
// One COUNTING, COUNTED, or WAITING_APPROVAL opname per Warehouse (stock_opnames_one_active_per_warehouse): the
// COUNTING row gets its own Warehouse.

const PREFIX = "sopmtr";
const WH = "sopmtr-wh-";
const SBY = `${WH}sby`;
const SBY2 = `${WH}sby2`;
const base = "/api/app/warehouse/stock-opname";
const today = jakartaToday(new Date()).today;
const tomorrow = new Date(Date.parse(`${today}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);

const people = {} as Record<"ani" | "budi" | "none", Person>;
const tokens = {} as Record<keyof typeof people, string>;
const rows = {} as Record<"waitingAni" | "planTomorrow" | "planToday" | "counting" | "cancelled", { slug: string }>;
const ids = { sby: "", sby2: "" };

const tokenOf = (person: Person) => encryptAccess({ sub: person.id, role: "test", perms: person.perms, is_system: false, email: person.email });
const call = (method: string, path: string, token: string | null) =>
    app.request(path, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
const json = async (res: Response) => (await res.json()) as { data: unknown };
const slugsOf = (body: { data: unknown }) => ((body.data as { items: Array<{ slug: string }> }).items).map((item) => item.slug).sort();

async function clean() {
    await cleanupOpnames(WH);
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.sby = (await prisma.warehouse.create({ data: { slug: SBY, name: "SOPMTR SBY", type: ["FINISH_GOODS"] } })).id;
    ids.sby2 = (await prisma.warehouse.create({ data: { slug: SBY2, name: "SOPMTR SBY 2", type: ["FINISH_GOODS"] } })).id;
    const scope = [`warehouse:read:${SBY}`, `warehouse:read:${SBY2}`];
    people.ani = await createPerson(PREFIX, "ani", [PERM.read, PERM.write, ...scope]);
    people.budi = await createPerson(PREFIX, "budi", [PERM.read, PERM.write, PERM.approve, ...scope]);
    people.none = await createPerson(PREFIX, "none", scope);
    for (const [name, person] of Object.entries(people)) tokens[name as keyof typeof people] = await tokenOf(person);
});

/** The flow.md fixtures, written again before each test. */
async function seed() {
    rows.waitingAni = await createPlanRow({ warehouseId: ids.sby, pjId: people.ani.id, status: "WAITING_APPROVAL", scheduledOn: "2026-11-20" });
    rows.planTomorrow = await createPlanRow({ warehouseId: ids.sby, pjId: people.ani.id, status: "PLANNED", scheduledOn: tomorrow });
    rows.planToday = await createPlanRow({ warehouseId: ids.sby, pjId: people.ani.id, status: "PLANNED", scheduledOn: today });
    rows.cancelled = await createPlanRow({ warehouseId: ids.sby, pjId: people.ani.id, status: "CANCELLED" });
    rows.counting = await createPlanRow({ warehouseId: ids.sby2, pjId: people.ani.id, status: "COUNTING" });
}

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

const myTasks = `${base}?view=my_tasks&warehouse=${SBY}&take=100`;

describe("Perlu Tindakan Saya of Stock Opname over HTTP", () => {
    test("view=my_tasks answers 401 without a token and 403 without the opname read key", async () => {
        await seed();
        expect((await call("GET", myTasks, null)).status).toBe(401);
        const noKey = await encryptAccess({ sub: people.none.id, role: "test", perms: [`warehouse:read:${SBY}`], is_system: false, email: people.none.email });
        expect((await call("GET", myTasks, noKey)).status).toBe(403);
    });

    test("AC26: Budi opens my_tasks and sees SO-1 in WAITING_APPROVAL, and the PJ Ani does not", async () => {
        await seed();
        const budi = await call("GET", myTasks, tokens.budi);
        const ani = await call("GET", myTasks, tokens.ani);
        expect(budi.status).toBe(200);
        expect(ani.status).toBe(200);
        expect(slugsOf(await json(budi))).toContain(rows.waitingAni.slug);
        expect(slugsOf(await json(ani))).not.toContain(rows.waitingAni.slug);
    });

    test("AC27: SO-2 PLANNED with the scheduled date tomorrow is not listed for Ani, and SO-3 on its date is listed", async () => {
        await seed();
        const ani = await json(await call("GET", myTasks, tokens.ani));
        expect(slugsOf(ani)).not.toContain(rows.planTomorrow.slug);
        expect(slugsOf(ani)).toContain(rows.planToday.slug);
    });

    test("C6: view=active returns COUNTING and WAITING_APPROVAL only, and the envelope parses with view_counts", async () => {
        await seed();
        const body = await json(await call("GET", `${base}?view=active&take=100`, tokens.budi));
        expect(ResponseStockOpnameListSchema.safeParse(body.data).success).toBe(true);
        const statuses = (body.data as { items: Array<{ status: string }> }).items.map((item) => item.status).sort();
        expect(statuses).toEqual(["COUNTING", "WAITING_APPROVAL"]);
        expect(slugsOf(body)).toEqual([rows.counting.slug, rows.waitingAni.slug].sort());
    });

    test("C6: view_counts.my_tasks of the list equals the total of view=my_tasks for the PJ", async () => {
        await seed();
        const plain = await json(await call("GET", `${base}?take=100`, tokens.ani));
        const tab = await json(await call("GET", `${base}?view=my_tasks&take=100`, tokens.ani));
        const counts = (plain.data as { view_counts?: { my_tasks?: number } }).view_counts;
        expect(counts?.my_tasks).toBe((tab.data as { total: number }).total);
        // START of SO-3 on its date and COUNT of the counting opname.
        expect(counts?.my_tasks).toBe(2);
    });

    test("C7: the detail of SO-2 gives START with NOT_YET and the PJ name for Ani", async () => {
        await seed();
        const res = await call("GET", `${base}/${rows.planTomorrow.slug}`, tokens.ani);
        expect(res.status).toBe(200);
        const body = await json(res);
        expect(ResponseStockOpnameSchema.safeParse(body.data).success).toBe(true);
        expect((body.data as { next_steps: unknown }).next_steps).toEqual([{
            code: "START", label: "Mulai hitung", role: "pic", pic_name: "ani",
            warehouse: { slug: SBY, name: "SOPMTR SBY" }, can_act: false, reason: "NOT_YET",
        }]);
    });

    test("C6: an unknown view answers 422", async () => {
        const res = await call("GET", `${base}?view=unknown`, tokens.budi);
        expect(res.status).toBe(422);
    });
});
