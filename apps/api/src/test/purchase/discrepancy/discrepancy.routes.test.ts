import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupReceiptFixtures, seedOrderedPo } from "../receipt/receipt.fixtures.js";

let readToken: string;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  readToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:po:local:read", "purchase:po:local:receive"],
    is_system: false,
    email: "discrepancy-route@test.local",
  });
});

afterEach(cleanupReceiptFixtures);

describe("purchase discrepancy route", () => {
  test("requires category read permission", async () => {
    expect((await app.request("/api/app/purchase/discrepancy")).status).toBe(401);
  });

  test("returns a paginated discrepancy envelope", async () => {
    const fixture = await seedOrderedPo({ version: 1, ordered_quantities: [20] });
    await receiptServiceModule.createReceipt(
      fixture.po_slug,
      {
        expected_version: 1,
        idempotency_key: crypto.randomUUID(),
        warehouse_slug: fixture.warehouse_slug,
        receipt_date: new Date(),
        items: [{ po_item_slug: fixture.po_item_slugs[0]!, qty: 4 }],
        notes: null,
      },
      "discrepancy-route@test.local",
      { id: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:receive"], email: "discrepancy-route@test.local", is_system: false },
    );

    const response = await app.request(
      "/api/app/purchase/discrepancy?page=2&take=1",
      { headers: auth(readToken) },
    );
    expect(response.status).toBe(200);
    const body = await response.json() as { data: { items: unknown[]; total: number; page: number; take: number } };
    expect(body.data).toMatchObject({ items: [], total: 1, page: 2, take: 1 });
  });
});
