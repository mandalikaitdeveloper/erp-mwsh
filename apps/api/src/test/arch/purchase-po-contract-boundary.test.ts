import { expect, test } from "bun:test";

test("purchase PO backend memakai canonical shared schema tanpa category barrels", async () => {
  const candidate = await Bun.file("src/modules/application/purchase/po/candidates/candidates.schema.ts").text();
  expect(candidate.trim()).toBe('export * from "@erp/shared/purchase/po/candidates/candidates.schema";');
  expect((await Bun.file("src/modules/application/purchase/po/suppliers/suppliers.schema.ts").text()).trim())
    .toBe('export * from "@erp/shared/purchase/po/candidates/candidates.schema";');
  for (const path of [
    "src/modules/application/purchase/po/candidates/fragrance/fragrance.schema.ts",
    "src/modules/application/purchase/po/candidates/general-local/general-local.schema.ts",
    "src/modules/application/purchase/po/candidates/general-import/general-import.schema.ts",
  ]) expect(await Bun.file(path).exists()).toBe(false);
});

test("PO Draft consumer memakai z.output inline dan tidak mengekspor derivative type", async () => {
  const service = await Bun.file("src/modules/application/purchase/po/po.service.ts").text();
  const candidate = await Bun.file("src/modules/application/purchase/po/candidates/candidates.service.ts").text();
  const controller = await Bun.file("src/modules/application/purchase/po/po.controller.ts").text();
  expect(service).not.toMatch(/DraftItemInput|PurchaseOrderDraftInput|DraftInput|DraftDTO/);
  expect(candidate).not.toMatch(/PurchaseOrderDraftInput|DraftInput|DraftDTO/);
  expect(controller).not.toMatch(/PurchaseOrderDraftInput|DraftInput|DraftDTO|CancelInput/);
  expect(service).toContain('z.output<typeof RequestPurchaseOrderSchema>');
  expect(candidate).toContain('z.output<typeof RequestPurchaseOrderSchema>');
});

test("retired PO Open endpoint implementations are absent", async () => {
  for (const directory of [
    "src/modules/application/purchase/po/open-lines",
    "src/modules/application/purchase/po/open-by-rm",
  ]) {
    expect(await Bun.file(directory).exists()).toBe(false);
  }
});

test("candidate service exposes only category-authorized entry points", async () => {
  const directory = "src/modules/application/purchase/po/candidates";
  for (const path of [
    `${directory}/candidate-draft.service.ts`,
    `${directory}/candidates.bucket.service.ts`,
    `${directory}/fragrance/fragrance.service.ts`,
    `${directory}/general-local/general-local.service.ts`,
    `${directory}/general-import/general-import.service.ts`,
  ]) expect(await Bun.file(path).exists()).toBe(false);

  const source = await Bun.file(`${directory}/candidates.service.ts`).text();
  const exportedFunctions = [...source.matchAll(/export const (\w+)\s*=/g)].map((match) => match[1]).sort();
  // approveWorkOrdersBulk (wo-single-approval BR2) checks the category key first, as the others do.
  expect(exportedFunctions).toEqual(["addToDraft", "approveWorkOrder", "approveWorkOrdersBulk", "deleteCorrection", "listCandidates", "listSuppliers", "saveCorrection"]);
  for (const helper of ["listCandidatesForSupplierWhere", "assertCandidateScope", "addCandidateToDraft"])
    expect(source).not.toContain(`export const ${helper}`);
});
