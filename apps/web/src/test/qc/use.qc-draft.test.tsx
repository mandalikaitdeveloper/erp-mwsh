/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";

const drafts = new Map<string, object>();
const storage = { available: true };
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => ({ available: storage.available, value: drafts.has(key) ? parse(drafts.get(key)) : null }),
  writeDraft: async (key: string, value: object) => { if (storage.available) drafts.set(key, value); return storage.available; },
  removeDraft: async (key: string) => { drafts.delete(key); return storage.available; },
}));

import { currentUserAtom } from "@/features/auth/auth.store";
import { useQCDraft } from "@/features/qc/use.qc-draft";
import { signInWith, testUser } from "../purchase/tracking/render-with-store";

type Values = { qty: string };
const START: Values = { qty: "" };
const parse = (value: unknown) => value as Values;

function mount({ user = "user-1", lot = "lot-1", paused = false }: { user?: string; lot?: string; paused?: boolean } = {}) {
  const store = signInWith([]);
  store.set(currentUserAtom, { ...testUser([]), id: user });
  return renderHook((props: { lot: string; paused: boolean }) => {
    const [values, setValues] = useState(START);
    const draft = useQCDraft({ form: "count", lot: props.lot, values, dirty: values.qty !== "", paused: props.paused, parse, onRestore: setValues });
    return { values, setValues, ...draft };
  }, { wrapper: ({ children }) => <Provider store={store}>{children}</Provider>, initialProps: { lot, paused } });
}
const ready = (view: ReturnType<typeof mount>) => waitFor(() => expect(view.result.current.kept).toBe(true));
const enter = (view: ReturnType<typeof mount>, qty: string) => act(() => view.result.current.setValues({ qty }));

beforeEach(() => {
  drafts.clear();
  storage.available = true;
});

describe("useQCDraft (final-decision BR21)", () => {
  it("keeps the entries of a closed form and shows them at the next open (AC22)", async () => {
    const first = mount();
    await ready(first);
    expect(first.result.current.restored).toBe(false);
    enter(first, "40");
    first.unmount();

    const second = mount();
    await ready(second);
    expect(second.result.current).toMatchObject({ values: { qty: "40" }, restored: true });
  });

  it("writes after a pause, so a reload keeps the entries too", async () => {
    const view = mount();
    await ready(view);
    enter(view, "4");
    enter(view, "40");
    expect(drafts.size).toBe(0);
    await waitFor(() => expect([...drafts.values()]).toEqual([{ qty: "40" }]));
  });

  it("shows nothing after a save, also while the form still holds the saved entries (AC23)", async () => {
    const view = mount();
    await ready(view);
    enter(view, "40");
    act(() => view.result.current.clear());
    view.unmount();
    expect(drafts.size).toBe(0);
  });

  it("removes the draft of a form that the user emptied", async () => {
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    const view = mount();
    await waitFor(() => expect(view.result.current.restored).toBe(true));
    enter(view, "");
    view.unmount();
    expect(drafts.size).toBe(0);
  });

  it("gives another account and another lot their own entries (AC23)", async () => {
    const first = mount();
    await ready(first);
    enter(first, "40");
    first.unmount();
    const other = mount({ user: "user-2" });
    await ready(other);
    expect(other.result.current).toMatchObject({ values: START, restored: false });
    other.unmount();
    const lot = mount({ lot: "lot-2" });
    await ready(lot);
    expect(lot.result.current.values).toEqual(START);
  });

  it("keeps the entries of the lot that the user left", async () => {
    const view = mount();
    await ready(view);
    enter(view, "40");
    act(() => { view.result.current.setValues(START); view.rerender({ lot: "lot-2", paused: false }); });
    await ready(view);
    expect(drafts.get("qc:user-1:count:lot-1")).toEqual({ qty: "40" });
    expect(view.result.current.values).toEqual(START);
  });

  it("waits while a save has an unknown result", async () => {
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    const view = mount({ paused: true });
    await act(async () => { await Promise.resolve(); });
    expect(view.result.current).toMatchObject({ values: START, kept: false, restored: false });
  });

  it("does not replace entries that the user typed before the read ended", async () => {
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    const view = mount();
    enter(view, "5");
    await ready(view);
    expect(view.result.current).toMatchObject({ values: { qty: "5" }, restored: false });
  });

  it("without storage it keeps nothing and says so", async () => {
    storage.available = false;
    const view = mount();
    enter(view, "40");
    await act(async () => { await Promise.resolve(); });
    expect(view.result.current).toMatchObject({ kept: false, restored: false });
  });
});
