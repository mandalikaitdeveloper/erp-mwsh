import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// D05, BR29, AC45: a list accepts only the sort keys of its shared enum. A key outside the enum answers VALIDATION_ERROR
// with 422 (the validator default; BR30 keeps every status code); a key of the enum answers 200. The services keep no local list of keys.
const PREFIX = "SORTKEY-";
let token = "";

beforeAll(async () => {
    token = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((permission) => permission.key),
        is_system: true, email: "sort-key-super@test.local",
    });
});
afterAll(async () => {
    await prisma.unit.deleteMany({ where: { name: { startsWith: PREFIX } } });
});

const get = (path: string) => app.request(path, { headers: { Authorization: `Bearer ${token}` } });

// Each list with one valid key from its shared enum.
const LISTS: Array<{ name: string; path: string; validKey: string; invalidStatus?: number; base?: string }> = [
    { name: "unit", path: "/api/app/master/unit", validKey: "slug" },
    { name: "supplier", path: "/api/app/suppliers", validKey: "country" },
    { name: "supplier fragrance", path: "/api/app/suppliers/fragrance", validKey: "country" },
    { name: "outlet", path: "/api/app/outlet", validKey: "type" },
    { name: "warehouse", path: "/api/app/warehouse", validKey: "name" },
    // The legacy inventory lists are gone (S12b). The item lists carry the same rule with the item sort keys of `@erp/shared`.
    { name: "FG item", path: "/api/app/item/fg", validKey: "sku" },
    { name: "RM item", path: "/api/app/item/rm", validKey: "sku" },
    { name: "FG item stock", path: "/api/app/warehouse/stock/fg", validKey: "sku" },
    { name: "FG item stock summary", path: "/api/app/warehouse/stock/fg/summary", validKey: "sku" },
    { name: "RM item stock", path: "/api/app/warehouse/stock/rm", validKey: "sku" },
    { name: "RM item stock summary", path: "/api/app/warehouse/stock/rm/summary", validKey: "sku" },
    { name: "FG item issuance", path: "/api/app/item/issuance/fg", validKey: "sku" },
    { name: "FG item issuance rekap", path: "/api/app/item/issuance/fg/rekap", validKey: "sku", base: "year=2026&month=10" },
    { name: "RM item issuance", path: "/api/app/item/issuance/rm", validKey: "sku" },
    { name: "RM item issuance rekap", path: "/api/app/item/issuance/rm/rekap", validKey: "sku", base: "year=2026&month=10" },
];

describe("list sort keys come from the shared enum (D05, AC45)", () => {
    for (const list of LISTS) {
        test(`${list.name}: a sort key outside the enum answers 422 VALIDATION_ERROR`, async () => {
            const response = await get(`${list.path}?${list.base ?? ""}&sortBy=nope`);

            expect(response.status).toBe(list.invalidStatus ?? 422);
            expect(((await response.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
        });

        test(`${list.name}: a sort key of the enum answers 200`, async () => {
            const response = await get(`${list.path}?${list.base ?? ""}&sortBy=${list.validKey}`);

            expect(response.status).toBe(200);
        });

        test(`${list.name}: the default sort answers 200`, async () => {
            expect((await get(`${list.path}?${list.base ?? ""}`)).status).toBe(200);
        });
    }

    test("unit list sorts by slug when asked and by name by default", async () => {
        await prisma.unit.createMany({ data: [
            { name: `${PREFIX}Zeta`, slug: `${PREFIX.toLowerCase()}a-last-by-name` },
            { name: `${PREFIX}Alfa`, slug: `${PREFIX.toLowerCase()}z-first-by-name` },
        ] });
        const names = async (query: string) =>
            ((await (await get(`/api/app/master/unit?search=${PREFIX}&${query}`)).json()) as { data: { items: Array<{ name: string }> } }).data.items.map((unit) => unit.name);

        expect(await names("sortBy=slug&sortOrder=asc")).toEqual([`${PREFIX}Zeta`, `${PREFIX}Alfa`]);
        expect(await names("")).toEqual([`${PREFIX}Alfa`, `${PREFIX}Zeta`]);
    });
});
