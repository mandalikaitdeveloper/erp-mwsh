import { beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponseSizeSchema } from "@erp/shared/master/size/size.schema";
import { TEST_STAFF_ID } from "../../setup.js";

let noPermToken = "";

beforeAll(async () => {
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "size-route-staff@test.local",
    });
});

describe("master size lookup", () => {
    test("200 without a permission key and rows match the shared schema", async () => {
        const response = await app.request("/api/app/master/size?take=500", {
            headers: { Authorization: `Bearer ${noPermToken}` },
        });

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { items: unknown[]; total: number } };
        for (const row of body.data.items) expect(ResponseSizeSchema.safeParse(row).success).toBe(true);
    });

    test("401 without a token", async () => {
        const response = await app.request("/api/app/master/size");

        expect(response.status).toBe(401);
    });
});
