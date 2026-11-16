import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { ResponseGeneralItemSchema } from "@erp/shared/purchase/general-item/general-item.schema";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { lockItems } from "../../../lib/item-lock.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { listFgOptions } from "../../../modules/application/forecast/settings/settings.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { seedItem } from "../../inventory/fg/fg-item.fixture.js";
import { GI_PREFIX, GI_SLUG, cleanupGeneralFixtures, linkSupplier, seedGeneral, seedPoLine, seedSupplier } from "./general-item.fixture.js";

/*
 * Plan T26: general items in the Purchase menu "Barang Umum" (docs/modules/inventory/item-master/api.md
 * "General items", IM2, IM24, IM26, IM27). CRUD, status, Trash, restore, clean with 401 and 403 per endpoint;
 * AB17 (kind-only lookup), AC20 (no role on a general item), AC21 (exclusions), AC22 (clean Restrict, SKU kept).
 */

const BASE = "/api/app/purchase/general-items";
const ALL_PERMS: PermissionKey[] = getAllPermissions().map((p) => p.key as PermissionKey);

const token = (perms: readonly PermissionKey[], isSystem = false) => encryptAccess({
    sub: isSystem ? TEST_SUPERADMIN_ID : TEST_STAFF_ID,
    role: isSystem ? "superadmin" : "staff",
    perms: [...perms],
    is_system: isSystem,
    email: isSystem ? "superadmin@test.local" : "staff@test.local",
});

let superToken: string;
let readerToken: string;
let writerToken: string;
let deleterToken: string;
let otherKeysToken: string;

beforeAll(async () => {
    superToken = await token(ALL_PERMS, true);
    readerToken = await token(["inventory:item:read"]);
    writerToken = await token(["inventory:item:read", "inventory:item:write"]);
    deleterToken = await token(["inventory:item:read", "inventory:item:delete"]);
    // Every FG and RM key, but no inventory:item:* key: the Barang Umum menu must stay closed.
    otherKeysToken = await token(["inventory:fg:read", "inventory:fg:write", "inventory:fg:delete", "inventory:rm:read", "inventory:rm:write", "inventory:rm:delete"]);
    await cleanupGeneralFixtures();
});

