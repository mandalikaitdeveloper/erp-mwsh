import { expect, test } from "bun:test";

test("purchase PO backend memakai canonical shared schema tanpa category barrels", async () => {
  const candidate = await Bun.file("src/modules/application/purchase/po/candidates/candidates.schema.ts").text();
  expect(candidate.trim()).toBe('export * from "@erp/shared/purchase/po/candidates/candidates.schema";');
  expect((await Bun.file("src/modules/application/purchase/po/suppliers/suppliers.schema.ts").text()).trim())
    .toBe('export * from "@erp/shared/purchase/po/suppliers.schema";');
  for (const path of [
    "src/modules/application/purchase/po/candidates/fragrance/fragrance.schema.ts",
    "src/modules/application/purchase/po/candidates/general-local/general-local.schema.ts",
    "src/modules/application/purchase/po/candidates/general-import/general-import.schema.ts",
  ]) expect(await Bun.file(path).exists()).toBe(false);
});
