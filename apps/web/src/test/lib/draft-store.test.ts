import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_MAX_AGE_MS, readDraft, removeDraft, writeDraft } from "@/lib/draft-store";
import { fakeIndexedDB } from "../qc/fake-indexed-db";

const parse = (value: unknown) => (typeof value === "object" && value !== null && "qty" in value ? (value as { qty: string }) : null);
let fake: ReturnType<typeof fakeIndexedDB>;

beforeEach(() => {
  fake = fakeIndexedDB();
  vi.stubGlobal("indexedDB", fake.factory);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("draft store (final-decision BR21)", () => {
  it("returns what was written, and nothing after a removal", async () => {
    expect(await readDraft("a", parse)).toEqual({ available: true, value: null });
    expect(await writeDraft("a", { qty: "12" })).toBe(true);
    expect(await readDraft("a", parse)).toEqual({ available: true, value: { qty: "12" } });
    expect(await readDraft("b", parse)).toEqual({ available: true, value: null });
    expect(await removeDraft("a")).toBe(true);
    expect(await readDraft("a", parse)).toEqual({ available: true, value: null });
  });

  it("removes every draft older than 7 days at the next read", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(0);
    await writeDraft("old", { qty: "1" });
    now.mockReturnValue(DRAFT_MAX_AGE_MS + 1);
    await writeDraft("new", { qty: "2" });
    expect(await readDraft("old", parse)).toEqual({ available: true, value: null });
    expect([...fake.rows.keys()]).toEqual(["new"]);
    now.mockRestore();
  });

  it("gives nothing for a value that the form no longer understands", async () => {
    await writeDraft("a", { other: 1 });
    expect(await readDraft("a", parse)).toEqual({ available: true, value: null });
  });

  it("answers without an error when the browser refuses storage", async () => {
    fake.refusal.error = new Error("QuotaExceededError");
    expect(await writeDraft("a", { qty: "1" })).toBe(false);
    expect(await readDraft("a", parse)).toEqual({ available: false, value: null });
    vi.unstubAllGlobals();
    expect(await readDraft("a", parse)).toEqual({ available: false, value: null });
    expect(await removeDraft("a")).toBe(false);
  });
});