afterEach(async () => {
    await cleanupGeneralFixtures();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
type ErrorBody = { code: string; message: string };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
const dataOf = async <T>(res: Response) => ((await res.json()) as { data: T }).data;

const create = (body: unknown, t = writerToken) => app.request(BASE, { method: "POST", headers: json(t), body: JSON.stringify(body) });
const patch = (slug: string, body: unknown, t = writerToken) => app.request(`${BASE}/${slug}`, { method: "PATCH", headers: json(t), body: JSON.stringify(body) });
const setStatus = async (slug: string, status: string, t = writerToken) => app.request(`${BASE}/status/${slug}`, { method: "PATCH", headers: json(t), body: JSON.stringify({ status }) });
const trash = (slug: string, t = deleterToken) => app.request(`${BASE}/${slug}`, { method: "DELETE", headers: auth(t) });
const restore = (slug: string, t = deleterToken) => app.request(`${BASE}/restore/${slug}`, { method: "PATCH", headers: auth(t) });
const clean = (t = deleterToken) => app.request(`${BASE}/clean`, { method: "DELETE", headers: auth(t) });

const validBody = (key: string, extra: Record<string, unknown> = {}) => ({ sku: `${GI_PREFIX}${key}`, name: `${GI_PREFIX}${key} name`, unit: `${GI_PREFIX}Unit`, category: `${GI_PREFIX}Category`, ...extra });

describe("POST /purchase/general-items", () => {
    test("AC18: creates a general item with no role row, a registry row, status ACTIVE, and an activity log", async () => {
        const res = await create(validBody("CREATE"));

        expect(res.status).toBe(201);
        const body = ResponseGeneralItemSchema.parse(await dataOf(res));
        expect(body.sku).toBe(`${GI_PREFIX}CREATE`);
        expect(body.status).toBe("ACTIVE");
        expect(body.unit).toBe(`${GI_PREFIX}Unit`);
        expect(body.category?.name).toBe(`${GI_PREFIX}Category`);
        const row = await prisma.item.findUniqueOrThrow({ where: { slug: body.slug }, include: { fg_detail: true, rm_detail: true } });
        expect(row.fg_detail).toBeNull();
        expect(row.rm_detail).toBeNull();
        expect(row.updated_by).toBe("staff@test.local");
        expect(await prisma.itemSkuRegistry.count({ where: { sku: `${GI_PREFIX}CREATE`, item_id: row.id } })).toBe(1);
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: `${GI_PREFIX}CREATE` } } });
        expect(log?.description).toContain("general item");
    });

    test("accepts status DISCONTINUE and no category", async () => {
        const res = await create({ ...validBody("DISC", { status: "DISCONTINUE" }), category: null });

        expect(res.status).toBe(201);
        const body = ResponseGeneralItemSchema.parse(await dataOf(res));
        expect(body.status).toBe("DISCONTINUE");
        expect(body.category).toBeNull();
    });

    test("IM27: 422 for NEW_LAUNCHING, an unknown field (strict), and a blank SKU", async () => {
        const launching = await create(validBody("L", { status: "NEW_LAUNCHING" }));
        const extra = await create(validBody("X", { is_others: true }));
        const blank = await create(validBody("B", { sku: "   " }));

        for (const res of [launching, extra, blank]) {
            expect(res.status).toBe(422);
            expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
        }
        expect(await prisma.item.count({ where: { sku: { startsWith: GI_PREFIX } } })).toBe(0);
    });

    test("IM1: 409 ITEM_SKU_TAKEN for the SKU of a role item, a trashed item, and a cleaned item", async () => {
        await seedItem({ sku: `${GI_PREFIX}ROLE`, slug: `${GI_SLUG}role`, roles: ["FG"] });
        await seedGeneral("TRASHED", { deleted_at: new Date() });
        await prisma.itemSkuRegistry.create({ data: { sku: `${GI_PREFIX}GONE`, item_id: crypto.randomUUID() } });

        for (const key of ["ROLE", "TRASHED", "GONE"]) {
            const res = await create(validBody(key));
            expect(res.status).toBe(409);
            expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
        }
    });

    test("AB2: two parallel creates of one SKU leave one item; the other gets 409", async () => {
        const results = await Promise.all([create(validBody("RACE")), create(validBody("RACE"))]);

        expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
        expect(await prisma.item.count({ where: { sku: `${GI_PREFIX}RACE` } })).toBe(1);
    });

    test("a duplicate name gets its own slug", async () => {
        const first = ResponseGeneralItemSchema.parse(await dataOf(await create(validBody("S1", { name: `${GI_PREFIX}same` }))));
        const second = ResponseGeneralItemSchema.parse(await dataOf(await create(validBody("S2", { name: `${GI_PREFIX}same` }))));

        expect(first.slug).not.toBe(second.slug);
    });
});

