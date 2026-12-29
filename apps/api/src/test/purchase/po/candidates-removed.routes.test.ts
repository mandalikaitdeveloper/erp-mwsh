import { describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

// Take-down of the Purchase candidate endpoints (purchase-estimate BR14, AC20, AB6): every path answers 404.
// api.md → Removed endpoints, the Purchase rows. The forecast and prodev rows belong to T18.
const actor = "candidates-removed-route@test.local";
const ITEM_ID = "b0c4e7a1-0000-4000-8000-0000000000aa";
const CATEGORIES = [
  { path: "fragrance", approve: "purchase:po:fragrance:candidate-approve", correction: "purchase:po:fragrance:candidate-correction" },
  { path: "general/local", approve: "purchase:po:local:candidate-approve", correction: "purchase:po:local:candidate-correction" },
  { path: "general/import", approve: "purchase:po:import:candidate-approve", correction: "purchase:po:import:candidate-correction" },
] as const;
const base = "/api/app/purchase/po/candidates";
const tokenWith = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: actor });

describe("removed Purchase candidate endpoints (BR14)", () => {
  test("AC20: approve-bulk answers 404 for a system token", async () => {
    const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: actor });

    const response = await app.request(`${base}/fragrance/work-order/approve-bulk`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(404);
  });

  for (const category of CATEGORIES) {
    const keys = [category.approve, category.correction, `purchase:po:${category.path.split("/").pop()}:read`, `purchase:po:${category.path.split("/").pop()}:write`, "forecast:rm:submit", "forecast:rm:approve"];
    const requests: Array<{ method: string; path: string }> = [
      { method: "GET", path: `${base}/${category.path}` },
      { method: "GET", path: `${base}/${category.path}/${ITEM_ID}/suppliers` },
      { method: "POST", path: `${base}/${category.path}/${ITEM_ID}/add-to-draft` },
      { method: "POST", path: `${base}/${category.path}/${ITEM_ID}/work-order/approve` },
      { method: "PUT", path: `${base}/${category.path}/${ITEM_ID}/correction` },
      { method: "DELETE", path: `${base}/${category.path}/${ITEM_ID}/correction` },
      { method: "POST", path: `${base}/${category.path}/work-order/approve-bulk` },
      { method: "GET", path: `${base}/${category.path}/approvers` },
    ];
    for (const request of requests) {
      test(`AB6: ${request.method} ${request.path.slice("/api/app".length)} answers 404 for a token with the old keys`, async () => {
        const token = await tokenWith(keys);

        const response = await app.request(request.path, {
          method: request.method,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: request.method === "GET" ? undefined : JSON.stringify({}),
        });

        expect(response.status).toBe(404);
      });
    }
  }
});
