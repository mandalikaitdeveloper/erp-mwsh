import { describe, expect, it } from "vitest";
import { validateRejectFile } from "@/features/warehouse/item-stock/reject/reject-files";
describe("reject attachment", () => {
 it("accepts PDF and rejects unsupported files", () => {
  expect(validateRejectFile(new File(["a"], "a.pdf", { type: "application/pdf" }))).toBeNull();
  expect(validateRejectFile(new File(["a"], "a.txt", { type: "text/plain" }))).toBe("File harus PDF, JPEG, PNG, atau WebP.");
 });
 it("enforces the shared size and all accepted MIME types", () => {
  for (const type of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) expect(validateRejectFile(new File(["a"], "x", { type }))).toBeNull();
  const oversized = new File([new Uint8Array(50 * 1024 * 1024 + 1)], "x.pdf", { type: "application/pdf" });
  expect(validateRejectFile(oversized)).toBe("File terlalu besar. Maksimal 50 MB.");
 });
});

it("rejects an empty file", () => { expect(validateRejectFile(new File([], "a.pdf", { type: "application/pdf" }))).toBe("File kosong."); });
