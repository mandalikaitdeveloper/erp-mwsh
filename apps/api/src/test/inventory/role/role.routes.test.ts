import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import { ITEM_ERROR_CODE, ResponseItemRoleSchema } from "@erp/shared/inventory/item/item.schema";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { lockItems } from "../../../lib/item-lock.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { seedItem } from "../fg/fg-item.fixture.js";
import {
    ROLE_PREFIX,
    cleanupRoleFixtures,
    linkSupplier,
    seedHandover,
    seedPoLine,
    seedProdevMember,
    seedQcLot,
    seedRecipe,
    seedStock,
    seedWarehouses,
    seedWorkOrder,
} from "./role.fixture.js";

/*
 * Plan T5: the four role endpoints (docs/modules/inventory/item-master/api.md "New endpoints",
 * flow.md#roles, #fractional-obligation). AC1, AC2, AC15, AB1, AB3, AB14, AB15, and every guard row of
 * flow.md#roles with its N7 code.
 */

const P = ROLE_PREFIX;
const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let rmEditorToken: string;
let fgEditorToken: string;
let rmDeleterToken: string;
let fgDeleterToken: string;
let readOnlyToken: string;
let noFragranceToken: string;

const token = (perms: readonly PermissionKey[] | string[], isSystem = false) => encryptAccess({
    sub: isSystem ? TEST_SUPERADMIN_ID : TEST_STAFF_ID,
    role: isSystem ? "superadmin" : "staff",
    perms: [...perms],
    is_system: isSystem,
    email: isSystem ? "superadmin@test.local" : "staff@test.local",
});

beforeAll(async () => {
    superToken = await token(ALL_PERMS, true);
    rmEditorToken = await token(["inventory:rm:read", "inventory:rm:write", "supplier:read", "supplier:fragrance:read"]);
    fgEditorToken = await token(["inventory:fg:read", "inventory:fg:write"]);
    rmDeleterToken = await token(["inventory:rm:read", "inventory:rm:delete", "supplier:fragrance:read"]);
    fgDeleterToken = await token(["inventory:fg:read", "inventory:fg:delete"]);
    readOnlyToken = await token(["inventory:fg:read", "inventory:rm:read"]);
    // AB15: FG write, RM write, and RM delete, without fragrance access.
    noFragranceToken = await token(["inventory:fg:read", "inventory:fg:write", "inventory:rm:read", "inventory:rm:write", "inventory:rm:delete", "supplier:read"]);
    await cleanupRoleFixtures();
});