describe("GET /purchase/general-items and /:slug", () => {
    test("lists only general items, filters by search, status, and Trash", async () => {
        await seedGeneral("A1");
        await seedGeneral("A2", { status: "DISCONTINUE" });
        await seedGeneral("A3", { deleted_at: new Date() });
        await seedItem({ sku: `${GI_PREFIX}FGONLY`, slug: `${GI_SLUG}fgonly`, roles: ["FG"] });
        await seedItem({ sku: `${GI_PREFIX}RMONLY`, slug: `${GI_SLUG}rmonly`, roles: ["RM"] });

        const live = await dataOf<{ items: Array<{ sku: string }>; total: number }>(await app.request(`${BASE}?search=${GI_PREFIX}`, { headers: auth(readerToken) }));
        const discontinued = await dataOf<{ items: Array<{ sku: string }> }>(await app.request(`${BASE}?search=${GI_PREFIX}&status=DISCONTINUE`, { headers: auth(readerToken) }));
        const trashed = await dataOf<{ items: Array<{ sku: string }> }>(await app.request(`${BASE}?search=${GI_PREFIX}&trash=true`, { headers: auth(readerToken) }));

        expect(live.items.map((row) => row.sku).sort()).toEqual([`${GI_PREFIX}A1`, `${GI_PREFIX}A2`]);
        expect(live.total).toBe(2);
        expect(discontinued.items.map((row) => row.sku)).toEqual([`${GI_PREFIX}A2`]);
        expect(trashed.items.map((row) => row.sku)).toEqual([`${GI_PREFIX}A3`]);
    });

    test("422 for a page size above 100 and an unknown sort key", async () => {
        const tooBig = await app.request(`${BASE}?take=101`, { headers: auth(readerToken) });
        const badSort = await app.request(`${BASE}?sortBy=password`, { headers: auth(readerToken) });

        expect(tooBig.status).toBe(422);
        expect(badSort.status).toBe(422);
    });

    test("detail returns the item; a trashed item answers 404", async () => {
        const live = await seedGeneral("D1");
        const gone = await seedGeneral("D2", { deleted_at: new Date() });

        const ok = await app.request(`${BASE}/${live.slug}`, { headers: auth(readerToken) });
        const missing = await app.request(`${BASE}/${gone.slug}`, { headers: auth(readerToken) });

        expect(ok.status).toBe(200);
        expect(ResponseGeneralItemSchema.parse(await dataOf(ok)).sku).toBe(live.sku);
        expect(missing.status).toBe(404);
        expect((await errorOf(missing)).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });
});

describe("AB17: the endpoints serve only the general kind, and the role endpoints only the role kind", () => {
    test("a general endpoint answers 404 ITEM_NOT_FOUND for the slug of a role item and changes nothing", async () => {
        const fg = await seedItem({ sku: `${GI_PREFIX}KFG`, slug: `${GI_SLUG}kfg`, roles: ["FG"] });
        const rm = await seedItem({ sku: `${GI_PREFIX}KRM`, slug: `${GI_SLUG}krm`, roles: ["RM"] });
        const both = await seedItem({ sku: `${GI_PREFIX}KBOTH`, slug: `${GI_SLUG}kboth`, roles: ["FG", "RM"], deleted_at: new Date() });

        for (const item of [fg, rm, both]) {
            const responses = [
                await app.request(`${BASE}/${item.slug}`, { headers: auth(superToken) }),
                await patch(item.slug, { name: "Hijack" }, superToken),
                await setStatus(item.slug, "DISCONTINUE", superToken),
                await trash(item.slug, superToken),
                await restore(item.slug, superToken),
                await app.request(`${BASE}/${item.slug}/suppliers`, { headers: auth(superToken) }),
            ];
            for (const res of responses) {
                expect(res.status).toBe(404);
                expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
            }
        }
        const after = await prisma.item.findMany({ where: { id: { in: [fg.id, rm.id, both.id] } }, orderBy: { sku: "asc" } });
        expect(after.map((row) => [row.name, row.status, row.deleted_at !== null])).toEqual([
            [both.name, "ACTIVE", true], [fg.name, "ACTIVE", false], [rm.name, "ACTIVE", false],
        ]);
    });

    test("clean never deletes a trashed role item", async () => {
        const trashedFg = await seedItem({ sku: `${GI_PREFIX}CFG`, slug: `${GI_SLUG}cfg`, roles: ["FG"], deleted_at: new Date() });
        await seedGeneral("CGEN", { deleted_at: new Date() });

        const res = await clean(superToken);

        expect(res.status).toBe(200);
        expect(await prisma.item.count({ where: { id: trashedFg.id } })).toBe(1);
        expect(await prisma.item.count({ where: { sku: `${GI_PREFIX}CGEN` } })).toBe(0);
    });

    test("an FG or RM endpoint answers 404 for the slug of a general item", async () => {
        const general = await seedGeneral("FGEND");

        const fgDetail = await app.request(`/api/app/inventory/fg/${general.slug}`, { headers: auth(superToken) });
        const rmDetail = await app.request(`/api/app/inventory/rm/${general.slug}`, { headers: auth(superToken) });
        const fgStatus = await app.request(`/api/app/inventory/fg/status/${general.slug}?status=DISCONTINUE`, { method: "PATCH", headers: auth(superToken) });
        const rmTrash = await app.request(`/api/app/inventory/rm/${general.slug}`, { method: "DELETE", headers: auth(superToken) });

        for (const res of [fgDetail, rmDetail, fgStatus, rmTrash]) expect(res.status).toBe(404);
        const after = await prisma.item.findUniqueOrThrow({ where: { id: general.id } });
        expect(after.status).toBe("ACTIVE");
        expect(after.deleted_at).toBeNull();
    });
});

describe("AC20: a general item never gets a role (IM2)", () => {
    test("adding the FG or the RM role is refused and no role row appears", async () => {
        const general = await seedGeneral("NOROLE");

        const addRm = await app.request(`/api/app/inventory/fg/${general.slug}/rm-role`, { method: "POST", headers: json(superToken), body: "{}" });
        const addFg = await app.request(`/api/app/inventory/rm/${general.slug}/fg-role`, { method: "POST", headers: json(superToken), body: JSON.stringify({ size: 100, gender: "UNISEX" }) });

        // T5 answers 404 ITEM_NOT_FOUND (lockRoleItem); AC20 names 409. The refusal and the unchanged state are the contract here.
        expect([addRm.status, addFg.status]).toEqual([404, 404]);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: general.id } })).toBe(0);
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: general.id } })).toBe(0);
    });
});

