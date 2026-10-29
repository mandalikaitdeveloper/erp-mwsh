import { beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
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

    // CODE be-s3 r1 F5, be r2 F4: load the real config/env.ts in a subprocess with the variable removed, so the
    // production default is what the test reads, whatever the runner's environment sets.
    test("defaults the PO approval flag to true when the variable is not set", () => {
        const childEnv: Record<string, string> = {};
        for (const [key, value] of Object.entries(process.env)) {
            if (value !== undefined && key !== "PURCHASE_PO_APPROVAL_ENABLED") childEnv[key] = value;
        }
        const result = Bun.spawnSync({
            // --no-env-file (CODE be r3 F4): Bun must not load the variable back from an .env file in apps/api.
            cmd: [process.execPath, "--no-env-file", "-e", "const { env } = await import('./src/config/env.ts'); console.log(JSON.stringify(env.PURCHASE_PO_APPROVAL_ENABLED));"],
            cwd: `${import.meta.dir}/../../../../..`,
            env: childEnv,
        });

        expect(result.exitCode).toBe(0);
        expect(result.stdout.toString().trim()).toBe("true");
    });
});