afterEach(async () => {
    await cleanupRoleFixtures();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
type ErrorBody = { code: string; message: string; details?: { reason?: string } };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;

const addRM = (slug: string, t: string, body: unknown = {}) => app.request(`/api/app/inventory/fg/${slug}/rm-role`, {
    method: "POST", headers: json(t), body: JSON.stringify(body),
});
const removeRM = (slug: string, t: string) => app.request(`/api/app/inventory/fg/${slug}/rm-role`, { method: "DELETE", headers: auth(t) });
const addFG = (slug: string, t: string, body: unknown = { size: 100, gender: "UNISEX" }) => app.request(`/api/app/inventory/rm/${slug}/fg-role`, {
    method: "POST", headers: json(t), body: JSON.stringify(body),
});
const removeFG = (slug: string, t: string) => app.request(`/api/app/inventory/rm/${slug}/fg-role`, { method: "DELETE", headers: auth(t) });

const seed = (key: string, roles: Array<"FG" | "RM">, extra: { deleted_at?: Date; status?: "ACTIVE" | "NEW_LAUNCHING" } = {}) =>
    seedItem({ sku: `${P}${key}`, slug: `rt5-${key.toLowerCase()}`, name: `${P}${key}`, roles, ...extra });

const rolesOf = async (id: string) => {
    const item = await prisma.item.findUniqueOrThrow({ where: { id }, include: { fg_detail: true, rm_detail: true } });
    return {
        fg: item.fg_detail !== null && item.fg_detail.removed_at === null,
        rm: item.rm_detail !== null && item.rm_detail.removed_at === null,
        fgRow: item.fg_detail,
        rmRow: item.rm_detail,
    };
};

describe("POST /inventory/fg/:slug/rm-role (add the RM role)", () => {
    test("AC1: an RM editor adds the RM role; the item shows once in the FG list and the RM list with both roles", async () => {
        const item = await seed("AC1", ["FG"]);

        const res = await addRM(item.slug, rmEditorToken, { min_stock: 5 });

        expect(res.status).toBe(201);
        const body = ResponseItemRoleSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(body).toEqual({ slug: item.slug, sku: item.sku, name: item.name, status: "ACTIVE", roles: ["FG", "RM"] });
        const state = await rolesOf(item.id);
        expect(state.rm).toBe(true);
        expect(Number(state.rmRow?.min_stock)).toBe(5);
        expect(await prisma.rawMaterialForecastParam.count({ where: { rm_id: item.id } })).toBe(1);
        const fgList = await app.request(`/api/app/inventory/fg?search=${item.sku}`, { headers: auth(superToken) });
        const rmList = await app.request(`/api/app/inventory/rm?search=${item.sku}`, { headers: auth(superToken) });
        const fgRows = ((await fgList.json()) as { data: { items: Array<{ sku: string; roles: string[] }> } }).data.items.filter((row) => row.sku === item.sku);
        const rmRows = ((await rmList.json()) as { data: { items: Array<{ sku: string; roles: string[] }> } }).data.items.filter((row) => row.sku === item.sku);
        expect(fgRows).toHaveLength(1);
        expect(rmRows).toHaveLength(1);
        expect(fgRows[0]?.roles).toEqual(["FG", "RM"]);
        expect(rmRows[0]?.roles).toEqual(["FG", "RM"]);
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: `${item.sku}` } }, orderBy: { id: "desc" } });
        expect(log?.description).toContain("RM role");
    });

    test("re-activation clears removed_at on the kept RM role row", async () => {
        const item = await seed("REACT", ["FG", "RM"]);
        await prisma.rawMaterialDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });

        const res = await addRM(item.slug, rmEditorToken);

        expect(res.status).toBe(201);
        const state = await rolesOf(item.id);
        expect(state.rm).toBe(true);
        expect(state.rmRow?.created_at.getTime()).toBeLessThan(Date.now());
    });

    test("401 without a token", async () => {
        const item = await seed("A401", ["FG"]);

        const res = await app.request(`/api/app/inventory/fg/${item.slug}/rm-role`, { method: "POST", body: "{}", headers: { "content-type": "application/json" } });

        expect(res.status).toBe(401);
    });

    test("403 for an FG editor without inventory:rm:write, and nothing changes (IM6)", async () => {
        const item = await seed("A403", ["FG"]);

        const res = await addRM(item.slug, fgEditorToken);
        const readOnly = await addRM(item.slug, readOnlyToken);

        expect(res.status).toBe(403);
        expect(readOnly.status).toBe(403);
        expect((await rolesOf(item.id)).rm).toBe(false);
    });

    test("AB1: FG fields in the RM role body answer 422 VALIDATION_ERROR (strict schema)", async () => {
        const item = await seed("AB1", ["FG"]);

        const res = await addRM(item.slug, rmEditorToken, { size: 100, gender: "MEN" });

        expect(res.status).toBe(422);
        expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
        expect((await rolesOf(item.id)).rm).toBe(false);
    });

    test("409 ITEM_ROLE_ACTIVE when the RM role is active already", async () => {
        const item = await seed("ACTIVE", ["FG", "RM"]);

        const res = await addRM(item.slug, rmEditorToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_ACTIVE);
    });

    test("404 ITEM_NOT_FOUND for an unknown slug, a trashed item, and a general item (IM27)", async () => {
        const trashed = await seed("TRASH", ["FG"], { deleted_at: new Date() });
        const general = await seed("GENERAL", []);

        const unknown = await addRM("rt5-missing", rmEditorToken);
        const inTrash = await addRM(trashed.slug, rmEditorToken);
        const generalRes = await addRM(general.slug, rmEditorToken);

        for (const res of [unknown, inTrash, generalRes]) {
            expect(res.status).toBe(404);
            expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
        }
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: { in: [trashed.id, general.id] } } })).toBe(0);
    });

    test("an old FG slug of the item resolves through item_legacy_refs (IM18)", async () => {
        const item = await seed("LEGACY", ["FG"]);
        await prisma.itemLegacyRef.create({ data: { item_id: item.id, source: "FG", source_id: crypto.randomUUID(), source_slug: "rt5-old-fg-slug", source_code: `${P}OLD` } });

        const res = await addRM("rt5-old-fg-slug", rmEditorToken);

        expect(res.status).toBe(201);
        expect((await rolesOf(item.id)).rm).toBe(true);
    });

    test("AB14: adding the RM role to an open Prodev member answers 409 PRODEV_OPEN_MEMBER (IM12)", async () => {
        const member = await seed("AB14M", ["FG"], { status: "NEW_LAUNCHING" });
        const reference = await seed("AB14R", ["FG"]);
        await seedProdevMember(member.id, reference.id);

        const res = await addRM(member.slug, rmEditorToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("PRODEV_OPEN_MEMBER");
        expect((await rolesOf(member.id)).rm).toBe(false);
    });

    test("IM19: re-activating the RM role of an item with a fragrance supplier link needs fragrance access (403 FORBIDDEN)", async () => {
        const item = await seed("FRAGADD", ["FG", "RM"]);
        await prisma.rawMaterialDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });
        await linkSupplier(item.id, true);

        const res = await addRM(item.slug, noFragranceToken);

        expect(res.status).toBe(403);
        expect((await errorOf(res)).code).toBe("FORBIDDEN");
        expect((await rolesOf(item.id)).rm).toBe(false);
    });
});