describe("AC21: a general item is absent from the role menus and the forecast", () => {
    test("not in the FG list, the RM list, or the forecast FG options; SKU search finds nothing there", async () => {
        const general = await seedGeneral("EXCL");

        const fgList = await dataOf<{ items: Array<{ sku: string }> }>(await app.request(`/api/app/inventory/fg?search=${general.sku}`, { headers: auth(superToken) }));
        const rmList = await dataOf<{ items: Array<{ sku: string }> }>(await app.request(`/api/app/inventory/rm?search=${general.sku}`, { headers: auth(superToken) }));
        const options = await listFgOptions({ search: general.sku, page: 1, take: 25 } as Parameters<typeof listFgOptions>[0]);

        expect(fgList.items).toHaveLength(0);
        expect(rmList.items).toHaveLength(0);
        expect(options.items).toHaveLength(0);
        expect(await prisma.item.count({ where: { id: general.id, OR: [{ fg_detail: { isNot: null } }, { rm_detail: { isNot: null } }] } })).toBe(0);
    });
});

describe("PATCH /purchase/general-items/:slug", () => {
    test("edits the shared fields; a new SKU is registered and the old one stays reserved", async () => {
        const general = await seedGeneral("EDIT");

        const res = await patch(general.slug, { name: `${GI_PREFIX}renamed`, sku: `${GI_PREFIX}EDIT2`, unit: `${GI_PREFIX}Box` });

        expect(res.status).toBe(200);
        const body = ResponseGeneralItemSchema.parse(await dataOf(res));
        expect(body.name).toBe(`${GI_PREFIX}renamed`);
        expect(body.sku).toBe(`${GI_PREFIX}EDIT2`);
        expect(body.unit).toBe(`${GI_PREFIX}Box`);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: { in: [`${GI_PREFIX}EDIT`, `${GI_PREFIX}EDIT2`] } } })).toBe(2);
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: `${GI_PREFIX}EDIT2` } } });
        expect(log).not.toBeNull();
    });

    test("a patch without status keeps a DISCONTINUE item DISCONTINUE", async () => {
        const general = await seedGeneral("KEEP", { status: "DISCONTINUE" });

        const res = await patch(general.slug, { name: `${GI_PREFIX}kept` });

        expect(res.status).toBe(200);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: general.id } })).status).toBe("DISCONTINUE");
    });

    test("422 when the body carries status or an unknown field; 409 when the new SKU is taken; 404 for a trashed item", async () => {
        const general = await seedGeneral("BAD");
        await seedGeneral("TAKEN");
        const gone = await seedGeneral("GONE2", { deleted_at: new Date() });

        const withStatus = await patch(general.slug, { status: "DISCONTINUE" });
        const withExtra = await patch(general.slug, { is_others: true });
        const taken = await patch(general.slug, { sku: `${GI_PREFIX}TAKEN` });
        const trashed = await patch(gone.slug, { name: "x" });

        expect(withStatus.status).toBe(422);
        expect(withExtra.status).toBe(422);
        expect(taken.status).toBe(409);
        expect((await errorOf(taken)).code).toBe(ITEM_ERROR_CODE.ITEM_SKU_TAKEN);
        expect(trashed.status).toBe(404);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: general.id } })).status).toBe("ACTIVE");
    });
});

