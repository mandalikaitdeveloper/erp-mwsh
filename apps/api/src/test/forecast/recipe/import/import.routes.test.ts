import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { ResponseFGRecipeReportSchema } from "@erp/shared/forecast/recipe/recipe.schema";
import { ResponseFGRecipeImportPreviewSchema, ResponseEnqueueFGRecipeImportSchema, ResponseFGRecipeImportStatusSchema } from "@erp/shared/forecast/recipe/import/import.schema";
import { recipeImportQueue } from "../../../../modules/application/forecast/recipe/import/queue/recipe-import.queue.js";
import { redisClient } from "../../../../config/redis.js";
import app from "../../../../app.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import {
  cleanupImportFixtures,
  createImportFG,
  createImportRM,
  makeRecipeCsv,
  trackImportId,
} from "./fixtures.shared.js";

const ACTOR = "recipe.http@test.local";
let readToken: string;
let writeToken: string;
let noPermToken: string;
let otherActorToken: string;

beforeAll(async () => {
  readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:read"], is_system: false, email: ACTOR });
  writeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:write"], is_system: false, email: ACTOR });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR });
  otherActorToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:recipe:write"], is_system: false, email: "other-recipe@test.local" });
});

beforeEach(async () => { await cleanupImportFixtures(); await recipeImportQueue.drain(true); });
afterEach(async () => { await cleanupImportFixtures(); await recipeImportQueue.drain(true); });