describe("POST /inventory/rm/:slug/fg-role (add the FG role)", () => {
    test("an FG editor adds the FG role with size and gender; the forecast parameter row is created", async () => {
        const item = await seed("ADDFG", ["RM"]);

        const res = await addFG(item.slug, fgEditorToken, { size: 50, gender: "WOMEN", description: "Botol" });

        expect(res.status).toBe(201);
        const body = ResponseItemRoleSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(body.roles).toEqual(["FG", "RM"]);
        const detail = await prisma.finishGoodDetail.findUniqueOrThrow({ where: { item_id: item.id }, include: { size: true } });
        expect(detail).toMatchObject({ gender: "WOMEN", description: "Botol", removed_at: null });
        expect(detail.size?.size).toBe(50);
        expect(await prisma.finishGoodForecastParam.count({ where: { fg_id: item.id } })).toBe(1);
    });

    test("AC2: a user with inventory:rm:write only gets 403, and nothing changes", async () => {
        const item = await seed("AC2", ["RM"]);

        const res = await addFG(item.slug, rmEditorToken);

        expect(res.status).toBe(403);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id } })).toBe(0);
    });

    test("401 without a token", async () => {
        const item = await seed("F401", ["RM"]);

        const res = await app.request(`/api/app/inventory/rm/${item.slug}/fg-role`, { method: "POST", body: "{}", headers: { "content-type": "application/json" } });

        expect(res.status).toBe(401);
    });

    test("AB1: RM fields in the FG role body answer 422 VALIDATION_ERROR (strict schema)", async () => {
        const item = await seed("AB1F", ["RM"]);

        const res = await addFG(item.slug, fgEditorToken, { size: 100, min_stock: 3 });

        expect(res.status).toBe(422);
        expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
    });

    test("409 ITEM_ROLE_ACTIVE when the FG role is active already", async () => {
        const item = await seed("FACTIVE", ["FG", "RM"]);

        const res = await addFG(item.slug, fgEditorToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_ROLE_ACTIVE);
    });

    test("AC15: an open QC lot of 10 allows the FG role; an open lot of 2.5 answers 409 ITEM_FRACTIONAL_OBLIGATION (IM9)", async () => {
        const warehouses = await seedWarehouses();
        const whole = await seed("AC15W", ["RM"]);
        const fractional = await seed("AC15F", ["RM"]);
        await seedQcLot({ itemId: whole.id, warehouses, qty: 10, incomingStatus: "QUALITY_CHECK" });
        await seedQcLot({ itemId: fractional.id, warehouses, qty: "2.5", incomingStatus: "QUALITY_CHECK" });

        const ok = await addFG(whole.slug, fgEditorToken);
        const refused = await addFG(fractional.slug, fgEditorToken);

        expect(ok.status).toBe(201);
        expect(refused.status).toBe(409);
        expect((await errorOf(refused)).code).toBe(ITEM_ERROR_CODE.ITEM_FRACTIONAL_OBLIGATION);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: fractional.id } })).toBe(0);
    });

    test("a fractional stock balance, issuance, or open PO line answers 409 ITEM_FRACTIONAL_OBLIGATION; a closed PO does not", async () => {
        const warehouses = await seedWarehouses();
        const stock = await seed("FRSTK", ["RM"]);
        const issuance = await seed("FRISS", ["RM"]);
        const po = await seed("FRPO", ["RM"]);
        const closed = await seed("FRPOC", ["RM"]);
        await seedStock(stock.id, warehouses.rm, "GOOD", "1.5");
        const channel = await prisma.issuanceChannel.findFirst({ select: { id: true } });
        if (channel) await prisma.itemIssuance.create({ data: { item_id: issuance.id, channel_id: channel.id, year: 2026, month: 10, qty: "0.5", created_by: "rt5" } });
        await seedPoLine({ itemId: po.id, status: "ORDERED", destinationWarehouseId: warehouses.rm, orderedQty: "3.25" });
        await seedPoLine({ itemId: closed.id, status: "RECEIVED", destinationWarehouseId: warehouses.rm, orderedQty: "3.25" });

        const results = await Promise.all([addFG(stock.slug, fgEditorToken), addFG(po.slug, fgEditorToken)]);
        const closedRes = await addFG(closed.slug, fgEditorToken);

        for (const res of results) {
            expect(res.status).toBe(409);
            expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_FRACTIONAL_OBLIGATION);
        }
        if (channel) {
            const res = await addFG(issuance.slug, fgEditorToken);
            expect(res.status).toBe(409);
            expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_FRACTIONAL_OBLIGATION);
        }
        expect(closedRes.status).toBe(201);
    });
});