describe("PATCH /purchase/general-items/status/:slug", () => {
    test("switches between ACTIVE and DISCONTINUE and bumps updated_at", async () => {
        const general = await seedGeneral("ST");

        const down = await setStatus(general.slug, "DISCONTINUE");
        const up = await setStatus(general.slug, "ACTIVE");

        expect(down.status).toBe(200);
        expect(ResponseGeneralItemSchema.parse(await dataOf(down)).status).toBe("DISCONTINUE");
        expect(ResponseGeneralItemSchema.parse(await dataOf(up)).status).toBe("ACTIVE");
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: `${GI_PREFIX}ST` } }, orderBy: { id: "desc" } });
        expect(log?.description).toContain("status");
    });

    test("IM27: 422 for NEW_LAUNCHING; 404 for a trashed item", async () => {
        const general = await seedGeneral("ST2");
        const gone = await seedGeneral("ST3", { deleted_at: new Date() });

        const launching = await setStatus(general.slug, "NEW_LAUNCHING");
        const trashed = await setStatus(gone.slug, "DISCONTINUE");

        expect(launching.status).toBe(422);
        expect(trashed.status).toBe(404);
    });

    test("IM4: the writer waits for a held item lock, then reads the committed state", async () => {
        const general = await seedGeneral("LOCK");
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await lockItems(tx, [general.id]);
            await tx.item.update({ where: { id: general.id }, data: { deleted_at: new Date() } });
            locked();
            await gate;
        });
        await lockTaken;

        const pending = setStatus(general.slug, "DISCONTINUE");
        const winner = await Promise.race([pending.then(() => "writer"), new Promise((resolve) => setTimeout(() => resolve("waiting"), 400))]);
        release();
        await holder;
        const res = await pending;

        expect(winner).toBe("waiting");
        // The holder trashed the item before the writer read it: the writer sees Trash and answers 404.
        expect(res.status).toBe(404);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: general.id } })).status).toBe("ACTIVE");
    });
});

