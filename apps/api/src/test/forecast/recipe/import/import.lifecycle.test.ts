import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { redisClient } from "../../../../config/redis.js";
import prisma from "../../../../config/prisma.js";
import { getRecipeImportSnapshot, saveRecipeImportSnapshot } from "../../../../modules/application/forecast/recipe/import/import-cache.shared.js";
import * as importService from "../../../../modules/application/forecast/recipe/import/import.service.js";
import { recipeImportQueue } from "../../../../modules/application/forecast/recipe/import/queue/recipe-import.queue.js";
import {
  cleanupImportFixtures,
  createImportFG,
  createImportRM,
  makeRecipeCsv,
  trackImportId,
} from "./fixtures.shared.js";

const ACTOR = "recipe.lifecycle@test.local";

beforeEach(async () => {
  await cleanupImportFixtures();
  await recipeImportQueue.drain(true);
});
afterEach(async () => {
  await cleanupImportFixtures();
  await recipeImportQueue.drain(true);
});

async function validPreview(suffix: string) {
  const fg = await createImportFG(suffix);
  const rm = await createImportRM(suffix, `${suffix}-BARCODE`);
  const result = await importService.preview(makeRecipeCsv([[fg.code, "Resep", rm.barcode ?? "", "1", "FALSE"]]), ACTOR);
  trackImportId(result.import_id);
  return result;
}