describe("DELETE /inventory/fg/:slug/rm-role (remove the RM role)", () => {
    test("an RM deleter removes the RM role of a dual-role item; the row stays with removed_at (IM7)", async () => {
        const item = await seed("RMRM", ["FG", "RM"]);

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(200);
        const body = ResponseItemRoleSchema.parse(((await res.json()) as { data: unknown }).data);
        expect(body.roles).toEqual(["FG"]);
        const state = await rolesOf(item.id);
        expect(state.rm).toBe(false);
        expect(state.rmRow?.removed_at).not.toBeNull();
        const log = await prisma.loggingActivity.findFirst({ where: { description: { contains: item.sku } }, orderBy: { id: "desc" } });
        expect(log?.description).toContain("RM role");
    });

    test("401 without a token; 403 for an RM editor without inventory:rm:delete (IM6)", async () => {
        const item = await seed("RM403", ["FG", "RM"]);

        const anonymous = await app.request(`/api/app/inventory/fg/${item.slug}/rm-role`, { method: "DELETE" });
        const editor = await removeRM(item.slug, rmEditorToken);

        expect(anonymous.status).toBe(401);
        expect(editor.status).toBe(403);
        expect((await rolesOf(item.id)).rm).toBe(true);
    });

    test("409 ITEM_LAST_ROLE when the RM role is the last active role (IM6)", async () => {
        const item = await seed("RMLAST", ["RM"]);

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_LAST_ROLE);
    });

    test("404 ITEM_NOT_FOUND when the RM role is not active", async () => {
        const item = await seed("RMNONE", ["FG"]);

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_NOT_FOUND);
    });

    test("409 ITEM_ROLE_IN_USE HOLD_BALANCE while a HOLD balance is nonzero (IM10)", async () => {
        const warehouses = await seedWarehouses();
        const item = await seed("RMHOLD", ["FG", "RM"]);
        await seedStock(item.id, warehouses.rm, "HOLD", 4);

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "HOLD_BALANCE" } });
        expect((await rolesOf(item.id)).rm).toBe(true);
    });

    test("a HOLD balance released in a later period does not block the removal", async () => {
        const warehouses = await seedWarehouses();
        const item = await seed("RMHOLD0", ["FG", "RM"]);
        await seedStock(item.id, warehouses.rm, "HOLD", 4, new Date(Date.UTC(2026, 9, 1)));
        await seedStock(item.id, warehouses.rm, "HOLD", 0, new Date(Date.UTC(2026, 10, 1)));

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(200);
    });

    test("409 ITEM_ROLE_IN_USE OPEN_QC while a QC lot of the item is open", async () => {
        const warehouses = await seedWarehouses();
        const item = await seed("RMQC", ["FG", "RM"]);
        await seedQcLot({ itemId: item.id, warehouses, qty: 5 });

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "OPEN_QC" } });
    });

    test("409 ITEM_ROLE_IN_USE OPEN_PO while an open PO line uses the item; a received PO does not block", async () => {
        const warehouses = await seedWarehouses();
        const open = await seed("RMPO", ["FG", "RM"]);
        const received = await seed("RMPOR", ["FG", "RM"]);
        await seedPoLine({ itemId: open.id, status: "PENDING_APPROVAL", destinationWarehouseId: warehouses.rm, orderedQty: 2 });
        await seedPoLine({ itemId: received.id, status: "RECEIVED", destinationWarehouseId: warehouses.rm, orderedQty: 2 });

        const refused = await removeRM(open.slug, rmDeleterToken);
        const allowed = await removeRM(received.slug, rmDeleterToken);

        expect(refused.status).toBe(409);
        expect(await errorOf(refused)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "OPEN_PO" } });
        expect(allowed.status).toBe(200);
    });

    test("409 ITEM_ROLE_IN_USE OPEN_WORK_ORDER while a Work Order of this or a later month uses it; a past one does not", async () => {
        const open = await seed("RMWO", ["FG", "RM"]);
        const past = await seed("RMWOP", ["FG", "RM"]);
        const now = new Date();
        await seedWorkOrder(open.id, now.getUTCFullYear() + 1, 1);
        await seedWorkOrder(past.id, 2020, 1);

        const refused = await removeRM(open.slug, rmDeleterToken);
        const allowed = await removeRM(past.slug, rmDeleterToken);

        expect(refused.status).toBe(409);
        expect(await errorOf(refused)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "OPEN_WORK_ORDER" } });
        expect(allowed.status).toBe(200);
    });

    test("409 ITEM_ROLE_IN_USE RECIPE_COMPONENT while a live FG recipe uses it as a component", async () => {
        const item = await seed("RMREC", ["FG", "RM"]);
        const header = await seed("RMRECH", ["FG"]);
        await seedRecipe(header.id, item.id);

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "RECIPE_COMPONENT" } });
    });

    test("a recipe whose FG item is in Trash does not block the removal", async () => {
        const item = await seed("RMRECT", ["FG", "RM"]);
        const header = await seed("RMRECTH", ["FG"], { deleted_at: new Date() });
        await seedRecipe(header.id, item.id);

        const res = await removeRM(item.slug, rmDeleterToken);

        expect(res.status).toBe(200);
    });

    test("AB15: an actor with FG write, RM write, and RM delete but no fragrance access gets 403 at the removal (IM19)", async () => {
        const item = await seed("AB15", ["FG", "RM"]);
        await linkSupplier(item.id, true);

        const res = await removeRM(item.slug, noFragranceToken);

        expect(res.status).toBe(403);
        expect((await errorOf(res)).code).toBe("FORBIDDEN");
        expect((await rolesOf(item.id)).rm).toBe(true);
    });

    test("AB3 / AC6: a removal waits on the item lock of a HOLD posting and then sees the HOLD balance (T07)", async () => {
        const warehouses = await seedWarehouses();
        const item = await seed("AB3", ["FG", "RM"]);
        let pending: Promise<Response> | undefined;

        await prisma.$transaction(async (tx) => {
            await lockItems(tx, [item.id]);
            await tx.itemStock.create({ data: { item_id: item.id, location_id: warehouses.rm, stock_condition: "HOLD", period_month: new Date(Date.UTC(2026, 10, 1)), qty: 2 } });
            pending = Promise.resolve(removeRM(item.slug, rmDeleterToken));
            for (let attempt = 0; attempt < 150; attempt += 1) {
                const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
                    SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND query ILIKE '%FROM items WHERE id IN%FOR UPDATE%'`;
                if ((row?.waiting ?? 0) > 0) break;
                await Bun.sleep(20);
            }
        }, { timeout: 10_000 });

        const res = await (pending as Promise<Response>);
        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "HOLD_BALANCE" } });
        expect((await rolesOf(item.id)).rm).toBe(true);
    });
});

describe("DELETE /inventory/rm/:slug/fg-role (remove the FG role)", () => {
    test("an FG deleter removes the FG role of a dual-role item; the row stays with removed_at (IM7)", async () => {
        const item = await seed("FGRM", ["FG", "RM"]);

        const res = await removeFG(item.slug, fgDeleterToken);

        expect(res.status).toBe(200);
        expect(ResponseItemRoleSchema.parse(((await res.json()) as { data: unknown }).data).roles).toEqual(["RM"]);
        const state = await rolesOf(item.id);
        expect(state.fg).toBe(false);
        expect(state.fgRow?.removed_at).not.toBeNull();
    });

    test("401 without a token; 403 for an FG editor without inventory:fg:delete (IM6)", async () => {
        const item = await seed("FG403", ["FG", "RM"]);

        const anonymous = await app.request(`/api/app/inventory/rm/${item.slug}/fg-role`, { method: "DELETE" });
        const editor = await removeFG(item.slug, fgEditorToken);

        expect(anonymous.status).toBe(401);
        expect(editor.status).toBe(403);
        expect((await rolesOf(item.id)).fg).toBe(true);
    });

    test("409 ITEM_LAST_ROLE when the FG role is the last active role (IM6)", async () => {
        const item = await seed("FGLAST", ["FG"]);

        const res = await removeFG(item.slug, fgDeleterToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe(ITEM_ERROR_CODE.ITEM_LAST_ROLE);
    });

    test("409 PRODEV_OPEN_MEMBER when the item is a member of an open Prodev projection (IM12)", async () => {
        const member = await seed("FGPDM", ["FG", "RM"]);
        const reference = await seed("FGPDR", ["FG"]);
        await seedProdevMember(member.id, reference.id);

        const res = await removeFG(member.slug, fgDeleterToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("PRODEV_OPEN_MEMBER");
    });

    test("409 PRODEV_OPEN_MEMBER when the item heads a recipe that an open Prodev projection uses (IM12)", async () => {
        const member = await seed("FGPRM", ["FG"]);
        const reference = await seed("FGPRR", ["FG", "RM"]);
        const component = await seed("FGPRC", ["RM"]);
        await seedRecipe(reference.id, component.id);
        await seedProdevMember(member.id, reference.id);

        const res = await removeFG(reference.slug, fgDeleterToken);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("PRODEV_OPEN_MEMBER");
    });

    test("409 ITEM_ROLE_IN_USE FG_DESTINATION_OPEN while an open PO line has an FG warehouse destination; an RM destination does not block", async () => {
        const warehouses = await seedWarehouses();
        const fgDest = await seed("FGPO", ["FG", "RM"]);
        const rmDest = await seed("FGPORM", ["FG", "RM"]);
        await seedPoLine({ itemId: fgDest.id, status: "ORDERED", destinationWarehouseId: warehouses.fg, orderedQty: 2 });
        await seedPoLine({ itemId: rmDest.id, status: "ORDERED", destinationWarehouseId: warehouses.rm, orderedQty: 2 });

        const refused = await removeFG(fgDest.slug, fgDeleterToken);
        const allowed = await removeFG(rmDest.slug, fgDeleterToken);

        expect(refused.status).toBe(409);
        expect(await errorOf(refused)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "FG_DESTINATION_OPEN" } });
        expect(allowed.status).toBe(200);
    });

    test("409 ITEM_ROLE_IN_USE OPEN_QC while a QC lot of the item is open, whatever its destination (IM10)", async () => {
        const warehouses = await seedWarehouses();
        const item = await seed("FGQC", ["FG", "RM"]);
        const lot = await seedQcLot({ itemId: item.id, warehouses, qty: 5 });
        await prisma.purchaseOrder.update({ where: { id: lot.poId }, data: { status: "RECEIVED" } });

        const res = await removeFG(item.slug, fgDeleterToken);

        expect(res.status).toBe(409);
        expect(await errorOf(res)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "OPEN_QC" } });
    });

    test("409 ITEM_ROLE_IN_USE FG_DESTINATION_OPEN while a handover to FG is open; a cancelled handover does not block", async () => {
        const warehouses = await seedWarehouses();
        const open = await seed("FGHO", ["FG", "RM"]);
        const done = await seed("FGHOD", ["FG", "RM"]);
        const openLot = await seedQcLot({ itemId: open.id, warehouses, qty: 5, custody: 0, destinationKind: "FG" });
        const doneLot = await seedQcLot({ itemId: done.id, warehouses, qty: 5, custody: 0, destinationKind: "FG" });
        await prisma.purchaseOrder.updateMany({ where: { id: { in: [openLot.poId, doneLot.poId] } }, data: { status: "RECEIVED" } });
        await seedHandover(openLot, "PENDING_RM_APPROVAL", "FG");
        await seedHandover(doneLot, "CANCELLED", "FG");

        const refused = await removeFG(open.slug, fgDeleterToken);
        const allowed = await removeFG(done.slug, fgDeleterToken);

        expect(refused.status).toBe(409);
        expect(await errorOf(refused)).toMatchObject({ code: ITEM_ERROR_CODE.ITEM_ROLE_IN_USE, details: { reason: "FG_DESTINATION_OPEN" } });
        expect(allowed.status).toBe(200);
    });

    test("the removed FG role is re-added through the RM menu with the kept row (IM7)", async () => {
        const item = await seed("FGBACK", ["FG", "RM"]);
        expect((await removeFG(item.slug, fgDeleterToken)).status).toBe(200);

        const res = await addFG(item.slug, fgEditorToken, { size: 30 });

        expect(res.status).toBe(201);
        const state = await rolesOf(item.id);
        expect(state.fg).toBe(true);
        expect(await prisma.finishGoodForecastParam.count({ where: { fg_id: item.id } })).toBe(1);
    });
});

describe("paired-rm endpoint removed", () => {
    test("POST /inventory/fg/:slug/paired-rm no longer exists (404)", async () => {
        const item = await seed("PAIRED", ["FG"]);

        const res = await app.request(`/api/app/inventory/fg/${item.slug}/paired-rm`, {
            method: "POST", headers: json(superToken), body: JSON.stringify({ mode: "NEW" }),
        });

        expect(res.status).toBe(404);
    });
});
