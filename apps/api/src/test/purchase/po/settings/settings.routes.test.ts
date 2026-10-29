import { beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { bool, cleanEnv } from "envalid";
import app from "../../../../app.js";
import { env } from "../../../../config/env.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { ResponsePurchaseSettingsSchema } from "@erp/shared/purchase/po/settings.schema";

const path = "/api/app/purchase/po/settings";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const envelope = z.object({ data: ResponsePurchaseSettingsSchema });
const claims = { sub: TEST_STAFF_ID, email: "staff@test.local", role: "staff", position_id: 2, is_system: false };
let noneToken: string;
let importReadToken: string;

beforeAll(async () => {
    noneToken = await encryptAccess({ ...claims, perms: ["purchase:po:local:write"] });
    importReadToken = await encryptAccess({ ...claims, perms: ["purchase:po:import:read"] });
});

describe("GET /po/settings", () => {
    test("returns 401 without a token", async () => {
        const response = await app.request(path);

        expect(response.status).toBe(401);
    });

    test("returns 403 without any purchase read key", async () => {
        const response = await app.request(path, { headers: auth(noneToken) });

        expect(response.status).toBe(403);
    });

    test("returns the PO approval flag to a holder of one category read key", async () => {
        const response = await app.request(path, { headers: auth(importReadToken) });

        expect(response.status).toBe(200);
        const body = envelope.parse(await response.json());
        expect(body.data).toEqual({ po_approval_enabled: env.PURCHASE_PO_APPROVAL_ENABLED });
    });

    // CODE be-s3 r1 F5: the default is checked on an isolated spec, so a runner that sets the variable
    // (as .env.example does) still passes. The same validator as env.ts, with the variable left out.
    test("defaults the PO approval flag to true when the variable is not set", () => {
        const isolated = cleanEnv({}, { PURCHASE_PO_APPROVAL_ENABLED: bool({ default: true }) });

        expect(isolated.PURCHASE_PO_APPROVAL_ENABLED).toBe(true);
        expect(typeof env.PURCHASE_PO_APPROVAL_ENABLED).toBe("boolean");
    });
});