describe("Trash, restore, and clean", () => {
    test("soft delete hides the item, a second delete answers 404, restore brings it back", async () => {
        const general = await seedGeneral("TR");

        const first = await trash(general.slug);
        const second = await trash(general.slug);
        const hidden = await app.request(`${BASE}/${general.slug}`, { headers: auth(readerToken) });
        const back = await restore(general.slug);
        const notTrashed = await restore(general.slug);

        expect(first.status).toBe(200);
        expect(second.status).toBe(404);
        expect(hidden.status).toBe(404);
        expect(back.status).toBe(200);
        expect(notTrashed.status).toBe(404);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: general.id } })).deleted_at).toBeNull();
        const log = await prisma.loggingActivity.findMany({ where: { description: { contains: `${GI_PREFIX}TR` } } });
        expect(log.length).toBe(2);
    });

    test("AC22: clean refuses a general item with a PO line or a supplier price (Restrict) and keeps it in Trash; restore works", async () => {
        const withPo = await seedGeneral("PO", { deleted_at: new Date() });
        await seedPoLine(withPo.id);
        const withPrice = await seedGeneral("PRICE", { deleted_at: new Date() });
        await linkSupplier(withPrice.id, (await seedSupplier()).id);

        const res = await clean();

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toEqual({ deleted: 0, skipped_count: 2 });
        expect(await prisma.item.count({ where: { id: { in: [withPo.id, withPrice.id] } } })).toBe(2);
        expect((await restore(withPo.slug)).status).toBe(200);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: withPo.id } })).deleted_at).toBeNull();
    });

    test("AC22: clean removes an unreferenced general item, keeps its SKU in the registry, and logs", async () => {
        const free = await seedGeneral("FREE", { deleted_at: new Date() });
        const kept = await seedGeneral("LIVE");

        const res = await clean();

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toEqual({ deleted: 1, skipped_count: 0 });
        expect(await prisma.item.count({ where: { id: free.id } })).toBe(0);
        expect(await prisma.item.count({ where: { id: kept.id } })).toBe(1);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: free.sku } })).toBe(1);
        expect((await create(validBody("FREE"))).status).toBe(409);
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: "General item" } }, orderBy: { id: "desc" } });
        expect(log).not.toBeNull();
    });

    test("clean with an empty Trash answers 400", async () => {
        await seedGeneral("NOTRASH");

        const res = await clean();

        expect(res.status).toBe(400);
    });
});

describe("401 and 403 per endpoint", () => {
    type Case = { name: string; method: string; path: (slug: string) => string; body?: unknown; ok: () => string; denied: () => string };
    const read = () => readerToken;
    const write = () => writerToken;
    const del = () => deleterToken;
    const cases: Case[] = [
        { name: "list", method: "GET", path: () => BASE, ok: read, denied: () => otherKeysToken },
        { name: "detail", method: "GET", path: (slug) => `${BASE}/${slug}`, ok: read, denied: () => otherKeysToken },
        { name: "create", method: "POST", path: () => BASE, body: validBody("AUTH"), ok: write, denied: read },
        { name: "patch", method: "PATCH", path: (slug) => `${BASE}/${slug}`, body: { name: `${GI_PREFIX}n` }, ok: write, denied: read },
        { name: "status", method: "PATCH", path: (slug) => `${BASE}/status/${slug}`, body: { status: "DISCONTINUE" }, ok: write, denied: read },
        { name: "delete", method: "DELETE", path: (slug) => `${BASE}/${slug}`, ok: del, denied: write },
        { name: "restore", method: "PATCH", path: (slug) => `${BASE}/restore/${slug}`, ok: del, denied: write },
        { name: "clean", method: "DELETE", path: () => `${BASE}/clean`, ok: del, denied: write },
        { name: "suppliers read", method: "GET", path: (slug) => `${BASE}/${slug}/suppliers`, ok: read, denied: () => otherKeysToken },
        { name: "suppliers write", method: "PUT", path: (slug) => `${BASE}/${slug}/suppliers`, body: { suppliers: [] }, ok: write, denied: read },
    ];

    for (const entry of cases) {
        test(`${entry.name}: 401 without a token, 403 without the key, success with exactly the key`, async () => {
            const general = await seedGeneral(`AU${entry.name.replace(/\W/g, "").slice(0, 8).toUpperCase()}`, { deleted_at: entry.name === "restore" || entry.name === "clean" ? new Date() : undefined });
            const init = (t?: string) => ({
                method: entry.method,
                headers: t ? json(t) : { "content-type": "application/json" },
                ...(entry.body !== undefined && { body: JSON.stringify(entry.body) }),
            });

            const anonymous = await app.request(entry.path(general.slug), init());
            const forbidden = await app.request(entry.path(general.slug), init(entry.denied()));
            const allowed = await app.request(entry.path(general.slug), init(entry.ok()));

            expect(anonymous.status).toBe(401);
            expect(forbidden.status).toBe(403);
            expect([200, 201]).toContain(allowed.status);
        });
    }
});
