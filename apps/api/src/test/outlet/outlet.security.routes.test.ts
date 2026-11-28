import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";

// ux-flow BE security re-review 2 (Outlet create and update):
// SEC-7 Warehouse scope of the create, SEC-8 one refusal for a missing, trashed, or out-of-scope Warehouse,
// SEC-9 body limit (256 KB) and the 255-character cap of a supply slug. Names use the prefix `OUTSEC`, slugs `outsec-`.
const STAFF_EMAIL = "outlet.sec.staff@test.local";
const BODY_LIMIT_PAD = 300 * 1024;

const tokenWith = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: STAFF_EMAIL });
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const post = (token: string, body: object) =>
    app.request("/api/app/outlet", { method: "POST", headers: auth(token), body: JSON.stringify(body) });

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "OUTSEC" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "outsec-wh-" } } });
}

beforeAll(async () => {
    await cleanup();
    await prisma.warehouse.createMany({
        data: [
            { slug: "outsec-wh-in", name: "OUTSEC WH IN", type: ["FINISH_GOODS"] },
            { slug: "outsec-wh-out", name: "OUTSEC WH OUT", type: ["FINISH_GOODS"] },
            { slug: "outsec-wh-rm", name: "OUTSEC WH RM", type: ["RAW_MATERIAL"] },
            { slug: "outsec-wh-trashed", name: "OUTSEC WH TRASHED", type: ["FINISH_GOODS"], deleted_at: new Date() },
        ],
    });
});

afterAll(cleanup);

describe("POST /api/app/outlet: Warehouse scope (SEC-7)", () => {
    test("SEC-7: a scope without warehouse:read:outsec-wh-out gets 400 for that Warehouse and writes no Outlet", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read:outsec-wh-in"]);
        const res = await post(token, { name: "OUTSEC Scope Out", primary_warehouse_slug: "outsec-wh-out" });

        expect(res.status).toBe(400);
        expect(await prisma.outlet.count({ where: { name: "OUTSEC Scope Out" } })).toBe(0);
    });

    test("SEC-7: a scope with warehouse:read:outsec-wh-in creates an Outlet supplied by that Warehouse", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read:outsec-wh-in"]);
        const res = await post(token, { name: "OUTSEC Scope In", primary_warehouse_slug: "outsec-wh-in" });

        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body.data.supplies).toEqual([{ warehouse_slug: "outsec-wh-in", name: "OUTSEC WH IN", priority: 1 }]);
    });

    test("SEC-7: a global warehouse:read holder creates an Outlet supplied by any active Warehouse", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read"]);
        const res = await post(token, { name: "OUTSEC Global", primary_warehouse_slug: "outsec-wh-out" });

        expect(res.status).toBe(201);
    });

    test("SEC-7: the legacy supply_warehouse_slugs path has the same scope check and writes no Outlet", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read:outsec-wh-in"]);
        const res = await post(token, { name: "OUTSEC Legacy Out", supply_warehouse_slugs: ["outsec-wh-out"] });

        expect(res.status).toBe(400);
        expect(await prisma.outlet.count({ where: { name: "OUTSEC Legacy Out" } })).toBe(0);
    });
});

describe("POST /api/app/outlet: one refusal message (SEC-8)", () => {
    test("SEC-8: a missing, an out-of-scope, and a trashed slug get the same 400 message with their own slug", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read:outsec-wh-in"]);
        for (const slug of ["outsec-nope", "outsec-wh-out", "outsec-wh-trashed"]) {
            const res = await post(token, { name: `OUTSEC Msg ${slug}`, primary_warehouse_slug: slug });
            const body = await res.json();

            expect(res.status).toBe(400);
            expect(body.message).toBe(`Gudang pemasok tidak ditemukan atau tidak bisa dipilih: ${slug}`);
        }
    });

    test("SEC-8: an in-scope Warehouse that is not FINISH_GOODS keeps the type message", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read"]);
        const res = await post(token, { name: "OUTSEC Msg RM", primary_warehouse_slug: "outsec-wh-rm" });
        const body = await res.json();

        expect(res.status).toBe(400);
        expect(body.message).toBe("Warehouse berikut bukan tipe FINISH_GOODS: outsec-wh-rm");
    });
});

describe("Outlet create and update: body limit and slug length (SEC-9)", () => {
    test("SEC-9: 413 for a POST body over 256 KB, and no Outlet row", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read"]);
        // Valid JSON with trailing spaces: only the size is over the limit.
        const body = `${JSON.stringify({ name: "OUTSEC Big", primary_warehouse_slug: "outsec-wh-in" })}${" ".repeat(BODY_LIMIT_PAD)}`;
        const res = await app.request("/api/app/outlet", { method: "POST", headers: auth(token), body });

        expect(res.status).toBe(413);
        expect(await prisma.outlet.count({ where: { name: "OUTSEC Big" } })).toBe(0);
    });

    test("SEC-9: 413 for a PUT body over 256 KB, and the Outlet row keeps its name", async () => {
        await prisma.outlet.create({ data: { slug: "outsec-put", code: "OUTSEC-PUT", name: "OUTSEC Put" } });
        const token = await tokenWith(["outlet:update", "outlet:read"]);
        const body = `${JSON.stringify({ name: "OUTSEC Put Changed" })}${" ".repeat(BODY_LIMIT_PAD)}`;
        const res = await app.request("/api/app/outlet/outsec-put", { method: "PUT", headers: auth(token), body });

        expect(res.status).toBe(413);
        expect((await prisma.outlet.findUniqueOrThrow({ where: { slug: "outsec-put" } })).name).toBe("OUTSEC Put");
    });

    test("SEC-9: a 256-character legacy supply slug gets 422 and writes no Outlet", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read"]);
        const res = await post(token, { name: "OUTSEC Long", supply_warehouse_slugs: ["a".repeat(256)] });

        expect(res.status).toBe(422);
        expect(await prisma.outlet.count({ where: { name: "OUTSEC Long" } })).toBe(0);
    });

    test("SEC-9: a 256-character primary slug gets 422 and writes no Outlet", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read"]);
        const res = await post(token, { name: "OUTSEC Long Primary", primary_warehouse_slug: "a".repeat(256) });

        expect(res.status).toBe(422);
        expect(await prisma.outlet.count({ where: { name: "OUTSEC Long Primary" } })).toBe(0);
    });

    test("SEC-9: a 255-character legacy supply slug passes the length rule (an unknown Warehouse answers 400, not 422)", async () => {
        const token = await tokenWith(["outlet:create", "warehouse:read"]);
        const res = await post(token, { name: "OUTSEC Edge", supply_warehouse_slugs: ["b".repeat(255)] });

        expect(res.status).toBe(400);
    });
});