describe("recipe import and export routes", () => {
  test("requires write permission for preview and allows write-only preview", async () => {
    const fd = new FormData();
    fd.append("file", new File([makeRecipeCsv([]).toString("utf8")], "recipes.csv", { type: "text/csv" }));
    const denied = await app.request("/api/app/forecast/recipe/import/preview", { method: "POST", headers: { Authorization: `Bearer ${readToken}` }, body: fd });
    expect(denied.status).toBe(403);

    const fg = await createImportFG("HTTP-PREVIEW");
    const rm = await createImportRM("HTTP-PREVIEW", "HTTP-PREVIEW");
    const validFd = new FormData();
    validFd.append("file", new File([makeRecipeCsv([[fg.code, "Recipe", rm.barcode ?? "", "1", "FALSE"]]).toString("utf8")], "recipes.csv", { type: "text/csv" }));
    const allowed = await app.request("/api/app/forecast/recipe/import/preview", { method: "POST", headers: { Authorization: `Bearer ${writeToken}` }, body: validFd });
    expect(allowed.status).toBe(201);
    const body: unknown = await allowed.json();
    if (!body || typeof body !== "object") throw new Error("Missing response");
    expect(JSON.stringify(body)).not.toContain('"fg_id"');
    expect(JSON.stringify(body)).not.toContain('"rm_id"');
    const importId = z.object({ data: ResponseFGRecipeImportPreviewSchema }).parse(body).data.import_id;
    trackImportId(importId);
    const foreignExecute = () => app.request("/api/app/forecast/recipe/import/execute", {
      method: "POST", headers: { Authorization: `Bearer ${otherActorToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: importId, mode: "append" }),
    });
    expect((await foreignExecute()).status).toBe(404);
    await redisClient.set(`recipe:import:lock:${importId}`, "held", "EX", 60);
    expect((await foreignExecute()).status).toBe(404);
    await redisClient.del(`recipe:import:lock:${importId}`);
    expect((await app.request(`/api/app/forecast/recipe/import/preview/${importId}`, { headers: { Authorization: `Bearer ${readToken}` } })).status).toBe(403);
    expect((await app.request(`/api/app/forecast/recipe/import/preview/${importId}`, { headers: { Authorization: `Bearer ${writeToken}` } })).status).toBe(200);
    expect((await app.request(`/api/app/forecast/recipe/import/preview/${importId}`, { headers: { Authorization: `Bearer ${otherActorToken}` } })).status).toBe(404);
  });

  test("validates explicit mode, enqueues, returns status and scopes owner", async () => {
    const fg = await createImportFG("HTTP-STATUS");
    const rm = await createImportRM("HTTP-STATUS", "HTTP-STATUS");
    const fd = new FormData();
    fd.append("file", new File([makeRecipeCsv([[fg.code, "Recipe", rm.barcode ?? "", "1", "FALSE"]]).toString("utf8")], "recipes.csv", { type: "text/csv" }));
    const preview = await app.request("/api/app/forecast/recipe/import/preview", { method: "POST", headers: { Authorization: `Bearer ${writeToken}` }, body: fd });
    const previewBody: unknown = await preview.json();
    const parsedPreview = z.object({ data: ResponseFGRecipeImportPreviewSchema }).parse(previewBody).data;
    const importId = parsedPreview.import_id;
    expect(parsedPreview.valid_fg).toBe(1);
    trackImportId(importId);

    const invalid = await app.request("/api/app/forecast/recipe/import/execute", {
      method: "POST", headers: { Authorization: `Bearer ${writeToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: importId }),
    });
    expect(invalid.status).toBe(422);
    const executed = await app.request("/api/app/forecast/recipe/import/execute", {
      method: "POST", headers: { Authorization: `Bearer ${writeToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: importId, mode: "append" }),
    });
    expect(executed.status).toBe(202);
    const enqueueBody: unknown = await executed.json();
    expect(z.object({ data: ResponseEnqueueFGRecipeImportSchema }).parse(enqueueBody).data.import_id).toBe(importId);
    const modeConflict = await app.request("/api/app/forecast/recipe/import/execute", {
      method: "POST", headers: { Authorization: `Bearer ${writeToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ import_id: importId, mode: "replace" }),
    });
    expect(modeConflict.status).toBe(409);
    const status = await app.request(`/api/app/forecast/recipe/import/status/${importId}`, { headers: { Authorization: `Bearer ${writeToken}` } });
    expect(status.status).toBe(200);
    const statusBody: unknown = await status.json();
    const parsedStatus = z.object({ data: ResponseFGRecipeImportStatusSchema }).parse(statusBody).data;
    expect(parsedStatus.result.total_rows).toBe(1);
    expect(parsedStatus.state).toBe("queued");
    const denied = await app.request(`/api/app/forecast/recipe/import/status/${importId}`, { headers: { Authorization: `Bearer ${readToken}` } });
    expect(denied.status).toBe(403);
    const wrongOwner = await app.request(`/api/app/forecast/recipe/import/status/${importId}`, { headers: { Authorization: `Bearer ${otherActorToken}` } });
    expect(wrongOwner.status).toBe(404);
    const missing = await app.request(`/api/app/forecast/recipe/import/status/${crypto.randomUUID()}`, { headers: { Authorization: `Bearer ${writeToken}` } });
    expect(missing.status).toBe(404);
  });

  test("export CSV and print report require read permission and safeParse rows", async () => {
    const denied = await app.request("/api/app/forecast/recipe/export/csv?recipe_state=with_recipe", { headers: { Authorization: `Bearer ${noPermToken}` } });
    expect(denied.status).toBe(403);
    const csv = await app.request("/api/app/forecast/recipe/export/csv?recipe_state=without_recipe", { headers: { Authorization: `Bearer ${readToken}` } });
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(csv.headers.get("content-disposition")).toContain("attachment");
    const csvBytes = new Uint8Array(await csv.arrayBuffer());
    expect([...csvBytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const report = await app.request("/api/app/forecast/recipe/export/print?recipe_state=without_recipe", { headers: { Authorization: `Bearer ${readToken}` } });
    expect(report.status).toBe(200);
    const reportBody = await report.json();
    expect(ResponseFGRecipeReportSchema.array().safeParse(reportBody.data).success).toBe(true);
  });

  test("oversized recipe upload returns 413", async () => {
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));
    const response = await app.request("/api/app/forecast/recipe/import/preview", {
      method: "POST", headers: { Authorization: `Bearer ${writeToken}` }, body: fd,
    });
    expect(response.status).toBe(413);
  });
});

describe("recipe import body limit (T11 F-01)", () => {
  // The parent recipe router already caps this path with bodyLimit at 11 MiB (recipe.route.ts),
  // with its own message. This case pins that existing guard.
  test("POST /preview answers 413 for a multipart body above 10 MB + 1 MiB", async () => {
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(11 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));
    const response = await app.request("/api/app/forecast/recipe/import/preview", {
      method: "POST", headers: { Authorization: `Bearer ${writeToken}` }, body: fd,
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ message: "Ukuran multipart melebihi batas unggah resep" });
  });
});
