import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { AppError } from "../../lib/errors.js";
import { GetUploadedFile } from "../../lib/get.file.js";

const uploadApp = (sizeErrorStatus?: 400 | 413) => {
  const app = new Hono();
  app.onError((error, c) => {
    const status = error instanceof AppError ? error.statusCode : 500;
    return new Response(JSON.stringify({ status }), { status, headers: { "content-type": "application/json" } });
  });
  app.post("/", async (c) => {
    await GetUploadedFile(c, sizeErrorStatus);
    return c.text("ok");
  });
  return app;
};

describe("GetUploadedFile size status", () => {
  test("retains 400 by default and supports an explicit 413 response", async () => {
    const form = () => {
      const data = new FormData();
      data.append("file", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.csv", { type: "text/csv" }));
      return data;
    };
    const legacy = await uploadApp().request("/", { method: "POST", body: form() });
    const recipe = await uploadApp(413).request("/", { method: "POST", body: form() });
    expect(legacy.status).toBe(400);
    expect(recipe.status).toBe(413);
  });
});
