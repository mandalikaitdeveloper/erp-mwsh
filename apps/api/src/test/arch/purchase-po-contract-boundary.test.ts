import { expect, test } from "bun:test";
import { existsSync } from "node:fs";

// The Kandidat WO folders are removed (purchase-estimate BR14): the folders candidates and suppliers of `purchase/po` must not come back.
test("the retired candidates and suppliers folders of purchase PO are absent", () => {
  for (const directory of [
    "src/modules/application/purchase/po/candidates",
    "src/modules/application/purchase/po/suppliers",
  ]) expect(existsSync(directory)).toBe(false);
});

test("PO Draft consumer memakai z.output inline dan tidak mengekspor derivative type", async () => {
  const service = await Bun.file("src/modules/application/purchase/po/po.service.ts").text();
  const controller = await Bun.file("src/modules/application/purchase/po/po.controller.ts").text();
  expect(service).not.toMatch(/DraftItemInput|PurchaseOrderDraftInput|DraftInput|DraftDTO/);
  expect(controller).not.toMatch(/PurchaseOrderDraftInput|DraftInput|DraftDTO|CancelInput/);
  expect(service).toContain('z.output<typeof RequestPurchaseOrderSchema>');
});

test("retired PO Open endpoint implementations are absent", async () => {
  for (const directory of [
    "src/modules/application/purchase/po/open-lines",
    "src/modules/application/purchase/po/open-by-rm",
  ]) {
    expect(await Bun.file(directory).exists()).toBe(false);
  }
});
