import { describe, test, expect, beforeAll, afterEach, spyOn } from "bun:test";
import app from "../../../../../app.js";
import { encryptAccess } from "../../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../setup.js";
import * as importService from "../../../../../modules/application/inventory/rm/stock/import/import.service.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const previewSpy = spyOn(importService, "preview");
const getPreviewSpy = spyOn(importService, "getPreview");
const executeSpy = spyOn(importService, "execute");
const getStatusSpy = spyOn(importService, "getStatus");

beforeAll(async () => {
  superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID,
    role: "superadmin",
    perms: ALL_PERMS,
    is_system: true,
    email: "superadmin@test.local",
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: "staff@test.local",
  });
});

afterEach(() => {
  // Clear call history without replacing the original service implementations.
  // mockReset() leaves these module spies returning undefined for later service
  // tests when Bun runs the route file before the service file.
  previewSpy.mockClear();
  getPreviewSpy.mockClear();
  executeSpy.mockClear();
  getStatusSpy.mockClear();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const IMPORT_ID = crypto.randomUUID();

describe("POST /api/app/inventory/rm/stock/import/preview", () => {
  test("401 without token", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new File(["dummy"], "test.csv", { type: "text/csv" }),
    );
    const res = await app.request(
      "/api/app/inventory/rm/stock/import/preview",
      { method: "POST", body: formData },
    );
    expect(res.status).toBe(401);
  });

  test("403 without inventory:rm-stock:write", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new File(["dummy"], "test.csv", { type: "text/csv" }),
    );
    const res = await app.request(
      "/api/app/inventory/rm/stock/import/preview",
      {
        method: "POST",
        headers: auth(noPermToken),
        body: formData,
      },
    );
    expect(res.status).toBe(403);
  });

  test("201 happy path", async () => {
    previewSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [],
    });
    const formData = new FormData();
    formData.append(
      "file",
      new File(["BARCODE,LOCATION,QTY\nX,Y,1"], "test.csv", {
        type: "text/csv",
      }),
    );
    const res = await app.request(
      "/api/app/inventory/rm/stock/import/preview",
      {
        method: "POST",
        headers: auth(superToken),
        body: formData,
      },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { import_id: string } };
    expect(body.data.import_id).toBe(IMPORT_ID);
  });
});

describe("POST /api/app/inventory/rm/stock/import/execute", () => {
  test("202 happy path", async () => {
    executeSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      jobId: IMPORT_ID,
      state: "queued",
    });
    const res = await app.request(
      "/api/app/inventory/rm/stock/import/execute",
      {
        method: "POST",
        headers: { ...auth(superToken), "content-type": "application/json" },
        body: JSON.stringify({ import_id: IMPORT_ID, period_month: "2026-07" }),
      },
    );
    expect(res.status).toBe(202);
  });

  test("422 on invalid body", async () => {
    const res = await app.request(
      "/api/app/inventory/rm/stock/import/execute",
      {
        method: "POST",
        headers: { ...auth(superToken), "content-type": "application/json" },
        body: JSON.stringify({ import_id: "not-a-uuid" }),
      },
    );
    expect(res.status).toBe(422);
  });
});

describe("GET /api/app/inventory/rm/stock/import/preview/:import_id", () => {
  test("200 happy path", async () => {
    getPreviewSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      total: 1,
      valid: 1,
      invalid: 0,
      createdAt: Date.now(),
      rows: [],
    });
    const res = await app.request(
      `/api/app/inventory/rm/stock/import/preview/${IMPORT_ID}`,
      { headers: auth(superToken) },
    );
    expect(res.status).toBe(200);
  });
});

describe("GET /api/app/inventory/rm/stock/import/status/:import_id", () => {
  test("200 happy path", async () => {
    getStatusSpy.mockResolvedValueOnce({
      import_id: IMPORT_ID,
      state: "completed",
      progress: 100,
    });
    const res = await app.request(
      `/api/app/inventory/rm/stock/import/status/${IMPORT_ID}`,
      { headers: auth(superToken) },
    );
    expect(res.status).toBe(200);
  });
});
