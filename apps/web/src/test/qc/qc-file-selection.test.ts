import { describe, expect, test } from "vitest";
import { selectQCFile } from "@/features/qc/qc-file-selection";

// Every file choice gets its own random id (N5): useQCMutation tells files apart by name, size, type,
// and date only, so the id makes a file chosen again a new payload.
describe("selectQCFile", () => {
  const pdf = new File(["x"], "sj.pdf", { type: "application/pdf" });

  test("keeps the chosen file and adds a random UUID v4 id", () => {
    const selection = selectQCFile(pdf);
    expect(selection.file).toBe(pdf);
    expect(selection.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test("gives the same file a new id on every choice", () => {
    const first = selectQCFile(pdf);
    const second = selectQCFile(pdf);
    expect(second.id).not.toBe(first.id);
    expect(second.file).toBe(first.file);
  });
});