describe("recipe import lifecycle", () => {
  test("completed status rebuilds a corrupt return value from committed checkpoints", async () => {
    const preview = await validPreview("CORRUPT-RESULT");
    await importService.execute(preview.import_id, ACTOR, "append");
    await prisma.fGRecipeImportCheckpoint.create({ data: { import_id: preview.import_id, fg_code: preview.groups[0]?.fg_code ?? "", outcome: "created", row_count: 1, reasons: [] } });
    await redisClient.lrem(recipeImportQueue.toKey("wait"), 0, preview.import_id);
    await redisClient.zadd(recipeImportQueue.toKey("completed"), Date.now(), preview.import_id);
    await redisClient.hset(recipeImportQueue.toKey(preview.import_id), "returnvalue", '{"invalid":true}');
    const status = await importService.getStatus(preview.import_id, ACTOR);
    expect(status.state).toBe("completed");
    expect(status.progress).toBe(100);
    expect(status.result.created).toBe(1);
  });

  test("completed status rejects incomplete checkpoints with a domain conflict", async () => {
    const preview = await validPreview("INCOMPLETE-RESULT");
    await importService.execute(preview.import_id, ACTOR, "append");
    await redisClient.lrem(recipeImportQueue.toKey("wait"), 0, preview.import_id);
    await redisClient.zadd(recipeImportQueue.toKey("completed"), Date.now(), preview.import_id);
    await redisClient.hset(recipeImportQueue.toKey(preview.import_id), "returnvalue", '{"invalid":true}');
    await expect(importService.getStatus(preview.import_id, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
  });

  test("execute rejects a held lock, missing cache, and all-invalid preview", async () => {
    const preview = await validPreview("LOCKED");
    await redisClient.set(`recipe:import:lock:${preview.import_id}`, "held", "EX", 60);
    await expect(importService.execute(preview.import_id, ACTOR, "replace")).rejects.toMatchObject({ statusCode: 409 });
    await expect(importService.execute(crypto.randomUUID(), ACTOR, "replace")).rejects.toMatchObject({ statusCode: 404 });

    const fg = await createImportFG("INVALID");
    const invalid = await importService.preview(makeRecipeCsv([[fg.code, "", "UNKNOWN-BARCODE", "1", "FALSE"]]), ACTOR);
    trackImportId(invalid.import_id);
    await expect(importService.execute(invalid.import_id, ACTOR, "replace")).rejects.toMatchObject({ statusCode: 400 });
  });

  test("hides foreign previews, locks and evicted checkpoints before enqueue", async () => {
    const preview = await validPreview("OWNER-ISOLATION");
    const foreign = "foreign@test.local";
    await expect(importService.execute(preview.import_id, foreign, "append")).rejects.toMatchObject({ statusCode: 404 });
    await redisClient.set(`recipe:import:lock:${preview.import_id}`, "held", "EX", 60);
    await expect(importService.execute(preview.import_id, foreign, "append")).rejects.toMatchObject({ statusCode: 404 });
    await redisClient.del(`recipe:import:lock:${preview.import_id}`);
    await importService.execute(preview.import_id, ACTOR, "append");
    await prisma.fGRecipeImportCheckpoint.create({ data: { import_id: preview.import_id, fg_code: "OWNER", outcome: "created", row_count: 1, reasons: [] } });
    await (await recipeImportQueue.getJob(preview.import_id))?.remove();
    await redisClient.del(`recipe:import:${preview.import_id}`);
    await expect(importService.execute(preview.import_id, foreign, "append")).rejects.toMatchObject({ statusCode: 404 });
    await expect(importService.execute(preview.import_id, ACTOR, "append")).rejects.toMatchObject({ statusCode: 409 });
    await redisClient.del(`recipe:import:request:${preview.import_id}`);
    await expect(importService.execute(preview.import_id, ACTOR, "append")).rejects.toMatchObject({ statusCode: 404 });
    expect(await recipeImportQueue.getJob(preview.import_id)).toBeUndefined();
  });

  test("reuses a retained job for the same owner and mode, rejects a different mode", async () => {
    const preview = await validPreview("REUSE");
    const first = await importService.execute(preview.import_id, ACTOR, "append");
    const second = await importService.execute(preview.import_id, ACTOR, "append");
    expect(first).toEqual(second);
    await expect(importService.execute(preview.import_id, ACTOR, "replace")).rejects.toMatchObject({ statusCode: 409 });
    await expect(importService.execute(preview.import_id, "other@test.local", "append")).rejects.toMatchObject({ statusCode: 404 });
  });

  test("releases its lock after enqueue failure and rejects a changed payload hash", async () => {
    const preview = await validPreview("ENQUEUE-FAIL");
    const add = recipeImportQueue.add.bind(recipeImportQueue);
    let failOnce = true;
    recipeImportQueue.add = (async (...args: Parameters<typeof recipeImportQueue.add>) => {
      if (failOnce) {
        failOnce = false;
        throw new Error("queue unavailable");
      }
      return add(...args);
    }) as typeof recipeImportQueue.add;
    try {
      await expect(importService.execute(preview.import_id, ACTOR, "append")).rejects.toThrow("queue unavailable");
      expect(await redisClient.get(`recipe:import:lock:${preview.import_id}`)).toBeNull();

      const snapshot = await getRecipeImportSnapshot(preview.import_id, ACTOR);
      if (!snapshot) throw new Error("Missing snapshot");
      await saveRecipeImportSnapshot({ ...snapshot, payload_hash: "f".repeat(64) }, ACTOR);
      await expect(importService.execute(preview.import_id, ACTOR, "append")).rejects.toMatchObject({ statusCode: 409 });
    } finally {
      recipeImportQueue.add = add;
    }
  });

  test("status is owner scoped, survives preview cache expiry, and rejects absent jobs", async () => {
    const preview = await validPreview("STATUS");
    await expect(importService.getStatus(crypto.randomUUID(), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await importService.execute(preview.import_id, ACTOR, "replace");
    await redisClient.del(`recipe:import:${preview.import_id}`);
    await expect(importService.getStatus(preview.import_id, "other@test.local")).rejects.toMatchObject({ statusCode: 404 });
    const status = await importService.getStatus(preview.import_id, ACTOR);
    expect(status.import_id).toBe(preview.import_id);
    expect(status.result.total_fg).toBe(1);
  });

  test("does not enqueue again after a checkpoint exists and the queue job is gone", async () => {
    const preview = await validPreview("EVICTED");
    await importService.execute(preview.import_id, ACTOR, "append");
    const job = await recipeImportQueue.getJob(preview.import_id);
    expect(job).toBeDefined();
    await prisma.fGRecipeImportCheckpoint.create({
      data: { import_id: preview.import_id, fg_code: "RCP-IMP-EVICTED", outcome: "appended", row_count: 1, reasons: [] },
    });
    await job?.remove();
    await expect(importService.execute(preview.import_id, ACTOR, "append")).rejects.toMatchObject({ statusCode: 409 });
  });
});
